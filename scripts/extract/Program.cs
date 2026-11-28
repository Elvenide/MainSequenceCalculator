using System.Text.RegularExpressions;
using CUE4Parse.Encryption.Aes;
using CUE4Parse.FileProvider;
using CUE4Parse.MappingsProvider.Usmap;
using CUE4Parse.UE4.Assets.Exports;
using CUE4Parse.UE4.Assets.Exports.Texture;
using CUE4Parse.UE4.Objects.Core.i18N;
using CUE4Parse.UE4.Objects.Core.Misc;
using CUE4Parse.UE4.Objects.UObject;
using CUE4Parse.UE4.Versions;
using CUE4Parse_Conversion.Textures;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using SkiaSharp;

var gameRoot = args.Length > 0
    ? args[0]
    : @"C:\Program Files (x86)\Steam\steamapps\common\Main Sequence\Windows\MainSequence";

var repoRoot = args.Length > 1
    ? args[1]
    : Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", ".."));

var usmapPath = Path.Combine(repoRoot, "scripts", "extract", "mappings.usmap");
var paksPath = Path.Combine(gameRoot, "Content", "Paks");
var iconsOutDir = Path.Combine(repoRoot, "public", "icons");
var dataOutPath = Path.Combine(repoRoot, "src", "data", "gameData.json");

Directory.CreateDirectory(iconsOutDir);
Directory.CreateDirectory(Path.GetDirectoryName(dataOutPath)!);

Console.WriteLine($"Game root: {gameRoot}");
Console.WriteLine($"USMAP:     {usmapPath}");
Console.WriteLine($"Icons out: {iconsOutDir}");
Console.WriteLine($"Data out:  {dataOutPath}");

var provider = new DefaultFileProvider(paksPath, SearchOption.TopDirectoryOnly, new VersionContainer(EGame.GAME_UE5_7), StringComparer.OrdinalIgnoreCase);
provider.MappingsContainer = new FileUsmapTypeMappingsProvider(usmapPath);
provider.Initialize();
provider.SubmitKey(new FGuid(), new FAesKey("0x0000000000000000000000000000000000000000000000000000000000000000"));
provider.Mount();

var iconPathsToExport = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase); // iconId -> uassetPath

string? RegisterIcon(JToken? iconToken)
{
    var objPath = (iconToken as JObject)?["ObjectPath"]?.ToString();
    if (string.IsNullOrEmpty(objPath)) return null;
    // "/Game/Materials/Icons/Items/T_AdvancedCircuit.0" -> "MainSequence/Content/Materials/Icons/Items/T_AdvancedCircuit"
    var clean = Regex.Replace(objPath, @"\.\d+$", "");
    if (!clean.StartsWith("/Game/", StringComparison.OrdinalIgnoreCase)) return null;
    var assetPath = "MainSequence/Content/" + clean.Substring("/Game/".Length);
    var fileName = Path.GetFileName(clean);
    var safeId = Regex.Replace(fileName, @"[^A-Za-z0-9_\-]", "_");
    iconPathsToExport[safeId] = assetPath;
    return $"icons/{safeId}.png";
}

double SafeDouble(JToken? tok, double def = 0)
{
    if (tok == null || tok.Type == JTokenType.Null) return def;
    if (tok.Type == JTokenType.Float || tok.Type == JTokenType.Integer) return tok.Value<double>();
    if (tok is JObject obj && obj["Value"] != null) return SafeDouble(obj["Value"], def);
    return double.TryParse(tok.ToString(), out var v) ? v : def;
}

int SafeInt(JToken? tok, int def = 0) => (int)Math.Round(SafeDouble(tok, def));

string GetLocText(JToken? tok, string fallback = "")
{
    if (tok is not JObject obj) return fallback;
    return obj["LocalizedString"]?.ToString()
        ?? obj["SourceString"]?.ToString()
        ?? obj["CultureInvariantString"]?.ToString()
        ?? fallback;
}

string? GetObjId(JToken? tok)
{
    var objName = (tok as JObject)?["ObjectName"]?.ToString();
    if (string.IsNullOrEmpty(objName)) return null;
    // "Item'ITEM_BasicMotor'" -> "ITEM_BasicMotor"
    var m = Regex.Match(objName, @"'([^']+)'");
    return m.Success ? m.Groups[1].Value : objName;
}

