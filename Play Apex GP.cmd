@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 goto python
py -3 "apex_gp\launch.py"
goto done
:python
python "apex_gp\launch.py"
:done
if errorlevel 1 pause
