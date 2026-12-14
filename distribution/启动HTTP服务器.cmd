@echo off
setlocal
set "ELECTRON_RUN_AS_NODE="
set "NODE_OPTIONS="
set "OPENCLASS_CLASSROOM_TLS_CERT="
set "OPENCLASS_CLASSROOM_TLS_KEY="
start "" "%~dp0OpenClass Studio.exe" --classroom-host
endlocal
