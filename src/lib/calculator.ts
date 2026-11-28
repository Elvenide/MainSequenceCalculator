import { gameData, MINER_OPTIONS, POWER_SOURCE_OPTIONS, recipesByOutput } from "@/data";
import type {
  Buildable,
  BuildingSummaryItem,
  ByproductItem,
  CalculationResult,
  CalculatorSettings,
  PowerGeneratorSummary,
  ProductionRow,
  ProductionTarget,
  Recipe,
  ResearchNodeLayout,
} from "@/types/game";

const TICKS_PER_MINUTE = 1800; // 30 ticks/sec * 60 sec/min

const GAS_ITEMS = new Set(["ITEM_NitrogenGas"]);

export const DEFAULT_SETTINGS: CalculatorSettings = {
  beltId: gameData.belts[0]?.id ?? "DAT_ConveyorBelt",
  minerType: "DAT_DroneBay",
  customMinerRate: null,
  gasExtractorRate: gameData.miningConfig.gasExtractorRatePerMin || 60,
  craftingSpeedMultiplier: 1,
  powerSource: "DAT_SolarPanel",
  solarEfficiency: 1,
  recipeOverrides: {},
  preferEnrichedOre: false,
};

export function getDefaultMinerRate(minerType: CalculatorSettings["minerType"]): number {
  return MINER_OPTIONS.find((m) => m.id === minerType)?.defaultRate ?? 30;
}

export function isNaturallyRaw(itemId: string): boolean {
  const item = gameData.items[itemId];
  if (!item) return true;
  if (itemId === "ITEM_Protomatter") return false;
  if (itemId.includes("Enriched")) return false;
  if (item.category === "Raw Resources") return true;
  const recs = recipesByOutput[itemId];
  return !recs || recs.length === 0;
}

/** Choose the active recipe for an item (or null if mined/extracted as a raw resource) */
export function resolveRecipe(itemId: string, settings: CalculatorSettings): Recipe | null {
  const override = settings.recipeOverrides[itemId];
  if (override === "MINE") return null;
  if (override && gameData.recipes[override]) return gameData.recipes[override];

  if (isNaturallyRaw(itemId)) return null;

  const candidates = recipesByOutput[itemId] ?? [];
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  // Handle Enriched Ore preference for metal plates
  if (settings.preferEnrichedOre) {
    const enriched = candidates.find((r) => r.id.includes("Enriched"));
    if (enriched) return enriched;
  }

  // Otherwise prefer standard non-alt, non-enriched, non-strange recipe
  const standard =
    candidates.find(
      (r) =>
        !r.id.includes("Enriched") &&
        !r.id.includes("Alt") &&
        !r.id.includes("Strange") &&
        !r.id.includes("Synthesis")
    ) ?? candidates[0];

  return standard;
}

function getRawBuildingAndRate(
  itemId: string,
  settings: CalculatorSettings
): { building: Buildable | null; ratePerMin: number } {
  if (GAS_ITEMS.has(itemId)) {
    return {
      building: gameData.buildables["DAT_GasExtractor"] ?? null,
      ratePerMin: Math.max(1, settings.gasExtractorRate),
    };
  }
  const minerBuildable =
    gameData.buildables[settings.minerType] ??
    gameData.buildables["DAT_DroneBay"] ??
    null;
  const rate =
    settings.customMinerRate && settings.customMinerRate > 0
      ? settings.customMinerRate
      : getDefaultMinerRate(settings.minerType);
  return { building: minerBuildable, ratePerMin: rate };
}