JObject? LoadFirstExport(string assetPath)
{
    try
    {
        var exports = provider.LoadPackage(assetPath).GetExports();
        var first = exports.FirstOrDefault();
        if (first == null) return null;
        return JObject.Parse(JsonConvert.SerializeObject(first));
    }
    catch (Exception ex)
    {
        Console.WriteLine($"[WARN] Failed to load {assetPath}: {ex.Message}");
        return null;
    }
}

JObject? LoadCdoExport(string assetPath)
{
    try
    {
        var exports = provider.LoadPackage(assetPath).GetExports();
        var cdo = exports.FirstOrDefault(e => e.Name.StartsWith("Default__"));
        if (cdo == null) return null;
        return JObject.Parse(JsonConvert.SerializeObject(cdo));
    }
    catch
    {
        return null;
    }
}

string? ResolveGamePath(string? objPath)
{
    if (string.IsNullOrEmpty(objPath)) return null;
    var clean = Regex.Replace(objPath, @"\.\d+$", "");
    if (!clean.StartsWith("/Game/", StringComparison.OrdinalIgnoreCase)) return null;
    return "MainSequence/Content/" + clean.Substring("/Game/".Length);
}

var msFiles = provider.Files.Keys
    .Where(k => k.StartsWith("MainSequence/Content/", StringComparison.OrdinalIgnoreCase) && k.EndsWith(".uasset", StringComparison.OrdinalIgnoreCase))
    .OrderBy(k => k)
    .ToList();

// 1. Load ItemRegistry to get exact categories & order
var itemCategories = new List<object>();
var itemToCategory = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
var itemOrder = new List<string>();
var itemReg = LoadFirstExport("MainSequence/Content/Data/DAT_ItemRegistry");
if (itemReg?["Properties"]?["ItemCategories"] is JArray cats)
{
    foreach (var c in cats)
    {
        var catName = GetLocText(c["DisplayName"], "Other");
        var catIds = new List<string>();
        if (c["Items"] is JArray arr)
        {
            foreach (var it in arr)
            {
                var id = GetObjId(it);
                if (string.IsNullOrEmpty(id) || id == "ITEM_AnyItemFilter") continue;
                itemToCategory[id] = catName;
                if (!itemOrder.Contains(id)) itemOrder.Add(id);
                catIds.Add(id);
            }
        }
        itemCategories.Add(new { name = catName, items = catIds });
    }
}

// 2. Load all Items
var items = new Dictionary<string, object>();
foreach (var f in msFiles.Where(k => k.StartsWith("MainSequence/Content/Data/Items/", StringComparison.OrdinalIgnoreCase)))
{
    var exp = LoadFirstExport(f);
    if (exp == null) continue;
    var id = exp["Name"]?.ToString();
    if (string.IsNullOrEmpty(id) || id == "ITEM_AnyItemFilter") continue;
    var props = exp["Properties"];
    var name = GetLocText(props?["DisplayName"], id);
    var desc = GetLocText(props?["Description"], "");
    var icon = RegisterIcon(props?["Icon"]);
    var maxStack = props?["MaxStackSize"]?.Value<int>() ?? 50;
    var isFuel = props?["bIsFuel"]?.Value<bool>() ?? false;
    var fuelValue = props?["FuelValue"]?.Value<int>() ?? 0;
    var isResearchItem = props?["bResearchItem"]?.Value<bool>() ?? false;
    var researchType = GetObjId(props?["ResearchType"]);
    var researchValue = props?["ResearchValue"]?.Value<int>() ?? 0;
    var primaryRecipe = GetObjId(props?["Recipe"]);
    var category = itemToCategory.TryGetValue(id, out var cat) ? cat : (f.Contains("/MachineItems/") ? "Machines" : "Other");
    var tags = (props?["Tags"] as JArray)?.Select(t => t.ToString()).ToList() ?? new List<string>();

    items[id] = new
    {
        id,
        name,
        description = desc,
        category,
        icon,
        maxStackSize = maxStack,
        isFuel,
        fuelValue,
        isResearchItem,
        researchType,
        researchValue,
        primaryRecipe,
        tags,
        order = itemOrder.IndexOf(id) >= 0 ? itemOrder.IndexOf(id) : 9999
    };
}

// 3. Load all Crafters
var crafters = new Dictionary<string, object>();
foreach (var f in msFiles.Where(k => k.StartsWith("MainSequence/Content/Data/Crafters/", StringComparison.OrdinalIgnoreCase)))
{
    var exp = LoadFirstExport(f);
    if (exp == null) continue;
    var id = exp["Name"]?.ToString()!;
    var props = exp["Properties"];
    crafters[id] = new
    {
        id,
        name = GetLocText(props?["DisplayName"], id),
        icon = RegisterIcon(props?["Icon"])
    };
}

