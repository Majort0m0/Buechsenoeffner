// Bildzeichen in der Klassenliste (webapp/js/csv.js) – reine Logik, ohne Browser.
// Spalte erkennen, Werte lesen, zuteilen (ohne Doppelte je Klasse), Hinweise, Liste mit Bildzeichen speichern und wieder
// laden, PC-Liste. Alle Namen und Zugangsdaten sind erfunden; jeder Test benutzt einen Wegwerf-Schlüssel.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  leseListe, baueKarten, ordneZu, rolleVonUeberschrift, pruefeZuordnung, beschreibeSpalten, teileBildzeichenZu, listeMitBildzeichen,
  kinderFuerPcListe, pcListenDateiname, dateinameMitBildzeichen, dekodiere, ROLLEN, ROLLEN_NAME, BILD_SPALTE, BILD_MELDUNG, BEISPIEL_VERDECKT,
} from '../webapp/js/csv.js';
// Geprüft wird mit den ORIGINALEN aus shared/ (die Kopien in der Web-App sind laut statisch.test.mjs Byte für Byte gleich).
import { BILDZEICHEN, bildzeichen } from '../../shared/bildzeichen.js';
import { erstelleListe, oeffneListe, zugangAusEintrag } from '../../shared/bycs-liste.js';
import { neuerSchluessel, entschluesseln } from '../../shared/bycs-karte.js';

/** Liste lesen, Karten bauen und Bildzeichen zuteilen – so, wie es die Seite tut. */
function lade(eingabe, opt = {}) {
  const liste = leseListe(eingabe);
  const karten = baueKarten(liste.zeilen, liste.kopfIndex, liste.zuordnung);
  const ergebnis = teileBildzeichenZu(karten, opt);
  return { liste, karten, ergebnis };
}

/** Klasse mit n erfundenen Kindern als CSV-Zeilen (ohne Kopfzeile). */
const kinderZeilen = (n, klasse = '5a', bild = () => '') => Array.from({ length: n }, (_, i) => `Kind${i + 1};Beispiel;${klasse};${klasse}.kind${i + 1};Pw-${klasse}-${i + 1}-x;${bild(i)}`);

/** Vorhersagbarer "Zufall" für Tests: zählt einfach hoch. */
const zaehler = () => { let n = 0; return (puffer) => { puffer[0] = n++; }; };

test('Spalte erkennen: übliche Überschriften für das Bildzeichen – aber nicht „Bildungsgang“', () => {
  for (const titel of ['Bildzeichen', 'BILDZEICHEN', 'Bild', 'bild', 'Bilder', 'Symbol', 'Emoji', 'Emojis', 'Geheimes Bild', 'Geheimbild', 'Geheimzeichen',
    'Bild-Nr', 'Bildnummer', 'Bildname', 'Piktogramm', 'Bildzeichen (Nummer)', 'Emoji des Kindes', 'Symbol für den PC']) {
    assert.equal(rolleVonUeberschrift(titel).rolle, 'bild', `„${titel}“ -> Bildzeichen`);
  }
  for (const titel of ['Bildungsgang', 'Bildung', 'Name', 'Kennung', 'Passwort', 'E-Mail', 'Bemerkung']) {
    assert.notEqual(rolleVonUeberschrift(titel).rolle, 'bild', `„${titel}“ ist kein Bildzeichen`);
  }
  assert.ok(ROLLEN.includes('bild'));
  assert.equal(ROLLEN_NAME.bild, 'Bildzeichen', 'so heißt die Bedeutung in der Spalten-Zuordnung');
  assert.deepEqual(ordneZu(['Vorname', 'Nachname', 'Klasse', 'Kennung', 'Passwort', 'Bildzeichen']).zuordnung,
    { name: -1, vorname: 0, nachname: 1, klasse: 2, kennung: 3, passwort: 4, bild: 5 });
  // Ohne Bildzeichen-Spalte ist die Liste so sicher erkannt wie bisher; mit ihr ebenfalls.
  assert.equal(leseListe('Name;Kennung;Passwort;Emoji\r\nMax Muster;max.muster;Geheim-1;Zebra\r\n').sicher, true);
  // Von Hand: "Bildzeichen" ist wählbar und darf – wie jede Bedeutung – nur einmal vergeben sein.
  assert.deepEqual(pruefeZuordnung({ name: 0, vorname: -1, nachname: -1, klasse: -1, kennung: 1, passwort: 2, bild: 3 }), []);
  assert.deepEqual(pruefeZuordnung({ name: 0, vorname: -1, nachname: -1, klasse: -1, kennung: 1, passwort: 2, bild: 2 }), ['Spalte 3 ist zweimal vergeben (Passwort und Bildzeichen).']);
});

