@echo off
setlocal
cd /d "%~dp0"
title MovixZone - Repair Database and Run
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed or not in PATH.
  pause
  exit /b 1
)
echo.
echo ==============================================
echo        MOVIXZONE DATABASE REPAIR + RUN
echo ==============================================
echo.
echo This will DELETE and rebuild ONLY the MovixZone database.
echo It does not touch your other project/database.
echo.
choice /C YN /N /M "Continue? [Y/N]: "
if errorlevel 2 exit /b 0
node reset-db.js
if errorlevel 1 (
  pause
  exit /b 1
)
echo.
echo Starting MovixZone...
call RUN.bat
