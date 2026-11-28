export interface ItemCategory {
  name: string;
  items: string[];
}

export interface GameItem {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string | null;
  maxStackSize: number;
  isFuel: boolean;
  fuelValue: number;
  isResearchItem: boolean;
  researchType: string | null;
  researchValue: number;
  primaryRecipe: string | null;
  tags: string[];
  order: number;
}

export interface Crafter {
  id: string;
  name: string;
  icon: string | null;
}

export interface ItemAmount {
  itemId: string;
  amount: number;
}

export interface Buildable {
  id: string;
  name: string;
  description: string;
  icon: string | null;
  powerMw: number;
  powerOutputMw?: number;
  beltSpeed: number;
  extractRate: number;
  inputSlots: number;
  outputSlots: number;
  maxProgress: number;
  droneDocks: number;
  crafterId: string | null;
  itemCost: ItemAmount[];
}

export interface BeltTier {
  id: string;
  name: string;
  icon: string | null;
  itemsPerMinute: number;
  maxProgress: number;
  tier: number;
}

export interface Recipe {
  id: string;
  category: string;
  output: ItemAmount | null;
  extraOutputs: ItemAmount[];
  inputs: ItemAmount[];
  craftingTime: number; // ticks at 30 ticks/sec (1800 ticks/min)
  crafterId: string | null;
  buildableId: string | null;
  overrideIcon: string | null;
  order: number;
}

export interface ResearchType {
  id: string;
  name: string;
  icon: string | null;
  color: { R: number; G: number; B: number; A: number; Hex?: string } | null;
}

export interface ResearchCost {
  researchTypeId: string;
  amount: number;
}

export interface ResearchTechnology {
  id: string;
  name: string;
  description: string;
  icon: string | null;
  startUnlocked: boolean;
  tier: number;
  primaryPrerequisite: string | null;
  prerequisites: string[];
  costs: ResearchCost[];
  unlockedRecipes: string[];
  unlockedBuildables: string[];
  unlockedItems: string[];
}

export interface MiningConfig {
  droneBayMk1Docks: number;
  droneBayMk2Docks: number;
  droneInventorySize: number;
  droneMiningTime: number;
  droneUnloadingRate: number;
  gasExtractorRatePerMin: number;
  asteroidMinerRatePerMin: number;
}

export interface GameData {
  extractedAt: string;
  gameVersion: string;
  itemCategories: ItemCategory[];
  items: Record<string, GameItem>;
  crafters: Record<string, Crafter>;
  crafterToBuildable: Record<string, string>;
  buildables: Record<string, Buildable>;
  belts: BeltTier[];
  recipes: Record<string, Recipe>;
  researchTypes: Record<string, ResearchType>;
  researches: Record<string, ResearchTechnology>;
  miningConfig: MiningConfig;
}

export type MinerTypeId = "DAT_DroneBay" | "DAT_DroneBay_2" | "DAT_T1Miner";
export type PowerSourceId =
  | "DAT_SolarPanel"
  | "DAT_SolarPanel_02"
  | "DAT_SolarPanel_03"
  | "DAT_ReactorMachine";

export interface CalculatorSettings {
  beltId: string;
  minerType: MinerTypeId;
  /** Custom rate per mining bay/miner (items/min). If null, uses default for selected minerType. */
  customMinerRate: number | null;
  /** Gas extractor rate (items/min). Default 60. */
  gasExtractorRate: number;
  /** Global crafting speed multiplier (1.0 = 100%). */
  craftingSpeedMultiplier: number;
  /** Power generator building used to supply factory power */
  powerSource: PowerSourceId;
  /** Solar panel efficiency multiplier (0.2 to 1.0, default 1.0 = 100%) */
  solarEfficiency: number;
  /** Per-item recipe overrides: itemId -> recipeId | "MINE" */
  recipeOverrides: Record<string, string>;
  /** Prefer enriched ore refining recipes when available */
  preferEnrichedOre: boolean;
}

export interface ProductionRow {
  itemId: string;
  item: GameItem;
  itemsPerMin: number;
  depth: number;
  isTarget: boolean;
  isRaw: boolean;
  recipe: Recipe | null;
  building: Buildable | null;
  buildingsExact: number;
  buildingsCeil: number;
  beltsExact: number;
  beltsCeil: number;
  powerMwExact: number;
  powerMwCeil: number;
  hasAlternateRecipes: boolean;
}

export interface BuildingSummaryItem {
  building: Buildable;
  countExact: number;
  countCeil: number;
  powerMwExact: number;
  powerMwCeil: number;
}

export interface ByproductItem {
  item: GameItem;
  itemsPerMin: number;
}

export interface ResearchNodeLayout {
  research: ResearchTechnology;
  depth: number;
  directReason: string[]; // names of items/buildings unlocked directly by this node
}

export interface PowerGeneratorSummary {
  building: Buildable;
  mwPerBuilding: number;
  countExact: number;
  countCeil: number;
  isSolar: boolean;
}

export interface ProductionTarget {
  itemId: string;
  ratePerMin: number;
}

export interface CalculationResult {
  targets: { item: GameItem; ratePerMin: number }[];
  belt: BeltTier;
  rows: ProductionRow[];
  buildingSummary: BuildingSummaryItem[];
  powerGenerator: PowerGeneratorSummary | null;
  rawSummary: ProductionRow[];
  byproducts: ByproductItem[];
  totalPowerMwExact: number;
  totalPowerMwCeil: number;
  totalBeltsCeil: number;
  requiredResearches: ResearchNodeLayout[];
}
