@echo off
setlocal
cd /d "%~dp0"
call "%~dp0start-server.bat"
start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --app=http://localhost:7777/ --window-size=520,780
endlocal
