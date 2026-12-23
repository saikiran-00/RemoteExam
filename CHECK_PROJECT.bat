@echo off
cd /d "%~dp0"

echo ========================================
echo RemoteExam Environment & Build Check
echo ========================================
echo.
echo Checking runtimes...
node -v
npm -v
git --version

echo.
echo Running Frontend Lint...
cd /d "%~dp0frontend"
call npm run lint

echo.
echo Running Frontend Build...
call npm run build

echo.
echo Check complete.
pause
