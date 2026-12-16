@echo off
rem Open the portfolio site in the default browser.
rem If the local server (port 8000) is not running yet, start it in a minimized window first.
rem Close that minimized window ("portfolio server") to stop the server.

cd /d "%~dp0.."

netstat -ano | findstr /r /c:":8000 .*LISTENING" >nul
if errorlevel 1 (
  start "portfolio server" /min python tools\serve.py 8000
  timeout /t 2 /nobreak >nul
)

start "" "http://localhost:8000/studio/"
