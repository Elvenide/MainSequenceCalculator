import { Badge } from "@/components/ui/badge";
import { GameIcon } from "@/components/GameIcon";
import { formatExact, formatRate } from "@/lib/calculator";
import { cn } from "@/lib/utils";
import type { BeltTier, ProductionRow } from "@/types/game";

interface ProductionTableProps {
  rows: ProductionRow[];
  belt: BeltTier;
  onSelectTarget: (itemId: string) => void;
}

export function ProductionTable({
  rows,
  belt,
  onSelectTarget,
}: ProductionTableProps) {
  return (
    <section className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5 sm:px-4">
        <h2 className="text-sm font-semibold tracking-tight">
          Production Breakdown
        </h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {rows.length} {rows.length === 1 ? "item" : "items"}
        </span>
      </div>

      {/* Responsive table */}
      <div className="w-full overflow-x-auto">
        <table className="w-full table-fixed border-collapse text-left">
          <colgroup>
            <col className="w-[42%] sm:w-[44%]" />
            <col className="w-[34%] sm:w-[34%]" />
            <col className="w-[24%] sm:w-[22%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-border bg-muted/40 text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              <th className="py-2.5 pl-2.5 pr-1.5 sm:pl-4 sm:pr-2">Item &amp; Rate</th>
              <th className="py-2.5 px-1.5 sm:px-3">Building</th>
              <th className="py-2.5 pl-1.5 pr-2.5 sm:pl-2 sm:pr-4">
                Belts ({belt.itemsPerMinute}/m)
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {rows.map((row) => {
              const showExactBuildings =
                Math.abs(row.buildingsExact - row.buildingsCeil) > 1e-3;
              const showExactBelts =
                Math.abs(row.beltsExact - row.beltsCeil) > 1e-3;

              return (
                <tr
                  key={row.itemId}
                  className={cn(
                    "transition-colors hover:bg-secondary/35",
                    row.isTarget && "bg-primary/[0.06]"
                  )}
                >
                  {/* Item + items/min */}
                  <td className="py-2.5 pl-2.5 pr-1.5 sm:pl-4 sm:pr-2 align-middle">
                    <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectTarget(row.itemId)}
                        title={`Calculate production for ${row.item.name}`}
                        className="shrink-0 rounded-md transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        <GameIcon
                          src={row.item.icon}
                          alt={row.item.name}
                          size="md"
                          className="size-8 sm:size-9"
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 flex-wrap">
                          <button
                            type="button"
                            onClick={() => onSelectTarget(row.itemId)}
                            className="truncate max-w-full text-xs sm:text-sm font-medium text-foreground hover:text-primary transition-colors text-left cursor-pointer"
                          >
                            {row.item.name}
                          </button>
                          {row.isTarget && (
                            <Badge variant="accent" className="text-[10px] px-1.5 py-0">
                              Target
                            </Badge>
                          )}
                          {row.isRaw && !row.isTarget && (
                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                              Raw
                            </Badge>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs sm:text-sm font-semibold text-primary tabular-nums">
                          {formatRate(row.itemsPerMin)}
                          <span className="ml-0.5 text-[10px] sm:text-[11px] font-normal text-muted-foreground">
                            /min
                          </span>
                        </div>
                      </div>
                    </div>
                  </td>

                  {/* Building icon + count */}
                  <td className="py-2.5 px-1.5 sm:px-3 align-middle">
                    {row.building ? (
                      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
                        <GameIcon
                          src={row.building.icon}
                          alt={row.building.name}
                          size="sm"
                          className="size-6 sm:size-7"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline gap-1">
                            <span className="text-sm sm:text-base font-semibold tabular-nums">
                              {row.buildingsCeil}
                            </span>
                            {showExactBuildings && (
                              <span className="text-[10px] sm:text-[11px] text-muted-foreground tabular-nums truncate">
                                ({formatExact(row.buildingsExact)})
                              </span>
                            )}
                          </div>
                          <p className="truncate text-[11px] text-muted-foreground leading-tight">
                            {row.building.name}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>

                  {/* Belt icon + total belts (count to the right, fractional amount on second line) */}
                  <td className="py-2.5 pl-1.5 pr-2.5 sm:pl-2 sm:pr-4 align-middle">
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                      <GameIcon
                        src={belt.icon}
                        alt={belt.name}
                        size="sm"
                        className="size-6 sm:size-7"
                      />
                      <div className="min-w-0 leading-tight">
                        <div className="text-sm sm:text-base font-semibold tabular-nums">
                          {row.beltsCeil}
                        </div>
                        <p className="text-[10px] sm:text-[11px] text-muted-foreground tabular-nums truncate">
                          {showExactBelts
                            ? `(${formatExact(row.beltsExact)})`
                            : row.beltsCeil === 1
                              ? "belt"
                              : "belts"}
                        </p>
                      </div>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
