param([Parameter(Mandatory=$true)][string]$SourcePortable)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$source = [IO.Path]::GetFullPath($SourcePortable)
$vendorSource = Join-Path $source 'dependencies/frontend/vendor'
$toolsSource = Join-Path $source 'dependencies/tools'
if (!(Test-Path -LiteralPath $vendorSource) -or !(Test-Path -LiteralPath $toolsSource)) {
    throw 'SourcePortable must point to a complete portable application directory.'
}
# Import only explicit runtime dependencies, never root, models, fonts or caches.
# These local files are ignored by Git. This script does not grant redistribution rights.
$vendorFiles = @('pixi.min.js','cubism4.min.js','live2dcubismcore.min.js','spine-webgl-3.8.js','spine-webgl-4.3.mjs')
foreach ($name in $vendorFiles) {
    $file = Join-Path $vendorSource $name
    if (!(Test-Path -LiteralPath $file)) { throw "Missing dependency: $name" }
    if ((Get-Item -LiteralPath $file).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Refusing linked dependency: $name" }
}
New-Item -ItemType Directory -Path (Join-Path $projectRoot 'vendor') -Force | Out-Null
foreach ($name in $vendorFiles) { Copy-Item -LiteralPath (Join-Path $vendorSource $name) -Destination (Join-Path $projectRoot "vendor/$name") -Force }
foreach ($name in @('FFmpeg','Vips','Vgmstream')) {
    $from = Join-Path $toolsSource $name
    if (!(Test-Path -LiteralPath $from)) { throw "Missing tool directory: $name" }
    $to = Join-Path $projectRoot "Runtime/$name"
    New-Item -ItemType Directory -Path $to -Force | Out-Null
    Get-ChildItem -LiteralPath $from -Recurse -Force | ForEach-Object {
        if ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Dependency trees must not contain links.' }
    }
    Copy-Item -Path (Join-Path $from '*') -Destination $to -Recurse -Force
}
# Keep the dependency's notices alongside the imported runtime.
Copy-Item -LiteralPath (Join-Path $projectRoot 'third-party/licenses/spine-4.3-LICENSE.txt') -Destination (Join-Path $projectRoot 'vendor/spine-4.3-LICENSE.txt') -Force
Write-Output 'Local dependencies imported. WebView2 is supplied separately to build-portable.ps1. Do not commit vendor/ or Runtime/.'
