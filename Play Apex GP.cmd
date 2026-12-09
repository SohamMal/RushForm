@echo off
setlocal
cd /d "%~dp0apex_gp\v3"
set "PATH=%ProgramFiles%\nodejs;%PATH%"
call npm.cmd run build -- --outDir node_modules/.cache/phone-game
if errorlevel 1 goto failed
node phone/host.mjs
if not errorlevel 1 exit /b 0
echo Phone pairing is unavailable. Starting the game for keyboard or gamepad.
call Play-v3.cmd
exit /b %errorlevel%
:failed
pause
exit /b 1
