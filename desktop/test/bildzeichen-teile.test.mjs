// Bausteine der Bildzeichen-Anmeldung – ohne Electron geprüft (mit verstellbaren Uhren).
// Im echten Programm prüft das bildzeichen-programm.test.mjs.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { neuerSchluessel, schluesselKennung } from '../../shared/bycs-karte.js';
import { erstelleListe } from '../../shared/bycs-liste.js';
import { BILDZEICHEN } from '../../shared/bildzeichen.js';
import { erstelleBildzeichenAnmeldung, listenFehlerText } from '../src/main/bildzeichen-anmeldung.js';
import { erstelleBildzeichenZaehler } from '../src/main/bildzeichen-zaehler.js';
import { leiteSchluesselAb } from '../src/main/geschuetzte-datei.js';
import { erstelleLehrkraftPin, pinFehler } from '../src/main/lehrkraft-pin.js';
import { erstellePcListen } from '../src/main/pc-listen.js';
import { erstelleUhr, restText } from '../src/main/uhr.js';

/** Uhren zum Verstellen: mono = Programm-Uhr, wand = Uhr des Computers. */
function testUhr() {
  const t = { mono: 1000, wand: Date.UTC(2026, 11, 2, 8, 0, 0) };
  const uhr = erstelleUhr({ mono: () => t.mono, wand: () => t.wand });
  return { t, uhr, vergeht: (ms) => { t.mono += ms; t.wand += ms; } };
}

const ordnerFuerTest = () => mkdtemp(path.join(tmpdir(), 'bycs-bildzeichen-teile-'));
const MIN = 60 * 1000;

const KINDER = [
  { kennung: 'anna.a', passwort: 'Pw-Anna-1', name: 'Anna', klasse: '3a', bild: 1 },
  { kennung: 'ben.b', passwort: 'Pw-Ben-2', name: 'Ben', klasse: '3a', bild: 2 },
  { kennung: 'cem.c', passwort: 'Pw-Cem-3', name: 'Cem', klasse: '3b', bild: 3 },
];

describe('Uhr für Wartezeiten', () => {
  it('zur Laufzeit zählt nur die Programm-Uhr – Verstellen der Computer-Uhr ändert nichts', () => {
    const { t, uhr } = testUhr();
    const ende = uhr.endeIn(5 * MIN);
    t.wand += 60 * MIN; // Uhr vorgestellt
    assert.equal(uhr.restMs(ende), 5 * MIN);
    t.mono += 2 * MIN;
    assert.equal(uhr.restMs(ende), 3 * MIN);
  });

  it('über einen Neustart: vergangene Zeit zählt, eine zurückgestellte Uhr verlängert höchstens', () => {
    const { t, uhr } = testUhr();
    const gespeichert = uhr.alsSpeicher(uhr.endeIn(5 * MIN));
    assert.deepEqual(gespeichert, { restMs: 5 * MIN, um: t.wand });
    // neuer Programmlauf: Programm-Uhr beginnt von vorn
    const s = { mono: 7, wand: t.wand + 2 * MIN };
    const neu = erstelleUhr({ mono: () => s.mono, wand: () => s.wand });
    assert.equal(neu.restMs(neu.ausSpeicher(gespeichert, 5 * MIN)), 3 * MIN);
    s.wand = t.wand - 24 * 60 * MIN; // Uhr um einen Tag zurückgestellt
    assert.equal(neu.restMs(neu.ausSpeicher(gespeichert, 5 * MIN)), 5 * MIN, 'zurückgestellt: die Pause zählt nicht');
    // eine veränderte Datei kann keine ewige Wartezeit erzeugen
    assert.equal(neu.restMs(neu.ausSpeicher({ restMs: 10 ** 12, um: s.wand }, 5 * MIN)), 5 * MIN);
    assert.equal(neu.ausSpeicher({ restMs: 'x', um: 1 }, 5 * MIN), 0);
    assert.equal(neu.ausSpeicher(null, 5 * MIN), 0);
  });

  it('Restzeit in Worten', () => {
    assert.equal(restText(5 * MIN), 'noch 5 Minuten');
    assert.equal(restText(4 * MIN + 1), 'noch 5 Minuten');
    assert.equal(restText(61 * 1000), 'noch 2 Minuten');
    assert.equal(restText(60 * 1000), 'noch 1 Minute');
    assert.equal(restText(30 * 1000), 'noch 30 Sekunden');
    assert.equal(restText(400), 'noch 1 Sekunde');
  });
});

