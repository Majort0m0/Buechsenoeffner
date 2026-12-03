@echo off
rem Doppelklick: startet den Kartengenerator auf diesem Computer und zeigt ihn im Browser an.
rem Die Seite ist nur auf diesem Computer erreichbar (Adresse http://127.0.0.1:8642/).
rem Zum Beenden dieses Fenster schliessen.
rem (Diese Datei enthaelt absichtlich keine Umlaute, damit Windows sie in jeder Einstellung richtig liest.)

title Kartengenerator

where node >nul 2>nul
if errorlevel 1 goto ohne_node

rem Der Server wird mit seinem vollen Pfad gestartet (%~dp0 = der Ordner dieser Datei). So klappt es auch,
rem wenn der Ordner auf einem Netzlaufwerk liegt, in das die Eingabeaufforderung nicht wechseln kann.
node "%~dp0server.mjs" --oeffnen
if errorlevel 1 pause
exit /b

:ohne_node
echo.
echo   Node.js ist auf diesem Computer nicht installiert.
echo   Bitte installieren Sie es von https://nodejs.org (Version 20 oder neuer)
echo   und starten Sie diese Datei danach noch einmal.
echo.
pause
exit /b 1
