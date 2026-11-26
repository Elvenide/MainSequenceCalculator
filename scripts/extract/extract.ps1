param(
    [string]$GameRoot = "C:\Program Files (x86)\Steam\steamapps\common\Main Sequence\Windows\MainSequence"
)

$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$exePath = Join-Path $GameRoot "Binaries\Win64\MainSequence-Win64-Shipping.exe"

Write-Host "1/2 Generating mappings.usmap from $exePath..."
node (Join-Path $scriptDir "generate-usmap.mjs") $exePath (Join-Path $scriptDir "mappings.usmap")

Write-Host "2/2 Extracting game data and PNG icons..."
dotnet run --project (Join-Path $scriptDir "ExtractMainSequence.csproj") -- $GameRoot