describe('Zähler der falschen Bildzeichen', () => {
  it('3 falsch -> 5 Minuten warten, 6 falsch -> gesperrt bis zum Entsperren; richtig setzt zurück', async () => {
    const ordner = await ordnerFuerTest();
    try {
      const schluessel = neuerSchluessel();
      const { uhr, vergeht } = testUhr();
      const z = erstelleBildzeichenZaehler({ ordner, uhr });
      assert.equal(await z.lade(schluessel, { listeVorhanden: false }), 'LEER');
      assert.equal(z.stand('anna.a').art, 'FREI');
      assert.equal((await z.falsch('anna.a')).art, 'FREI');
      assert.equal((await z.falsch('Anna.A ')).art, 'FREI', 'Schreibweise der Kennung spielt keine Rolle');
      const dritte = await z.falsch('anna.a');
      assert.equal(dritte.art, 'WARTEN');
      assert.equal(dritte.restMs, 5 * MIN);
      assert.equal(z.stand('ben.b').art, 'FREI', 'die anderen Kinder sind nicht betroffen');
      vergeht(5 * MIN - 1);
      assert.equal(z.stand('anna.a').art, 'WARTEN');
      vergeht(1);
      assert.equal(z.stand('anna.a').art, 'FREI');
      await z.falsch('anna.a');
      await z.falsch('anna.a');
      assert.equal((await z.falsch('anna.a')).art, 'GESPERRT', 'insgesamt 6 falsch');
      vergeht(24 * 60 * MIN);
      assert.equal(z.stand('anna.a').art, 'GESPERRT', 'bleibt gesperrt, egal wie lange');
      await z.entsperre('anna.a');
      assert.equal(z.stand('anna.a').art, 'FREI');

      // richtig setzt alles zurück
      await z.falsch('ben.b');
      await z.falsch('ben.b');
      await z.richtig('ben.b');
      await z.falsch('ben.b');
      await z.falsch('ben.b');
      assert.equal(z.stand('ben.b').art, 'FREI', 'nach dem richtigen Bild zählt es von vorn');
    } finally {
      await rm(ordner, { recursive: true, force: true });
    }
  });

  it('bleibt über einen Neustart erhalten – ohne Namen und Kennungen in der Datei', async () => {
    const ordner = await ordnerFuerTest();
    try {
      const schluessel = neuerSchluessel();
      const { t, uhr } = testUhr();
      const z = erstelleBildzeichenZaehler({ ordner, uhr });
      await z.lade(schluessel, { listeVorhanden: false });
      for (let i = 0; i < 3; i++) await z.falsch('anna.a');
      for (let i = 0; i < 6; i++) await z.falsch('ben.b');
      const roh = readFileSync(z.datei, 'utf8');
      assert.ok(!/anna|ben/i.test(roh), 'keine Kennungen in der Datei');

      // Neustart eine Minute später (Programm-Uhr beginnt von vorn)
      const s = { mono: 5, wand: t.wand + MIN };
      const z2 = erstelleBildzeichenZaehler({ ordner, uhr: erstelleUhr({ mono: () => s.mono, wand: () => s.wand }) });
      assert.equal(await z2.lade(schluessel, { listeVorhanden: true }), 'OK');
      assert.deepEqual(z2.stand('anna.a'), { art: 'WARTEN', restMs: 4 * MIN, gesamt: 3 });
      assert.equal(z2.stand('ben.b').art, 'GESPERRT');
      assert.equal(z2.stand('cem.c').art, 'FREI');
      // Uhr zurückgestellt und neu gestartet: Die Wartezeit wird dadurch nicht kürzer
      s.wand = t.wand - 60 * MIN;
      const z3 = erstelleBildzeichenZaehler({ ordner, uhr: erstelleUhr({ mono: () => s.mono, wand: () => s.wand }) });
      await z3.lade(schluessel, { listeVorhanden: true });
      assert.equal(z3.stand('anna.a').restMs, 5 * MIN);
    } finally {
      await rm(ordner, { recursive: true, force: true });
    }
  });

  it('Datei gelöscht, verändert oder mit fremdem Schlüssel versiegelt: alle gesperrt, bis die Lehrkraft entsperrt', async () => {
    const ordner = await ordnerFuerTest();
    try {
      const schluessel = neuerSchluessel();
      const { uhr } = testUhr();
      const z = erstelleBildzeichenZaehler({ ordner, uhr });
      await z.lade(schluessel, { listeVorhanden: false });
      for (let i = 0; i < 2; i++) await z.falsch('anna.a');

      // verändert: Zähler auf null gesetzt, Siegel passt nicht mehr
      const huelle = JSON.parse(readFileSync(z.datei, 'utf8'));
      writeFileSync(z.datei, JSON.stringify({ ...huelle, inhalt: JSON.stringify({ allesGesperrt: false, kinder: {} }) }));
      const z2 = erstelleBildzeichenZaehler({ ordner, uhr });
      assert.equal(await z2.lade(schluessel, { listeVorhanden: true }), 'UNGUELTIG');
      assert.equal(z2.stand('cem.c').art, 'GESPERRT');
      assert.equal(z2.istAllesGesperrt(), true);
      // auch nach einem weiteren Neustart (der Zustand wurde gespeichert)
      const z3 = erstelleBildzeichenZaehler({ ordner, uhr });
      assert.equal(await z3.lade(schluessel, { listeVorhanden: true }), 'OK');
      assert.equal(z3.stand('cem.c').art, 'GESPERRT');
      await z3.entsperreAlle();
      assert.equal(z3.stand('cem.c').art, 'FREI');

      // gelöscht, obwohl eine Liste da ist
      await rm(z3.datei);
      const z4 = erstelleBildzeichenZaehler({ ordner, uhr });
      assert.equal(await z4.lade(schluessel, { listeVorhanden: true }), 'FEHLT');
      assert.equal(z4.stand('anna.a').art, 'GESPERRT');

      // anderer Schul-Schlüssel
      const z5 = erstelleBildzeichenZaehler({ ordner, uhr });
      assert.equal(await z5.lade(neuerSchluessel(), { listeVorhanden: true }), 'UNGUELTIG');
    } finally {
      await rm(ordner, { recursive: true, force: true });
    }
  });
});

