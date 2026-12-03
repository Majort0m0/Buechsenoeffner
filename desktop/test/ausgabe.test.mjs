// Nichts Geheimes in der Ausgabe – lückenlos geprüft.
//
// Ein kompletter Ablauf (siehe ablauf-fuer-ausgabe.mjs) läuft als eigener Prozess. Über Playwrights
// Mitschrift (DEBUG=pw:browser) landet JEDE Zeile, die das Programm vom allerersten Moment an auf
// die Konsole schreibt, in der Ausgabe dieses Prozesses – auch das Laden des gespeicherten
// Schlüssels beim Start. Darin dürfen weder Zugangsdaten noch Schlüssel noch Kartentexte stehen.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { neuerSchluessel, schluesselKennung } from '../../shared/bycs-karte.js';

const ABLAUF = fileURLToPath(new URL('./ablauf-fuer-ausgabe.mjs', import.meta.url));

test('kompletter Ablauf: keine Zugangsdaten, kein Schlüssel, kein Kartentext in der gesamten Ausgabe', async () => {
  const ordner = await mkdtemp(path.join(tmpdir(), 'bycs-desktop-ausgabe-'));
  try {
    const schluessel = neuerSchluessel();
    const daten = { u: 'geheime.kennung-4711', p: 'Streng+Geheim/9876=x' };
    const geheimDatei = path.join(ordner, 'geheim.json');
    const datenOrdner = path.join(ordner, 'daten');
    await writeFile(geheimDatei, JSON.stringify({ schluessel, daten }), { mode: 0o600 });

    const env = { ...process.env, DEBUG: 'pw:browser', DEBUG_COLORS: '0' };
    delete env.NODE_TEST_CONTEXT;
    delete env.NODE_OPTIONS;
    const kind = spawn(process.execPath, [ABLAUF, geheimDatei, datenOrdner], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let ausgabe = '';
    kind.stdout.on('data', (stueck) => { ausgabe += stueck; });
    kind.stderr.on('data', (stueck) => { ausgabe += stueck; });
    const code = await new Promise((fertig) => kind.on('close', fertig));

    assert.equal(code, 0, `Ablauf fehlgeschlagen: ${(ausgabe.match(/ABLAUF FEHLGESCHLAGEN.*/) ?? ['(keine Angabe)'])[0]}`);
    assert.ok(ausgabe.includes('ABLAUF FERTIG'));

    // Beweis, dass wirklich von Anfang an mitgelesen wurde – sonst wäre die Prüfung wertlos.
    const kennung = await schluesselKennung(schluessel);
    assert.equal(ausgabe.match(/\[ByCS Karten-Login\] gestartet \(Version /g)?.length, 2, 'beide Programmstarts sind in der Mitschrift');
    assert.ok(ausgabe.includes(`Schul-Schlüssel eingerichtet (Kennung ${kennung}, gespeichert)`));
    assert.ok(ausgabe.includes(`Schul-Schlüssel geladen (Kennung ${kennung})`), 'auch das Laden beim Neustart wurde mitgelesen');
    assert.ok(ausgabe.includes('Anmeldung 1: ABGESCHICKT'));
    assert.ok(ausgabe.includes('Anmeldung 2: ABGELEHNT'));
    assert.ok(ausgabe.includes('Karte nicht angenommen (vorhin von ByCS abgelehnt)'));
    assert.ok(ausgabe.includes('Karte abgelehnt (BESCHAEDIGT)'));
    assert.ok(ausgabe.includes('Meldung aus dem Startfenster'), 'auch Meldungen aus dem Fenster werden mitgelesen');

    // Die eigentliche Prüfung.
    const gespeichert = JSON.parse(await readFile(path.join(datenOrdner, 'schul-schluessel.verschluesselt.json'), 'utf8'));
    const verboten = [
      schluessel, daten.u, daten.p,
      encodeURIComponent(daten.u), encodeURIComponent(daten.p),
      Buffer.from(schluessel).toString('base64'), Buffer.from(daten.p).toString('base64'),
      gespeichert.daten,
    ];
    for (const wert of verboten) assert.ok(!ausgabe.includes(wert), 'ein geheimer Wert steht in der Ausgabe');
    assert.ok(!/BYCS1:[A-Za-z0-9_-]{20,}/.test(ausgabe), 'kein Kartentext in der Ausgabe');
    assert.ok(!/username=|password=|session_code=/i.test(ausgabe), 'keine Formularinhalte in der Ausgabe');
    assert.ok(!ausgabe.includes('Meldung aus der ByCS-Seite'), 'Meldungen aus ByCS-Seiten werden nicht mitgeschrieben');
  } finally {
    await rm(ordner, { recursive: true, force: true, maxRetries: 3 });
  }
});
