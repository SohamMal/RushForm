@echo off
setlocal
rem Plays whatever version is checked out in apex_gp.
cd /d "%~dp0apex_gp"
set "PATH=%ProgramFiles%\nodejs;%PATH%"
call npm.cmd run build -- --outDir node_modules/.cache/phone-game
if errorlevel 1 goto failed
node phone/host.mjs
if not errorlevel 1 exit /b 0
echo Phone pairing is unavailable. Starting the game for keyboard or gamepad.
node node_modules\vite\bin\vite.js --host 127.0.0.1 --port 5173 --open
exit /b %errorlevel%
:failed
pause
exit /b 1
