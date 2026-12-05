@echo off
setlocal
cd /d "%~dp0"

set "PYTHON_EXE=python"
if exist ".venv\Scripts\python.exe" set "PYTHON_EXE=.venv\Scripts\python.exe"

echo Running Django system check...
"%PYTHON_EXE%" manage.py check
if errorlevel 1 exit /b 1

echo Applying migrations...
"%PYTHON_EXE%" manage.py migrate
if errorlevel 1 exit /b 1

echo Starting development server on http://127.0.0.1:8000 ...
"%PYTHON_EXE%" manage.py runserver 8000
