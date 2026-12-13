@echo off
setlocal
cd /d "%~dp0"
echo Building HEILOS frontend...
cd frontend
if not exist node_modules (
  echo Installing frontend dependencies. Internet access is required for this first step.
  call npm install
  if errorlevel 1 goto :error
)
call npm run build
if errorlevel 1 goto :error
cd ..
echo Build complete. Run start-heilos.bat to open HEILOS.
pause
exit /b 0
:error
echo Build failed. Check the npm error output above.
pause
exit /b 1
