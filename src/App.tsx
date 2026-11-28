import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Header } from "@/components/Header";
import { CalculatorControls, type TargetInputMode } from "@/components/CalculatorControls";
import { ItemPickerModal } from "@/components/ItemPickerModal";
import { SettingsModal } from "@/components/SettingsModal";
import { ProductionTable } from "@/components/ProductionTable";
import { SummaryBar } from "@/components/SummaryBar";
import { ResearchTree } from "@/components/ResearchTree";
import { Button } from "@/components/ui/button";
import { gameData, selectableItems } from "@/data";
import {
  calculateProduction,
  DEFAULT_SETTINGS,
  formatRate,
  getOutputPerMinPerBuilding,
} from "@/lib/calculator";
import { decodeStateFromSearch, encodeStateToSearch } from "@/lib/urlState";
import type { CalculatorSettings } from "@/types/game";

const THEME_STORAGE_KEY = "ms-calc-theme";

function getInitialTheme(): "dark" | "light" {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore storage errors
  }
  return "dark";
}

const DEFAULT_ITEM_ID =
  gameData.items["ITEM_AdvancedCircuits"]?.id ??
  gameData.items["ITEM_BasicCircuit"]?.id ??
  selectableItems[0]?.id ??
  "";

export interface TargetEntry {
  uid: string;
  itemId: string;
  rateInput: string;
  buildingsInput: string;
  inputMode: TargetInputMode;
}

let nextUid = 1;
function makeUid(): string {
  return `t-${nextUid++}`;
}