/** Returns how many items/min a single producing building outputs for the given item */
export function getOutputPerMinPerBuilding(
  itemId: string,
  settings: CalculatorSettings
): { ratePerBuilding: number; building: Buildable | null } {
  const recipe = resolveRecipe(itemId, settings);
  const speedMult = Math.max(0.1, settings.craftingSpeedMultiplier);
  if (recipe && recipe.output && recipe.output.amount > 0 && recipe.craftingTime > 0) {
    const buildableId =
      recipe.buildableId ??
      (recipe.crafterId ? gameData.crafterToBuildable[recipe.crafterId] : null);
    const building = buildableId ? gameData.buildables[buildableId] ?? null : null;
    const cyclesPerMin = (TICKS_PER_MINUTE / recipe.craftingTime) * speedMult;
    return { ratePerBuilding: recipe.output.amount * cyclesPerMin, building };
  }
  const raw = getRawBuildingAndRate(itemId, settings);
  return { ratePerBuilding: raw.ratePerMin, building: raw.building };
}

export function formatExact(n: number): string {
  if (!Number.isFinite(n)) return "0";
  if (Math.abs(n - Math.round(n)) < 1e-4) return String(Math.round(n));
  if (n >= 100) return n.toFixed(1);
  return n.toFixed(2);
}

export function formatRate(n: number): string {
  if (!Number.isFinite(n)) return "0";
  if (Math.abs(n - Math.round(n)) < 1e-4) return String(Math.round(n));
  if (n >= 1000) return n.toFixed(1);
  return Number(n.toFixed(2)).toString();
}

