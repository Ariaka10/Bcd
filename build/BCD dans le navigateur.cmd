@echo off
rem BCD dans le navigateur : lance BCD sans fenetre et l'ouvre dans le navigateur habituel (Edge, Firefox...).
rem Pour l'arreter : bouton "Fermer BCD" dans la page, ou icone BCD pres de l'horloge.
start "" "%~dp0BCD.exe" --navigateur
