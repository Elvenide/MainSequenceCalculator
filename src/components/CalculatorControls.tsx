import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GameIcon } from "@/components/GameIcon";
import { gameData } from "@/data";
import type { GameItem } from "@/types/game";

interface CalculatorControlsProps {
  selectedItem: GameItem;
  rateInput: string;
  onRateChange: (val: string) => void;
  beltId: string;
  onBeltChange: (beltId: string) => void;
  onOpenItemPicker: () => void;
}

export function CalculatorControls({
  selectedItem,
  rateInput,
  onRateChange,
  beltId,
  onBeltChange,
  onOpenItemPicker,
}: CalculatorControlsProps) {
  const activeBelt = gameData.belts.find((b) => b.id === beltId) ?? gameData.belts[0];

  return (
    <section className="rounded-xl border border-border bg-card p-3.5 sm:p-4 shadow-sm">
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
        {/* Target Item Select Button (opens modal) */}
        <div className="sm:col-span-5 space-y-1.5">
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

        {/* Desired Items / Min */}
        <div className="sm:col-span-3 space-y-1.5">
          <label
            htmlFor="rate-input"
            className="block text-xs font-medium text-muted-foreground"
          >
            Items / Min
          </label>
          <Input
            id="rate-input"
            type="number"
            inputMode="decimal"
            min="0.1"
            step="any"
            value={rateInput}
            onChange={(e) => onRateChange(e.target.value)}
            placeholder="60"
            className="h-11 text-base font-medium tabular-nums"
          />
        </div>

        {/* Belt Tier Selector */}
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
      </div>
    </section>
  );
}
