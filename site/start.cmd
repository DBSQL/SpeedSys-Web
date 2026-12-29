@echo off
rem Runs the site at http://localhost:8080, with Node.js or, without it, VS Code's own
where node >nul 2>nul
if not errorlevel 1 (node "%~dp0local.mjs" & exit /b)
set ELECTRON_RUN_AS_NODE=1
"%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe" "%~dp0local.mjs"