// 4. Load all Buildables + their CDOs (for power, input/output slots, belt speed, crafterType, drone docks)
var buildables = new Dictionary<string, object>();
var belts = new List<object>();
var crafterToBuildable = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

foreach (var f in msFiles.Where(k => k.StartsWith("MainSequence/Content/Data/Buildables/", StringComparison.OrdinalIgnoreCase) && !k.Contains("/Groups/")))
{
    var exp = LoadFirstExport(f);
    if (exp == null) continue;
    var id = exp["Name"]?.ToString()!;
    var props = exp["Properties"];
    var name = GetLocText(props?["DisplayName"], id);
    var desc = GetLocText(props?["Description"], "");
    var icon = RegisterIcon(props?["Icon"]);

    double powerMw = 0;
    double powerOutputMw = 0;
    double beltSpeed = 0;
    double extractRate = 0;
    if (props?["ItemDetails"] is JArray details)
    {
        foreach (var d in details)
        {
            var widget = (d["Widget"] as JObject)?["ObjectName"]?.ToString() ?? "";
            var detailType = GetLocText(d["DetailTypeText"]);
            var fv = SafeDouble(d["FloatValue"]);
            var sv = GetLocText(d["StatValue"]);
            var parsedVal = fv > 0 ? fv : (double.TryParse(sv, out var pv) ? pv : 0);
            if (widget.Contains("PowerProducer") || widget.Contains("PowerGenerator") || detailType.Contains("Produces") || detailType.Contains("Generates"))
            {
                if (parsedVal > 0) powerOutputMw = parsedVal;
            }
            else if (widget.Contains("PowerConsumer") || detailType.Contains("Power"))
            {
                if (parsedVal > 0) powerMw = parsedVal;
            }
            if (widget.Contains("ItemSpeed") || detailType.Contains("Speed"))
            {
                if (parsedVal > 0) beltSpeed = parsedVal;
            }
            if (detailType.Contains("Extracts"))
            {
                if (parsedVal > 0) extractRate = parsedVal;
            }
        }
    }

    var itemCost = new List<object>();
    if (props?["ItemCost"] is JArray costArr)
    {
        foreach (var c in costArr)
        {
            var cid = GetObjId(c["Item"]);
            var amt = c["Amount"]?.Value<int>() ?? 0;
            if (!string.IsNullOrEmpty(cid) && amt > 0)
                itemCost.Add(new { itemId = cid, amount = amt });
        }
    }

    // Load CDO for exact runtime properties
    int inputSlots = 0, outputSlots = 0, maxProgress = 0, droneDocks = 0;
    string? crafterId = null;
    double cdoPowerRate = 0;
    var classPath = ResolveGamePath((props?["Class"] as JObject)?["ObjectPath"]?.ToString());
    if (classPath != null)
    {
        var cdo = LoadCdoExport(classPath);
        var cp = cdo?["Properties"];
        if (cp != null)
        {
            inputSlots = SafeInt(cp["InputInventorySize"]);
            outputSlots = SafeInt(cp["OutputInventorySize"]);
            maxProgress = SafeInt(cp["MaxProgress"]);
            cdoPowerRate = SafeDouble(cp["PowerConsumptionRate"]);
            crafterId = GetObjId(cp["CrafterType"]) ?? GetObjId(cp["AssemblerCrafter"]);
            if (cp["DroneDocks"] is JArray docks) droneDocks = docks.Count;
        }
    }

    if (powerMw == 0 && cdoPowerRate > 0) powerMw = Math.Round(cdoPowerRate * 0.3, 2);
    if (maxProgress > 0 && beltSpeed == 0) beltSpeed = Math.Round(1800.0 / maxProgress, 2);
    if (!string.IsNullOrEmpty(crafterId) && id != "DAT_WorkbenchMachine" && id != "DAT_TradeConsole")
    {
        // Prefer exact suffix match (e.g. CRAFT_Assembler -> DAT_Assembler) and don't overwrite a better match
        var crafterSuffix = crafterId.Replace("CRAFT_", "");
        var isExactMatch = id.Equals($"DAT_{crafterSuffix}", StringComparison.OrdinalIgnoreCase);
        if (isExactMatch || !crafterToBuildable.ContainsKey(crafterId))
            crafterToBuildable[crafterId] = id;
    }

    if (id.Contains("SolarPanel", StringComparison.OrdinalIgnoreCase) || id.Contains("Reactor", StringComparison.OrdinalIgnoreCase))
    {
        Console.WriteLine($"[POWER] {id} ({name}): powerMw={powerMw}, powerOutputMw={powerOutputMw}");
    }

    var bObj = new
    {
        id,
        name,
        description = desc,
        icon,
        powerMw,
        powerOutputMw,
        beltSpeed,
        extractRate,
        inputSlots,
        outputSlots,
        maxProgress,
        droneDocks,
        crafterId,
        itemCost
    };
    buildables[id] = bObj;

    if (id.StartsWith("DAT_ConveyorBelt", StringComparison.OrdinalIgnoreCase) && beltSpeed > 0)
    {
        belts.Add(new
        {
            id,
            name,
            icon,
            itemsPerMinute = beltSpeed,
            maxProgress,
            tier = id == "DAT_ConveyorBelt" ? 1 : id == "DAT_ConveyorBelt2" ? 2 : id == "DAT_ConveyorBelt3" ? 3 : 4
        });
    }
}

