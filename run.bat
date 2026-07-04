@echo off
setlocal
title workmon

rem --- always run from the folder this script lives in ---
cd /d "%~dp0"

echo.
echo   workmon - starting up...
echo.

rem --- need Node.js on PATH ---
where node >nul 2>nul
if errorlevel 1 (
  echo   [!] Node.js is not installed.
  echo       - Install it from https://nodejs.org  ^(then run this again^)
  echo       - Or, to run WITHOUT installing anything, grab the portable .exe
  echo         from the Releases page and just double-click it.
  echo.
  pause
  exit /b 1
)

rem --- install dependencies on first run ---
if not exist "node_modules" (
  echo   [*] First run: installing dependencies ^(this can take a minute^)...
  call npm install
  if errorlevel 1 goto :failed
)

rem --- generate icons if they are missing ---
if not exist "assets\tray.png" (
  echo   [*] Generating icons...
  call npm run gen-icons
  if errorlevel 1 goto :failed
)

rem --- launch ---
echo   [*] Launching workmon. Pick a character in the launcher!
echo.
call npm start
if errorlevel 1 goto :failed

exit /b 0

:failed
echo.
echo   [x] Something went wrong. See the messages above.
echo.
pause
exit /b 1
