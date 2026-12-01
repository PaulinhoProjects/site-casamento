@echo off
rem STATUS o site de casamento neste servidor.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0gerenciar-site.ps1" -Acao status