test('Werte lesen: Nummer, Name (auch ohne Umlaute), Emoji und Dateiname', () => {
  const { karten, ergebnis } = lade([
    'Name;Klasse;Kennung;Passwort;Bildzeichen',
    'Kind Eins;5a;k1;Pw-1;12',
    'Kind Zwei;5a;k2;Pw-2;Löwe',
    'Kind Drei;5a;k3;Pw-3;loewe',
    'Kind Vier;5a;k4;Pw-4;🦓',
    'Kind Fünf;5a;k5;Pw-5;1f418.svg',
    'Kind Sechs;5a;k6;Pw-6; fussball ',
    'Kind Sieben;5a;k7;Pw-7;☀️',
  ].join('\r\n'));
  assert.deepEqual(karten.map((k) => bildzeichen(k.bild)?.name), ['Zebra', 'Löwe', 'Löwe', 'Zebra', 'Elefant', 'Fußball', 'Sonne']);
  assert.ok(karten.every((k) => !k.bildNeu), 'nichts wurde neu zugeteilt');
  assert.equal(ergebnis.neu, 0);
  assert.equal(ergebnis.unbekannt, 0);
  // Doppelte in derselben Klasse: Hinweis an beiden Zeilen, kein Fehler – gedruckt wird trotzdem
  assert.deepEqual(karten[1].bildHinweise, ['Dasselbe Bildzeichen hat in dieser Klasse auch Zeile 4']);
  assert.deepEqual(karten[2].bildHinweise, ['Dasselbe Bildzeichen hat in dieser Klasse auch Zeile 3']);
  assert.deepEqual(karten[0].bildHinweise, ['Dasselbe Bildzeichen hat in dieser Klasse auch Zeile 5']);
  assert.ok(karten.every((k) => k.fehler.length === 0 && k.hinweise.length === 0), 'Bildzeichen machen keine Fehler und keine allgemeinen Hinweise');
  assert.equal(ergebnis.doppelt, 4);
});

test('Unbekannter Wert: Hinweis an der Zeile (ohne den Inhalt der Zelle zu nennen), nichts wird ersetzt', () => {
  const geheim = 'Pw-Geheim-4711';
  const { karten, ergebnis } = lade([
    'Name;Klasse;Kennung;Passwort;Bild',
    'Kind Eins;5a;k1;Pw-1;Schwein',
    `Kind Zwei;5a;k2;Pw-2;${geheim}`,
    'Kind Drei;5a;k3;Pw-3;51',
    'Kind Vier;5a;k4;Pw-4;',
  ].join('\r\n'), { zufall: zaehler() });
  for (const k of karten.slice(0, 3)) {
    assert.equal(k.bild, null, `Zeile ${k.zeile}: kein Bildzeichen – auch kein zufälliges`);
    assert.equal(k.bildNeu, false);
    assert.deepEqual(k.bildHinweise, [BILD_MELDUNG.unbekannt]);
    assert.ok(!k.bildHinweise.join(' ').includes(geheim) && !k.bildHinweise.join(' ').includes('Schwein'), 'der Inhalt der Zelle steht nicht im Hinweis');
  }
  assert.match(BILD_MELDUNG.unbekannt, /keines der 50 Bildzeichen/);
  assert.ok(bildzeichen(karten[3].bild) && karten[3].bildNeu, 'die leere Zelle bekommt ein Bildzeichen');
  assert.deepEqual([ergebnis.unbekannt, ergebnis.neu], [3, 1]);
  // Auch in der Spalten-Übersicht erscheint nie der Inhalt der Zelle, nur der Name eines der 50 Bilder.
  const { liste } = lade(`Name;Kennung;Passwort;Bild\r\nKind;k1;Pw-1;${geheim}\r\n`);
  assert.equal(beschreibeSpalten(liste.zeilen, liste.kopfIndex, liste.zuordnung)[3].beispiel, 'unbekannt');
  const { liste: mitZebra } = lade('Name;Kennung;Passwort;Bild\r\nKind;k1;Pw-1;12\r\n');
  assert.equal(beschreibeSpalten(mitZebra.zeilen, mitZebra.kopfIndex, mitZebra.zuordnung)[3].beispiel, 'Zebra');
  assert.equal(beschreibeSpalten(mitZebra.zeilen, mitZebra.kopfIndex, mitZebra.zuordnung)[2].beispiel, BEISPIEL_VERDECKT);
});

