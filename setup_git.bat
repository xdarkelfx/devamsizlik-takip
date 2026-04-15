@echo off
set PATH=C:\Program Files\Git\cmd;%PATH%
git --version
if errorlevel 1 (
    echo GIT_NOT_FOUND
    exit /b 1
)
echo GIT_FOUND