export function calculateProduction(
  targetsInput: ProductionTarget[],
  settings: CalculatorSettings
): CalculationResult | null {
  const validTargets = targetsInput
    .map((t) => ({
      item: gameData.items[t.itemId],
      ratePerMin: t.ratePerMin,
    }))
    .filter((t) => Boolean(t.item) && t.ratePerMin > 0 && Number.isFinite(t.ratePerMin));

  if (validTargets.length === 0) return null;

  const targetIdSet = new Set(validTargets.map((t) => t.item.id));
  const belt =
    gameData.belts.find((b) => b.id === settings.beltId) ?? gameData.belts[0];

  const aggregatedRate = new Map<string, number>();
  const maxDepth = new Map<string, number>();
  const byproductsMap = new Map<string, number>();

  function traverse(itemId: string, ratePerMin: number, depth: number, stack: Set<string>) {
    aggregatedRate.set(itemId, (aggregatedRate.get(itemId) ?? 0) + ratePerMin);
    maxDepth.set(itemId, Math.max(maxDepth.get(itemId) ?? 0, depth));

    if (stack.has(itemId)) return; // Cycle guard

    const recipe = resolveRecipe(itemId, settings);
    if (!recipe || !recipe.output || recipe.output.amount <= 0) return;

    const nextStack = new Set(stack);
    nextStack.add(itemId);

    const cyclesNeededPerMin = ratePerMin / recipe.output.amount;

    // Record byproducts
    for (const extra of recipe.extraOutputs) {
      const extraRate = extra.amount * cyclesNeededPerMin;
      byproductsMap.set(extra.itemId, (byproductsMap.get(extra.itemId) ?? 0) + extraRate);
    }

    // Recurse into inputs
    for (const input of recipe.inputs) {
      const inputRate = input.amount * cyclesNeededPerMin;
      traverse(input.itemId, inputRate, depth + 1, nextStack);
    }
  }

  for (const target of validTargets) {
    traverse(target.item.id, target.ratePerMin, 0, new Set());
  }

  const speedMult = Math.max(0.1, settings.craftingSpeedMultiplier);
  const rows: ProductionRow[] = [];

  for (const [itemId, itemsPerMin] of aggregatedRate.entries()) {
    const item = gameData.items[itemId];
    if (!item) continue;

    const recipe = resolveRecipe(itemId, settings);
    const isRaw = !recipe;

    let building: Buildable | null = null;
    let buildingsExact = 0;

    if (recipe && recipe.output && recipe.output.amount > 0 && recipe.craftingTime > 0) {
      const buildableId =
        recipe.buildableId ??
        (recipe.crafterId ? gameData.crafterToBuildable[recipe.crafterId] : null);
      building = buildableId ? gameData.buildables[buildableId] ?? null : null;
      const cyclesPerMinPerMachine = (TICKS_PER_MINUTE / recipe.craftingTime) * speedMult;
      const outputPerMinPerMachine = recipe.output.amount * cyclesPerMinPerMachine;
      buildingsExact = itemsPerMin / outputPerMinPerMachine;
    } else {
      const rawInfo = getRawBuildingAndRate(itemId, settings);
      building = rawInfo.building;
      buildingsExact = rawInfo.ratePerMin > 0 ? itemsPerMin / rawInfo.ratePerMin : 0;
    }

    const buildingsCeil = buildingsExact > 0 ? Math.ceil(buildingsExact - 1e-9) : 0;
    const beltsExact = belt.itemsPerMinute > 0 ? itemsPerMin / belt.itemsPerMinute : 0;
    const beltsCeil = beltsExact > 0 ? Math.ceil(beltsExact - 1e-9) : 0;
    const powerMwPerBuilding = building?.powerMw ?? 0;

    const allRecipes = recipesByOutput[itemId] ?? [];
    const hasAlternateRecipes =
      allRecipes.length > 1 || (isNaturallyRaw(itemId) && allRecipes.length >= 1);

    rows.push({
      itemId,
      item,
      itemsPerMin,
      depth: maxDepth.get(itemId) ?? 0,
      isTarget: targetIdSet.has(itemId),
      isRaw,
      recipe,
      building,
      buildingsExact,
      buildingsCeil,
      beltsExact,
      beltsCeil,
      powerMwExact: buildingsExact * powerMwPerBuilding,
      powerMwCeil: buildingsCeil * powerMwPerBuilding,
      hasAlternateRecipes,
    });
  }

  // Sort: Target first, then intermediates by depth ascending, then raw resources at the bottom
  rows.sort((a, b) => {
    if (a.isTarget !== b.isTarget) return a.isTarget ? -1 : 1;
    if (a.isRaw !== b.isRaw) return a.isRaw ? 1 : -1;
    if (a.depth !== b.depth) return a.depth - b.depth;
    return b.itemsPerMin - a.itemsPerMin;
  });

  // Aggregate total buildings by building type
  const buildingMap = new Map<string, BuildingSummaryItem>();
  let totalPowerMwExact = 0;
  let totalPowerMwCeil = 0;
  let totalBeltsCeil = 0;

  for (const row of rows) {
    totalPowerMwExact += row.powerMwExact;
    totalPowerMwCeil += row.powerMwCeil;
    totalBeltsCeil += row.beltsCeil;

    if (row.building && row.buildingsExact > 0) {
      const existing = buildingMap.get(row.building.id);
      if (existing) {
        existing.countExact += row.buildingsExact;
        existing.countCeil += row.buildingsCeil;
        existing.powerMwExact += row.powerMwExact;
        existing.powerMwCeil += row.powerMwCeil;
      } else {
        buildingMap.set(row.building.id, {
          building: row.building,
          countExact: row.buildingsExact,
          countCeil: row.buildingsCeil,
          powerMwExact: row.powerMwExact,
          powerMwCeil: row.powerMwCeil,
        });
      }
    }
  }

  const buildingSummary = [...buildingMap.values()].sort(
    (a, b) => b.countCeil - a.countCeil || a.building.name.localeCompare(b.building.name)
  );

  const rawSummary = rows.filter((r) => r.isRaw);

  const byproducts: ByproductItem[] = [...byproductsMap.entries()]
    .map(([itemId, itemsPerMin]) => ({
      item: gameData.items[itemId],
      itemsPerMin,
    }))
    .filter((b) => Boolean(b.item) && b.itemsPerMin > 1e-6);

  // Compute required power generators (solar panels / reactor)
  let powerGenerator: PowerGeneratorSummary | null = null;
  if (totalPowerMwCeil > 0) {
    const powerOpt =
      POWER_SOURCE_OPTIONS.find((p) => p.id === settings.powerSource) ??
      POWER_SOURCE_OPTIONS[0];
    const powerBuilding = gameData.buildables[powerOpt.id];
    if (powerBuilding) {
      const eff = powerOpt.isSolar
        ? Math.min(1, Math.max(0.2, settings.solarEfficiency))
        : 1;
      const mwPerBuilding = powerOpt.baseMw * eff;
      const countExact = mwPerBuilding > 0 ? totalPowerMwCeil / mwPerBuilding : 0;
      const countCeil = countExact > 0 ? Math.ceil(countExact - 1e-9) : 0;
      powerGenerator = {
        building: powerBuilding,
        mwPerBuilding,
        countExact,
        countCeil,
        isSolar: powerOpt.isSolar,
      };
    }
  }

  // Compute required research tree
  const requiredResearches = computeRequiredResearches(
    rows,
    belt.id,
    powerGenerator?.building.id ?? null
  );

  return {
    targets: validTargets,
    belt,
    rows,
    buildingSummary,
    powerGenerator,
    rawSummary,
    byproducts,
    totalPowerMwExact,
    totalPowerMwCeil,
    totalBeltsCeil,
    requiredResearches,
  };
}

