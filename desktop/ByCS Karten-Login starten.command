#!/bin/zsh
# Doppelklick im Finder: startet das Programm "ByCS Karten-Login" direkt aus diesem Ordner
# (Entwicklungsstand – also ohne es vorher zu einem fertigen Programm zu "bauen").
#
# Es öffnet sich dieses Textfenster und kurz danach das Programmfenster. Lassen Sie das Textfenster
# offen, solange Sie das Programm benutzen. Zum Beenden schließen Sie das Programmfenster.
#
# Für den Alltag in der Schule sind die fertigen Programme gedacht (siehe README.md, Abschnitt
# "Fertige Programme bauen"). Diese Datei ist zum Ausprobieren und Weiterentwickeln da.

cd "$(dirname "$0")" || exit 1

warte_auf_taste() {
  echo
  read -r "?  Zum Schließen die Eingabetaste drücken … "
}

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
  warte_auf_taste
  exit 1
fi

# Beim allerersten Start die benötigten Bausteine laden (Electron und den QR-Leser)
if [ ! -x node_modules/.bin/electron ] || [ ! -f node_modules/jsqr/dist/jsQR.js ]; then
  echo
  echo "  Erste Einrichtung: Die benötigten Bausteine werden einmalig aus dem Internet geladen."
  echo "  Das kann ein paar Minuten dauern …"
  echo
  if ! npm install --no-audit --no-fund; then
    echo
    echo "  Die Einrichtung hat nicht geklappt. Gibt es gerade eine Internetverbindung?"
    warte_auf_taste
    exit 1
  fi
fi

# Diese Einstellung würde den Start verhindern (sie ist manchmal in Entwickler-Programmen gesetzt).
unset ELECTRON_RUN_AS_NODE

echo
echo "  ByCS Karten-Login wird gestartet …"
echo "  Dieses Textfenster bitte offen lassen. Zum Beenden das Programmfenster schließen."
echo "  (Fragt der Mac, ob „Terminal“ die Kamera benutzen darf: Das gehört dazu – bitte erlauben.)"
echo

node_modules/.bin/electron . "$@"
ergebnis=$?
if [ "$ergebnis" -ne 0 ]; then
  echo
  echo "  Das Programm wurde mit einem Fehler beendet (Nummer $ergebnis)."
  warte_auf_taste
fi
exit "$ergebnis"