// 4b. Check SolarPanel & Reactor BuildingBlocks for exact PowerGenRate
foreach (var f in msFiles.Where(k =>
    (k.Contains("SolarPanel", StringComparison.OrdinalIgnoreCase) || k.Contains("ReactorBlock", StringComparison.OrdinalIgnoreCase)) &&
    k.Contains("/Blueprints/", StringComparison.OrdinalIgnoreCase)))
{
    var cdo = LoadCdoExport(f);
    if (cdo != null)
        Console.WriteLine($"[BLOCK] {f}: {cdo["Properties"]?.ToString(Formatting.None)}");
}

// Ensure DeepSpaceObservatory crafter maps to DAT_DeepSpaceObservatory
if (!crafterToBuildable.ContainsKey("CRAFT_DeepSpaceObservatory") && buildables.ContainsKey("DAT_DeepSpaceObservatory"))
    crafterToBuildable["CRAFT_DeepSpaceObservatory"] = "DAT_DeepSpaceObservatory";

// 5. Load RecipeRegistry to get recipe categories & order
var recipeToCategory = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
var recipeOrder = new List<string>();
var recReg = LoadFirstExport("MainSequence/Content/Data/DAT_RecipeRegistry");
if (recReg?["Properties"]?["RecipeCategories"] is JArray rcats)
{
    foreach (var c in rcats)
    {
        var catName = GetLocText(c["DisplayName"], "Other");
        if (c["Recipe"] is JArray arr)
        {
            foreach (var r in arr)
            {
                var id = GetObjId(r);
                if (string.IsNullOrEmpty(id)) continue;
                recipeToCategory[id] = catName;
                if (!recipeOrder.Contains(id)) recipeOrder.Add(id);
            }
        }
    }
}

// 6. Load all Recipes
var recipes = new Dictionary<string, object>();
foreach (var f in msFiles.Where(k => k.StartsWith("MainSequence/Content/Data/Recipes/", StringComparison.OrdinalIgnoreCase)))
{
    var exp = LoadFirstExport(f);
    if (exp == null) continue;
    var id = exp["Name"]?.ToString()!;
    var props = exp["Properties"];

    var outItem = GetObjId(props?["Output"]?["Item"]);
    var outAmt = props?["Output"]?["Amount"]?.Value<int>() ?? 0;

    // Some machine recipes don't set Output.Item; check if an Item points to this recipe
    var extraOutputs = new List<object>();
    if (props?["ExtraOutputs"] is JArray eoArr)
    {
        foreach (var eo in eoArr)
        {
            var eId = GetObjId(eo["Item"]);
            var eAmt = eo["Amount"]?.Value<int>() ?? 0;
            if (!string.IsNullOrEmpty(eId) && eAmt > 0)
                extraOutputs.Add(new { itemId = eId, amount = eAmt });
        }
    }

    var inputs = new List<object>();
    if (props?["Inputs"] is JArray inArr)
    {
        foreach (var inp in inArr)
        {
            var iId = GetObjId(inp["Item"]);
            var iAmt = inp["Amount"]?.Value<int>() ?? 0;
            if (!string.IsNullOrEmpty(iId) && iAmt > 0)
                inputs.Add(new { itemId = iId, amount = iAmt });
        }
    }

    var craftingTime = props?["CraftingTime"]?.Value<double>() ?? 0;
    var crafterId = GetObjId(props?["Crafter"]);
    var overrideIcon = RegisterIcon(props?["OverrideIcon"]);
    var category = recipeToCategory.TryGetValue(id, out var rcat) ? rcat : (f.Contains("/Machines/") ? "Machines" : "Other");

    recipes[id] = new
    {
        id,
        category,
        output = string.IsNullOrEmpty(outItem) ? null : new { itemId = outItem, amount = outAmt },
        extraOutputs,
        inputs,
        craftingTime,
        crafterId,
        buildableId = crafterId != null && crafterToBuildable.TryGetValue(crafterId, out var bid) ? bid : null,
        overrideIcon,
        order = recipeOrder.IndexOf(id) >= 0 ? recipeOrder.IndexOf(id) : 9999
    };
}