test('Zuteilen: je Klasse ohne Doppelte, vorhandene Bildzeichen der Klasse werden gemieden – mit echtem Zufall, 200 Durchläufe', () => {
  const vorgegeben = ['Elefant', 'Zebra', '3', '🐧'];
  const zeilen = [
    'Vorname;Nachname;Klasse;Kennung;Passwort;Bildzeichen',
    ...kinderZeilen(30, '5a', (i) => vorgegeben[i] ?? ''),
    ...kinderZeilen(46, '5b', (i) => (i < 2 ? 'Haus' : '')),
    ...kinderZeilen(5, '', () => ''),
  ];
  for (let lauf = 0; lauf < 200; lauf++) {
    const { karten, ergebnis } = lade(zeilen.join('\r\n'));
    const klasse = (name) => karten.filter((k) => k.klasse === name);
    // 5a: 4 vorgegeben + 26 neu, alle verschieden, die vorgegebenen bleiben
    assert.deepEqual(klasse('5a').slice(0, 4).map((k) => bildzeichen(k.bild).name), ['Elefant', 'Zebra', 'Löwe', 'Pinguin']);
    assert.equal(new Set(klasse('5a').map((k) => k.bild)).size, 30, '5a: keine Doppelten');
    // 5b: "Haus" ist zweimal vorgegeben (Hinweis), die 44 neuen sind untereinander verschieden und nie "Haus"
    const neu5b = klasse('5b').filter((k) => k.bildNeu);
    assert.equal(neu5b.length, 44);
    assert.equal(new Set(neu5b.map((k) => k.bild)).size, 44);
    assert.ok(!neu5b.some((k) => k.bild === 50), 'das vorhandene Bildzeichen wird gemieden');
    assert.equal(klasse('5b').filter((k) => k.bildHinweise.length).length, 2, 'nur die beiden vorgegebenen „Haus“ haben einen Hinweis');
    // ohne Klasse: eigene Gruppe, ebenfalls ohne Doppelte
    assert.equal(new Set(klasse('').map((k) => k.bild)).size, 5);
    assert.ok(karten.every((k) => bildzeichen(k.bild)));
    assert.equal(ergebnis.neu, 26 + 44 + 5);
    assert.deepEqual(ergebnis.hinweise, []);
  }
});

test('Zuteilen: Klassen ab 51 Kindern – erst alle 50, dann Doppelte mit Hinweis; Zeilen mit Fehlern bekommen keines', () => {
  const { karten, ergebnis } = lade(['Vorname;Nachname;Klasse;Kennung;Passwort', ...kinderZeilen(53, '7c').map((z) => z.replace(/;$/, '')), 'Ohne;Passwort;7c;7c.ohne;'].join('\r\n'));
  const ok = karten.filter((k) => k.fehler.length === 0);
  assert.equal(ok.length, 53);
  assert.equal(new Set(ok.slice(0, 50).map((k) => k.bild)).size, 50, 'die ersten 50 sind alle verschieden');
  assert.equal(ok.filter((k) => k.bildHinweise.length).length, 6, 'genau 3 Bildzeichen doppelt -> 6 Zeilen mit Hinweis');
  assert.match(ergebnis.hinweise.join(' '), /In der Klasse „7c“ stehen 53 Kinder – mehr, als es Bildzeichen gibt \(50\)/);
  const mitFehler = karten.find((k) => k.fehler.length);
  assert.equal(mitFehler.bild, null, 'eine Zeile mit Fehler (wird nicht gedruckt) bekommt kein Bildzeichen');
});

