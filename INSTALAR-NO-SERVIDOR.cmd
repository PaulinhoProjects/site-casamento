@echo off
rem Instala ou atualiza o site de casamento neste servidor (pede permissao de administrador).
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar-servidor.ps1" %*
