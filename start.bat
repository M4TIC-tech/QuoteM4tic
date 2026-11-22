@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-with-progress.ps1" -Console
exit /b %errorlevel%
