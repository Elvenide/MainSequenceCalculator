import { useEffect, useMemo, useState } from "react";
import { Header } from "@/components/Header";
import { CalculatorControls, type TargetInputMode } from "@/components/CalculatorControls";
import { ItemPickerModal } from "@/components/ItemPickerModal";
import { SettingsModal } from "@/components/SettingsModal";
import { ProductionTable } from "@/components/ProductionTable";
import { SummaryBar } from "@/components/SummaryBar";
import { ResearchTree } from "@/components/ResearchTree";
import { gameData, selectableItems } from "@/data";
import {
  calculateProduction,
  DEFAULT_SETTINGS,
  formatRate,
  getOutputPerMinPerBuilding,
} from "@/lib/calculator";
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

export function App() {
  const [theme, setTheme] = useState<"dark" | "light">(getInitialTheme);
  const [targetItemId, setTargetItemId] = useState<string>(DEFAULT_ITEM_ID);
  const [rateInput, setRateInput] = useState<string>("10");
  const [buildingsInput, setBuildingsInput] = useState<string>("2");
  const [inputMode, setInputMode] = useState<TargetInputMode>("rate");
  const [settings, setSettings] = useState<CalculatorSettings>(DEFAULT_SETTINGS);
  const [pickerOpen, setPickerOpen] = useState(false);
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

  const selectedItem =
    gameData.items[targetItemId] ?? selectableItems[0];

  const effectiveRate = useMemo(() => {
    if (!selectedItem) return 0;
    if (inputMode === "rate") {
      const n = parseFloat(rateInput);
      return Number.isFinite(n) && n > 0 ? n : 0;
    }
    const b = parseFloat(buildingsInput);
    if (!Number.isFinite(b) || b <= 0) return 0;
    const { ratePerBuilding } = getOutputPerMinPerBuilding(selectedItem.id, settings);
    return b * ratePerBuilding;
  }, [selectedItem, inputMode, rateInput, buildingsInput, settings]);

  function handleInputModeChange(nextMode: TargetInputMode) {
    if (nextMode === inputMode || !selectedItem) return;
    const { ratePerBuilding } = getOutputPerMinPerBuilding(selectedItem.id, settings);
    if (nextMode === "buildings") {
      const r = parseFloat(rateInput);
      if (Number.isFinite(r) && r > 0 && ratePerBuilding > 0) {
        setBuildingsInput(formatRate(r / ratePerBuilding));
      }
    } else {
      const b = parseFloat(buildingsInput);
      if (Number.isFinite(b) && b > 0) {
        setRateInput(formatRate(b * ratePerBuilding));
      }
    }
    setInputMode(nextMode);
  }

  const result = useMemo(
    () =>
      selectedItem && effectiveRate > 0
        ? calculateProduction(selectedItem.id, effectiveRate, settings)
        : null,
    [selectedItem, effectiveRate, settings]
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

  function handleToggleResearch(id: string) {
    setCompletedResearches((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <Header
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        onOpenSettings={() => setSettingsOpen(true)}
        hasCustomSettings={hasCustomSettings}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-5">
        {selectedItem && (
          <CalculatorControls
            selectedItem={selectedItem}
            rateInput={rateInput}
            buildingsInput={buildingsInput}
            inputMode={inputMode}
            onInputModeChange={handleInputModeChange}
            onRateChange={setRateInput}
            onBuildingsChange={setBuildingsInput}
            settings={settings}
            beltId={settings.beltId}
            onBeltChange={(beltId) => setSettings((s) => ({ ...s, beltId }))}
            onOpenItemPicker={() => setPickerOpen(true)}
          />
        )}

        {result ? (
          <>
            <ProductionTable
              rows={result.rows}
              belt={result.belt}
              onSelectTarget={(id) => setTargetItemId(id)}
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

      {selectedItem && (
        <ItemPickerModal
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          selectedItemId={selectedItem.id}
          onSelect={(id) => setTargetItemId(id)}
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
