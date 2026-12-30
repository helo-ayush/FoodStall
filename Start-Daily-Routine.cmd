@echo off
setlocal
cd /d "%~dp0"
title Daily Routine - Local preview
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 and run this launcher again.
  pause
  exit /b 1
)
if not exist "node_modules\next\dist\bin\next" (
  echo Installing project dependencies...
  call npm.cmd install --no-fund --no-audit
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
set "NEXT_TELEMETRY_DISABLED=1"

node scripts\preview.mjs
if errorlevel 1 pause
