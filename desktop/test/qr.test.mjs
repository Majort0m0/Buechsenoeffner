// Lese-Kette ohne Kamera: Karte verschlüsseln -> QR-Code als Bildpunkte zeichnen -> mit dem
// mitgelieferten QR-Leser lesen (genau der Code, der auch im Programmfenster läuft) -> entschlüsseln
// -> vergleichen.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { KartenFehler, entschluesseln, istKartenText, neuerSchluessel, schluesselKennung, verschluesseln } from '../../shared/bycs-karte.js';
import { MAX_LESEBREITE, MAX_TEXTLAENGE, erstelleLeser, leseGroesse } from '../src/renderer/qr-leser.js';
import { DESKTOP, MAX, SONDER, alsRgba, zeichneQr } from './hilfe.mjs';

const require = createRequire(import.meta.url);
// dieselbe Datei, die das Programmfenster als vendor/jsQR.js lädt
const jsQR = require(path.join(DESKTOP, 'node_modules', 'jsqr', 'dist', 'jsQR.js'));
const lies = erstelleLeser(jsQR);

const liesBild = (bild) => lies(alsRgba(bild), bild.breite, bild.hoehe);

test('Karte -> QR-Bild -> Leser -> entschlüsselt ergibt wieder die Zugangsdaten', async () => {
  const schluessel = neuerSchluessel(); // Wegwerf-Schlüssel nur für diesen Test
  for (const daten of [MAX, SONDER, { u: 'a', p: 'b' }, { u: 'x'.repeat(60), p: 'y'.repeat(80) }]) {
    const karte = await verschluesseln(daten, schluessel);
    const gelesen = liesBild(zeichneQr(karte));
    assert.equal(gelesen, karte, 'der Leser liefert genau den Text der Karte');
    assert.ok(istKartenText(gelesen));
    assert.deepEqual(await entschluesseln(gelesen, schluessel), daten);
  }
});

test('Lesen klappt in verschiedenen Lagen: klein, groß, am Rand, schräg, blass', async () => {
  const schluessel = neuerSchluessel();
  const karte = await verschluesseln(MAX, schluessel);
  const lagen = [
    { name: 'kleine Karte im HD-Bild', breite: 1280, hoehe: 720, modul: 3 },
    { name: 'große Karte', breite: 1280, hoehe: 720, modul: 11 },
    { name: 'links oben', breite: 1280, hoehe: 720, modul: 4, mitteX: 180, mitteY: 170 },
    { name: 'rechts unten', breite: 1280, hoehe: 720, modul: 4, mitteX: 1080, mitteY: 540 },
    { name: 'leicht gedreht', breite: 640, hoehe: 480, modul: 6, drehungGrad: 9 },
    { name: 'stark gedreht', breite: 640, hoehe: 480, modul: 6, drehungGrad: -31 },
    { name: 'auf dem Kopf', breite: 640, hoehe: 480, modul: 6, drehungGrad: 180 },
    { name: 'wenig Kontrast', breite: 640, hoehe: 480, modul: 6, hell: 170, dunkel: 85, hintergrund: 150 },
  ];
  for (const { name, ...lage } of lagen) {
    const gelesen = liesBild(zeichneQr(karte, lage));
    assert.equal(gelesen, karte, name);
    assert.deepEqual(await entschluesseln(gelesen, schluessel), MAX, name);
  }
});

test('Ein Bild ohne QR-Code oder unbrauchbare Bilddaten ergeben einfach "nichts gefunden"', () => {
  const leer = { breite: 320, hoehe: 240, grau: new Uint8Array(320 * 240).fill(200) };
  assert.equal(liesBild(leer), null);
  assert.equal(lies(null, 320, 240), null);
  assert.equal(lies(new Uint8ClampedArray(10), 320, 240), null, 'falsche Länge');
  assert.equal(lies(alsRgba(leer), 0, 240), null);
  assert.equal(lies(alsRgba(leer), 320.5, 240), null);
  assert.throws(() => erstelleLeser(undefined), /QR-Leser/);
});

test('Andere QR-Codes werden gelesen, sind aber erkennbar keine ByCS-Karte', async () => {
  const schluessel = neuerSchluessel();
  for (const text of ['https://example.org/irgendwas', 'WIFI:S:Schulnetz;T:WPA;P:1234;;', 'Hallo Welt']) {
    const gelesen = liesBild(zeichneQr(text));
    assert.equal(gelesen, text);
    assert.equal(istKartenText(gelesen), false);
    await assert.rejects(() => entschluesseln(gelesen, schluessel), (e) => e instanceof KartenFehler && e.code === 'KEIN_BYCS_CODE');
  }
});

test('Karte mit einem anderen Schul-Schlüssel wird gelesen, aber nicht entschlüsselt', async () => {
  const eigener = neuerSchluessel();
  let fremder = neuerSchluessel();
  while ((await schluesselKennung(fremder)) === (await schluesselKennung(eigener))) fremder = neuerSchluessel();
  const gelesen = liesBild(zeichneQr(await verschluesseln(MAX, fremder)));
  await assert.rejects(() => entschluesseln(gelesen, eigener), (e) => e instanceof KartenFehler && e.code === 'ANDERER_SCHLUESSEL');
});

test('Sehr lange QR-Texte werden gar nicht erst weitergereicht', () => {
  const langerLeser = erstelleLeser(() => ({ data: 'x'.repeat(MAX_TEXTLAENGE + 1) }));
  assert.equal(langerLeser(new Uint8ClampedArray(4), 1, 1), null);
  const kaputterLeser = erstelleLeser(() => { throw new Error('kaputt'); });
  assert.equal(kaputterLeser(new Uint8ClampedArray(4), 1, 1), null);
});

test('Große Kamerabilder werden vor dem Lesen verkleinert, kleine nie vergrößert', () => {
  assert.deepEqual(leseGroesse(640, 480), { breite: 640, hoehe: 480 });
  assert.deepEqual(leseGroesse(1280, 720), { breite: 1280, hoehe: 720 });
  assert.deepEqual(leseGroesse(1920, 1080), { breite: MAX_LESEBREITE, hoehe: 720 });
  assert.deepEqual(leseGroesse(3840, 2160), { breite: MAX_LESEBREITE, hoehe: 720 });
  assert.deepEqual(leseGroesse(0, 0), { breite: 0, hoehe: 0 });
  assert.deepEqual(leseGroesse(undefined, 10), { breite: 0, hoehe: 0 });
});

test('Das Programmfenster lädt genau diese jsQR-Datei – lokal, nicht aus dem Internet', () => {
  const html = readFileSync(path.join(DESKTOP, 'src', 'renderer', 'index.html'), 'utf8');
  assert.match(html, /<script src="vendor\/jsQR\.js"><\/script>/);
  assert.ok(!/https?:\/\//.test(html), 'die Oberfläche verweist auf keine Internetadresse');
  const oberflaeche = readFileSync(path.join(DESKTOP, 'src', 'main', 'oberflaeche.js'), 'utf8');
  assert.match(oberflaeche, /'\/vendor\/jsQR\.js'.*'node_modules', 'jsqr', 'dist', 'jsQR\.js'/);
});
