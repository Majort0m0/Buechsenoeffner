#!/bin/zsh
# Doppelklick im Finder: meldet den Testzugang automatisch an der ByCS-Lernplattform an.
cd "$(dirname "$0")" || exit 1

# Node.js finden (auch wenn es über nvm installiert ist)
if ! command -v node >/dev/null 2>&1; then
  [ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh"
fi
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js wurde nicht gefunden. Bitte Node.js installieren (https://nodejs.org)."
  read -r "?Zum Schließen Eingabetaste drücken …"
  exit 1
fi

# Beim ersten Start die benötigten Pakete und den Browser einrichten
if [ ! -d node_modules/playwright ]; then
  echo "Erste Einrichtung – das dauert einen Moment …"
  npm install --no-audit --no-fund || { read -r "?Einrichtung fehlgeschlagen. Eingabetaste drücken …"; exit 1; }
fi
npx --no-install playwright install chromium >/dev/null 2>&1

node login-test.mjs "$@"
echo
read -r "?Fertig. Zum Schließen Eingabetaste drücken …"
