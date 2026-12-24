@echo off
setlocal
title Orbit backend
cd /d "%~dp0"

if exist ".venv\Scripts\python.exe" goto :install
echo Creating the Python environment...
python -m venv .venv
if errorlevel 1 goto :fail

:install
echo Installing packages. The first time can take a few minutes...
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto :fail

echo Preparing the database...
".venv\Scripts\python.exe" manage.py migrate
if errorlevel 1 goto :fail

echo Checking the UNILAG places...
".venv\Scripts\python.exe" manage.py seed_unilag
if errorlevel 1 goto :fail

echo.
echo Orbit backend is starting on http://127.0.0.1:8000
echo KEEP THIS WINDOW OPEN. Closing it stops the backend.
echo.
".venv\Scripts\python.exe" manage.py runserver 8000

:fail
echo.
echo The backend stopped. The reason is shown above.
pause
exit /b 1
