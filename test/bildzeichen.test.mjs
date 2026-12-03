// Tests für den Bildersatz (shared/bildzeichen.js) und die PC-Liste (shared/bycs-liste.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { BILDZEICHEN, ANZAHL_BILDZEICHEN, bildzeichen, findeBildzeichen, verteileBildzeichen, vergleichsform } from '../shared/bildzeichen.js';
import { PREFIX_LISTE, ListenFehler, erstelleListe, oeffneListe, zugangAusEintrag, fuehreListenZusammen, istListenText } from '../shared/bycs-liste.js';
import { neuerSchluessel, schluesselKennung, entschluesseln, verschluesseln, fromBase64Url, toBase64Url, PREFIX, KartenFehler } from '../shared/bycs-karte.js';

const ORDNER = fileURLToPath(new URL('../shared/bildzeichen/', import.meta.url));
const code = async (fn) => { try { await fn(); } catch (e) { return (e instanceof ListenFehler || e instanceof KartenFehler) ? e.code : `anderer Fehler: ${e.message}`; } return 'kein Fehler'; };

// ---------- Bildersatz ----------

test('Bildersatz: genau 50 Zeichen, Nummern 1–50 in Reihenfolge, alles eindeutig', () => {
  assert.equal(ANZAHL_BILDZEICHEN, 50);
  assert.deepEqual(BILDZEICHEN.map((b) => b.nr), Array.from({ length: 50 }, (_, i) => i + 1));
  for (const feld of ['name', 'zeichen', 'datei']) {
    assert.equal(new Set(BILDZEICHEN.map((b) => b[feld])).size, 50, `${feld} doppelt`);
  }
  assert.equal(new Set(BILDZEICHEN.map((b) => vergleichsform(b.name))).size, 50, 'Namen in Vergleichsform doppelt');
  assert.deepEqual([...new Set(BILDZEICHEN.map((b) => b.gruppe))], ['Tiere', 'Essen', 'Natur', 'Dinge']);
  assert.ok(Object.isFrozen(BILDZEICHEN) && BILDZEICHEN.every(Object.isFrozen));
});

