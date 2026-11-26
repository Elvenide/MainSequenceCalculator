import { useEffect, useMemo, useState } from "react";
import { Header } from "@/components/Header";
import { CalculatorControls } from "@/components/CalculatorControls";
import { ItemPickerModal } from "@/components/ItemPickerModal";
import { SettingsModal } from "@/components/SettingsModal";
import { ProductionTable } from "@/components/ProductionTable";
import { SummaryBar } from "@/components/SummaryBar";
import { ResearchTree } from "@/components/ResearchTree";
import { gameData, selectableItems } from "@/data";
import { calculateProduction, DEFAULT_SETTINGS } from "@/lib/calculator";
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

  const parsedRate = useMemo(() => {
    const n = parseFloat(rateInput);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [rateInput]);

  const selectedItem =
    gameData.items[targetItemId] ?? selectableItems[0];

  const result = useMemo(
    () =>
      selectedItem && parsedRate > 0
        ? calculateProduction(selectedItem.id, parsedRate, settings)
        : null,
    [selectedItem, parsedRate, settings]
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
            onRateChange={setRateInput}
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

      <footer className="border-t border-border/60 py-4 text-center text-xs text-muted-foreground space-y-1">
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