test('Zuteilen: Wird die Liste neu aufgebaut (andere Spalten-Zuordnung), behält jedes Kind sein Bildzeichen', () => {
  const csv = ['Vorname;Nachname;Klasse;Kennung;Passwort', ...kinderZeilen(20, '3b').map((z) => z.replace(/;$/, ''))].join('\r\n');
  const gemerkt = new Map();
  const erst = lade(csv, { gemerkt });
  const vorher = erst.karten.map((k) => k.bild);
  assert.equal(gemerkt.size, 20);
  // gleicher Aufbau noch einmal -> gleiche Bilder
  assert.deepEqual(lade(csv, { gemerkt }).karten.map((k) => k.bild), vorher);
  // ohne Klassen-Spalte (z. B. Zuordnung geändert): alle in einer Gruppe, die Bilder bleiben
  const liste = leseListe(csv);
  const ohneKlasse = baueKarten(liste.zeilen, liste.kopfIndex, { ...liste.zuordnung, klasse: -1 });
  teileBildzeichenZu(ohneKlasse, { gemerkt });
  assert.deepEqual(ohneKlasse.map((k) => k.bild), vorher);
  // ohne gemerkte Bilder wird neu gewürfelt (Gegenprobe: die Prüfung oben ist nicht zufällig richtig)
  const neuGewuerfelt = Array.from({ length: 5 }, () => lade(csv).karten.map((k) => k.bild).join());
  assert.ok(neuGewuerfelt.some((b) => b !== vorher.join()));
});

test('Liste mit Bildzeichen speichern: alles bleibt, wie es war – nur die Bildzeichen kommen dazu; UTF-8 mit BOM; Rundweg mit Umlauten', () => {
  const original = [
    'Klassenliste 4a;;;;',
    'Vorname;Nachname;Klasse;Kennung;Passwort',
    'Jürgen;Müßig;4a;juergen.muessig;Löwe=Brücke8',
    'Çağla;Özdemir;4a;cagla.oezdemir;"Semi;kolon""55"',
    ';;;;',
    'Änne;Weiß;4a;aenne.weiss; Rand-Pw ',
    'Ohne;Kennung;4a;;Pw-ohne',
  ].join('\r\n') + '\r\n';
  const { liste, karten } = lade(original);
  const bytes = listeMitBildzeichen(liste, karten);
  assert.deepEqual([...bytes.subarray(0, 3)], [0xEF, 0xBB, 0xBF], 'Kennzeichen für UTF-8 am Anfang – daran erkennt Excel die Umlaute');
  const text = new TextDecoder().decode(bytes.subarray(3));
  const zeilen = text.split('\r\n');
  const name = (k) => bildzeichen(k.bild).name;
  assert.deepEqual(zeilen, [
    'Klassenliste 4a;;;;;',
    'Vorname;Nachname;Klasse;Kennung;Passwort;Bildzeichen',
    `Jürgen;Müßig;4a;juergen.muessig;Löwe=Brücke8;${name(karten[0])}`,
    `Çağla;Özdemir;4a;cagla.oezdemir;"Semi;kolon""55";${name(karten[1])}`,
    ';;;;',
    `Änne;Weiß;4a;aenne.weiss;" Rand-Pw ";${name(karten[2])}`,
    'Ohne;Kennung;4a;;Pw-ohne;',
    '',
  ], 'dieselben Zeilen, Spalten und Trennzeichen; neue Spalte am Ende; die Zeile mit Fehler bekommt kein Bildzeichen');
  assert.equal(BILD_SPALTE, 'Bildzeichen');

  // Rundweg: die gespeicherte Datei wieder laden -> dieselben Bildzeichen, nichts mehr neu, dieselben Zugangsdaten
  const wieder = lade(bytes);
  assert.equal(wieder.liste.kodierung, 'UTF-8');
  assert.equal(wieder.liste.sicher, true);
  assert.equal(wieder.liste.zuordnung.bild, 5);
  assert.deepEqual(wieder.karten.map((k) => [k.zeile, k.name, k.kennung, k.passwort, k.bild]), karten.map((k) => [k.zeile, k.name, k.kennung, k.passwort, k.bild]));
  assert.equal(wieder.ergebnis.neu, 0, 'beim zweiten Laden wird nichts neu zugeteilt');
  assert.ok(wieder.karten.filter((k) => k.fehler.length === 0).every((k) => !k.bildNeu && bildzeichen(k.bild)));
  // Speichert man die geladene Datei noch einmal, kommt genau dieselbe Datei heraus.
  assert.deepEqual(listeMitBildzeichen(wieder.liste, wieder.karten), bytes);

  // Alle 50 Namen (mit Umlauten und ß) überstehen den Weg über die Datei – auch wenn Excel sie später als Windows-1252 speichert.
  const alle = ['Name;Kennung;Passwort;Bildzeichen', ...BILDZEICHEN.map((b, i) => `Kind ${i};k${i};Pw-${i};${b.name}`)].join('\r\n');
  const gespeichert = listeMitBildzeichen(lade(alle).liste, lade(alle).karten);
  assert.deepEqual(lade(gespeichert).karten.map((k) => k.bild), BILDZEICHEN.map((b) => b.nr));
  const alsWindows = Uint8Array.from(Array.from(new TextDecoder().decode(gespeichert.subarray(3)), (c) => (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 0x3F)));
  assert.equal(dekodiere(alsWindows).kodierung, 'Windows-1252');
  assert.deepEqual(lade(alsWindows).karten.map((k) => k.bild), BILDZEICHEN.map((b) => b.nr));
});

