@echo off
setlocal
cd /d "%~dp0"
if not exist "three.min.js" (
  curl.exe --fail --location --connect-timeout 5 --max-time 60 "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js" --output "three.download"
  if not errorlevel 1 move /y "three.download" "three.min.js" >nul
  if exist "three.download" del "three.download"
)
start "" "%~dp0index.html"