function computeRequiredResearches(
  rows: ProductionRow[],
  beltId: string,
  powerBuildableId: string | null
): ResearchNodeLayout[] {
  const neededRecipes = new Set<string>();
  const neededBuildables = new Set<string>([beltId]);
  if (powerBuildableId) neededBuildables.add(powerBuildableId);
  const neededItems = new Set<string>();

  for (const r of rows) {
    neededItems.add(r.itemId);
    if (r.recipe) neededRecipes.add(r.recipe.id);
    if (r.building) neededBuildables.add(r.building.id);
  }

  const directReasons = new Map<string, Set<string>>();

  for (const rsc of Object.values(gameData.researches)) {
    const reasons = new Set<string>();
    for (const rid of rsc.unlockedRecipes) {
      if (neededRecipes.has(rid)) {
        const rec = gameData.recipes[rid];
        const outName = rec?.output ? gameData.items[rec.output.itemId]?.name : rid;
        reasons.add(outName ?? rid);
      }
    }
    for (const bid of rsc.unlockedBuildables) {
      if (neededBuildables.has(bid)) {
        reasons.add(gameData.buildables[bid]?.name ?? bid);
      }
    }
    for (const iid of rsc.unlockedItems) {
      if (neededItems.has(iid)) {
        reasons.add(gameData.items[iid]?.name ?? iid);
      }
    }
    if (reasons.size > 0) {
      directReasons.set(rsc.id, reasons);
    }
  }

  // Walk prerequisites recursively
  const included = new Set<string>();
  function includeWithPrereqs(rscId: string, visited: Set<string>) {
    if (included.has(rscId) || visited.has(rscId)) return;
    const rsc = gameData.researches[rscId];
    if (!rsc) return;
    visited.add(rscId);
    included.add(rscId);
    for (const pid of rsc.prerequisites) {
      includeWithPrereqs(pid, visited);
    }
  }

  for (const rscId of directReasons.keys()) {
    includeWithPrereqs(rscId, new Set());
  }

  // Compute topological depth (longest path from roots within included set)
  const depthMemo = new Map<string, number>();
  function getDepth(rscId: string, visiting: Set<string>): number {
    if (depthMemo.has(rscId)) return depthMemo.get(rscId)!;
    if (visiting.has(rscId)) return 0;
    visiting.add(rscId);
    const rsc = gameData.researches[rscId];
    let d = 0;
    if (rsc) {
      for (const pid of rsc.prerequisites) {
        if (included.has(pid)) {
          d = Math.max(d, getDepth(pid, visiting) + 1);
        }
      }
    }
    visiting.delete(rscId);
    depthMemo.set(rscId, d);
    return d;
  }

  const nodes: ResearchNodeLayout[] = [...included]
    .map((id) => ({
      research: gameData.researches[id],
      depth: getDepth(id, new Set()),
      directReason: [...(directReasons.get(id) ?? [])],
    }))
    .filter((n) => Boolean(n.research))
    .sort(
      (a, b) =>
        a.depth - b.depth ||
        a.research.tier - b.research.tier ||
        a.research.name.localeCompare(b.research.name)
    );

  return nodes;
}
