import { Zap } from "lucide-react";
import { GameIcon } from "@/components/GameIcon";
import { formatExact, formatRate } from "@/lib/calculator";
import type { CalculationResult } from "@/types/game";

interface SummaryBarProps {
  result: CalculationResult;
}

export function SummaryBar({ result }: SummaryBarProps) {
  const totalBuildings =
    result.buildingSummary.reduce((sum, b) => sum + b.countCeil, 0) +
    (result.powerGenerator?.countCeil ?? 0);

  return (
    <section className="rounded-xl border border-border bg-card shadow-sm space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-3.5 py-2.5 sm:px-4">
        <h2 className="text-sm font-semibold tracking-tight">
          Factory Summary
        </h2>
        <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
          <span className="text-muted-foreground">
            Buildings:{" "}
            <strong className="text-foreground font-semibold">{totalBuildings}</strong>
          </span>
          <span className="text-muted-foreground">
            Belts:{" "}
            <strong className="text-foreground font-semibold">
              {result.totalBeltsCeil}
            </strong>
          </span>
          {result.totalPowerMwCeil > 0 && (
            <span className="inline-flex items-center gap-1 text-primary font-semibold">
              <Zap className="size-3.5" />
              {formatExact(result.totalPowerMwCeil)} MW
              {Math.abs(result.totalPowerMwExact - result.totalPowerMwCeil) > 0.1 && (
                <span className="text-[11px] font-normal text-muted-foreground">
                  ({formatExact(result.totalPowerMwExact)} avg)
                </span>
              )}
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pb-2.5 pl-2.5 pr-1.5 sm:pl-4 sm:pr-2">
        {/* Total Buildings by Type */}
        <div className="space-y-0.5">
          <p className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-muted-foreground py-1">
            Total Buildings Needed
          </p>
          <div className="flex flex-wrap gap-1.5">
            {result.buildingSummary.map((entry) => (
              <div
                key={entry.building.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border/80 bg-background/70 px-2 py-1 text-xs"
                title={`${entry.building.name}: ${entry.countCeil} (${formatExact(entry.countExact)} exact)`}
              >
                <GameIcon
                  src={entry.building.icon}
                  alt={entry.building.name}
                  size="xs"
                />
                <span className="font-medium text-foreground">
                  {entry.building.name}
                </span>
                <span className="font-semibold text-primary tabular-nums">
                  ×{entry.countCeil}
                </span>
              </div>
            ))}
            {result.powerGenerator && result.powerGenerator.countCeil > 0 && (
              <div
                key={result.powerGenerator.building.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-2 py-1 text-xs"
                title={`${result.powerGenerator.building.name}: ${result.powerGenerator.countCeil} (${formatExact(result.powerGenerator.countExact)} exact @ ${formatExact(result.powerGenerator.mwPerBuilding)} MW each)`}
              >
                <GameIcon
                  src={result.powerGenerator.building.icon}
                  alt={result.powerGenerator.building.name}
                  size="xs"
                />
                <span className="font-medium text-foreground">
                  {result.powerGenerator.building.name}
                </span>
                <span className="font-semibold text-primary tabular-nums">
                  ×{result.powerGenerator.countCeil}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Raw Resources / Min */}
        {result.rawSummary.length > 0 && (
          <div className="space-y-0.5">
            <p className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-muted-foreground py-1">
              Raw Resources / Min
            </p>
            <div className="flex flex-wrap gap-1.5">
              {result.rawSummary.map((raw) => (
                <div
                  key={raw.itemId}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border/80 bg-background/70 px-2 py-1 text-xs"
                >
                  <GameIcon src={raw.item.icon} alt={raw.item.name} size="xs" />
                  <span className="font-medium text-foreground">{raw.item.name}</span>
                  <span className="font-semibold text-primary tabular-nums">
                    {formatRate(raw.itemsPerMin)}/m
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Byproducts if any */}
      {result.byproducts.length > 0 && (
        <div className="border-t border-border/70 pt-2.5 space-y-1.5">
          <p className="text-[11px] font-medium text-muted-foreground">
            Byproducts Generated
          </p>
          <div className="flex flex-wrap gap-1.5">
            {result.byproducts.map((bp) => (
              <div
                key={bp.item.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border/80 bg-background/70 px-2 py-1 text-xs"
              >
                <GameIcon src={bp.item.icon} alt={bp.item.name} size="xs" />
                <span className="font-medium">{bp.item.name}</span>
                <span className="text-muted-foreground tabular-nums">
                  +{formatRate(bp.itemsPerMin)}/m
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
