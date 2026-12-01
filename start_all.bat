@echo off
cd /d "%~dp0"
set "PY=python"
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"

start "Smart Fleet Backend" /min "%PY%" -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
start "Smart Fleet Frontend" /min /D "%~dp0frontend" npm.cmd run dev
timeout /t 2 /nobreak >nul
start "" "http://localhost:5173"
