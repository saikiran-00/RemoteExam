@echo off
cd /d "%~dp0"

echo Starting RemoteExam Backend and Frontend...
start "RemoteExam Backend" cmd /k "cd /d "%~dp0backend" && npm start"
start "RemoteExam Frontend" cmd /k "cd /d "%~dp0frontend" && npm run dev"

echo.
echo Backend:  http://localhost:5000
echo Frontend: http://localhost:5173
pause
