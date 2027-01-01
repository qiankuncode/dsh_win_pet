@echo off
setlocal
set "APP_DIR=%~dp0packages\dsh-pet-win"
rem DSH injects ELECTRON_RUN_AS_NODE=1 into tool shells; clear it for the GUI app.
set "ELECTRON_RUN_AS_NODE="
set "ELECTRON=%DSH_ELECTRON%"
if not defined ELECTRON set "ELECTRON=%USERPROFILE%\.dsh\electron\electron.exe"
if not exist "%ELECTRON%" (
  echo Electron runtime not found: "%ELECTRON%"
  echo Set DSH_ELECTRON to an electron.exe path.
  pause
  exit /b 1
)
start "" "%ELECTRON%" "%APP_DIR%"
