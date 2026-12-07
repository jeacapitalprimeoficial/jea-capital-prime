@echo off
cd /d "%~dp0"
echo Iniciando o site J^&A Capital Prime...
start "" http://localhost:5173
node scripts\sincronizar.js
node server\server.js
pause