export function App() {
  const initialFromUrl = useMemo(
    () => decodeStateFromSearch(window.location.search),
    []
  );

  const [theme, setTheme] = useState<"dark" | "light">(getInitialTheme);
  const [targets, setTargets] = useState<TargetEntry[]>(() => {
    if (initialFromUrl.targets && initialFromUrl.targets.length > 0) {
      return initialFromUrl.targets.map((t) => ({ uid: makeUid(), ...t }));
    }
    return [
      {
        uid: makeUid(),
        itemId: DEFAULT_ITEM_ID,
        rateInput: "10",
        buildingsInput: "2",
        inputMode: "rate",
      },
    ];
  });
  const [settings, setSettings] = useState<CalculatorSettings>(
    () => initialFromUrl.settings
  );
  const [pickerTargetUid, setPickerTargetUid] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [completedResearches, setCompletedResearches] = useState<Set<string>>(
    () => new Set()
  );

  // Sync dark/light class & persist ONLY theme preference
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const resolvedTargets = useMemo(() => {
    return targets
      .map((t) => {
        const item = gameData.items[t.itemId];
        if (!item) return null;
        let ratePerMin = 0;
        if (t.inputMode === "rate") {
          const n = parseFloat(t.rateInput);
          ratePerMin = Number.isFinite(n) && n > 0 ? n : 0;
        } else {
          const b = parseFloat(t.buildingsInput);
          if (Number.isFinite(b) && b > 0) {
            const { ratePerBuilding } = getOutputPerMinPerBuilding(item.id, settings);
            ratePerMin = b * ratePerBuilding;
          }
        }
        return ratePerMin > 0 ? { itemId: item.id, ratePerMin } : null;
      })
      .filter((x): x is { itemId: string; ratePerMin: number } => x !== null);
  }, [targets, settings]);

  const result = useMemo(
    () =>
      resolvedTargets.length > 0
        ? calculateProduction(resolvedTargets, settings)
        : null,
    [resolvedTargets, settings]
  );

  const hasCustomSettings = useMemo(() => {
    return (
      settings.minerType !== DEFAULT_SETTINGS.minerType ||
      settings.customMinerRate !== null ||
      settings.gasExtractorRate !== DEFAULT_SETTINGS.gasExtractorRate ||
      settings.craftingSpeedMultiplier !== 1 ||
      settings.powerSource !== DEFAULT_SETTINGS.powerSource ||
      settings.solarEfficiency !== 1 ||
      settings.preferEnrichedOre !== false ||
      Object.keys(settings.recipeOverrides).length > 0
    );
  }, [settings]);

  function updateTarget(uid: string, updater: (t: TargetEntry) => TargetEntry) {
    setTargets((prev) => prev.map((t) => (t.uid === uid ? updater(t) : t)));
  }

  function handleTargetModeChange(uid: string, nextMode: TargetInputMode) {
    updateTarget(uid, (t) => {
      if (t.inputMode === nextMode) return t;
      const { ratePerBuilding } = getOutputPerMinPerBuilding(t.itemId, settings);
      if (nextMode === "buildings") {
        const r = parseFloat(t.rateInput);
        const nextB =
          Number.isFinite(r) && r > 0 && ratePerBuilding > 0
            ? formatRate(r / ratePerBuilding)
            : t.buildingsInput;
        return { ...t, inputMode: nextMode, buildingsInput: nextB };
      } else {
        const b = parseFloat(t.buildingsInput);
        const nextR =
          Number.isFinite(b) && b > 0
            ? formatRate(b * ratePerBuilding)
            : t.rateInput;
        return { ...t, inputMode: nextMode, rateInput: nextR };
      }
    });
  }

  function handleAddTarget() {
    const usedIds = new Set(targets.map((t) => t.itemId));
    const fallbackItem =
      selectableItems.find((it) => !usedIds.has(it.id) && it.category === "Crafting Items") ??
      selectableItems.find((it) => !usedIds.has(it.id)) ??
      selectableItems[0];
    if (!fallbackItem) return;
    const { ratePerBuilding } = getOutputPerMinPerBuilding(fallbackItem.id, settings);
    const defaultRate = 10;
    const defaultBuildings =
      ratePerBuilding > 0 ? formatRate(defaultRate / ratePerBuilding) : "1";
    setTargets((prev) => [
      ...prev,
      {
        uid: makeUid(),
        itemId: fallbackItem.id,
        rateInput: String(defaultRate),
        buildingsInput: defaultBuildings,
        inputMode: "rate",
      },
    ]);
  }

  function handleRemoveTarget(uid: string) {
    setTargets((prev) => (prev.length > 1 ? prev.filter((t) => t.uid !== uid) : prev));
  }

  function handleToggleResearch(id: string) {
    setCompletedResearches((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Sync compact calculation state to URL query parameters
  useEffect(() => {
    const nextSearch = encodeStateToSearch(targets, settings);
    if (window.location.search !== nextSearch) {
      const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
      window.history.replaceState(null, "", nextUrl);
    }
  }, [targets, settings]);

  async function handleShareLink(): Promise<boolean> {
    const url = window.location.href;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        return true;
      }
    } catch {
      // fallback below
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      return true;
    } catch {
      return false;
    }
  }

  const activePickerTarget = targets.find((t) => t.uid === pickerTargetUid) ?? null;

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <Header
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        onOpenSettings={() => setSettingsOpen(true)}
        onShare={handleShareLink}
        hasCustomSettings={hasCustomSettings}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-5">
        {/* Target Item Cards + Add Target Button */}
        <div className="space-y-2.5">
          {targets.map((target, idx) => {
            const item = gameData.items[target.itemId] ?? selectableItems[0];
            if (!item) return null;
            return (
              <CalculatorControls
                key={target.uid}
                selectedItem={item}
                rateInput={target.rateInput}
                buildingsInput={target.buildingsInput}
                inputMode={target.inputMode}
                onInputModeChange={(mode) => handleTargetModeChange(target.uid, mode)}
                onRateChange={(val) =>
                  updateTarget(target.uid, (t) => ({ ...t, rateInput: val }))
                }
                onBuildingsChange={(val) =>
                  updateTarget(target.uid, (t) => ({ ...t, buildingsInput: val }))
                }
                settings={settings}
                showBeltSelector={idx === 0}
                beltId={settings.beltId}
                onBeltChange={(beltId) => setSettings((s) => ({ ...s, beltId }))}
                onOpenItemPicker={() => setPickerTargetUid(target.uid)}
                canRemove={targets.length > 1}
                onRemove={() => handleRemoveTarget(target.uid)}
              />
            );
          })}

          <div className="flex justify-center pt-0.5">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={handleAddTarget}
              aria-label="Add target item"
              title="Add another target item"
              className="size-8 rounded-full border-dashed border-border/90 text-muted-foreground hover:text-primary hover:border-primary/60"
            >
              <Plus className="size-4" />
            </Button>
          </div>
        </div>

        {result ? (
          <>
            <ProductionTable
              rows={result.rows}
              belt={result.belt}
              onSelectTarget={(id) => {
                if (targets.length > 0) {
                  updateTarget(targets[0].uid, (t) => ({ ...t, itemId: id }));
                }
              }}
            />
            <SummaryBar result={result} />
            <ResearchTree
              nodes={result.requiredResearches}
              completedIds={completedResearches}
              onToggleComplete={handleToggleResearch}
              onResetCompleted={() => setCompletedResearches(new Set())}
            />
          </>
        ) : (
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Enter a desired production rate greater than 0 to calculate requirements.
          </div>
        )}
      </main>

      <footer className="border-t border-border/60 py-4 text-center text-xs text-muted-foreground space-y-1.5">
        <div className="flex items-center justify-center gap-3">
          <p>
            Created by{" "}
            <a
              href="https://elvenide.com"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary hover:underline underline-offset-4"
            >
              Elvenide
            </a>
          </p>
          <span className="text-border" aria-hidden="true">•</span>
          <a
            href="https://github.com/Elvenide/MainSequenceCalculator"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="View source on GitHub"
            title="View source on GitHub"
            className="inline-flex items-center text-muted-foreground hover:text-foreground transition-colors"
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className="size-4"
              aria-hidden="true"
            >
              <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12Z" />
            </svg>
          </a>
        </div>
        <p className="text-[11px] opacity-80">
          Game data &amp; icons extracted from Main Sequence.
        </p>
      </footer>

      {activePickerTarget && (
        <ItemPickerModal
          open={Boolean(activePickerTarget)}
          onOpenChange={(open) => {
            if (!open) setPickerTargetUid(null);
          }}
          selectedItemId={activePickerTarget.itemId}
          onSelect={(id) =>
            updateTarget(activePickerTarget.uid, (t) => ({ ...t, itemId: id }))
          }
        />
      )}

      <SettingsModal
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        settings={settings}
        onChange={setSettings}
      />
    </div>
  );
}

export default App;
