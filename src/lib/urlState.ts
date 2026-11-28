import { gameData } from "@/data";
import {
  DEFAULT_SETTINGS,
  formatRate,
  getOutputPerMinPerBuilding,
} from "@/lib/calculator";
import type { TargetInputMode } from "@/components/CalculatorControls";
import type { CalculatorSettings, MinerTypeId, PowerSourceId } from "@/types/game";

export interface SerializedTarget {
  itemId: string;
  rateInput: string;
  buildingsInput: string;
  inputMode: TargetInputMode;
}

const MINER_TO_CODE: Record<MinerTypeId, string> = {
  DAT_DroneBay: "d1",
  DAT_DroneBay_2: "d2",
  DAT_T1Miner: "m1",
};
const CODE_TO_MINER: Record<string, MinerTypeId> = {
  d1: "DAT_DroneBay",
  d2: "DAT_DroneBay_2",
  m1: "DAT_T1Miner",
};

const POWER_TO_CODE: Record<PowerSourceId, string> = {
  DAT_SolarPanel: "s1",
  DAT_SolarPanel_02: "s2",
  DAT_SolarPanel_03: "s3",
  DAT_ReactorMachine: "r",
};
const CODE_TO_POWER: Record<string, PowerSourceId> = {
  s1: "DAT_SolarPanel",
  s2: "DAT_SolarPanel_02",
  s3: "DAT_SolarPanel_03",
  r: "DAT_ReactorMachine",
};

function shortItem(id: string): string {
  return id.replace(/^ITEM_/, "");
}

function fullItem(short: string): string | null {
  if (gameData.items[short]) return short;
  const prefixed = `ITEM_${short}`;
  if (gameData.items[prefixed]) return prefixed;
  return null;
}

function shortRecipe(id: string): string {
  if (id === "MINE") return "M";
  return id.replace(/^REC_/, "");
}

function fullRecipe(short: string): string | null {
  if (short === "M" || short === "MINE") return "MINE";
  if (gameData.recipes[short]) return short;
  const prefixed = `REC_${short}`;
  if (gameData.recipes[prefixed]) return prefixed;
  return null;
}

export function encodeStateToSearch(
  targets: SerializedTarget[],
  settings: CalculatorSettings
): string {
  const pairs: [string, string][] = [];

  // Compact URL-safe targets: ItemA-10~ItemB-2b (no percent-encoding needed)
  const encodedTargets = targets
    .map((t) => {
      const sId = shortItem(t.itemId);
      if (t.inputMode === "buildings") {
        const b = parseFloat(t.buildingsInput);
        if (!Number.isFinite(b) || b <= 0) return null;
        return `${sId}-${formatRate(b)}b`;
      }
      const r = parseFloat(t.rateInput);
      if (!Number.isFinite(r) || r <= 0) return null;
      return `${sId}-${formatRate(r)}`;
    })
    .filter((x): x is string => x !== null);

  if (encodedTargets.length > 0) {
    pairs.push(["t", encodedTargets.join("~")]);
  }

  // Belt tier (omit default tier 1)
  const belt = gameData.belts.find((b) => b.id === settings.beltId);
  if (belt && belt.tier !== 1) {
    pairs.push(["b", String(belt.tier)]);
  }

  // Miner type
  if (settings.minerType !== DEFAULT_SETTINGS.minerType) {
    pairs.push(["m", MINER_TO_CODE[settings.minerType]]);
  }
  if (settings.customMinerRate !== null && settings.customMinerRate > 0) {
    pairs.push(["mr", formatRate(settings.customMinerRate)]);
  }
  if (settings.gasExtractorRate !== DEFAULT_SETTINGS.gasExtractorRate) {
    pairs.push(["gr", formatRate(settings.gasExtractorRate)]);
  }

  // Crafting speed multiplier (%)
  const csPct = Math.round(settings.craftingSpeedMultiplier * 100);
  if (csPct !== 100) {
    pairs.push(["cs", String(csPct)]);
  }

  // Power source & solar efficiency
  if (settings.powerSource !== DEFAULT_SETTINGS.powerSource) {
    pairs.push(["p", POWER_TO_CODE[settings.powerSource]]);
  }
  const sePct = Math.round(settings.solarEfficiency * 100);
  if (sePct !== 100) {
    pairs.push(["se", String(sePct)]);
  }

  // Enriched ore preference
  if (settings.preferEnrichedOre) {
    pairs.push(["eo", "1"]);
  }

  // Recipe overrides
  const roEntries = Object.entries(settings.recipeOverrides)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([iid, rid]) => `${shortItem(iid)}-${shortRecipe(rid)}`);
  if (roEntries.length > 0) {
    pairs.push(["ro", roEntries.join("~")]);
  }

  if (pairs.length === 0) return "";
  return `?${pairs.map(([k, v]) => `${k}=${v}`).join("&")}`;
}