// 7. Load ResearchTypes
var researchTypes = new Dictionary<string, object>();
foreach (var f in msFiles.Where(k => k.StartsWith("MainSequence/Content/Data/ResearchTypes/", StringComparison.OrdinalIgnoreCase)))
{
    var exp = LoadFirstExport(f);
    if (exp == null) continue;
    var id = exp["Name"]?.ToString()!;
    var props = exp["Properties"];
    researchTypes[id] = new
    {
        id,
        name = GetLocText(props?["DisplayName"], id),
        icon = RegisterIcon(props?["Icon"]),
        color = props?["Colour"] ?? props?["Color"]
    };
}

// 8. Load all ResearchTechnologies
var researches = new Dictionary<string, object>();
foreach (var f in msFiles.Where(k => k.StartsWith("MainSequence/Content/Data/Research/", StringComparison.OrdinalIgnoreCase)))
{
    var exp = LoadFirstExport(f);
    if (exp == null) continue;
    var id = exp["Name"]?.ToString()!;
    var props = exp["Properties"];
    var name = GetLocText(props?["DisplayName"], id);
    var desc = GetLocText(props?["Description"], "");
    var icon = RegisterIcon(props?["Icon"]);
    var startUnlocked = props?["bStartUnlocked"]?.Value<bool>() ?? false;
    var tier = props?["Tier"]?.Value<int>() ?? 0;
    var primaryPrereq = GetObjId(props?["PrimaryPrerequisite"]);
    var prereqs = new List<string>();
    if (!string.IsNullOrEmpty(primaryPrereq)) prereqs.Add(primaryPrereq);
    if (props?["Prerequisites"] is JArray pArr)
    {
        foreach (var p in pArr)
        {
            var pid = GetObjId(p);
            if (!string.IsNullOrEmpty(pid) && !prereqs.Contains(pid))
                prereqs.Add(pid);
        }
    }

    var costs = new List<object>();
    if (props?["RequiredResearch"] is JArray rrArr)
    {
        foreach (var rr in rrArr)
        {
            var rtId = GetObjId(rr["ResearchType"]);
            var amt = rr["Amount"]?.Value<int>() ?? 0;
            if (!string.IsNullOrEmpty(rtId) && amt > 0)
                costs.Add(new { researchTypeId = rtId, amount = amt });
        }
    }

    var unlockedRecipes = new List<string>();
    var unlockedBuildables = new List<string>();
    var unlockedItems = new List<string>();
    if (props?["Unlocks"] is JArray uArr)
    {
        foreach (var u in uArr)
        {
            var rid = GetObjId(u["Recipe"]);
            var bid = GetObjId(u["Buildable"]);
            var iid = GetObjId(u["Item"]);
            if (!string.IsNullOrEmpty(rid)) unlockedRecipes.Add(rid);
            if (!string.IsNullOrEmpty(bid)) unlockedBuildables.Add(bid);
            if (!string.IsNullOrEmpty(iid)) unlockedItems.Add(iid);
        }
    }

    researches[id] = new
    {
        id,
        name,
        description = desc,
        icon,
        startUnlocked,
        tier,
        primaryPrerequisite = primaryPrereq,
        prerequisites = prereqs,
        costs,
        unlockedRecipes,
        unlockedBuildables,
        unlockedItems
    };
}

// 9. Also grab MiningDroneBay CDOs (BPO_MiningDroneBay, BPO_MiningDroneBay_2, BPO_MiningDrone)
var droneBay1Cdo = LoadCdoExport("MainSequence/Content/Blueprints/Machines/BPO_MiningDroneBay")?["Properties"];
var droneBay2Cdo = LoadCdoExport("MainSequence/Content/Blueprints/Machines/BPO_MiningDroneBay_2")?["Properties"];
var miningDroneCdo = LoadCdoExport("MainSequence/Content/Blueprints/Ships/BPO_MiningDrone")?["Properties"];