describe('Lehrkraft-PIN', () => {
  it('Regeln für die PIN', () => {
    assert.equal(pinFehler('482915'), null);
    assert.equal(pinFehler('48291573', '48291573'), null);
    assert.equal(pinFehler(''), 'LEER');
    assert.equal(pinFehler('12345'), 'ZU_KURZ');
    assert.equal(pinFehler('48a915'), 'NUR_ZIFFERN');
    assert.equal(pinFehler('4829 15'), 'NUR_ZIFFERN');
    for (const leicht of ['123456', '111111', '987654', '890123', '0000000']) assert.equal(pinFehler(leicht), 'ZU_EINFACH', leicht);
    assert.equal(pinFehler('482915', '482916'), 'UNGLEICH');
    assert.equal(pinFehler('4'.repeat(10) + '82915'.repeat(3)), 'ZU_LANG');
  });

  it('nur als langsamer, gesalzener Hash gespeichert; 5 Fehler -> 5 Minuten warten, auch nach einem Neustart', async () => {
    const ordner = await ordnerFuerTest();
    try {
      const schluessel = neuerSchluessel();
      const { t, uhr, vergeht } = testUhr();
      const p = erstelleLehrkraftPin({ ordner, uhr });
      assert.equal(await p.lade(schluessel), 'KEINE');
      assert.equal(await p.setze('482915'), true);
      const roh = readFileSync(p.datei, 'utf8');
      assert.ok(!roh.includes('482915'));
      const inhalt = JSON.parse(JSON.parse(roh).inhalt);
      assert.equal(inhalt.verfahren, 'scrypt');
      assert.ok(inhalt.N >= 2 ** 15);
      assert.ok(Buffer.from(inhalt.salz, 'base64url').length >= 16);
      if (process.platform !== 'win32') assert.equal((await import('node:fs')).statSync(p.datei).mode & 0o077, 0);

      assert.deepEqual(await p.pruefe('482915'), { ok: true });
      assert.deepEqual(await p.pruefe('482916'), { ok: false, grund: 'FALSCH', uebrig: 4 });
      for (let i = 0; i < 3; i++) await p.pruefe('000001');
      const fuenfte = await p.pruefe('000002');
      assert.equal(fuenfte.grund, 'WARTEN');
      assert.equal(fuenfte.wartenMs, 5 * MIN);
      assert.equal((await p.pruefe('482915')).grund, 'WARTEN', 'auch die richtige PIN zählt während der Wartezeit nicht');

      // Neustart nach 1 Minute: es bleiben 4 Minuten
      vergeht(MIN);
      const s = { mono: 3, wand: t.wand };
      const p2 = erstelleLehrkraftPin({ ordner, uhr: erstelleUhr({ mono: () => s.mono, wand: () => s.wand }) });
      assert.equal(await p2.lade(schluessel), 'OK');
      assert.equal(p2.stand().wartenMs, 4 * MIN);
      s.mono += 4 * MIN;
      assert.deepEqual(await p2.pruefe('482915'), { ok: true });
    } finally {
      await rm(ordner, { recursive: true, force: true });
    }
  });

  it('viele Eingaben gleichzeitig werden nacheinander geprüft – nach 5 ist Schluss', async () => {
    const ordner = await ordnerFuerTest();
    try {
      const schluessel = neuerSchluessel();
      const { uhr } = testUhr();
      const p = erstelleLehrkraftPin({ ordner, uhr });
      await p.lade(schluessel);
      await p.setze('482915');
      const ergebnisse = await Promise.all(Array.from({ length: 12 }, (_x, i) => p.pruefe(String(100000 + i * 7919))));
      assert.equal(ergebnisse.filter((e) => e.grund === 'FALSCH').length, 4);
      assert.equal(ergebnisse.filter((e) => e.grund === 'WARTEN').length, 8);
    } finally {
      await rm(ordner, { recursive: true, force: true });
    }
  });

  it('eine veränderte PIN-Datei oder ein anderer Schul-Schlüssel ergibt "keine gültige PIN"', async () => {
    const ordner = await ordnerFuerTest();
    try {
      const schluessel = neuerSchluessel();
      const { uhr } = testUhr();
      const p = erstelleLehrkraftPin({ ordner, uhr });
      await p.lade(schluessel);
      await p.setze('482915');
      for (let i = 0; i < 4; i++) await p.pruefe('000001');
      // Fehlversuche "löschen": Das Siegel passt nicht mehr
      const huelle = JSON.parse(readFileSync(p.datei, 'utf8'));
      const daten = JSON.parse(huelle.inhalt);
      writeFileSync(p.datei, JSON.stringify({ ...huelle, inhalt: JSON.stringify({ ...daten, fehler: 0 }) }));
      const p2 = erstelleLehrkraftPin({ ordner, uhr });
      assert.equal(await p2.lade(schluessel), 'UNGUELTIG');
      assert.equal((await p2.pruefe('482915')).grund, 'KEINE_PIN');
      // anderer Schlüssel
      writeFileSync(p.datei, JSON.stringify(huelle));
      assert.equal(await erstelleLehrkraftPin({ ordner, uhr }).lade(neuerSchluessel()), 'UNGUELTIG');
      assert.equal(await erstelleLehrkraftPin({ ordner, uhr }).lade(schluessel), 'OK');
    } finally {
      await rm(ordner, { recursive: true, force: true });
    }
  });
});

