$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$tmpDir = Join-Path $root ".tmp"
$cacheDir = Join-Path $root ".node-cache"

New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null
New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null

$env:TEMP = $tmpDir
$env:TMP = $tmpDir
$env:NODE_COMPILE_CACHE = $cacheDir

Set-Location $root
node .\server.mjs 8123 --open
