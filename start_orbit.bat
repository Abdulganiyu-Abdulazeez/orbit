@echo off
setlocal
title Orbit setup
cd /d "%~dp0"

echo === Checking tools ===
set "PY="
py -3 -c "import sys; sys.exit(sys.version_info < (3,12))" >nul 2>&1 && set "PY=py -3"
if not defined PY python -c "import sys; sys.exit(sys.version_info < (3,12))" >nul 2>&1 && set "PY=python"
if not defined PY (
  echo Python 3.12 or newer was not found. Install it from python.org and tick "Add to PATH".
  goto :fail
)
where npm >nul 2>&1
if errorlevel 1 (
  echo Node.js / npm was not found on PATH.
  goto :fail
)

echo === Backend: installing dependencies ===
cd /d "%~dp0backend"
if not exist ".venv\Scripts\python.exe" %PY% -m venv .venv
if errorlevel 1 goto :fail
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 goto :fail

echo === Backend: preparing database ===
set "FIRST_RUN="
if not exist "db.sqlite3" set "FIRST_RUN=1"
".venv\Scripts\python.exe" manage.py migrate
if errorlevel 1 goto :fail
if defined FIRST_RUN ".venv\Scripts\python.exe" manage.py seed_unilag
if errorlevel 1 goto :fail

echo === Frontend: installing dependencies ===
cd /d "%~dp0frontend"
if not exist "node_modules\.package-lock.json" call npm ci
if errorlevel 1 goto :fail

echo === Starting servers ===
start "Orbit backend" /D "%~dp0backend" cmd /k .venv\Scripts\python.exe manage.py runserver 8000
start "Orbit frontend" /D "%~dp0frontend" cmd /k npm run dev -- --port 5173 --strictPort --open

echo.
echo App:  http://localhost:5173
echo API:  http://localhost:8000/api/
echo Close the "Orbit backend" and "Orbit frontend" windows to stop.
pause
exit /b 0

:fail
echo.
echo Setup stopped. The error is shown above.
pause
exit /b 1