describe('PC-Listen auf dem Computer', () => {
  it('verschlüsselt gespeichert wie geladen, nur mit dem eigenen Schlüssel zu öffnen, mehrere Listen zusammengeführt', async () => {
    const ordner = await ordnerFuerTest();
    try {
      const schluessel = neuerSchluessel();
      const listeA = await erstelleListe(KINDER.slice(0, 2), schluessel);
      const listeB = await erstelleListe([KINDER[2], { ...KINDER[1], name: 'Ben (neu)' }], schluessel);
      const l = erstellePcListen({ ordner });
      assert.equal(await l.lade(schluessel), 'KEINE');
      await l.uebernimm(listeA, await l.oeffne(listeA, schluessel), 'ersetzen');
      await l.uebernimm(`\n${listeB}\n`, await l.oeffne(listeB, schluessel), 'hinzufuegen');
      assert.deepEqual(l.eintraege().map((e) => e.name), ['Anna', 'Ben (neu)', 'Cem']);
      const gespeichert = JSON.parse(readFileSync(l.datei, 'utf8'));
      assert.deepEqual(gespeichert.listen, [listeA, listeB], 'genau die geladenen (verschlüsselten) Texte');
      assert.ok(!/anna|Pw-Anna/i.test(readFileSync(l.datei, 'utf8')));

      const l2 = erstellePcListen({ ordner });
      assert.equal(await l2.lade(schluessel), 'OK');
      assert.equal(l2.eintraege().length, 3);
      assert.deepEqual(l2.uebersicht().map((u) => [u.nr, u.anzahl, u.klassen]), [[0, 2, ['3a']], [1, 2, ['3a', '3b']]]);
      await l2.entferne(1);
      assert.deepEqual(l2.eintraege().map((e) => e.name), ['Anna', 'Ben']);

      // fremder Schlüssel
      const fremd = await erstelleListe(KINDER, neuerSchluessel());
      await assert.rejects(() => l2.oeffne(fremd, schluessel), { code: 'ANDERER_SCHLUESSEL' });
      await assert.rejects(() => l2.oeffne('Milch, Brot', schluessel), { code: 'KEINE_LISTE' });
      const l3 = erstellePcListen({ ordner });
      assert.equal(await l3.lade(neuerSchluessel()), 'FEHLER');
      assert.equal(l3.fehler(), 'ANDERER_SCHLUESSEL');
      assert.equal(l3.eintraege().length, 0);
      await l2.entferne('alle');
      assert.equal(existsSync(l2.datei), false);
    } finally {
      await rm(ordner, { recursive: true, force: true });
    }
  });

  it('alle Fehler beim Laden ergeben eine verständliche deutsche Meldung', () => {
    for (const code of ['KEINE_LISTE', 'SCHLUESSEL_UNGUELTIG', 'ANDERER_SCHLUESSEL', 'BESCHAEDIGT', 'INHALT_UNGUELTIG', 'DOPPELT', 'UNBEKANNT']) {
      const text = listenFehlerText(code, { text: 'BYCSLISTE1:AAAA', kennung: 'ABCD' });
      assert.ok(text.length > 30 && !text.includes(code), code);
    }
    assert.match(listenFehlerText('ANDERER_SCHLUESSEL', { text: 'BYCSLISTE1:q83v', kennung: '1234' }), /Liste: Kennung ABCD, dieser Computer: Kennung 1234/);
    assert.match(listenFehlerText('KEINE_LISTE', { text: 'BYCS1:abc' }), /einzelne Anmeldekarte/);
  });
});

