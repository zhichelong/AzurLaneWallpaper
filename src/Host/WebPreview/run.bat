@echo off
setlocal DisableDelayedExpansion
set "ALW_WEB_PROJECT=%~dp0"
title AzurLane Wallpaper - Web
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command - < "%~dp0serve-web.ps1"
if errorlevel 1 pause