var miningConfig = new
{
    droneBayMk1Docks = (droneBay1Cdo?["DroneDocks"] as JArray)?.Count ?? 2,
    droneBayMk2Docks = (droneBay2Cdo?["DroneDocks"] as JArray)?.Count ?? 4,
    droneInventorySize = miningDroneCdo?["InventorySize"]?.Value<int>() ?? 50,
    droneMiningTime = miningDroneCdo?["MiningTime"]?.Value<double>() ?? 4,
    droneUnloadingRate = miningDroneCdo?["DroneUnloadingRate"]?.Value<double>() ?? 15,
    gasExtractorRatePerMin = 60.0,
    asteroidMinerRatePerMin = 60.0
};

// Helper: IEC 61966-2-1 linear [0..1] -> sRGB byte [0..255]
byte LinearToSrgbByte(float c)
{
    c = Math.Clamp(c, 0f, 1f);
    float s = c <= 0.0031308f
        ? 12.92f * c
        : 1.055f * MathF.Pow(c, 1f / 2.4f) - 0.055f;
    return (byte)Math.Clamp((int)MathF.Round(s * 255f), 0, 255);
}

// 10. Export all referenced Texture2D icons as PNGs (converting linear HDR/non-sRGB textures to sRGB)
int exportedIcons = 0, failedIcons = 0, gammaConverted = 0;
foreach (var (iconId, assetPath) in iconPathsToExport)
{
    var outFile = Path.Combine(iconsOutDir, $"{iconId}.png");
    try
    {
        var tex = provider.LoadPackageObject<UTexture2D>(assetPath);
        var ctex = tex.Decode();
        if (ctex == null)
        {
            Console.WriteLine($"[WARN] Null bitmap for {assetPath}");
            failedIcons++;
            continue;
        }
        using var bitmap = ctex.ToSkBitmap();
        if (!tex.SRGB)
        {
            // UE5 stores IconRender textures as linear PF_FloatRGBA (SRGB=false); convert RGB to sRGB for browser display
            for (int y = 0; y < bitmap.Height; y++)
            {
                for (int x = 0; x < bitmap.Width; x++)
                {
                    var px = bitmap.GetPixel(x, y);
                    if (px.Alpha == 0) continue;
                    var r = LinearToSrgbByte(px.Red / 255f);
                    var g = LinearToSrgbByte(px.Green / 255f);
                    var b = LinearToSrgbByte(px.Blue / 255f);
                    bitmap.SetPixel(x, y, new SKColor(r, g, b, px.Alpha));
                }
            }
            gammaConverted++;
        }
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(SKEncodedImageFormat.Png, 95);
        using var fs = File.Open(outFile, FileMode.Create, FileAccess.Write);
        data.SaveTo(fs);
        exportedIcons++;
    }
    catch (Exception ex)
    {
        Console.WriteLine($"[WARN] Icon decode failed for {assetPath}: {ex.Message}");
        failedIcons++;
    }
}
Console.WriteLine($"Gamma-converted (linear -> sRGB): {gammaConverted}/{exportedIcons}");

// 11. Write gameData.json
var output = new
{
    extractedAt = DateTime.UtcNow.ToString("O"),
    gameVersion = "Main Sequence",
    itemCategories,
    items,
    crafters,
    crafterToBuildable,
    buildables,
    belts = belts.OrderBy(b => ((dynamic)b).tier).ToList(),
    recipes,
    researchTypes,
    researches,
    miningConfig
};

File.WriteAllText(dataOutPath, JsonConvert.SerializeObject(output, Formatting.Indented));
Console.WriteLine($"\n=== EXTRACTION COMPLETE ===");
Console.WriteLine($"Items:         {items.Count}");
Console.WriteLine($"Recipes:       {recipes.Count}");
Console.WriteLine($"Crafters:      {crafters.Count}");
Console.WriteLine($"Buildables:    {buildables.Count}");
Console.WriteLine($"Belts:         {belts.Count}");
Console.WriteLine($"Researches:    {researches.Count}");
Console.WriteLine($"ResearchTypes: {researchTypes.Count}");
Console.WriteLine($"Icons:         {exportedIcons} exported, {failedIcons} failed");
Console.WriteLine($"MiningConfig:  {JsonConvert.SerializeObject(miningConfig)}");
