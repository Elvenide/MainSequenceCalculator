import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Maximize2, Minus, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GameIcon } from "@/components/GameIcon";
import { gameData } from "@/data";
import { cn } from "@/lib/utils";
import type { ResearchNodeLayout } from "@/types/game";

interface ResearchTreeProps {
  nodes: ResearchNodeLayout[];
  completedIds: Set<string>;
  onToggleComplete: (id: string) => void;
  onResetCompleted: () => void;
}

const NODE_W = 204;
const NODE_H = 82;
const COL_GAP = 64;
const ROW_GAP = 18;
const PAD = 24;

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 2.0;

function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

export function ResearchTree({
  nodes,
  completedIds,
  onToggleComplete,
  onResetCompleted,
}: ResearchTreeProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  zoomRef.current = zoom;
  panRef.current = pan;

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    startPan: { x: number; y: number };
    startMid: { x: number; y: number };
  } | null>(null);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  // Non-passive wheel listener so hover-scrolling zooms the tree without scrolling the page
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    function handleWheel(e: WheelEvent) {
      e.preventDefault();
      const rect = el!.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;

      const prevZoom = zoomRef.current;
      const factor = Math.exp(-e.deltaY * 0.0015);
      const nextZoom = clampZoom(prevZoom * factor);
      if (Math.abs(nextZoom - prevZoom) < 1e-4) return;

      const prevPan = panRef.current;
      const ratio = nextZoom / prevZoom;
      const nextPan = {
        x: cursorX - (cursorX - prevPan.x) * ratio,
        y: cursorY - (cursorY - prevPan.y) * ratio,
      };
      setZoom(nextZoom);
      setPan(nextPan);
    }

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, [nodes.length]);

  // Compute node positions grouped by topological depth
  const layout = useMemo(() => {
    const byDepth = new Map<number, ResearchNodeLayout[]>();
    for (const n of nodes) {
      const list = byDepth.get(n.depth) ?? [];
      list.push(n);
      byDepth.set(n.depth, list);
    }

    const depths = [...byDepth.keys()].sort((a, b) => a - b);
    const maxColCount = Math.max(1, ...depths.map((d) => byDepth.get(d)!.length));
    const totalHeight =
      PAD * 2 + maxColCount * NODE_H + Math.max(0, maxColCount - 1) * ROW_GAP;
    const totalWidth =
      PAD * 2 + depths.length * NODE_W + Math.max(0, depths.length - 1) * COL_GAP;

    const positions = new Map<
      string,
      { x: number; y: number; node: ResearchNodeLayout }
    >();

    depths.forEach((d, colIdx) => {
      const colNodes = byDepth.get(d)!;
      const colHeight =
        colNodes.length * NODE_H + Math.max(0, colNodes.length - 1) * ROW_GAP;
      const startY = (totalHeight - colHeight) / 2;
      const x = PAD + colIdx * (NODE_W + COL_GAP);

      colNodes.forEach((node, rowIdx) => {
        const y = startY + rowIdx * (NODE_H + ROW_GAP);
        positions.set(node.research.id, { x, y, node });
      });
    });

    const edges: {
      id: string;
      fromId: string;
      toId: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }[] = [];

    for (const n of nodes) {
      const toPos = positions.get(n.research.id);
      if (!toPos) continue;
      for (const pid of n.research.prerequisites) {
        const fromPos = positions.get(pid);
        if (!fromPos) continue;
        edges.push({
          id: `${pid}->${n.research.id}`,
          fromId: pid,
          toId: n.research.id,
          x1: fromPos.x + NODE_W,
          y1: fromPos.y + NODE_H / 2,
          x2: toPos.x,
          y2: toPos.y + NODE_H / 2,
        });
      }
    }

    return { positions, edges, totalWidth, totalHeight };
  }, [nodes]);

  const completedCount = useMemo(
    () =>
      nodes.filter(
        (n) => n.research.startUnlocked || completedIds.has(n.research.id)
      ).length,
    [nodes, completedIds]
  );

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);

    if (pointersRef.current.size === 2) {
      // Begin two-finger pinch zoom
      const [p1, p2] = [...pointersRef.current.values()];
      const rect = e.currentTarget.getBoundingClientRect();
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const mid = {
        x: (p1.x + p2.x) / 2 - rect.left,
        y: (p1.y + p2.y) / 2 - rect.top,
      };
      pinchRef.current = {
        startDist: Math.max(1, dist),
        startZoom: zoomRef.current,
        startPan: panRef.current,
        startMid: mid,
      };
      dragRef.current.active = false;
      dragRef.current.moved = true;
    } else if (pointersRef.current.size === 1) {
      pinchRef.current = null;
      dragRef.current = {
        active: true,
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        origX: panRef.current.x,
        origY: panRef.current.y,
      };
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [p1, p2] = [...pointersRef.current.values()];
      const rect = e.currentTarget.getBoundingClientRect();
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const mid = {
        x: (p1.x + p2.x) / 2 - rect.left,
        y: (p1.y + p2.y) / 2 - rect.top,
      };
      const { startDist, startZoom, startPan, startMid } = pinchRef.current;
      const nextZoom = clampZoom(startZoom * (dist / startDist));
      const ratio = nextZoom / startZoom;
      const nextPan = {
        x: mid.x - (startMid.x - startPan.x) * ratio,
        y: mid.y - (startMid.y - startPan.y) * ratio,
      };
      setZoom(nextZoom);
      setPan(nextPan);
      return;
    }

    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragRef.current.moved = true;
    }
    setPan({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy });
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    pointersRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    if (pointersRef.current.size === 1) {
      const [remaining] = [...pointersRef.current.values()];
      dragRef.current = {
        active: true,
        moved: true,
        startX: remaining.x,
        startY: remaining.y,
        origX: panRef.current.x,
        origY: panRef.current.y,
      };
    } else {
      dragRef.current.active = false;
    }
  }

  function resetView() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  if (nodes.length === 0) {
    return (
      <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-semibold">
          Required Research Tree
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          No additional research required for this production chain.
        </p>
      </section>
    );
  }

  const canvasHeight = Math.min(460, Math.max(240, layout.totalHeight + 16));

  return (
    <section className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3.5 py-2.5 sm:px-4">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-sm font-semibold tracking-tight truncate">
            Required Research Tree
          </h2>
          <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
            {completedCount}/{nodes.length}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {completedIds.size > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onResetCompleted}
              className="h-7 px-2 text-xs text-muted-foreground"
              title="Clear completed researches"
            >
              <RotateCcw className="size-3" />
              <span className="hidden sm:inline">Clear</span>
            </Button>
          )}
          <Button
            variant="outline"
            size="icon"
            className="size-7"
            onClick={() => setZoom((z) => clampZoom(+(z - 0.15).toFixed(2)))}
            aria-label="Zoom out"
          >
            <Minus className="size-3.5" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-7"
            onClick={() => setZoom((z) => clampZoom(+(z + 0.15).toFixed(2)))}
            aria-label="Zoom in"
          >
            <Plus className="size-3.5" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-7"
            onClick={resetView}
            aria-label="Reset tree view"
            title="Reset view"
          >
            <Maximize2 className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Hint */}
      <div className="flex items-center justify-between bg-muted/30 px-3.5 py-1.5 text-[11px] text-muted-foreground border-b border-border/60">
        <span>Tap to mark completed. Drag to pan, scroll or pinch to zoom.</span>
        <span className="tabular-nums hidden sm:inline">{Math.round(zoom * 100)}%</span>
      </div>

      {/* Pannable / Zoomable Canvas */}
      <div
        ref={canvasRef}
        className="relative overflow-hidden bg-background/60 select-none touch-none cursor-grab active:cursor-grabbing"
        style={{ height: canvasHeight }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {/* Subtle dot grid background */}
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              "radial-gradient(circle, var(--muted-foreground) 1px, transparent 1px)",
            backgroundSize: "20px 20px",
          }}
        />

        <div
          className="relative origin-top-left"
          style={{
            width: layout.totalWidth,
            height: layout.totalHeight,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          {/* SVG Connector Lines */}
          <svg
            className="pointer-events-none absolute inset-0"
            width={layout.totalWidth}
            height={layout.totalHeight}
          >
            {layout.edges.map((edge) => {
              const midX = (edge.x1 + edge.x2) / 2;
              const d = `M ${edge.x1} ${edge.y1} C ${midX} ${edge.y1}, ${midX} ${edge.y2}, ${edge.x2} ${edge.y2}`;
              return (
                <path
                  key={edge.id}
                  d={d}
                  fill="none"
                  stroke={"var(--muted-foreground)"}
                  strokeWidth={1.75}
                  strokeOpacity={0.9}
                />
              );
            })}
          </svg>

          {/* Research Nodes */}
          {[...layout.positions.values()].map(({ x, y, node }) => {
            const { research, directReason } = node;
            const isDone =
              research.startUnlocked || completedIds.has(research.id);
            const isDirect = directReason.length > 0;

            return (
              <button
                key={research.id}
                type="button"
                onClick={() => {
                  if (dragRef.current.moved) return;
                  if (!research.startUnlocked) onToggleComplete(research.id);
                }}
                style={{ left: x, top: y, width: NODE_W, height: NODE_H }}
                className={cn(
                  "absolute flex flex-col justify-between rounded-lg border p-2 text-left transition-all shadow-sm cursor-pointer",
                  isDone
                    ? "border-emerald-500/60 bg-emerald-500/10"
                    : isDirect
                      ? "border-primary/70 bg-card hover:border-primary"
                      : "border-muted-foreground/50 bg-card hover:border-primary/50"
                )}
              >
                <div className="flex items-start gap-2 min-w-0">
                  <GameIcon
                    src={research.icon}
                    alt={research.name}
                    size="sm"
                    className={cn(isDone && "opacity-75")}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-1">
                      <p
                        className={cn(
                          "text-xs font-semibold leading-tight line-clamp-2",
                          isDone && "line-through text-muted-foreground"
                        )}
                      >
                        {research.name}
                      </p>
                      <span
                        className={cn(
                          "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
                          isDone
                            ? "border-emerald-500 bg-emerald-500 text-white"
                            : "border-border bg-background"
                        )}
                      >
                        {isDone && <Check className="size-2.5 stroke-[3]" />}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Bottom row: science costs or unlock reason */}
                <div className="flex items-center justify-between gap-1 pt-1">
                  {research.costs.length > 0 ? (
                    <div className="flex items-center gap-1 overflow-hidden">
                      {research.costs.slice(0, 4).map((cost) => {
                        const rt = gameData.researchTypes[cost.researchTypeId];
                        return (
                          <span
                            key={cost.researchTypeId}
                            className="inline-flex items-center gap-0.5 rounded bg-secondary/80 px-1 py-0.5 text-[10px] font-medium text-muted-foreground tabular-nums"
                            title={`${rt?.name ?? cost.researchTypeId}: ${cost.amount}`}
                          >
                            <GameIcon
                              src={rt?.icon}
                              alt={rt?.name ?? ""}
                              size="xs"
                              className="size-3"
                            />
                            {cost.amount}
                          </span>
                        );
                      })}
                      {research.costs.length > 4 && (
                        <span className="text-[10px] text-muted-foreground">
                          +{research.costs.length - 4}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-[10px] text-muted-foreground">
                      {research.startUnlocked ? "Starter Tech" : "Prerequisite"}
                    </span>
                  )}

                  {isDirect && !isDone && (
                    <span
                      className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-primary"
                      title={`Unlocks: ${directReason.join(", ")}`}
                    >
                      Needed
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
