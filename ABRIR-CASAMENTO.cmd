@echo off
setlocal
pushd "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
    echo Instale o Node.js 24 e abra este arquivo novamente.
    pause
    exit /b 1
)
node launch-demo.mjs
if errorlevel 1 pause
popd