test('Bildersatz: zu jedem Zeichen gibt es genau eine harmlose SVG-Datei, und sonst nichts', () => {
  const dateien = readdirSync(ORDNER).filter((f) => f.endsWith('.svg')).sort();
  assert.deepEqual(dateien, BILDZEICHEN.map((b) => b.datei).sort());
  for (const b of BILDZEICHEN) {
    const svg = readFileSync(ORDNER + b.datei, 'utf8');
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 36 36">/, b.datei);
    assert.doesNotMatch(svg, /<script|javascript:|\son\w+=|href=|<foreignObject|@import|url\(/i, b.datei);
    // Dateiname = Codepunkt des Zeichens
    assert.equal(b.datei, `${b.zeichen.codePointAt(0).toString(16)}.svg`);
  }
  assert.ok(existsSync(ORDNER + 'LIZENZ.txt'));
});

test('Bildersatz: Angaben aus Tabellen werden erkannt', () => {
  const zebra = BILDZEICHEN[11];
  assert.equal(zebra.name, 'Zebra');
  for (const angabe of ['12', ' 12 ', 12, 'Zebra', 'zebra', ' ZEBRA ', '🦓', '1f993', '1f993.svg']) {
    assert.equal(findeBildzeichen(angabe), zebra, String(angabe));
  }
  assert.equal(findeBildzeichen('Löwe').nr, 3);
  assert.equal(findeBildzeichen('Loewe').nr, 3);
  assert.equal(findeBildzeichen('Fussball').nr, 41);
  assert.equal(findeBildzeichen('Fußball').nr, 41);
  assert.equal(findeBildzeichen('Schildkroete').nr, 15);
  assert.equal(findeBildzeichen('Marienkaefer').nr, 19);
  assert.equal(findeBildzeichen('Kaese').nr, 29);
  assert.equal(findeBildzeichen('☀').nr, 31, 'Sonne ohne Variantenzeichen');
  assert.equal(findeBildzeichen('☀️').nr, 31, 'Sonne mit Variantenzeichen');
  for (const ungueltig of ['', '   ', '0', '51', '-3', '1.5', 'Schwein', 'Affe', 'abc', null, undefined]) {
    assert.equal(findeBildzeichen(ungueltig), null, String(ungueltig));
  }
  assert.equal(bildzeichen(50).name, 'Haus');
  assert.equal(bildzeichen(0), null);
  assert.equal(bildzeichen('7a'), null);
});

test('Verteilen: in einer Klasse keine Doppelten, solange die 50 reichen', () => {
  for (const anzahl of [0, 1, 12, 30, 49, 50]) {
    const nr = verteileBildzeichen(anzahl);
    assert.equal(nr.length, anzahl);
    assert.equal(new Set(nr).size, anzahl, `Doppelte bei ${anzahl}`);
    assert.ok(nr.every((n) => bildzeichen(n)));
  }
  // mehr als 50: erst alle 50 einmal, dann wiederholt
  const viele = verteileBildzeichen(60);
  assert.equal(new Set(viele.slice(0, 50)).size, 50);
  assert.ok(viele.every((n) => bildzeichen(n)));
  // schon belegte Zeichen (z. B. aus der CSV) werden zuerst gemieden
  const belegt = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const rest = verteileBildzeichen(40, { belegt });
  assert.equal(new Set(rest).size, 40);
  assert.ok(rest.every((n) => !belegt.includes(n)));
  assert.throws(() => verteileBildzeichen(-1), RangeError);
});

test('Verteilen: die Zufallsquelle ist WebCrypto und gleichmäßig verteilt', () => {
  // Mit eigener Zufallsquelle nachweisen, dass wirklich sie benutzt wird
  let aufrufe = 0;
  const zaehlend = (puffer) => { aufrufe++; return globalThis.crypto.getRandomValues(puffer); };
  verteileBildzeichen(10, { zufall: zaehlend });
  assert.ok(aufrufe >= 49, 'jeder Mischschritt holt eine Zufallszahl');
  // Grobe Gleichverteilung: 10 000 Ziehungen, jedes Zeichen etwa 200-mal
  const zaehler = new Array(51).fill(0);
  for (let i = 0; i < 10000; i++) zaehler[verteileBildzeichen(1)[0]]++;
  const werte = zaehler.slice(1);
  assert.ok(Math.min(...werte) > 120 && Math.max(...werte) < 290, `ungleichmäßig: ${Math.min(...werte)} … ${Math.max(...werte)}`);
});

// ---------- PC-Liste ----------

const KINDER = [
  { kennung: 'lena.mueller', passwort: 'Sonne-123', name: 'Lena Müller', klasse: '3a', bild: 12 },
  { kennung: 'jürgen.özdemir', passwort: 'Pä"ss \\ wort€ 🙂', name: 'Jürgen Özdemir', klasse: '3a', bild: 41 },
  { kennung: 'mia.schmidt', passwort: 'Mond#77', name: 'Mia Schmidt', klasse: '10b', bild: 1 },
];

test('PC-Liste: hin und zurück, Karten darin passen zu den Kindern', async () => {
  const k = neuerSchluessel();
  const text = await erstelleListe(KINDER, k, { erstellt: '2026-12-02T15:00:00.000Z' });
  assert.ok(text.startsWith(PREFIX_LISTE) && istListenText(text));
  assert.match(text.slice(PREFIX_LISTE.length), /^[A-Za-z0-9_-]+$/);
  const liste = await oeffneListe(`\n ${text} \n`, k);
  assert.equal(liste.erstellt, '2026-12-02T15:00:00.000Z');
  assert.equal(liste.eintraege.length, 3);
  for (const [i, e] of liste.eintraege.entries()) {
    assert.equal(e.kennung, KINDER[i].kennung);
    assert.equal(e.name, KINDER[i].name);
    assert.equal(e.klasse, KINDER[i].klasse);
    assert.equal(e.bild, KINDER[i].bild);
    assert.deepEqual(await zugangAusEintrag(e, k), { u: KINDER[i].kennung, p: KINDER[i].passwort });
  }
});

test('PC-Liste: der Dateitext verrät weder Namen noch Kennungen noch Passwörter', async () => {
  const text = await erstelleListe(KINDER, neuerSchluessel());
  const roh = Buffer.from(fromBase64Url(text.slice(PREFIX_LISTE.length))).toString('latin1');
  for (const k of KINDER) {
    for (const wert of [k.kennung, k.passwort, k.name, 'Lena', 'mueller', 'Sonne']) {
      assert.ok(!text.includes(wert) && !roh.includes(wert), wert);
    }
  }
});

test('PC-Liste: 35 Kinder aus zwei Klassen bleiben handlich', async () => {
  const k = neuerSchluessel();
  const bilder = verteileBildzeichen(35);
  const kinder = bilder.map((bild, i) => ({ kennung: `kind.${i}`, passwort: `Passwort-${i}-xyz`, name: `Kind Nummer ${i}`, klasse: i < 18 ? '4a' : '4b', bild }));
  const text = await erstelleListe(kinder, k);
  assert.ok(text.length < 12000, `Länge ${text.length}`);
  assert.equal((await oeffneListe(text, k)).eintraege.length, 35);
});

test('PC-Liste: Fehlerfälle beim Öffnen', async () => {
  const k = neuerSchluessel();
  const text = await erstelleListe(KINDER, k);
  const karte = await verschluesseln({ u: 'a', p: 'b' }, k);
  assert.equal(await code(() => oeffneListe('', k)), 'KEINE_LISTE');
  assert.equal(await code(() => oeffneListe(karte, k)), 'KEINE_LISTE');
  assert.equal(await code(() => oeffneListe(text, 'kaputt')), 'SCHLUESSEL_UNGUELTIG');
  assert.equal(await code(() => oeffneListe(PREFIX_LISTE + 'AAAA', k)), 'BESCHAEDIGT');
  assert.equal(await code(() => oeffneListe(text.slice(0, -8), k)), 'BESCHAEDIGT');
  let anderer = neuerSchluessel();
  while ((await schluesselKennung(anderer)) === (await schluesselKennung(k))) anderer = neuerSchluessel();
  assert.equal(await code(() => oeffneListe(text, anderer)), 'ANDERER_SCHLUESSEL');
  const bytes = fromBase64Url(text.slice(PREFIX_LISTE.length));
  bytes[bytes.length - 5] ^= 1;
  assert.equal(await code(() => oeffneListe(PREFIX_LISTE + toBase64Url(bytes), k)), 'BESCHAEDIGT');
});

test('PC-Liste und Karte lassen sich nicht vertauschen (getrennte Zusatzdaten)', async () => {
  const k = neuerSchluessel();
  const liste = await erstelleListe(KINDER, k);
  const karte = await verschluesseln({ u: 'a', p: 'b' }, k);
  // Inhalt der Liste mit Karten-Vorsatz: wird als Karte NICHT entschlüsselt
  assert.equal(await code(() => entschluesseln(PREFIX + liste.slice(PREFIX_LISTE.length), k)), 'BESCHAEDIGT');
  // Inhalt einer Karte mit Listen-Vorsatz: wird als Liste NICHT geöffnet
  assert.equal(await code(() => oeffneListe(PREFIX_LISTE + karte.slice(PREFIX.length), k)), 'BESCHAEDIGT');
});

test('PC-Liste: ungültige Einträge werden beim Erstellen abgelehnt', async () => {
  const k = neuerSchluessel();
  const mit = (aenderung) => [{ ...KINDER[0], ...aenderung }];
  assert.equal(await code(() => erstelleListe([], k)), 'INHALT_UNGUELTIG');
  assert.equal(await code(() => erstelleListe(mit({ kennung: '  ' }), k)), 'INHALT_UNGUELTIG');
  assert.equal(await code(() => erstelleListe(mit({ passwort: '' }), k)), 'INHALT_UNGUELTIG');
  assert.equal(await code(() => erstelleListe(mit({ name: '' }), k)), 'INHALT_UNGUELTIG');
  for (const bild of [0, 51, 'x', 2.5, null]) {
    assert.equal(await code(() => erstelleListe(mit({ bild }), k)), 'INHALT_UNGUELTIG', `bild ${bild}`);
  }
  assert.equal(await code(() => erstelleListe([KINDER[0], { ...KINDER[1], kennung: ' LENA.Mueller ' }], k)), 'DOPPELT');
  assert.equal(await code(() => erstelleListe(KINDER, 'kaputt')), 'SCHLUESSEL_UNGUELTIG');
});

test('PC-Liste: eine Karte, die nicht zur Kennung des Eintrags passt, wird nicht benutzt', async () => {
  const k = neuerSchluessel();
  const { eintraege } = await oeffneListe(await erstelleListe(KINDER, k), k);
  const vertauscht = { ...eintraege[0], karte: eintraege[1].karte };
  assert.equal(await code(() => zugangAusEintrag(vertauscht, k)), 'INHALT_UNGUELTIG');
});

test('PC-Listen zusammenführen: neue Einträge ersetzen alte, sortiert nach Klasse und Name', async () => {
  const k = neuerSchluessel();
  const alt = (await oeffneListe(await erstelleListe(KINDER, k), k)).eintraege;
  const neu = (await oeffneListe(await erstelleListe([
    { kennung: 'LENA.MUELLER', passwort: 'Neu-456', name: 'Lena Müller', klasse: '3a', bild: 7 },
    { kennung: 'anton.bauer', passwort: 'x-1', name: 'Anton Bauer', klasse: '5c', bild: 2 },
  ], k), k)).eintraege;
  const zusammen = fuehreListenZusammen(alt, neu);
  assert.deepEqual(zusammen.map((e) => `${e.klasse} ${e.name}`), ['3a Jürgen Özdemir', '3a Lena Müller', '5c Anton Bauer', '10b Mia Schmidt']);
  const lena = zusammen.find((e) => e.name === 'Lena Müller');
  assert.equal(lena.bild, 7);
  assert.equal((await zugangAusEintrag(lena, k)).p, 'Neu-456');
});
