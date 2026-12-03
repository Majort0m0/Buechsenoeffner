// Packt alles, was man zum Bauen des iPad-Kurzbefehls braucht, in eine ZIP-Datei für die Releases-Seite.
// Aufruf (im Ordner kurzbefehl/):  npm run paket   ->  paket/ByCS-Kurzbefehl-bauen.zip
//
// Im Paket steckt KEIN Schlüssel und kein gebauter Kurzbefehl: Der Ordner dist/ enthält nur LIESMICH.txt.
// Die Lehrkraft entpackt die Datei am Mac und klickt doppelt auf "kurzbefehl/Kurzbefehl bauen.command".
// Gepackt wird mit "ditto" (nur auf dem Mac) – so bleibt die .command-Datei ausführbar.

import { execFile } from 'node:child_process';
import { chmod, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const starte = promisify(execFile);
const HIER = path.dirname(fileURLToPath(import.meta.url));
const KURZBEFEHL = path.resolve(HIER, '..');
const PROJEKT = path.resolve(KURZBEFEHL, '..');

export const PAKET_NAME = 'ByCS-Kurzbefehl-bauen';
export const STANDARD_ZIEL = path.join(KURZBEFEHL, 'paket', `${PAKET_NAME}.zip`);

/** Diese Dateien kommen ins Paket (Pfade relativ zum Projektordner). Sonst nichts. */
export const DATEIEN = Object.freeze([
  'kurzbefehl/Kurzbefehl bauen.command',
  'kurzbefehl/build-kurzbefehl.mjs',
  'kurzbefehl/bycs-login-kurzbefehl.js',
  'kurzbefehl/lib/kurzbefehl.mjs',
  'kurzbefehl/lib/plist.mjs',
  'kurzbefehl/lib/qr-leser.js',
  'kurzbefehl/lib/qr-leser-LIZENZ.txt',
  'kurzbefehl/lib/skript.mjs',
  'kurzbefehl/package.json',
  'kurzbefehl/ANLEITUNG.md',
  'kurzbefehl/Skript-Vorlage.txt',
  'kurzbefehl/dist/LIESMICH.txt',
  'shared/bycs-karte.js',
]);

export const LIESMICH = `iPad-Kurzbefehl „ByCS-Anmeldung“ bauen
======================================

Das brauchen Sie:
  - einen Mac mit Internetverbindung, auf dem jemand bei iCloud angemeldet ist
  - Node.js ab Version 20 (kostenlos von https://nodejs.org)
  - die Schlüssel-Datei aus dem Kartengenerator (zum Beispiel schul-schluessel-AB12.txt)

So geht es:
  1. Diese ZIP-Datei per Doppelklick entpacken. Den Ordner am besten in den eigenen Benutzerordner
     legen (zum Beispiel nach „Dokumente“).
  2. Im Ordner „kurzbefehl“ doppelt auf „Kurzbefehl bauen.command“ klicken.
     Meldet macOS, dass die Datei nicht geöffnet werden kann: Systemeinstellungen öffnen,
     „Datenschutz & Sicherheit“, ganz nach unten scrollen und bei „Kurzbefehl bauen.command“ auf
     „Dennoch öffnen“ klicken. Danach noch einmal doppelt klicken.
  3. Die Schlüssel-Datei in das Fenster ziehen, Eingabetaste drücken, bei „Jetzt signieren?“
     „ja“ eintippen.

Alles Weitere steht in kurzbefehl/ANLEITUNG.md (Abschnitt 1).

Der fertige Kurzbefehl im Ordner kurzbefehl/dist enthält den Schul-Schlüssel: nicht ins Internet
stellen, nicht per E-Mail verschicken.
`;

/**
 * Baut die ZIP-Datei.
 * @param {{ ziel?: string }} [opt]
 * @returns {Promise<string>} Pfad der ZIP-Datei
 */
export async function bauePaket({ ziel = STANDARD_ZIEL } = {}) {
  if (process.platform !== 'darwin') throw new Error('Das Paket wird mit „ditto“ gepackt – das gibt es nur auf dem Mac.');
  const arbeit = await mkdtemp(path.join(tmpdir(), 'bycs-kurzbefehl-paket-'));
  try {
    const wurzel = path.join(arbeit, PAKET_NAME);
    for (const datei of DATEIEN) {
      const nach = path.join(wurzel, ...datei.split('/'));
      await mkdir(path.dirname(nach), { recursive: true });
      await copyFile(path.join(PROJEKT, ...datei.split('/')), nach);
      await chmod(nach, datei.endsWith('.command') ? 0o755 : 0o644);
    }
    await writeFile(path.join(wurzel, 'LIESMICH.txt'), LIESMICH, { mode: 0o644 });
    await mkdir(path.dirname(ziel), { recursive: true });
    await rm(ziel, { force: true });
    await starte('/usr/bin/ditto', ['-c', '-k', '--norsrc', '--noextattr', '--keepParent', wurzel, ziel]);
    return ziel;
  } finally {
    await rm(arbeit, { recursive: true, force: true });
  }
}

// Vergleich der echten Pfade: Liegt der Ordner hinter einem Verweis (z. B. /var -> /private/var), soll das Programm trotzdem laufen.
const echterPfad = (p) => { try { return realpathSync(p); } catch { return path.resolve(p); } };
if (process.argv[1] && echterPfad(process.argv[1]) === echterPfad(fileURLToPath(import.meta.url))) {
  const ziel = await bauePaket({ ziel: process.argv[2] ? path.resolve(process.argv[2]) : STANDARD_ZIEL });
  console.log(`geschrieben: ${path.relative(process.cwd(), ziel) || ziel}`);
}
