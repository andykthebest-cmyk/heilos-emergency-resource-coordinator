@echo off
setlocal
cd /d "%~dp0"
if not exist "frontend\dist\index.html" (
  echo HEILOS frontend build was not found.
  echo First run build-heilos.bat, then run this file again.
  pause
  exit /b 1
)
echo Starting the local HEILOS service at http://127.0.0.1:8765
python -m backend.server
