param(
    [string]$Dotnet = '',
    [string]$Gcc = 'gcc',
    [Parameter(Mandatory=$true)][string]$WebView2,
    [string]$Output,
    [switch]$SkipBuilder
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
if (!$Dotnet) {
    $localSdk=Join-Path (Split-Path $projectRoot -Parent) 'dotnet10/dotnet.exe'
    $Dotnet=if(Test-Path -LiteralPath $localSdk){$localSdk}else{'dotnet'}
}
if (!$Output) { $Output = Join-Path $projectRoot '.build/portable' }
$Output = [IO.Path]::GetFullPath($Output)
if (Test-Path -LiteralPath $Output) { throw "目标目录已存在。请使用新的构建目录，避免覆盖个人数据：$Output" }
if (!(Test-Path -LiteralPath (Join-Path $WebView2 'msedgewebview2.exe'))) { throw 'WebView2 参数必须指向包含 msedgewebview2.exe 的固定版运行库目录。' }
$information = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'HardCodedInformation.json') -Raw | ConvertFrom-Json
if ($information.version -notmatch '^\d+\.\d+\.\d+$') { throw '固定信息版本号应为 major.minor.patch。' }
$hostOutput = Join-Path $projectRoot ('.build/host-' + [Guid]::NewGuid().ToString('N'))
& $Dotnet publish (Join-Path $projectRoot 'src/Host/AzurLaneWallpaper.csproj') -c Release -r win-x64 --self-contained true -p:DebugType=None "-p:Version=$($information.version)" "-p:AssemblyVersion=$($information.version).0" "-p:FileVersion=$($information.version).0" -o $hostOutput
if ($LASTEXITCODE) { throw '.NET 主程序构建失败。' }
$dependencies = Join-Path $Output 'dependencies'
$app = Join-Path $dependencies 'app'
New-Item -ItemType Directory -Path $app -Force | Out-Null
foreach ($entry in Get-ChildItem -LiteralPath $hostOutput -Force) {
    if ($entry.Name -in @('Frontend','Runtime')) { continue }
    Copy-Item -LiteralPath $entry.FullName -Destination $app -Recurse -Force
}
Copy-Item -LiteralPath (Join-Path $hostOutput 'Runtime') -Destination (Join-Path $dependencies 'tools') -Recurse
$updaterOutput = Join-Path $projectRoot ('.build/updater-' + [Guid]::NewGuid().ToString('N'))
& $Dotnet publish (Join-Path $PSScriptRoot 'Updater/AzurLaneUpdater.csproj') -c Release -r win-x64 --self-contained true -p:DebugType=None -o $updaterOutput
if ($LASTEXITCODE) { throw '更新程序构建失败。' }
$updaterTools = Join-Path $dependencies 'tools/Updater'
New-Item -Path $updaterTools -ItemType Directory | Out-Null
Copy-Item -LiteralPath (Join-Path $updaterOutput 'AzurLaneUpdater.exe'), (Join-Path $PSScriptRoot 'tools/7zr.exe') -Destination $updaterTools
$frontend = Join-Path $dependencies 'frontend'
New-Item -ItemType Directory -Path $frontend | Out-Null
& robocopy (Join-Path $hostOutput 'Frontend') $frontend /E /XD Wallpapers /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -gt 7) { throw '前端复制失败。' }
Copy-Item -LiteralPath $WebView2 -Destination (Join-Path $dependencies 'WebView2') -Recurse
if (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'licenses')) { Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'licenses') -Destination (Join-Path $dependencies 'licenses') -Recurse }
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'HardCodedInformation.json') -Destination $app -Force
$resource = Join-Path $projectRoot '.build/launcher.rc'
$icon = (Join-Path $projectRoot 'src/Host/Assets/app.ico').Replace('\','/')
$number = $information.version.Replace('.',',')+',0'
$product = $information.productName.Replace('\','\\').Replace('"','\"')
$author = $information.author.Replace('\','\\').Replace('"','\"')
$resourceText = @"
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
"@
Set-Content -LiteralPath $resource -Value $resourceText -Encoding utf8
$windres = Join-Path (Split-Path $Gcc -Parent) 'windres.exe'
if (!(Test-Path -LiteralPath $windres)) { $windres = 'windres' }
$object = Join-Path $projectRoot '.build/launcher-icon.o'
& $windres --codepage=65001 $resource -O coff -o $object
if ($LASTEXITCODE) { throw '启动入口图标编译失败。' }
& $Gcc -municode -mwindows -O2 -static-libgcc (Join-Path $PSScriptRoot 'Launcher/launcher.c') $object -o (Join-Path $Output 'AzurLaneWallpaper.exe')
if ($LASTEXITCODE) { throw '启动入口编译失败。' }
Copy-Item -LiteralPath (Join-Path $PSScriptRoot '使用说明.txt') -Destination $Output
Copy-Item -LiteralPath (Join-Path $PSScriptRoot '更新说明.txt') -Destination $Output
Copy-Item -LiteralPath (Join-Path $PSScriptRoot '更新日志.txt') -Destination $Output
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'THIRD-PARTY-NOTICES.txt') -Destination $Output
$files = Get-ChildItem -LiteralPath $Output -Recurse -File | ForEach-Object {
    [ordered]@{
        path = [IO.Path]::GetRelativePath($Output, $_.FullName).Replace('\', '/')
        bytes = $_.Length
        sha256 = (Get-FileHash -LiteralPath $_.FullName).Hash.ToLowerInvariant()
    }
}
$manifest = [ordered]@{ version = $information.version; framework = 'net10.0-windows'; architecture = 'win-x64'; createdAt = [DateTimeOffset]::Now; files = @($files) }
$manifest | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $Output 'release-manifest.json') -Encoding utf8
if (!$SkipBuilder) {
    $builderOutput = Join-Path $projectRoot '.build/builder'
    & $Dotnet publish (Join-Path $PSScriptRoot 'ReleaseBuilder/ReleaseBuilder.csproj') -c Release -r win-x64 --self-contained true -p:DebugType=None -o $builderOutput
    if ($LASTEXITCODE) { throw '发布工具构建失败。' }
    Copy-Item -LiteralPath (Join-Path $builderOutput 'ReleaseBuilder.exe') -Destination $PSScriptRoot -Force
}
Write-Output "完整便携目录：$Output"
Write-Output '发布工具：create/ReleaseBuilder.exe。SDK 与编译器只在构建时需要，运行和打包均不需要。'
