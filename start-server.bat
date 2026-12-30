@echo off
rem Starts the JARVIS server in the background if port 7777 is not already in use.
cd /d "%~dp0"
if not exist "data" mkdir "data"
powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', 7777); $c.Close(); exit 0 } catch { exit 1 }"
if errorlevel 1 (
  start "JARVIS Server" /min cmd /c "node server.js >> data\server.log 2>&1"
  powershell -NoProfile -Command "Start-Sleep -Milliseconds 1200"
)
