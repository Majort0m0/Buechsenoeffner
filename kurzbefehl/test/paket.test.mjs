// Das Download-Paket "ByCS-Kurzbefehl-bauen.zip" für die Releases-Seite: Es enthält alles, was der Bau
// braucht, und nichts Geheimes. Geprüft wird, indem das Paket entpackt und darin ein Kurzbefehl gebaut wird.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { neuerSchluessel } from '../../shared/bycs-karte.js';
import { DATEIEN, LIESMICH, PAKET_NAME, bauePaket } from '../lib/paket.mjs';

const starte = promisify(execFile);
const nurMac = process.platform === 'darwin' ? {} : { skip: 'gepackt wird mit „ditto“ (nur auf dem Mac)' };

function alleDateien(ordner, basis = ordner) {
  return readdirSync(ordner, { withFileTypes: true }).flatMap((e) => {
    const voll = path.join(ordner, e.name);
    return e.isDirectory() ? alleDateien(voll, basis) : [path.relative(basis, voll).split(path.sep).join('/')];
  });
}

test('Paket: genau die nötigen Dateien, .command ausführbar, und darin lässt sich ein Kurzbefehl bauen', nurMac, async () => {
  const ordner = mkdtempSync(path.join(tmpdir(), 'bycs-paket-test-'));
  try {
    const zip = await bauePaket({ ziel: path.join(ordner, `${PAKET_NAME}.zip`) });
    const entpackt = path.join(ordner, 'entpackt');
    await starte('/usr/bin/ditto', ['-x', '-k', zip, entpackt]);
    const wurzel = path.join(entpackt, PAKET_NAME);

    assert.deepEqual(alleDateien(wurzel).sort(), [...DATEIEN, 'LIESMICH.txt'].sort());
    assert.equal(readFileSync(path.join(wurzel, 'LIESMICH.txt'), 'utf8'), LIESMICH);
    assert.equal(statSync(path.join(wurzel, 'kurzbefehl', 'Kurzbefehl bauen.command')).mode & 0o111, 0o111, 'per Doppelklick startbar');
    for (const datei of alleDateien(wurzel)) {
      assert.ok(!/\.(shortcut|key)$|schluessel|testzugang/i.test(datei), `${datei} gehört nicht ins Paket`);
    }

    // Im entpackten Paket einen Kurzbefehl bauen (Wegwerf-Schlüssel, ohne Signieren)
    const schluesselDatei = path.join(ordner, 'wegwerf.txt');
    writeFileSync(schluesselDatei, neuerSchluessel(), { mode: 0o600 });
    const ausgabe = path.join(ordner, 'ausgabe');
    const { stdout, stderr } = await starte(process.execPath, [path.join(wurzel, 'kurzbefehl', 'build-kurzbefehl.mjs'), schluesselDatei, '--ausgabe', ausgabe, '--ohne-signatur']);
    assert.match(stdout + stderr, /unsigniert/);
    assert.ok(existsSync(path.join(ausgabe, 'unsigniert', 'ByCS-Anmeldung.shortcut')));
    assert.ok(existsSync(path.join(ausgabe, 'ByCS-Anmeldung-Skript.txt')));
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
});
