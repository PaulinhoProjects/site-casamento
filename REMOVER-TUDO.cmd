@echo off
rem Remove o site de casamento deste servidor (pergunta antes de apagar dados e o tunel).
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0gerenciar-site.ps1" -Acao remover
