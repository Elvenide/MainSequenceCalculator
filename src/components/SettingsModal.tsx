import { RotateCcw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GameIcon } from "@/components/GameIcon";
import { gameData, itemsWithAlternates, MINER_OPTIONS, POWER_SOURCE_OPTIONS } from "@/data";
import { DEFAULT_SETTINGS, getDefaultMinerRate, resolveRecipe } from "@/lib/calculator";
import type { CalculatorSettings, MinerTypeId, PowerSourceId, Recipe } from "@/types/game";

interface SettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: CalculatorSettings;
  onChange: (next: CalculatorSettings) => void;
}

function describeRecipe(recipe: Recipe): string {
  const inputs = recipe.inputs
    .map((i) => `${i.amount}× ${gameData.items[i.itemId]?.name ?? i.itemId}`)
    .join(" + ");
  const outAmt = recipe.output?.amount ?? 1;
  const secs = +(recipe.craftingTime / 30).toFixed(1);
  return `${inputs || "No inputs"} → ${outAmt} (${secs}s)`;
}

export function SettingsModal({
  open,
  onOpenChange,
  settings,
  onChange,
}: SettingsModalProps) {
  const defaultMinerRate = getDefaultMinerRate(settings.minerType);
  const selectedPowerOpt =
    POWER_SOURCE_OPTIONS.find((p) => p.id === settings.powerSource) ??
    POWER_SOURCE_OPTIONS[0];

  function update(patch: Partial<CalculatorSettings>) {
    onChange({ ...settings, ...patch });
  }

  function setRecipeOverride(itemId: string, val: string) {
    const next = { ...settings.recipeOverrides };
    if (val === "AUTO") {
      delete next[itemId];
    } else {
      next[itemId] = val;
    }
    update({ recipeOverrides: next });
  }

  function handleReset() {
    onChange({ ...DEFAULT_SETTINGS });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl p-4 sm:p-6 overflow-hidden">
        <DialogHeader>
          <DialogTitle>Production Settings</DialogTitle>
          <DialogDescription>
            Tweak the production breakdown for your situation.
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-y-auto pr-1 -mr-1 space-y-5 max-h-[65dvh]">
          {/* Logistics */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-primary">
              Logistics
            </h3>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-muted-foreground">
                Logistic Belt Tier
              </label>
              <Select
                value={settings.beltId}
                onValueChange={(v) => update({ beltId: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {gameData.belts.map((belt) => (
                    <SelectItem key={belt.id} value={belt.id}>
                      <span className="flex items-center gap-2">
                        <GameIcon src={belt.icon} alt={belt.name} size="xs" />
                        <span>{belt.name}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          ({belt.itemsPerMinute}/min)
                        </span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Mining & Extraction */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-primary">
              Mining &amp; Extraction
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-muted-foreground">
                  Ore Mining Building
                </label>
                <Select
                  value={settings.minerType}
                  onValueChange={(v) =>
                    update({ minerType: v as MinerTypeId, customMinerRate: null })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MINER_OPTIONS.map((opt) => {
                      const b = gameData.buildables[opt.id];
                      return (
                        <SelectItem key={opt.id} value={opt.id}>
                          <span className="flex items-center gap-2">
                            <GameIcon src={b?.icon} alt={opt.name} size="xs" />
                            <span>{opt.name}</span>
                          </span>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-muted-foreground">
                  Mining Rate (items/min)
                </label>
                <Input
                  type="number"
                  min="1"
                  step="any"
                  value={settings.customMinerRate ?? defaultMinerRate}
                  onChange={(e) => {
                    const n = parseFloat(e.target.value);
                    update({
                      customMinerRate: Number.isFinite(n) && n > 0 ? n : null,
                    });
                  }}
                  className="tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-muted-foreground">
                  Gas Extractor Rate (items/min)
                </label>
                <Input
                  type="number"
                  min="1"
                  step="any"
                  value={settings.gasExtractorRate}
                  onChange={(e) => {
                    const n = parseFloat(e.target.value);
                    if (Number.isFinite(n) && n > 0) update({ gasExtractorRate: n });
                  }}
                  className="tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-muted-foreground">
                  Crafting Speed Multiplier (%)
                </label>
                <Input
                  type="number"
                  min="10"
                  max="1000"
                  step="5"
                  value={Math.round(settings.craftingSpeedMultiplier * 100)}
                  onChange={(e) => {
                    const n = parseFloat(e.target.value);
                    if (Number.isFinite(n) && n >= 10) {
                      update({ craftingSpeedMultiplier: n / 100 });
                    }
                  }}
                  className="tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Power Generation */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-primary">
              Power Generation
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-muted-foreground">
                  Power Source
                </label>
                <Select
                  value={settings.powerSource}
                  onValueChange={(v) => update({ powerSource: v as PowerSourceId })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {POWER_SOURCE_OPTIONS.map((opt) => {
                      const b = gameData.buildables[opt.id];
                      return (
                        <SelectItem key={opt.id} value={opt.id}>
                          <span className="flex items-center gap-2">
                            <GameIcon src={b?.icon} alt={opt.name} size="xs" />
                            <span>{opt.name}</span>
                            <span className="text-xs text-muted-foreground tabular-nums">
                              ({opt.baseMw} MW)
                            </span>
                          </span>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>

              {selectedPowerOpt.isSolar && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-muted-foreground">
                    Solar Efficiency (20–100%)
                  </label>
                  <Input
                    type="number"
                    min="20"
                    max="100"
                    step="5"
                    value={Math.round(settings.solarEfficiency * 100)}
                    onChange={(e) => {
                      const n = parseFloat(e.target.value);
                      if (Number.isFinite(n)) {
                        const clamped = Math.min(100, Math.max(20, n));
                        update({ solarEfficiency: clamped / 100 });
                      }
                    }}
                    className="tabular-nums"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Enriched Ore Quick Toggle */}
          <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-background/60 p-3">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">Prefer Enriched Ore Refining</p>
              <p className="text-xs text-muted-foreground">
                Use mid-game enriched ore recipes for plate production.
              </p>
            </div>
            <Switch
              checked={settings.preferEnrichedOre}
              onCheckedChange={(checked) => update({ preferEnrichedOre: checked })}
            />
          </div>

          {/* Alternate & Synthesis Recipes */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-primary">
              Alternate &amp; Synthesized Recipes
            </h3>
            <div className="space-y-2">
              {itemsWithAlternates.map(({ item, recipes, isRaw }) => {
                const currentOverride = settings.recipeOverrides[item.id] ?? "AUTO";
                const activeRec = resolveRecipe(item.id, settings);
                return (
                  <div
                    key={item.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/50 p-2.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <GameIcon src={item.icon} alt={item.name} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-xs sm:text-sm font-medium">
                          {item.name}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          Active:{" "}
                          {activeRec ? describeRecipe(activeRec) : "Mined Raw Resource"}
                        </p>
                      </div>
                    </div>

                    <Select
                      value={currentOverride}
                      onValueChange={(v) => setRecipeOverride(item.id, v)}
                    >
                      <SelectTrigger className="sm:w-52 h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="AUTO">Auto (Default)</SelectItem>
                        {isRaw && <SelectItem value="MINE">Mine Raw Resource</SelectItem>}
                        {recipes.map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            {r.id.replace(/^REC_/, "")} — {describeRecipe(r)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-border pt-3">
          <Button variant="ghost" size="sm" onClick={handleReset} className="text-xs">
            <RotateCcw className="size-3.5" />
            Reset Defaults
          </Button>
          <Button size="sm" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