export function decodeStateFromSearch(search: string): {
  targets: SerializedTarget[] | null;
  settings: CalculatorSettings;
} {
  const params = new URLSearchParams(search);
  const settings: CalculatorSettings = {
    ...DEFAULT_SETTINGS,
    recipeOverrides: {},
  };

  // Belt tier
  const bParam = params.get("b");
  if (bParam) {
    const tierNum = parseInt(bParam, 10);
    const belt = gameData.belts.find((b) => b.tier === tierNum);
    if (belt) settings.beltId = belt.id;
  }

  // Miner
  const mParam = params.get("m");
  if (mParam && CODE_TO_MINER[mParam]) {
    settings.minerType = CODE_TO_MINER[mParam];
  }
  const mrParam = params.get("mr");
  if (mrParam) {
    const n = parseFloat(mrParam);
    if (Number.isFinite(n) && n > 0) settings.customMinerRate = n;
  }
  const grParam = params.get("gr");
  if (grParam) {
    const n = parseFloat(grParam);
    if (Number.isFinite(n) && n > 0) settings.gasExtractorRate = n;
  }

  // Crafting speed
  const csParam = params.get("cs");
  if (csParam) {
    const pct = parseFloat(csParam);
    if (Number.isFinite(pct) && pct >= 10 && pct <= 1000) {
      settings.craftingSpeedMultiplier = pct / 100;
    }
  }

  // Power source & solar efficiency
  const pParam = params.get("p");
  if (pParam && CODE_TO_POWER[pParam]) {
    settings.powerSource = CODE_TO_POWER[pParam];
  }
  const seParam = params.get("se");
  if (seParam) {
    const pct = parseFloat(seParam);
    if (Number.isFinite(pct) && pct >= 20 && pct <= 100) {
      settings.solarEfficiency = pct / 100;
    }
  }

  // Enriched ore
  if (params.get("eo") === "1") {
    settings.preferEnrichedOre = true;
  }

  // Recipe overrides (supports both new ~/- and legacy ,/: delimiters)
  const roParam = params.get("ro");
  if (roParam) {
    for (const part of roParam.split(/[~,]/)) {
      const [rawItem, rawRec] = part.split(/[-:]/);
      if (!rawItem || !rawRec) continue;
      const iid = fullItem(rawItem);
      const rid = fullRecipe(rawRec);
      if (iid && rid) {
        settings.recipeOverrides[iid] = rid;
      }
    }
  }

  // Targets (supports both new ~/- and legacy ,/: delimiters)
  const tParam = params.get("t");
  let targets: SerializedTarget[] | null = null;
  if (tParam) {
    const parsed: SerializedTarget[] = [];
    for (const part of tParam.split(/[~,]/)) {
      const [rawItem, rawVal] = part.split(/[-:]/);
      if (!rawItem || !rawVal) continue;
      const itemId = fullItem(rawItem);
      if (!itemId) continue;

      const isBuildings = rawVal.endsWith("b");
      const numStr = isBuildings ? rawVal.slice(0, -1) : rawVal;
      const num = parseFloat(numStr);
      if (!Number.isFinite(num) || num <= 0) continue;

      const { ratePerBuilding } = getOutputPerMinPerBuilding(itemId, settings);
      if (isBuildings) {
        parsed.push({
          itemId,
          inputMode: "buildings",
          buildingsInput: formatRate(num),
          rateInput: formatRate(num * ratePerBuilding),
        });
      } else {
        parsed.push({
          itemId,
          inputMode: "rate",
          rateInput: formatRate(num),
          buildingsInput:
            ratePerBuilding > 0 ? formatRate(num / ratePerBuilding) : "1",
        });
      }
    }
    if (parsed.length > 0) {
      targets = parsed;
    }
  }

  return { targets, settings };
}
