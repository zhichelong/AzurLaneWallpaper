param(
    [string]$Dotnet = 'dotnet',
    [string]$Gcc = 'gcc',
    [Parameter(Mandatory=$true)][string]$WebView2,
    [string]$Output,
    [switch]$SkipBuilder
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
if (!$Output) { $Output = Join-Path $projectRoot 'dist/portable' }
$Output = [IO.Path]::GetFullPath($Output)
if (Test-Path -LiteralPath $Output) { throw 'Use a new output directory; existing output is never overwritten.' }
foreach ($name in @('pixi.min.js','cubism4.min.js','live2dcubismcore.min.js','spine-webgl-3.8.js','spine-webgl-4.3.mjs')) {
    if (!(Test-Path -LiteralPath (Join-Path $projectRoot "vendor/$name"))) { throw "Missing vendor/$name. Read BUILDING.md before building a runnable package." }
}
foreach ($name in @('FFmpeg/bin/ffmpeg.exe','FFmpeg/bin/ffprobe.exe','Vips/bin/vips.exe','Vgmstream/vgmstream-cli.exe')) {
    if (!(Test-Path -LiteralPath (Join-Path $projectRoot "Runtime/$name"))) { throw "Missing Runtime/$name. Read BUILDING.md." }
}
if (!(Test-Path -LiteralPath (Join-Path $WebView2 'msedgewebview2.exe'))) { throw 'WebView2 must point to an extracted x64 Fixed Version Runtime.' }
$information = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'HardCodedInformation.json') -Raw | ConvertFrom-Json
if ($information.version -notmatch '^\d+\.\d+\.\d+$') { throw 'The product version must use major.minor.patch.' }
$hostOutput = Join-Path $projectRoot ('.build/host-' + [Guid]::NewGuid().ToString('N'))
& $Dotnet publish (Join-Path $projectRoot 'src/Host/AzurLaneWallpaper.csproj') -c Release -r win-x64 --self-contained true -p:DebugType=None "-p:Version=$($information.version)" "-p:AssemblyVersion=$($information.version).0" "-p:FileVersion=$($information.version).0" -o $hostOutput
if ($LASTEXITCODE) { throw 'Host build failed.' }
$dependencies = Join-Path $Output 'dependencies'
$app = Join-Path $dependencies 'app'
New-Item -ItemType Directory -Path $app -Force | Out-Null
foreach ($entry in Get-ChildItem -LiteralPath $hostOutput -Force) {
    if ($entry.Name -in @('Frontend','Runtime')) { continue }
    Copy-Item -LiteralPath $entry.FullName -Destination $app -Recurse -Force
}
$frontend = Join-Path $dependencies 'frontend'
New-Item -ItemType Directory -Path $frontend | Out-Null
& robocopy (Join-Path $hostOutput 'Frontend') $frontend /E /XD Wallpapers /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -gt 7) { throw 'Frontend copy failed.' }
Copy-Item -LiteralPath (Join-Path $hostOutput 'Runtime') -Destination (Join-Path $dependencies 'tools') -Recurse
Copy-Item -LiteralPath $WebView2 -Destination (Join-Path $dependencies 'WebView2') -Recurse
Copy-Item -LiteralPath (Join-Path $projectRoot 'third-party/licenses') -Destination (Join-Path $dependencies 'licenses') -Recurse
$icon = (Join-Path $projectRoot 'src/Host/Assets/app.ico').Replace('\','/')
$number = $information.version.Replace('.',',')+',0'
$product = $information.productName.Replace('\','\\').Replace('"','\"')
$author = $information.author.Replace('\','\\').Replace('"','\"')
$resource = Join-Path $projectRoot '.build/launcher.rc'
@"
1 ICON "$icon"
1 VERSIONINFO
FILEVERSION $number
PRODUCTVERSION $number
FILEOS 0x40004L
FILETYPE 1
BEGIN
 BLOCK "StringFileInfo"
 BEGIN
  BLOCK "040904b0"
  BEGIN
   VALUE "CompanyName", "$author\0"
   VALUE "FileDescription", "$product\0"
   VALUE "FileVersion", "$($information.version)\0"
   VALUE "ProductName", "$product\0"
   VALUE "ProductVersion", "$($information.version)\0"
  END
 END
 BLOCK "VarFileInfo"
 BEGIN
  VALUE "Translation", 0x409, 1200
 END
END
"@ | Set-Content -LiteralPath $resource -Encoding utf8
$windres = Join-Path (Split-Path $Gcc -Parent) 'windres.exe'
if (!(Test-Path -LiteralPath $windres)) { $windres = 'windres' }
$object = Join-Path $projectRoot '.build/launcher-icon.o'
& $windres --codepage=65001 $resource -O coff -o $object
if ($LASTEXITCODE) { throw 'Launcher resource build failed.' }
& $Gcc -municode -mwindows -O2 -static-libgcc (Join-Path $PSScriptRoot 'Launcher/launcher.c') $object -o (Join-Path $Output 'AzurLaneWallpaper.exe')
if ($LASTEXITCODE) { throw 'Launcher build failed.' }
foreach ($name in @('使用说明.txt','更新说明.txt','更新日志.txt')) { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $Output }
Copy-Item -LiteralPath (Join-Path $projectRoot 'THIRD-PARTY-NOTICES.md') -Destination (Join-Path $Output 'THIRD-PARTY-NOTICES.txt')
if (!$SkipBuilder) {
    $builderOutput = Join-Path $projectRoot '.build/builder'
    & $Dotnet publish (Join-Path $PSScriptRoot 'ReleaseBuilder/ReleaseBuilder.csproj') -c Release -r win-x64 --self-contained true -p:DebugType=None -o $builderOutput
    if ($LASTEXITCODE) { throw 'ReleaseBuilder build failed.' }
    Copy-Item -LiteralPath (Join-Path $builderOutput 'ReleaseBuilder.exe') -Destination $PSScriptRoot -Force
}
Write-Output "Portable directory: $Output"
