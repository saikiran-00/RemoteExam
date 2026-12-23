@echo off
cd /d "%~dp0"

echo Starting RemoteExam Backend and Electron Desktop App...
start "RemoteExam Backend" cmd /k "cd /d "%~dp0backend" && npm start"

timeout /t 2 /nobreak > nul

cd /d "%~dp0frontend"
npm run desktop
