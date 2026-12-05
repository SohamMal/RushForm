@echo off
setlocal
cd /d "%~dp0apex_gp"
set "PATH=%ProgramFiles%\nodejs;%PATH%"
call npm.cmd run build -- --outDir node_modules/.cache/phone-game
if errorlevel 1 goto failed
node phone/host.mjs
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
