# Run Quickbase bid upload using Node bundled with Cursor (no separate Node install).
$Node = "$env:LOCALAPPDATA\Programs\cursor\resources\app\resources\helpers\node.exe"
if (-not (Test-Path $Node)) {
  Write-Error "Cursor Node not found at $Node. Install Node from https://nodejs.org/ or open this project in Cursor."
  exit 1
}
$Root = Split-Path $PSScriptRoot -Parent
Set-Location $Root
& $Node (Join-Path $PSScriptRoot "upload-quickbase-bid.mjs") @args
exit $LASTEXITCODE
