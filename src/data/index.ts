import rawGameData from "./gameData.json";
import type { GameData, GameItem, Recipe } from "@/types/game";

export const gameData = rawGameData as unknown as GameData;

/** Resolve a relative icon path from public/ cleanly regardless of base URL */
export function iconUrl(icon: string | null | undefined): string | null {
  if (!icon) return null;
  return `./${icon.replace(/^\.?\//, "")}`;
}

/** Map itemId -> all recipes that produce it as primary output */
export const recipesByOutput: Record<string, Recipe[]> = {};
for (const recipe of Object.values(gameData.recipes)) {
  if (!recipe.output) continue;
  const outId = recipe.output.itemId;
  if (!recipesByOutput[outId]) recipesByOutput[outId] = [];
  recipesByOutput[outId].push(recipe);
}
for (const list of Object.values(recipesByOutput)) {
  list.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

/** Items that can be selected as calculator targets (all catalog items in categories, excluding non-craftable filter items) */
export const selectableItems: GameItem[] = Object.values(gameData.items)
  .filter((item) => item.category !== "Machines" && item.category !== "Other")
  .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

/** Items that have alternate recipes (either >1 recipe, or a raw resource with a synthesis recipe) */
export const itemsWithAlternates: { item: GameItem; recipes: Recipe[]; isRaw: boolean }[] = selectableItems
  .map((item) => ({
    item,
    recipes: recipesByOutput[item.id] ?? [],
    isRaw: item.category === "Raw Resources" && item.id !== "ITEM_Protomatter" && !item.id.includes("Enriched"),
  }))
  .filter((entry) => entry.recipes.length > 1 || (entry.isRaw && entry.recipes.length >= 1));

export const MINER_OPTIONS = [
  {
    id: "DAT_DroneBay" as const,
    name: "Mining Drone Bay Mk. 1",
    defaultRate: 30,
    subtitle: "2 drone docks (~30/min)",
  },
  {
    id: "DAT_DroneBay_2" as const,
    name: "Mining Drone Bay Mk. 2",
    defaultRate: 60,
    subtitle: "4 drone docks (~60/min)",
  },
  {
    id: "DAT_T1Miner" as const,
    name: "Miner Mk. 1 (Asteroid)",
    defaultRate: 60,
    subtitle: "Surface node (60/min)",
  },
];

export const POWER_SOURCE_OPTIONS = [
  {
    id: "DAT_SolarPanel" as const,
    name: "Solar Panels Mk. 1",
    baseMw: 12,
    isSolar: true,
  },
  {
    id: "DAT_SolarPanel_02" as const,
    name: "Solar Panels Mk. 2",
    baseMw: 48,
    isSolar: true,
  },
  {
    id: "DAT_SolarPanel_03" as const,
    name: "Solar Panels Mk. 3",
    baseMw: 288,
    isSolar: true,
  },
  {
    id: "DAT_ReactorMachine" as const,
    name: "Reactor",
    baseMw: 48,
    isSolar: false,
  },
];
