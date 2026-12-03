// Tests für die Bausteine der Karte, die ohne Browser auskommen: QR-Muster und der gemerkte QR-Text.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import jsQR from 'jsqr';

import * as original from '../../shared/bycs-karte.js';
import { qrTextFuer, KARTEN_JE_SEITE, KARTEN_JE_REIHE, REIHEN_JE_SEITE } from '../webapp/js/karte.js';
import { qrMuster, qrPfad, FEHLERKORREKTUR, RUHEZONE } from '../webapp/js/qr.js';
import { pruefeZugangsdaten, MELDUNG, MAX_ZUGANGSDATEN_BYTES, LANG_AB_ZEICHEN } from '../webapp/js/pruefung.js';
import { fehlerkorrekturStufe } from './hilfe.mjs';

/** Muster als Schwarz-Weiß-Bild malen (mit Ruhezone) und mit jsQR lesen. */
function leseMuster({ anzahl, dunkel }, modulPx = 6) {
  const kante = (anzahl + 2 * RUHEZONE) * modulPx;
  const pixel = new Uint8ClampedArray(kante * kante * 4).fill(255);
  for (let z = 0; z < anzahl; z++) for (let s = 0; s < anzahl; s++) {
    if (!dunkel(z, s)) continue;
    for (let y = 0; y < modulPx; y++) for (let x = 0; x < modulPx; x++) {
      const i = (((z + RUHEZONE) * modulPx + y) * kante + (s + RUHEZONE) * modulPx + x) * 4;
      pixel[i] = 0; pixel[i + 1] = 0; pixel[i + 2] = 0;
    }
  }
  return jsQR(pixel, kante, kante)?.data ?? null;
}

test('Bogen: 2 Karten je Reihe, 5 Reihen, also 10 Karten je Blatt', () => {
  assert.deepEqual([KARTEN_JE_REIHE, REIHEN_JE_SEITE, KARTEN_JE_SEITE], [2, 5, 10]);
});

test('QR-Muster: Fehlerkorrektur M, Ruhezone 4, lesbar – für kurze und sehr lange Zugangsdaten', async () => {
  assert.equal(FEHLERKORREKTUR, 'M');
  assert.equal(RUHEZONE, 4);
  const schluessel = original.neuerSchluessel();
  for (const daten of [
    { u: 'a', p: 'b' },
    { u: 'max.muster', p: 'Geheim-1234' },
    { u: 'jürgen.müßig', p: 'Pässwört-"§$%&/()=?`´\\ €' },
    { u: 'x'.repeat(60), p: 'y'.repeat(80) },
    { u: 'k'.repeat(120), p: 'p'.repeat(200) }, // so lang, wie es die Eingabefelder höchstens zulassen
    { u: 'k'.repeat(100), p: 'p'.repeat(MAX_ZUGANGSDATEN_BYTES - 100) }, // so lang, wie es die Prüfung höchstens zulässt
  ]) {
    assert.deepEqual(pruefeZugangsdaten(daten.u, daten.p).fehler, [], 'diese Zugangsdaten lässt die Prüfung zu');
    const text = await original.verschluesseln(daten, schluessel);
    const muster = qrMuster(text);
    const matrix = Array.from({ length: muster.anzahl }, (_, z) => Array.from({ length: muster.anzahl }, (_, s) => muster.dunkel(z, s)));
    assert.equal(fehlerkorrekturStufe(matrix), 'M');
    assert.equal((muster.anzahl - 17) % 4, 0, 'gültige QR-Größe');
    assert.equal(leseMuster(muster), text, 'das Muster ergibt wieder genau den Text');
    assert.deepEqual(await original.entschluesseln(leseMuster(muster), schluessel), daten);
    // Bei 40 mm Bildbreite (einschließlich Ruhezone) ist der Code selbst mindestens 30 mm breit
    assert.ok(40 * muster.anzahl / (muster.anzahl + 2 * RUHEZONE) >= 30, `${muster.anzahl} Module`);
  }
});

