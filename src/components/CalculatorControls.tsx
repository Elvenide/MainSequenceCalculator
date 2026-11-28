import { ChevronDown, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GameIcon } from "@/components/GameIcon";
import { gameData } from "@/data";
import { formatRate, getOutputPerMinPerBuilding } from "@/lib/calculator";
import { cn } from "@/lib/utils";
import type { CalculatorSettings, GameItem } from "@/types/game";

export type TargetInputMode = "rate" | "buildings";

interface CalculatorControlsProps {
  selectedItem: GameItem;
  rateInput: string;
  buildingsInput: string;
  inputMode: TargetInputMode;
  onInputModeChange: (mode: TargetInputMode) => void;
  onRateChange: (val: string) => void;
  onBuildingsChange: (val: string) => void;
  settings: CalculatorSettings;
  showBeltSelector: boolean;
  beltId: string;
  onBeltChange: (beltId: string) => void;
  onOpenItemPicker: () => void;
  canRemove: boolean;
  onRemove?: () => void;
}

export function CalculatorControls({
  selectedItem,
  rateInput,
  buildingsInput,
  inputMode,
  onInputModeChange,
  onRateChange,
  onBuildingsChange,
  settings,
  showBeltSelector,
  beltId,
  onBeltChange,
  onOpenItemPicker,
  canRemove,
  onRemove,
}: CalculatorControlsProps) {
  const activeBelt = gameData.belts.find((b) => b.id === beltId) ?? gameData.belts[0];
  const { building, ratePerBuilding } = getOutputPerMinPerBuilding(
    selectedItem.id,
    settings
  );

  const parsedRate = parseFloat(rateInput);
  const parsedBuildings = parseFloat(buildingsInput);

  const displayedRate =
    inputMode === "rate"
      ? rateInput
      : Number.isFinite(parsedBuildings) && parsedBuildings > 0
        ? formatRate(parsedBuildings * ratePerBuilding)
        : "";

  const displayedBuildings =
    inputMode === "buildings"
      ? buildingsInput
      : Number.isFinite(parsedRate) && parsedRate > 0 && ratePerBuilding > 0
        ? formatRate(parsedRate / ratePerBuilding)
        : "";

  return (
    <section className="relative rounded-xl border border-border bg-card p-3.5 sm:p-4 shadow-sm">
      {canRemove && onRemove && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onRemove}
          aria-label={`Remove ${selectedItem.name}`}
          title={`Remove ${selectedItem.name}`}
          className="absolute right-2 top-2 size-7 text-muted-foreground hover:text-destructive"
        >
          <X className="size-3.5" />
        </Button>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
        {/* Target Item Select Button (opens modal) */}
        <div className={cn(showBeltSelector ? "sm:col-span-4" : "sm:col-span-6", "space-y-1.5")}>
          <label className="block text-xs font-medium text-muted-foreground">
            Target Item
          </label>
          <button
            type="button"
            onClick={onOpenItemPicker}
            className="flex h-11 w-full items-center justify-between gap-2.5 rounded-lg border border-input bg-background px-3 text-left transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <GameIcon src={selectedItem.icon} alt={selectedItem.name} size="sm" />
              <span className="truncate text-sm font-medium text-foreground">
                {selectedItem.name}
              </span>
            </span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          </button>
        </div>

        {/* Items/Min <-> Buildings paired inputs with mode toggle */}
        <div
          className={cn(
            showBeltSelector ? "sm:col-span-4" : "sm:col-span-6",
            "grid grid-cols-2 gap-2"
          )}
        >
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => onInputModeChange("rate")}
              className={cn(
                "flex items-center gap-1 text-xs font-medium transition-colors cursor-pointer",
                inputMode === "rate"
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <span>Items / Min</span>
            </button>
            <Input
              type="number"
              inputMode="decimal"
              min="0.1"
              step="any"
              value={displayedRate}
              readOnly={inputMode !== "rate"}
              onFocus={() => {
                if (inputMode !== "rate") onInputModeChange("rate");
              }}
              onClick={() => {
                if (inputMode !== "rate") onInputModeChange("rate");
              }}
              onChange={(e) => onRateChange(e.target.value)}
              placeholder="10"
              className={cn(
                "h-11 text-base font-medium tabular-nums transition-opacity",
                inputMode === "rate"
                  ? "border-primary/60"
                  : "opacity-60 hover:opacity-85 cursor-pointer bg-muted/40"
              )}
            />
          </div>

          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => onInputModeChange("buildings")}
              className={cn(
                "flex items-center gap-1 text-xs font-medium transition-colors cursor-pointer max-w-full",
                inputMode === "buildings"
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground"
              )}
              title={building ? `Number of ${building.name}s` : "Number of buildings"}
            >
              {building && (
                <GameIcon
                  src={building.icon}
                  alt={building.name}
                  size="xs"
                  className="size-3.5"
                />
              )}
              <span className="truncate">Buildings</span>
            </button>
            <Input
              type="number"
              inputMode="decimal"
              min="0.1"
              step="any"
              value={displayedBuildings}
              readOnly={inputMode !== "buildings"}
              onFocus={() => {
                if (inputMode !== "buildings") onInputModeChange("buildings");
              }}
              onClick={() => {
                if (inputMode !== "buildings") onInputModeChange("buildings");
              }}
              onChange={(e) => onBuildingsChange(e.target.value)}
              placeholder="1"
              className={cn(
                "h-11 text-base font-medium tabular-nums transition-opacity",
                inputMode === "buildings"
                  ? "border-primary/60"
                  : "opacity-60 hover:opacity-85 cursor-pointer bg-muted/40"
              )}
            />
          </div>
        </div>

        {/* Belt Tier Selector (shown on first target card) */}
        {showBeltSelector && (
          <div className="sm:col-span-4 space-y-1.5">
            <label className="block text-xs font-medium text-muted-foreground">
              Logistic Belt Tier
            </label>
            <Select value={beltId} onValueChange={onBeltChange}>
              <SelectTrigger className="h-11">
                <SelectValue>
                  <span className="flex items-center gap-2 min-w-0">
                    <GameIcon src={activeBelt.icon} alt={activeBelt.name} size="xs" />
                    <span className="truncate text-sm font-medium">
                      {activeBelt.name}
                    </span>
                    <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                      {activeBelt.itemsPerMinute}/m
                    </span>
                  </span>
                </SelectValue>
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
        )}
      </div>
    </section>
  );
}