test('Liste mit Bildzeichen speichern: vorhandene Spalte wird nur in leeren Zellen gefüllt; Komma, Tabulator; ohne Überschriften', () => {
  // vorhandene Spalte (mittendrin), ein unbekannter Eintrag bleibt stehen
  const { liste, karten } = lade('Name,Bild,Kennung,Passwort\nKind Eins,Zebra,k1,Pw-1\nKind Zwei,,k2,Pw-2\nKind Drei,Schwein,k3,Pw-3\n');
  const text = new TextDecoder().decode(listeMitBildzeichen(liste, karten).subarray(3));
  assert.equal(text, `Name,Bild,Kennung,Passwort\r\nKind Eins,Zebra,k1,Pw-1\r\nKind Zwei,${bildzeichen(karten[1].bild).name},k2,Pw-2\r\nKind Drei,Schwein,k3,Pw-3\r\n`);
  // Tabulator (aus der Tabellenkalkulation kopiert)
  const tab = lade('Name\tKennung\tPasswort\nKind Eins\tk1\tPw-1\n');
  assert.equal(new TextDecoder().decode(listeMitBildzeichen(tab.liste, tab.karten).subarray(3)), `Name\tKennung\tPasswort\tBildzeichen\r\nKind Eins\tk1\tPw-1\t${bildzeichen(tab.karten[0].bild).name}\r\n`);
  // ohne Überschriften (Spalten von Hand zugeordnet): keine Überschrift, nur die Werte
  const ohne = leseListe('Kind Eins;k1;Pw-1\r\nKind Zwei;k2;Pw-2\r\n');
  const zuordnung = { ...ohne.zuordnung, name: 0, kennung: 1, passwort: 2 };
  const k = baueKarten(ohne.zeilen, -1, zuordnung);
  teileBildzeichenZu(k);
  const ohneText = new TextDecoder().decode(listeMitBildzeichen({ ...ohne, kopfIndex: -1, zuordnung }, k).subarray(3));
  assert.deepEqual(ohneText.split('\r\n'), [`Kind Eins;k1;Pw-1;${bildzeichen(k[0].bild).name}`, `Kind Zwei;k2;Pw-2;${bildzeichen(k[1].bild).name}`, '']);
  assert.equal(dateinameMitBildzeichen('klasse-5a.csv'), 'klasse-5a mit Bildzeichen.csv');
  assert.equal(dateinameMitBildzeichen('klasse-5a mit Bildzeichen.csv'), 'klasse-5a mit Bildzeichen.csv', 'kein doppelter Zusatz beim nächsten Speichern');
  assert.equal(dateinameMitBildzeichen(null), 'Klassenliste mit Bildzeichen.csv');
  assert.equal(dateinameMitBildzeichen('Klasse 4b.TSV'), 'Klasse 4b mit Bildzeichen.tsv', 'die Endung bleibt');
  assert.equal(dateinameMitBildzeichen('liste.txt'), 'liste mit Bildzeichen.txt');
});

