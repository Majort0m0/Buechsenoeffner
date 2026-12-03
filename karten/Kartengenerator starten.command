#!/bin/zsh
# Doppelklick im Finder: startet den Kartengenerator auf diesem Mac und öffnet ihn im Browser.
# Die Seite ist nur auf diesem Computer erreichbar (Adresse http://127.0.0.1:8642/).
# Zum Beenden dieses Fenster schließen.

cd "$(dirname "$0")" || exit 1

# Node.js finden – auch wenn es über Homebrew, Volta oder nvm installiert ist
if ! command -v node >/dev/null 2>&1; then
  for ort in /opt/homebrew/bin /usr/local/bin "$HOME/.volta/bin"; do
    [ -x "$ort/node" ] && PATH="$ort:$PATH"
  done
fi
if ! command -v node >/dev/null 2>&1; then
  [ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh"
fi
if ! command -v node >/dev/null 2>&1; then
  echo
  echo "  Node.js wurde auf diesem Mac nicht gefunden."
  echo "  Bitte installieren Sie es von https://nodejs.org (Version 20 oder neuer)"
  echo "  und starten Sie diese Datei danach noch einmal."
  echo
  read -r "?  Zum Schließen die Eingabetaste drücken … "
  exit 1
fi

node server.mjs --oeffnen
ergebnis=$?
if [ "$ergebnis" -ne 0 ]; then
  echo
  read -r "?  Zum Schließen die Eingabetaste drücken … "
fi
exit "$ergebnis"
