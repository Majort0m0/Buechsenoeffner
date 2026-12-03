#!/bin/zsh
# Doppelklick im Finder: baut den iPad-Kurzbefehl „ByCS-Anmeldung“ aus der Schlüssel-Datei des
# Kartengenerators. Es öffnet sich dieses Textfenster und fragt nach der Schlüssel-Datei – ziehen
# Sie die Datei einfach aus dem Finder in das Fenster.
#
# Danach fragt das Programm, ob es den Kurzbefehl signieren soll („Jetzt signieren?“). Signiert wird
# nur, wenn Sie „ja“ eintippen – dabei geht eine Kopie des Kurzbefehls samt Schul-Schlüssel an Apple.
# Nur die Eingabetaste oder jede andere Antwort heißt: nicht signieren.
#
# Das Ergebnis landet im Ordner „dist“ neben dieser Datei. Wie es danach weitergeht, steht in
# ANLEITUNG.md (Abschnitt 1.2).
#
# Für Fortgeschrittene: Alles, was hinter der Schlüssel-Datei angegeben wird, geht unverändert an
# build-kurzbefehl.mjs weiter (zum Beispiel --ohne-signatur oder --ausgabe <Ordner>). Ohne
# Terminal-Fenster (von einem anderen Programm gestartet) wird nur mit --signieren signiert.

cd "$(dirname "$0")" || exit 1

# Nur wenn dieses Fenster von Hand gestartet wurde, am Ende auf eine Taste warten.
warte_auf_taste() {
  if [ -t 0 ]; then
    echo
    read -r "?  Zum Schließen die Eingabetaste drücken … "
  fi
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

# Die Schlüssel-Datei: entweder beim Start angegeben – oder jetzt erfragen.
datei="${1:-}"
[ "$#" -gt 0 ] && shift
if [ -z "$datei" ]; then
  echo
  echo "  Kurzbefehl „ByCS-Anmeldung“ für die iPads bauen"
  echo "  ------------------------------------------------"
  echo
  echo "  Bitte ziehen Sie jetzt die Schlüssel-Datei aus dem Kartengenerator"
  echo "  (zum Beispiel schul-schluessel-AB12.txt) aus dem Finder in dieses Fenster"
  echo "  und drücken Sie dann die Eingabetaste."
  echo
  echo "  Bitte nicht den Schlüssel selbst eintippen – nur die Datei hineinziehen."
  echo
  echo "  Danach fragt das Programm „Jetzt signieren?“. Nur wenn Sie dann „ja“"
  echo "  eintippen, wird signiert (dabei geht eine Kopie samt Schul-Schlüssel an Apple)."
  echo
  read -r "datei?  Schlüssel-Datei: " || true
  # Beim Hineinziehen schreibt das Terminal Leerzeichen als „\ “ und hängt oft ein Leerzeichen an.
  datei="${datei%"${datei##*[![:space:]]}"}"
  datei="${datei#"${datei%%[![:space:]]*}"}"
  datei="${(Q)datei}"
fi
if [ -z "$datei" ]; then
  echo
  echo "  Es wurde keine Datei angegeben. Es wurde nichts gebaut."
  warte_auf_taste
  exit 2
fi

echo
node build-kurzbefehl.mjs "$datei" "$@"
ergebnis=$?

# Nach einem erfolgreichen Bau den Ordner mit dem Ergebnis zeigen – aber nur, wenn dieses Fenster
# von Hand gestartet wurde und kein anderer Ausgabe-Ordner gewünscht war.
if [ "$ergebnis" -eq 0 ] && [ -t 0 ] && [ "$#" -eq 0 ] && [ -d dist ]; then
  open dist
fi
warte_auf_taste
exit "$ergebnis"
