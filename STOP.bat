@echo off
setlocal
cd /d "%~dp0"

if exist "%~dp0.run.pid" (
  set /p NODE_PID=<"%~dp0.run.pid"
  if defined NODE_PID taskkill /PID %NODE_PID% /T /F >nul 2>&1
  del /q "%~dp0.run.pid" >nul 2>&1
) else (
  echo لا يوجد PID مسجل للمشروع.
)

echo إيقاف XAMPP...
set "XAMPP_PATH=%XAMPP_PATH%"
if not defined XAMPP_PATH set "XAMPP_PATH=C:\xampp"
if exist "%XAMPP_PATH%\xampp_stop.exe" (
  start "" /wait "%XAMPP_PATH%\xampp_stop.exe"
) else (
  echo لم أجد xampp_stop.exe في %XAMPP_PATH%.
)

echo تم الإيقاف.
timeout /t 2 >nul