describe('Bildzeichen-Anmeldung (Zusammenspiel im Hauptprogramm)', () => {
  async function aufbau() {
    const ordner = await ordnerFuerTest();
    const schluessel = neuerSchluessel();
    const zeit = testUhr();
    const protokoll = [];
    const neu = () => erstelleBildzeichenAnmeldung({ ordner, uhr: zeit.uhr, schluesselKennung, protokoll: (s) => protokoll.push(s) });
    const bz = neu();
    await bz.starte(schluessel);
    return { ordner, schluessel, zeit, protokoll, bz, neu };
  }

  it('erste Einrichtung: PIN festlegen und Liste laden; das Startfenster sieht nur Klassen, Namen und neutrale Kennzahlen', async () => {
    const { ordner, schluessel, protokoll, bz } = await aufbau();
    try {
      const liste = await erstelleListe(KINDER, schluessel);
      assert.equal(bz.lehrkraftStand().einrichten, true);
      assert.equal((await bz.listeLaden(liste, 'ersetzen', '482915', '482916')).ok, false, 'PIN zweimal verschieden');
      assert.equal(bz.zustand().liste, false);
      const erg = await bz.listeLaden(liste, 'ersetzen', '482915', '482915');
      assert.equal(erg.ok, true, erg.meldung);
      assert.match(erg.meldung, /3 Kinder in 2 Klassen/);
      assert.deepEqual(bz.zustand(), { liste: true, kinder: 3, version: bz.zustand().version });

      const auswahl = bz.auswahl();
      assert.deepEqual(auswahl.klassen.map((k) => [k.name, k.kinder.map((c) => c.name)]), [['3a', ['Anna', 'Ben']], ['3b', ['Cem']]]);
      assert.deepEqual(auswahl.bilder.map((b) => b.nr), BILDZEICHEN.map((b) => b.nr));
      for (const k of auswahl.klassen) for (const c of k.kinder) assert.deepEqual(Object.keys(c).sort(), ['id', 'name']);
      const text = JSON.stringify(auswahl.klassen);
      for (const k of KINDER) assert.ok(!text.includes(k.kennung) && !text.includes(k.passwort));
      assert.ok(!/BYCS1:/.test(text));
      assert.ok(!protokoll.join('\n').match(/anna|ben|cem/i), 'keine Namen oder Kennungen im Protokoll');
      // neue Kennzahlen bei jedem Programmstart
      const zweiter = erstelleBildzeichenAnmeldung({ ordner, uhr: testUhr().uhr, schluesselKennung });
      await zweiter.starte(schluessel);
      assert.notEqual(zweiter.auswahl().klassen[0].kinder[0].id, auswahl.klassen[0].kinder[0].id);
    } finally {
      await rm(ordner, { recursive: true, force: true });
    }
  });

  it('gleiche Namen in einer Klasse: Die Lehrkraft wird beim Laden gewarnt', async () => {
    const { ordner, schluessel, bz } = await aufbau();
    try {
      const zwei = [...KINDER, { kennung: 'anna.z', passwort: 'Pw-Anna-9', name: 'anna', klasse: '3a', bild: 9 }, { kennung: 'cem.x', passwort: 'Pw-Cem-8', name: 'Cem', klasse: '4a', bild: 8 }];
      const erg = await bz.listeLaden(await erstelleListe(zwei, schluessel), 'ersetzen', '482915', '482915');
      assert.equal(erg.ok, true);
      assert.match(erg.meldung, /Achtung: Dieser Name kommt in einer Klasse mehrfach vor: anna \(3a\)\. Die Kinder sehen dann gleiche Knöpfe/i);
      assert.ok(!/Cem \(/.test(erg.meldung), 'gleiche Namen in verschiedenen Klassen sind kein Problem');
      const ohne = await bz.listeLaden(await erstelleListe(KINDER, schluessel), 'ersetzen');
      assert.ok(!/Achtung/.test(ohne.meldung));
    } finally {
      await rm(ordner, { recursive: true, force: true });
    }
  });

  it('Bild prüfen: falsch zählt, richtig gibt die Karte nur an das Hauptprogramm', async () => {
    const { ordner, schluessel, zeit, bz } = await aufbau();
    try {
      await bz.listeLaden(await erstelleListe(KINDER, schluessel), 'ersetzen', '482915', '482915');
      const anna = bz.auswahl().klassen[0].kinder.find((c) => c.name === 'Anna').id;
      assert.deepEqual(bz.kind(anna), { art: 'FREI' });
      const falsch = await bz.pruefeBild(anna, 7);
      assert.deepEqual(falsch, { art: 'FALSCH', danach: 'FREI', meldung: 'Das war nicht dein Bild.' });
      assert.equal((await bz.pruefeBild(anna, 0)).art, 'UNGUELTIG', 'kein Bild – zählt nicht');
      assert.equal((await bz.pruefeBild(anna, 8)).danach, 'FREI');
      const dritte = await bz.pruefeBild(anna, 9);
      assert.equal(dritte.danach, 'WARTEN');
      assert.match(dritte.meldung, /^Das war nicht dein Bild\. Du hast dreimal ein falsches Bild angetippt\. Bitte warte noch 5 Minuten\./);
      assert.equal((await bz.pruefeBild(anna, 1)).art, 'WARTEN', 'während der Wartezeit zählt auch das richtige Bild nicht');
      zeit.vergeht(5 * 60 * 1000);
      const richtig = await bz.pruefeBild(anna, 1);
      assert.equal(richtig.art, 'RICHTIG');
      assert.match(richtig.karte, /^BYCS1:/);
      assert.equal(richtig.kennung, 'anna.a');
      assert.equal((await bz.pruefeBild('gibt-es-nicht', 1)).art, 'UNBEKANNT');
    } finally {
      await rm(ordner, { recursive: true, force: true });
    }
  });

  it('Lehrkraft: ohne PIN nichts; Entsperren, PIN ändern, weitere Liste, Liste entfernen', async () => {
    const { ordner, schluessel, zeit, bz, neu } = await aufbau();
    try {
      await bz.listeLaden(await erstelleListe(KINDER.slice(0, 2), schluessel), 'ersetzen', '482915', '482915');
      bz.lehrkraftAbmelden();
      const ben = bz.auswahl().klassen[0].kinder.find((c) => c.name === 'Ben').id;
      for (let i = 0; i < 3; i++) await bz.pruefeBild(ben, 50);
      zeit.vergeht(5 * 60 * 1000);
      for (let i = 0; i < 3; i++) await bz.pruefeBild(ben, 50);
      assert.equal(bz.kind(ben).art, 'GESPERRT');
      assert.equal(bz.kind(ben).meldung, 'Zu viele falsche Bilder. Bitte die Lehrkraft fragen.');

      // ohne Freigabe geht nichts – und der Stand verrät nichts außer dem Nötigsten
      for (const versuch of [() => bz.entsperren('alle'), () => bz.listeEntfernen('alle'), () => bz.pinAendern('482915', '583920', '583920'),
        async () => bz.listeLaden(await erstelleListe(KINDER, schluessel), 'ersetzen', '111222', '111222')]) {
        const erg = await versuch();
        assert.equal(erg.ok, false);
        assert.equal(erg.freigabeNoetig, true);
      }
      assert.deepEqual(Object.keys(bz.lehrkraftStand()).sort(), ['einrichten', 'freigegeben', 'liste', 'pin', 'schluessel', 'wartenMs']);
      assert.equal(bz.kind(ben).art, 'GESPERRT');

      assert.equal((await bz.lehrkraftAnmelden('000001')).ok, false);
      assert.equal((await bz.lehrkraftAnmelden('482915')).ok, true);
      const stand = bz.lehrkraftStand();
      assert.deepEqual(stand.gesperrt.map((g) => [g.name, g.art]), [['Ben', 'GESPERRT']]);
      assert.ok(!JSON.stringify(stand).includes('ben.b'));
      assert.equal((await bz.entsperren(stand.gesperrt[0].id)).ok, true);
      assert.equal(bz.kind(ben).art, 'FREI');

      // weitere Liste hinzufügen, dann wieder entfernen
      assert.equal((await bz.listeLaden(await erstelleListe([KINDER[2]], schluessel), 'hinzufuegen')).ok, true);
      assert.equal(bz.zustand().kinder, 3);
      assert.equal(bz.lehrkraftStand().listen.length, 2);
      assert.equal((await bz.listeEntfernen(1)).ok, true);
      assert.equal(bz.zustand().kinder, 2);

      // PIN ändern: nur mit der bisherigen
      assert.equal((await bz.pinAendern('000000', '583920', '583920')).ok, false);
      assert.equal((await bz.pinAendern('482915', '583920', '583920')).ok, true);
      const nachNeustart = neu();
      await nachNeustart.starte(schluessel);
      assert.equal((await nachNeustart.lehrkraftAnmelden('482915')).ok, false);
      assert.equal((await nachNeustart.lehrkraftAnmelden('583920')).ok, true);
    } finally {
      await rm(ordner, { recursive: true, force: true });
    }
  });

  it('neuer Schul-Schlüssel oder Schlüssel entfernt: Listen, PIN und Zähler werden mit entfernt', async () => {
    const { ordner, schluessel, bz } = await aufbau();
    try {
      await bz.listeLaden(await erstelleListe(KINDER, schluessel), 'ersetzen', '482915', '482915');
      const dateien = Object.values(bz.dateien());
      assert.ok(dateien.every((d) => existsSync(d)));
      await bz.schluesselGesetzt(schluessel, true);
      assert.equal(bz.zustand().kinder, 3, 'derselbe Schlüssel noch einmal: alles bleibt');
      await bz.schluesselGesetzt(neuerSchluessel(), false);
      assert.ok(dateien.every((d) => !existsSync(d)), 'alles entfernt');
      assert.equal(bz.zustand().liste, false);
      assert.equal(bz.lehrkraftStand().einrichten, true);

      await bz.listeLaden(await erstelleListe(KINDER, schluessel), 'ersetzen', '482915', '482915');
      assert.equal(bz.zustand().liste, false, 'eine Liste zum alten Schlüssel passt nicht mehr');
      assert.deepEqual(readdirSync(ordner), []);
    } finally {
      await rm(ordner, { recursive: true, force: true });
    }
  });

  it('Schlüssel war nicht lesbar und wird neu eingerichtet: Derselbe Schlüssel behält alles, ein anderer räumt auf', async () => {
    const { ordner, schluessel, bz, neu } = await aufbau();
    try {
      await bz.listeLaden(await erstelleListe(KINDER, schluessel), 'ersetzen', '482915', '482915');
      const ohne = neu();
      await ohne.starte(null);
      assert.equal(ohne.zustand().liste, false);
      await ohne.schluesselEntfernt();
      assert.ok(Object.values(bz.dateien()).every((d) => existsSync(d)), 'ohne geladenen Schlüssel wird nichts gelöscht');
      await ohne.schluesselGesetzt(schluessel, null);
      assert.equal(ohne.zustand().kinder, 3);
      const anders = neu();
      await anders.starte(null);
      await anders.schluesselGesetzt(neuerSchluessel(), null);
      assert.equal(anders.zustand().liste, false);
      assert.ok(Object.values(bz.dateien()).every((d) => !existsSync(d)));
    } finally {
      await rm(ordner, { recursive: true, force: true });
    }
  });

  it('abgeleitete Schlüssel verraten den Schul-Schlüssel nicht und unterscheiden sich je Zweck', () => {
    const schluessel = neuerSchluessel();
    const a = leiteSchluesselAb(schluessel, 'pin/1');
    const b = leiteSchluesselAb(schluessel, 'zaehler/1');
    assert.equal(a.length, 32);
    assert.ok(!a.equals(b));
    assert.ok(!a.equals(Buffer.from(schluessel, 'base64url')));
    assert.throws(() => leiteSchluesselAb('kurz', 'x'));
  });
});
