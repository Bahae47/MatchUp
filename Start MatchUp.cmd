@echo off
cd /d "%~dp0"
echo Keep this window open while you use MatchUp.
echo Press Ctrl+C to stop the server.
node server.js
if errorlevel 1 pause
