@echo off
setlocal
set "ELECTRON_RUN_AS_NODE="
set "NODE_OPTIONS="
set "OPENCLASS_CLASSROOM_TLS_CERT="
set "OPENCLASS_CLASSROOM_TLS_KEY="
echo Enter the full path to server.pem (not the public CA certificate):
set /p "OPENCLASS_CLASSROOM_TLS_CERT=Certificate: "
echo Enter the full path to the matching server-key.pem:
set /p "OPENCLASS_CLASSROOM_TLS_KEY=Private key: "
set OPENCLASS_CLASSROOM_TLS_CERT=%OPENCLASS_CLASSROOM_TLS_CERT:"=%
set OPENCLASS_CLASSROOM_TLS_KEY=%OPENCLASS_CLASSROOM_TLS_KEY:"=%
if not exist "%OPENCLASS_CLASSROOM_TLS_CERT%" (echo Certificate file not found. & pause & exit /b 1)
if not exist "%OPENCLASS_CLASSROOM_TLS_KEY%" (echo Private key file not found. & pause & exit /b 1)
start "" "%~dp0OpenClass Studio.exe" --classroom-host
endlocal