test('PC-Liste: genau die richtigen Kinder mit ihren Bildzeichen und Karten; lässt sich mit dem Schlüssel öffnen', async () => {
  const schluessel = neuerSchluessel();
  const { karten } = lade([
    'Vorname;Nachname;Klasse;Kennung;Passwort;Bildzeichen',
    'Jürgen;Müßig;4a;juergen.muessig;Löwe=Brücke8;Elefant',
    ';;4a;ohne.name;Pw-ohne-name;',
    'Mia;Musterfrau;4a;mia.musterfrau;Apfel-Wolke-27;',
    'Tom;Tester;4b;tom.tester;Regen+Bogen7;Schwein',
    'Ben;Beispiel;4b;;Pw-ohne-kennung;Zebra',
    'Lea;Leer;4b;lea.leer;" Rand-Pw ";7',
  ].join('\r\n'));
  const { kinder, ausgelassen } = kinderFuerPcListe(karten);
  assert.deepEqual(kinder.map((k) => [k.name, k.klasse, k.kennung, k.bild]), [
    ['Jürgen Müßig', '4a', 'juergen.muessig', 1],
    ['Mia Musterfrau', '4a', 'mia.musterfrau', karten[2].bild],
    ['Lea Leer', '4b', 'lea.leer', 7],
  ]);
  assert.deepEqual(ausgelassen, [{ zeile: 3, grund: 'kein Name' }, { zeile: 5, grund: 'kein gültiges Bildzeichen' }], 'die Zeile mit Fehler (ohne Kennung) steht ohnehin rot in der Tabelle');

  const text = await erstelleListe(kinder, schluessel);
  const geoeffnet = await oeffneListe(text, schluessel);
  assert.deepEqual(geoeffnet.eintraege.map((e) => [e.name, e.klasse, e.kennung, e.bild]), kinder.map((k) => [k.name, k.klasse, k.kennung, k.bild]));
  for (const [i, e] of geoeffnet.eintraege.entries()) {
    assert.deepEqual(await zugangAusEintrag(e, schluessel), { u: kinder[i].kennung, p: kinder[i].passwort });
    assert.deepEqual(await entschluesseln(e.karte, schluessel), { u: kinder[i].kennung, p: kinder[i].passwort }, 'die Karte im Eintrag ist eine gewöhnliche BYCS1-Karte');
  }
  assert.equal(kinder[2].passwort, ' Rand-Pw ', 'das Passwort bleibt genau so, wie es in der Liste steht');

  // eine Bezeichnung für die ganze Liste (keine Klassen-Spalte) – leer heißt: keine Gruppen
  assert.deepEqual(kinderFuerPcListe(karten, { bezeichnung: ' Computerraum 2 ' }).kinder.map((k) => k.klasse), ['Computerraum 2', 'Computerraum 2', 'Computerraum 2']);
  assert.deepEqual(kinderFuerPcListe(karten, { bezeichnung: '' }).kinder.map((k) => k.klasse), ['', '', '']);
});

test('PC-Liste: Dateiname mit Klasse bzw. Datum und Schlüssel-Kennung, ohne Zeichen, die Windows nicht erlaubt', () => {
  const tag = new Date(2026, 11, 2, 9, 30);
  assert.equal(pcListenDateiname([{ klasse: '4a' }, { klasse: '4a' }], 'AB12', tag), 'PC-Liste 4a (AB12).bycsliste');
  assert.equal(pcListenDateiname([{ klasse: '4a' }, { klasse: '4b' }], 'AB12', tag), 'PC-Liste 2026-12-02 (AB12).bycsliste');
  assert.equal(pcListenDateiname([{ klasse: '' }], 'AB12', tag), 'PC-Liste 2026-12-02 (AB12).bycsliste');
  assert.equal(pcListenDateiname([{ klasse: 'Gruppe 3/4: "Blau"' }], 'AB12', tag), 'PC-Liste Gruppe 3-4- -Blau- (AB12).bycsliste');
  assert.equal(pcListenDateiname([{ klasse: '..\\..\\x' }], 'AB12', tag), 'PC-Liste -..-x (AB12).bycsliste');
});