test('Prüfung der Zugangsdaten (gilt für die einzelne Karte und für Listen): fehlende Angaben, Leerzeichen, Länge', () => {
  assert.deepEqual(pruefeZugangsdaten('max.muster', 'Geheim-1234'), { fehler: [], hinweise: [] });
  assert.deepEqual(pruefeZugangsdaten('', '').fehler, [MELDUNG.kennungFehlt, MELDUNG.passwortFehlt]);
  assert.deepEqual(pruefeZugangsdaten('   ', 'x').fehler, [MELDUNG.kennungFehlt], 'nur Leerzeichen ist keine Kennung');
  assert.deepEqual(pruefeZugangsdaten('max.muster', '').fehler, [MELDUNG.passwortFehlt]);
  assert.deepEqual(pruefeZugangsdaten(undefined, null).fehler, [MELDUNG.kennungFehlt, MELDUNG.passwortFehlt]);

  // Leerraum um die Kennung zählt nicht (er wird auch beim Verschlüsseln entfernt), mittendrin fällt er auf
  assert.deepEqual(pruefeZugangsdaten('  max.muster ', 'Geheim-1234'), { fehler: [], hinweise: [] });
  assert.deepEqual(pruefeZugangsdaten('max muster', 'Geheim-1234').hinweise, [MELDUNG.kennungLeerzeichen]);
  // Beim Passwort kann ein Leerzeichen dazugehören – es bleibt, wie es ist, aber es gibt einen Hinweis
  assert.deepEqual(pruefeZugangsdaten('max.muster', ' Geheim-1234').hinweise, [MELDUNG.passwortRand]);
  assert.deepEqual(pruefeZugangsdaten('max.muster', 'Geheim-1234 ').hinweise, [MELDUNG.passwortRand]);
  assert.deepEqual(pruefeZugangsdaten('max.muster', 'Geheim 1234').hinweise, [], 'ein Leerzeichen mitten im Passwort ist nichts Besonderes');
  assert.deepEqual(pruefeZugangsdaten('max.muster', ' ').fehler, [], 'ein Passwort nur aus einem Leerzeichen ist ungewöhnlich, aber möglich');

  // Länge: Hinweis ab mehr als 110 Zeichen, Fehler ab mehr als 400 Bytes (gezählt wird, was im QR-Code Platz braucht)
  assert.deepEqual([LANG_AB_ZEICHEN, MAX_ZUGANGSDATEN_BYTES], [110, 400]);
  assert.deepEqual(pruefeZugangsdaten('k'.repeat(10), 'p'.repeat(100)), { fehler: [], hinweise: [] });
  assert.deepEqual(pruefeZugangsdaten('k'.repeat(10), 'p'.repeat(101)), { fehler: [], hinweise: [MELDUNG.sehrLang] });
  assert.deepEqual(pruefeZugangsdaten('k'.repeat(10), 'p'.repeat(390)), { fehler: [], hinweise: [MELDUNG.sehrLang] });
  assert.deepEqual(pruefeZugangsdaten('k'.repeat(10), 'p'.repeat(391)), { fehler: [MELDUNG.zuLang], hinweise: [] });
  assert.deepEqual(pruefeZugangsdaten('max.muster', 'ä'.repeat(196)), { fehler: [MELDUNG.zuLang], hinweise: [] }, '206 Zeichen, aber 402 Bytes');
  assert.deepEqual(pruefeZugangsdaten('max.muster', '🙂'.repeat(98)), { fehler: [MELDUNG.zuLang], hinweise: [] }, '98 Bildzeichen sind 392 Bytes');

  // Die Meldungen sind feste Texte – sie enthalten nie die Zugangsdaten selbst
  const alles = JSON.stringify(pruefeZugangsdaten('geheime kennung-4711', ` StrengGeheim-9911${'x'.repeat(400)} `));
  assert.ok(!alles.includes('4711') && !alles.includes('9911'));
});

test('QR-Pfad: deckt genau die dunklen Module ab und lässt die Ruhezone frei', async () => {
  const muster = qrMuster(await original.verschluesseln({ u: 'max.muster', p: 'Geheim-1234' }, original.neuerSchluessel()));
  const kante = muster.anzahl + 2 * RUHEZONE;
  const gemalt = Array.from({ length: kante }, () => new Array(kante).fill(false));
  const pfad = qrPfad(muster);
  let rest = pfad;
  for (const teil of pfad.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)) {
    const [x, y, breite, zurueck] = teil.slice(1).map(Number);
    assert.equal(breite, zurueck, 'jeder Streifen ist ein geschlossenes Rechteck');
    for (let i = 0; i < breite; i++) {
      assert.equal(gemalt[y][x + i], false, 'kein Modul wird doppelt gemalt');
      gemalt[y][x + i] = true;
    }
    rest = rest.replace(teil[0], '');
  }
  assert.equal(rest, '', 'der Pfad besteht nur aus solchen Streifen');
  for (let z = 0; z < kante; z++) for (let s = 0; s < kante; s++) {
    const innen = z >= RUHEZONE && z < kante - RUHEZONE && s >= RUHEZONE && s < kante - RUHEZONE;
    assert.equal(gemalt[z][s], innen ? muster.dunkel(z - RUHEZONE, s - RUHEZONE) : false, `Modul ${z}/${s}`);
  }
});

test('Gemerkter QR-Text: bleibt gleich, solange sich nichts ändert – und gehört immer zu den Zugangsdaten, mit denen er berechnet wurde', async () => {
  const schluessel = original.neuerSchluessel();
  const karte = { name: 'Max', klasse: '5a', kennung: 'max.muster', passwort: 'Geheim-1234' };

  const erster = await qrTextFuer(karte, schluessel);
  assert.equal(await qrTextFuer(karte, schluessel), erster, 'gleiche Daten -> derselbe QR-Text (der Code flackert nicht)');
  karte.name = 'Maximilian';
  assert.equal(await qrTextFuer(karte, schluessel), erster, 'der Name steht nicht im QR-Code');

  // Passwort geändert -> neuer Text
  karte.passwort = 'Neu-5678';
  const zweiter = await qrTextFuer(karte, schluessel);
  assert.notEqual(zweiter, erster);
  assert.deepEqual(await original.entschluesseln(zweiter, schluessel), { u: 'max.muster', p: 'Neu-5678' });

  // anderer Schlüssel -> neuer Text
  const anderer = original.neuerSchluessel();
  assert.deepEqual(await original.entschluesseln(await qrTextFuer(karte, anderer), anderer), { u: 'max.muster', p: 'Neu-5678' });

  // Der heikle Fall: Während die Verschlüsselung noch läuft, wird weitergetippt.
  karte.passwort = 'halb';
  const unterwegs = qrTextFuer(karte, schluessel); // startet mit "halb" …
  karte.passwort = 'halbfertig-und-jetzt-ganz'; // … und noch bevor sie fertig ist, ändert sich das Passwort
  const alt = await unterwegs;
  assert.deepEqual(await original.entschluesseln(alt, schluessel), { u: 'max.muster', p: 'halb' }, 'das Ergebnis gehört zum Stand beim Start');
  const neu = await qrTextFuer(karte, schluessel);
  assert.deepEqual(await original.entschluesseln(neu, schluessel), { u: 'max.muster', p: 'halbfertig-und-jetzt-ganz' },
    'danach darf NICHT der alte QR-Text für das neue Passwort ausgegeben werden');
});
