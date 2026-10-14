@echo off
cd /d "%~dp0"
call npm run offline
if errorlevel 1 pause
