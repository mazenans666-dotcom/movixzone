@echo off
setlocal EnableExtensions
cd /d "%~dp0"

title MovixZone - One Click Launcher

echo ==============================================
echo          MovixZone - ONE CLICK RUN
echo ==============================================
echo.

REM --- Find Node/npm ---
where npm.cmd >nul 2>&1
if errorlevel 1 (
    if exist "%ProgramFiles%\nodejs\npm.cmd" (
        set "PATH=%ProgramFiles%\nodejs;%PATH%"
    ) else if exist "%ProgramFiles(x86)%\nodejs\npm.cmd" (
        set "PATH=%ProgramFiles(x86)%\nodejs;%PATH%"
    ) else (
        echo ERROR: Node.js/npm was not found.
        echo.
        echo If "npm start" works when you open CMD manually,
        echo close CMD windows and run this file again.
        echo.
        pause
        exit /b 1
    )
)

for /f "delims=" %%N in ('where npm.cmd 2^>nul') do set "NPM=%%N"
if not defined NPM set "NPM=npm.cmd"

echo [1/4] Node.js/npm found.

REM --- Find XAMPP ---
set "XAMPP_PATH=%XAMPP_PATH%"
if not defined XAMPP_PATH set "XAMPP_PATH=C:\xampp"

if not exist "%XAMPP_PATH%\xampp_start.exe" (
    if exist "D:\xampp\xampp_start.exe" set "XAMPP_PATH=D:\xampp"
)
if not exist "%XAMPP_PATH%\xampp_start.exe" (
    if exist "E:\xampp\xampp_start.exe" set "XAMPP_PATH=E:\xampp"
)
if not exist "%XAMPP_PATH%\xampp_start.exe" (
    if exist "%ProgramFiles%\xampp\xampp_start.exe" set "XAMPP_PATH=%ProgramFiles%\xampp"
)

if not exist "%XAMPP_PATH%\xampp_start.exe" (
    echo ERROR: XAMPP was not found.
    echo Expected: C:\xampp
    echo.
    pause
    exit /b 1
)

echo [2/4] Starting XAMPP (Apache + MySQL)...
start "" /wait "%XAMPP_PATH%\xampp_start.exe"

REM --- Wait for MySQL port 3306 ---
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ok=$false; for($i=0;$i -lt 40;$i++){try{$c=New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1',3306); $c.Close(); $ok=$true; break}catch{}; Start-Sleep -Milliseconds 750}; if(-not $ok){exit 1}"
if errorlevel 1 (
    echo ERROR: MySQL did not start on port 3306.
    echo Open XAMPP and make sure MySQL is running.
    echo.
    pause
    exit /b 1
)

echo [2/4] XAMPP is ready.

REM --- Install dependencies once ---
if not exist "%~dp0node_modules\express" (
    echo [3/4] First run: installing Node.js packages...
    call "%NPM%" install
    if errorlevel 1 (
        echo ERROR: npm install failed.
        echo.
        pause
        exit /b 1
    )
) else (
    echo [3/4] Node.js packages are already installed.
)

REM --- Start server using the same command that works manually ---
echo [4/4] Starting website with: node server.js
start "AhwakTV Server" /D "%~dp0" cmd /k node server.js

REM --- Wait for website, then open browser ---
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ok=$false; for($i=0;$i -lt 50;$i++){try{$r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3000/api/health' -TimeoutSec 2; if($r.StatusCode -eq 200){$ok=$true; break}}catch{}; Start-Sleep -Seconds 1}; if(-not $ok){exit 1}"
if errorlevel 1 (
    echo.
    echo ERROR: The website did not respond on http://localhost:3000
    echo Check the AhwakTV Server window for the error.
    echo.
    pause
    exit /b 1
)

start "" "http://localhost:3000"
echo.
echo ==============================================
echo       AhwakTV is running successfully!
echo       http://localhost:3000
echo ==============================================
echo.
echo You can close this launcher window.
echo Keep the "AhwakTV Server" window open while using the site.
pause
exit /b 0
