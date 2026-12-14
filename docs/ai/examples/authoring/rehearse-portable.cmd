@echo off
setlocal
set "OPENCLASS_APP_ROOT=%~dp0..\..\..\resources\app"
set "ELECTRON_RUN_AS_NODE=1"
"%~dp0..\..\..\OpenClass Studio.exe" "%~dp0rehearse.mjs" %*
exit /b %errorlevel%

