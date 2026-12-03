// Anmeldung mit Bildzeichen (Computer ohne Kamera) – im echten Programm, im Prüfbetrieb:
// kein Internet (die ByCS-Seiten sind ein lokaler Nachbau), keine sichtbaren Fenster, eigener
// Datenordner, keine Kamera (BYCS_TEST_KAMERA_ANZAHL=0), erfundene Kinder, Wegwerf-Schlüssel und
// verkürzte Wartezeiten. Kein Test berührt den echten ByCS-Server.

import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';

import { neuerSchluessel, schluesselKennung } from '../../shared/bycs-karte.js';
import { BILDZEICHEN } from '../../shared/bildzeichen.js';
import { erstelleListe, oeffneListe } from '../../shared/bycs-liste.js';
import { beendeAlle, gesamteAusgabe, neuerDatenOrdner, pause, starteProgramm, warteBis } from './hilfe.mjs';

const DATEIEN = Object.freeze({ listen: 'pc-listen.json', pin: 'lehrkraft-pin.json', zaehler: 'bildzeichen-zaehler.json' });
const KIND_WARTEN_MS = 2500;
const PIN_SPERRE_MS = 3000;
const OHNE_KAMERA = Object.freeze({ BYCS_TEST_KAMERA_ANZAHL: '0', BYCS_TEST_KIND_WARTEN_MS: String(KIND_WARTEN_MS), BYCS_TEST_PIN_SPERRE_MS: String(PIN_SPERRE_MS) });
const MIT_KAMERA = Object.freeze({ BYCS_TEST_KIND_WARTEN_MS: String(KIND_WARTEN_MS), BYCS_TEST_PIN_SPERRE_MS: String(PIN_SPERRE_MS) });

/** Alles, was auf keinen Fall in einer Ausgabe oder beim Startfenster auftauchen darf. */
const geheim = new Set();
const merkeGeheim = (wert) => { geheim.add(wert); return wert; };
const neuerTestSchluessel = () => merkeGeheim(neuerSchluessel());

/** Frei erfundene Kinder (zwei Klassen). Das Bild ist das, was auf ihrer Karte steht. */
const KINDER = Object.freeze([
  { kennung: 'paula.beispiel', passwort: 'Sonne-Paula-71', name: 'Paula B.', klasse: '2a', bild: 12 },
  { kennung: 'emil.erfunden', passwort: 'Mond-Emil-38', name: 'Emil E.', klasse: '2a', bild: 3 },
  { kennung: 'anton.ausgedacht', passwort: 'Stern-Anton-55', name: 'Anton A.', klasse: '2a', bild: 47 },
  { kennung: 'lotta.probe', passwort: 'Wolke-Lotta-19', name: 'Lotta P.', klasse: '2a', bild: 25 },
  { kennung: 'mira.muster', passwort: 'Regen-Mira-62', name: 'Mira M.', klasse: '2b', bild: 3 },
  { kennung: 'ole.test', passwort: 'Blitz-Ole-84', name: 'Ole T.', klasse: '2b', bild: 50 },
  { kennung: 'zoe.zufall', passwort: 'Schnee-Zoe-27', name: 'Zoë Z.', klasse: '2b', bild: 1 },
].map((k) => Object.freeze(k)));
const kind = (name) => KINDER.find((k) => k.name === name);
for (const k of KINDER) { merkeGeheim(k.kennung); merkeGeheim(k.passwort); }

const PIN = merkeGeheim('480613');
const PIN_NEU = merkeGeheim('905218');

/** PC-Liste mit dem Schlüssel erstellen (wie der Kartengenerator). Liste und Karten darin sind geheim. */
async function listeFuer(schluessel, kinder = KINDER) {
  const text = merkeGeheim(await erstelleListe(kinder, schluessel, { erstellt: '2026-11-30T08:00:00.000Z' }));
  for (const e of (await oeffneListe(text, schluessel)).eintraege) merkeGeheim(e.karte);
  return text;
}

const felder = (anfrage) => Object.fromEntries(new URLSearchParams(anfrage.body ?? ''));
const datei = (ordner, name) => path.join(ordner, DATEIEN[name]);
const antworten = (lauf) => lauf.haupt(() => globalThis.__bycsTest.antworten.map((a) => ({ ...a })));

/** Was das Startfenster je bekommen hat: alle Antworten aller Programmläufe. */
const alleAntworten = [];
async function beende(lauf) {
  if (!lauf) return;
  alleAntworten.push(...await antworten(lauf).catch(() => []));
  await lauf.beende();
}

const ansicht = (lauf) => lauf.start.evaluate(() => [document.body.dataset.ansicht, document.body.dataset.bzSchritt ?? '']);
const warteAnsicht = (lauf, name, schritt) => lauf.start.waitForFunction(([n, s]) => document.body.dataset.ansicht === n
  && (!s || document.body.dataset.bzSchritt === s), [name, schritt], { timeout: 10_000 });
const meldungBz = (lauf) => lauf.start.textContent('#meldung-bildzeichen');

/** Wartet, bis das Startfenster eine weitere Antwort auf diesem Kanal bekommen hat, und liefert sie. */
async function naechsteAntwort(lauf, kanal, aktion) {
  const vorher = (await antworten(lauf)).filter((a) => a.kanal === kanal).length;
  await aktion();
  return warteBis(async () => {
    const liste = (await antworten(lauf)).filter((a) => a.kanal === kanal);
    return liste.length > vorher ? liste[liste.length - 1].antwort : null;
  }, { was: `Antwort auf ${kanal}` });
}

/** Klasse (falls gefragt) und Name antippen; liefert die Antwort auf das Antippen des Namens. */
async function waehleKind(lauf, name) {
  const { start } = lauf;
  const k = kind(name);
  await warteBis(async () => {
    const [a, s] = await ansicht(lauf);
    return a === 'bildzeichen' && (s === 'klasse' || s === 'name');
  }, { was: 'Klassen- oder Namensauswahl' });
  // Steht noch die Namensliste einer anderen Klasse da: zurück zur Klassenwahl
  if ((await ansicht(lauf))[1] === 'name' && !(await start.textContent('#bz-titel')).startsWith(`Klasse ${k.klasse}:`)) {
    await start.click('#knopf-bz-zurueck');
    await warteAnsicht(lauf, 'bildzeichen', 'klasse');
  }
  if ((await ansicht(lauf))[1] === 'klasse') {
    await start.click(`#bz-klassen button[data-wert="${k.klasse}"]`);
    await warteAnsicht(lauf, 'bildzeichen', 'name');
  }
  return naechsteAntwort(lauf, 'bycs:bz-kind', () => start.locator('#bz-namen').getByRole('button', { name, exact: true }).click());
}

/** Ein Bild antippen; liefert die Antwort des Hauptprogramms. */
const tippeBild = (lauf, nr) => naechsteAntwort(lauf, 'bycs:bz-bild', () => lauf.start.click(`#bz-raster button[data-nr="${nr}"]`));
const falschesBild = (k) => (k.bild % 50) + 1;

/** Menü "Lehrkraft-Bereich …" wählen (so kommt die Lehrkraft auch aus der Bildzeichen-Ansicht hinein). */
const menueLehrkraft = (lauf) => lauf.haupt(({ Menu }) => {
  const finde = (eintraege) => {
    for (const e of eintraege) {
      if (e.label === 'Lehrkraft-Bereich …') return e;
      const unten = e.submenu && finde(e.submenu.items);
      if (unten) return unten;
    }
    return null;
  };
  finde(Menu.getApplicationMenu().items).click();
});

/** Lehrkraft-Bereich öffnen (Knopf auf der Startseite, sonst über das Menü) und die PIN eingeben. */
async function lehrkraftAnmelden(lauf, pin = PIN) {
  const { start } = lauf;
  if (await start.isVisible('#knopf-lehrkraft')) await start.click('#knopf-lehrkraft');
  else await menueLehrkraft(lauf);
  await start.waitForFunction(() => document.body.dataset.ansicht === 'lehrkraft' && document.body.dataset.lkModus === 'pin');
  await start.fill('#eingabe-lk-pin', pin);
  await start.click('#knopf-lk-pin');
  await start.waitForFunction(() => document.body.dataset.lkModus === 'bereich', null, { timeout: 10_000 });
}

/** Schlüssel und Liste direkt über die Brücke einrichten (erste Einrichtung mit PIN). */
async function richteBildzeichenEin(lauf, schluessel, liste) {
  await lauf.richteSchluesselEin(schluessel);
  const erg = await lauf.start.evaluate(([t, p]) => window.bycs.listeLaden(t, 'ersetzen', p, p), [liste, PIN]);
  assert.equal(erg.ok, true, erg.meldung);
  await lauf.start.evaluate(() => window.bycs.lehrkraftAbmelden());
}

after(beendeAlle);

// =====================================================================================
describe('Computer ohne Kamera: einrichten und mit Bildzeichen anmelden', () => {
  let ordner;
  let lauf;
  const schluessel = neuerTestSchluessel();
  let liste;
  before(async () => {
    ordner = await neuerDatenOrdner();
    liste = await listeFuer(schluessel);
  });
  after(async () => { await beende(lauf); await rm(ordner, { recursive: true, force: true }); });

  it('erste Einrichtung im Lehrkraft-Bereich: PIN zweimal festlegen, PC-Liste einfügen – eine fremde Liste wird abgelehnt', async () => {
    lauf = await starteProgramm({ datenOrdner: ordner, umgebung: OHNE_KAMERA });
    const { start } = lauf;
    await lauf.richteSchluesselEin(schluessel);
    // Ohne PC-Liste: kein Bildzeichen-Knopf, auch ohne Kamera bleibt "Karte scannen" sichtbar.
    assert.equal(await start.isVisible('#knopf-bildzeichen'), false);
    assert.equal(await start.isVisible('#knopf-scannen'), true);
    assert.match(await start.textContent('#bildzeichen-stand'), /keine PC-Liste geladen/);

    await start.click('#knopf-lehrkraft');
    await start.waitForFunction(() => document.body.dataset.ansicht === 'lehrkraft' && document.body.dataset.lkModus === 'einrichten');
    assert.equal(await start.isVisible('#eingabe-lk-neu'), true);
    assert.equal(await start.isVisible('#eingabe-lk-liste'), true);

    const versuche = [
      [['12345', '12345'], /mindestens 6 Ziffern/],
      [['123456', '123456'], /zu leicht zu erraten/],
      [['480613', '480631'], /stimmen nicht überein/],
    ];
    for (const [[a, b], erwartet] of versuche) {
      await start.fill('#eingabe-lk-neu', a);
      await start.fill('#eingabe-lk-neu2', b);
      await start.fill('#eingabe-lk-liste', liste);
      await start.click('#knopf-lk-liste-ok');
      await start.waitForFunction((re) => new RegExp(re).test(document.getElementById('meldung-lehrkraft').textContent), erwartet.source);
    }
    assert.equal(existsSync(datei(ordner, 'listen')), false, 'ohne gültige PIN wird nichts gespeichert');
    assert.equal(existsSync(datei(ordner, 'pin')), false);

    // Eine Liste, die mit einem anderen Schul-Schlüssel erstellt wurde
    const fremd = neuerTestSchluessel();
    await start.fill('#eingabe-lk-neu', PIN);
    await start.fill('#eingabe-lk-neu2', PIN);
    await start.fill('#eingabe-lk-liste', await listeFuer(fremd));
    await start.click('#knopf-lk-liste-ok');
    await start.waitForFunction(() => /anderen Schul-Schlüssel/.test(document.getElementById('meldung-lehrkraft').textContent));
    const meldung = await start.textContent('#meldung-lehrkraft');
    assert.ok(meldung.includes(`Liste: Kennung ${await schluesselKennung(fremd)}`), meldung);
    assert.ok(meldung.includes(`dieser Computer: Kennung ${await schluesselKennung(schluessel)}`), meldung);
    assert.equal(existsSync(datei(ordner, 'listen')), false);
    assert.equal(existsSync(datei(ordner, 'pin')), false, 'auch die PIN wird erst mit einer passenden Liste festgelegt');
    // Eine einzelne Karte ist keine Liste
    const karte = (await oeffneListe(liste, schluessel)).eintraege[0].karte;
    await start.fill('#eingabe-lk-liste', karte);
    await start.click('#knopf-lk-liste-ok');
    await start.waitForFunction(() => /einzelne Anmeldekarte, keine PC-Liste/.test(document.getElementById('meldung-lehrkraft').textContent));

    // Jetzt richtig – als Datei mit der Endung .bycsliste
    await start.fill('#eingabe-lk-neu', PIN);
    await start.fill('#eingabe-lk-neu2', PIN);
    await start.setInputFiles('#eingabe-lk-liste-datei', { name: 'Klasse-2a-2b.bycsliste', mimeType: 'application/octet-stream', buffer: Buffer.from(`${liste}\n`) });
    await start.waitForFunction(() => document.body.dataset.lkModus === 'bereich', null, { timeout: 10_000 });
    assert.match(await start.textContent('#meldung-lehrkraft'), /PC-Liste ist geladen: 7 Kinder in 2 Klassen.*PIN ist festgelegt/);
    assert.match(await start.textContent('#lk-listen'), /Liste vom 30\. November 2026: 7 Kinder \(Klassen 2a, 2b\)/);
    assert.match(await start.textContent('#lk-gesperrt-stand'), /kein Kind gesperrt/);
    assert.equal(await start.inputValue('#eingabe-lk-neu'), '', 'die PIN bleibt nicht im Eingabefeld stehen');

    // Gespeichert: die Liste genau so, wie sie war (verschlüsselt); die PIN nur als Hash
    assert.deepEqual(JSON.parse(readFileSync(datei(ordner, 'listen'), 'utf8')).listen, [liste]);
    const pinDatei = readFileSync(datei(ordner, 'pin'), 'utf8');
    assert.ok(!pinDatei.includes(PIN));
    assert.match(JSON.parse(JSON.parse(pinDatei).inhalt).verfahren, /^scrypt$/);
    assert.equal(existsSync(datei(ordner, 'zaehler')), true);

    // "Fertig": Ohne Kamera geht es gleich mit den Bildzeichen weiter.
    await start.click('#knopf-lk-fertig');
    await warteAnsicht(lauf, 'bildzeichen', 'klasse');
    assert.deepEqual(await start.$$eval('#bz-klassen button', (k) => k.map((b) => b.textContent)), ['2a', '2b']);
  });

  it('Neustart: mit Kamera zwei große Knöpfe, ohne Kamera beginnt das Programm direkt mit den Bildzeichen', async () => {
    await beende(lauf);
    lauf = await starteProgramm({ datenOrdner: ordner, umgebung: MIT_KAMERA });
    await warteAnsicht(lauf, 'bereit');
    await pause(300);
    assert.equal(await lauf.start.isVisible('#knopf-scannen'), true);
    assert.equal(await lauf.start.textContent('#knopf-bildzeichen'), 'Mit Bildzeichen anmelden');
    assert.equal(await lauf.start.isVisible('#knopf-bildzeichen'), true);
    assert.match(await lauf.start.textContent('#bildzeichen-stand'), /7 Kinder auf diesem Computer/);
    await lauf.start.click('#knopf-bildzeichen');
    await warteAnsicht(lauf, 'bildzeichen', 'klasse');
    await lauf.start.click('#knopf-bz-zurueck');
    await warteAnsicht(lauf, 'bereit');
    await beende(lauf);

    lauf = await starteProgramm({ datenOrdner: ordner, umgebung: OHNE_KAMERA });
    await warteAnsicht(lauf, 'bildzeichen', 'klasse');
    assert.equal(await lauf.start.textContent('#bz-titel'), 'Tippe auf deine Klasse.');
    // Ohne Kamera: zurück auf der Startseite gibt es nur die Bildzeichen
    await lauf.start.click('#knopf-bz-zurueck');
    await warteAnsicht(lauf, 'bereit');
    assert.equal(await lauf.start.isVisible('#knopf-scannen'), false);
    assert.equal(await lauf.start.isVisible('#knopf-bildzeichen'), true);
    assert.equal(await lauf.start.isVisible('#hinweis-keine-kamera'), true);
    await lauf.start.click('#knopf-bildzeichen');
    await warteAnsicht(lauf, 'bildzeichen', 'klasse');
  });

  it('Klasse, Name, richtiges Bild: genau eine Anmeldung mit den Daten dieses Kindes', async () => {
    const { start } = lauf;
    await lauf.setzeSzenario({});
    await lauf.leereAufzeichnung();
    const paula = kind('Paula B.');
    await start.click('#bz-klassen button[data-wert="2a"]');
    await warteAnsicht(lauf, 'bildzeichen', 'name');
    assert.equal(await start.textContent('#bz-titel'), 'Klasse 2a: Tippe auf deinen Namen.');
    assert.deepEqual(await start.$$eval('#bz-namen button', (k) => k.map((b) => b.textContent)), ['Anton A.', 'Emil E.', 'Lotta P.', 'Paula B.'], 'alphabetisch');
    // "Zurück" führt zur Klassenwahl
    await start.click('#knopf-bz-zurueck');
    await warteAnsicht(lauf, 'bildzeichen', 'klasse');

    assert.deepEqual(await waehleKind(lauf, paula.name), { art: 'FREI' });
    await warteAnsicht(lauf, 'bildzeichen', 'bild');
    assert.equal(await start.textContent('#bz-titel'), 'Paula B., tippe auf dein Bild.');
    // Alle 50 Bilder in fester Reihenfolge, mit Namen, aus dem Programm selbst
    const raster = await start.$$eval('#bz-raster button', (k) => k.map((b) => [Number(b.dataset.nr), b.textContent, b.querySelector('img').getAttribute('src')]));
    assert.deepEqual(raster, BILDZEICHEN.map((b) => [b.nr, b.name, `bildzeichen/${b.datei}`]));
    await start.waitForFunction(() => [...document.querySelectorAll('#bz-raster img')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 10_000 });
    assert.equal(await start.evaluate(() => getComputedStyle(document.getElementById('bz-raster')).gridTemplateColumns.split(' ').length), 10);

    const antwort = await tippeBild(lauf, paula.bild);
    assert.equal(antwort.art, 'KARTE');
    const stand = await lauf.wartePhase('ANGEMELDET', 'ABGELEHNT', 'FEHLER');
    assert.equal(stand.phase, 'ANGEMELDET');
    await pause(800);
    const abgeschickt = await lauf.abgeschickt();
    assert.equal(abgeschickt.length, 1, 'genau eine Absendung');
    assert.deepEqual([felder(abgeschickt[0]).username, felder(abgeschickt[0]).password], [paula.kennung, paula.passwort]);
    assert.ok(abgeschickt[0].url.startsWith('https://auth.bycs.de/'));
    await warteAnsicht(lauf, 'angemeldet');
    assert.equal(await start.textContent('#knopf-abmelden'), 'Abmelden / Nächstes Kind');

    // Abmelden: Es geht mit der Auswahl für das nächste Kind weiter (Kamera bleibt aus).
    await start.click('#knopf-abmelden');
    await warteAnsicht(lauf, 'bildzeichen', 'klasse');
    assert.equal((await lauf.anmeldung()).offen, false);
    assert.equal((await lauf.abgeschickt()).length, 1);
  });

  it('falsches Bild: „Das war nicht dein Bild.“ – nichts wird abgeschickt; danach klappt das richtige', async () => {
    const { start } = lauf;
    await lauf.leereAufzeichnung();
    const emil = kind('Emil E.');
    await waehleKind(lauf, emil.name);
    await warteAnsicht(lauf, 'bildzeichen', 'bild');
    const antwort = await tippeBild(lauf, falschesBild(emil));
    assert.deepEqual(antwort, { art: 'FALSCH', danach: 'FREI', meldung: 'Das war nicht dein Bild.' });
    await warteAnsicht(lauf, 'bildzeichen', 'bild');
    assert.equal(await meldungBz(lauf), 'Das war nicht dein Bild.');
    await pause(800);
    assert.equal((await lauf.abgeschickt()).length, 0);
    assert.equal((await lauf.anmeldung()).offen, false);
    assert.deepEqual(await lauf.bycsFensterAlle(), []);

    assert.equal((await tippeBild(lauf, emil.bild)).art, 'KARTE');
    assert.equal((await lauf.wartePhase('ANGEMELDET', 'ABGELEHNT', 'FEHLER')).phase, 'ANGEMELDET');
    assert.equal(felder((await lauf.abgeschickt())[0]).username, emil.kennung);
    await lauf.abmelden();
    await warteAnsicht(lauf, 'bildzeichen', 'klasse');
  });

  it('3 falsche Bilder in Folge: Wartezeit mit Restzeit – danach geht es wieder', async () => {
    const { start } = lauf;
    await lauf.leereAufzeichnung();
    const mira = kind('Mira M.');
    await waehleKind(lauf, mira.name);
    await warteAnsicht(lauf, 'bildzeichen', 'bild');
    assert.equal((await tippeBild(lauf, falschesBild(mira))).danach, 'FREI');
    assert.equal((await tippeBild(lauf, falschesBild(mira) + 1)).danach, 'FREI');
    const dritte = await tippeBild(lauf, falschesBild(mira) + 2);
    assert.equal(dritte.art, 'FALSCH');
    assert.equal(dritte.danach, 'WARTEN');
    assert.ok(dritte.restMs > 0 && dritte.restMs <= KIND_WARTEN_MS);
    // zurück zur Namensliste, mit Restzeit
    await warteAnsicht(lauf, 'bildzeichen', 'name');
    assert.match(await meldungBz(lauf), /^Mira M\.: Das war nicht dein Bild\. Du hast dreimal ein falsches Bild angetippt\. Bitte warte noch \d Sekunden?\./);
    // Während der Wartezeit kommt Mira nicht zum Raster
    const warten = await naechsteAntwort(lauf, 'bycs:bz-kind', () => start.locator('#bz-namen').getByRole('button', { name: mira.name, exact: true }).click());
    assert.equal(warten.art, 'WARTEN');
    await pause(300);
    assert.deepEqual(await ansicht(lauf), ['bildzeichen', 'name']);
    // Andere Kinder sind nicht betroffen
    assert.deepEqual(await start.evaluate((n) => {
      const id = [...document.querySelectorAll('#bz-namen button')].find((b) => b.textContent === n).dataset.wert;
      return window.bycs.bildzeichenKind(id);
    }, 'Ole T.'), { art: 'FREI' });
    assert.equal((await lauf.abgeschickt()).length, 0);

    // Nach der Wartezeit: die Anzeige meldet es, und das richtige Bild meldet an
    await start.waitForFunction(() => /jetzt noch einmal versuchen/.test(document.getElementById('meldung-bildzeichen').textContent), null, { timeout: KIND_WARTEN_MS + 3000 });
    assert.deepEqual(await waehleKind(lauf, mira.name), { art: 'FREI' });
    assert.equal((await tippeBild(lauf, mira.bild)).art, 'KARTE');
    assert.equal((await lauf.wartePhase('ANGEMELDET', 'ABGELEHNT', 'FEHLER')).phase, 'ANGEMELDET');
    await lauf.abmelden();
  });

  it('6 falsche Bilder: gesperrt, bis die Lehrkraft entsperrt – auch nach einem Neustart', async () => {
    const ole = kind('Ole T.');
    for (let runde = 0; runde < 2; runde++) {
      await waehleKind(lauf, ole.name);
      await warteAnsicht(lauf, 'bildzeichen', 'bild');
      for (let i = 0; i < 3; i++) await tippeBild(lauf, i + 1);
      await warteAnsicht(lauf, 'bildzeichen', 'name');
      if (runde === 0) await pause(KIND_WARTEN_MS + 200);
    }
    assert.match(await meldungBz(lauf), /^Ole T\.: Das war nicht dein Bild\. Zu viele falsche Bilder\. Bitte die Lehrkraft fragen\.$/);
    assert.equal((await waehleKind(lauf, ole.name)).art, 'GESPERRT');
    await pause(300);
    assert.deepEqual(await ansicht(lauf), ['bildzeichen', 'name']);
    // Die Zähler-Datei kennt weder Namen noch Kennungen
    const zaehler = readFileSync(datei(ordner, 'zaehler'), 'utf8');
    for (const k of KINDER) {
      assert.ok(!zaehler.includes(k.kennung) && !zaehler.includes(k.name.split(' ')[0]), 'kein Name, keine Kennung in der Zähler-Datei');
    }

    // Neustart: Ole bleibt gesperrt (auch eine Wartezeit überlebt den Neustart)
    await beende(lauf);
    lauf = await starteProgramm({ datenOrdner: ordner, umgebung: OHNE_KAMERA });
    await warteAnsicht(lauf, 'bildzeichen', 'klasse');
    assert.equal((await waehleKind(lauf, ole.name)).art, 'GESPERRT');
    assert.match(await meldungBz(lauf), /Bitte die Lehrkraft fragen\./);

    // Die Lehrkraft entsperrt Ole einzeln
    await lehrkraftAnmelden(lauf);
    const { start } = lauf;
    assert.match(await start.textContent('#lk-gesperrt'), /Ole T\. \(2b\) – gesperrt, bis Sie entsperren/);
    await start.click('#lk-gesperrt li button');
    await start.waitForFunction(() => /Ole T\. ist entsperrt/.test(document.getElementById('meldung-lehrkraft').textContent));
    assert.match(await start.textContent('#lk-gesperrt-stand'), /kein Kind gesperrt/);
    await start.click('#knopf-lk-fertig');
    await warteAnsicht(lauf, 'bildzeichen', 'klasse');
    assert.deepEqual(await waehleKind(lauf, ole.name), { art: 'FREI' });
    await lauf.start.click('#knopf-bz-zurueck');
  });

  it('eine von ByCS abgelehnte Anmeldung wird für dieses Kind nicht noch einmal abgeschickt', async () => {
    await lauf.setzeSzenario({ nachAbsenden: 'FALSCH' });
    await lauf.leereAufzeichnung();
    const lotta = kind('Lotta P.');
    await waehleKind(lauf, lotta.name);
    await warteAnsicht(lauf, 'bildzeichen', 'bild');
    assert.equal((await tippeBild(lauf, lotta.bild)).art, 'KARTE');
    assert.equal((await lauf.wartePhase('ABGELEHNT', 'ANGEMELDET', 'FEHLER')).phase, 'ABGELEHNT');
    assert.equal((await lauf.einblick()).herkunft, 'bildzeichen', 'die Meldungen sprechen von der PC-Liste, nicht von einer Karte');
    await pause(500);
    assert.equal((await lauf.abgeschickt()).length, 1);
    assert.equal(await lauf.start.textContent('#knopf-abmelden'), 'ByCS-Fenster schließen');
    await lauf.start.click('#knopf-abmelden');
    await warteAnsicht(lauf, 'bildzeichen');

    await lauf.setzeSzenario({});
    await lauf.leereAufzeichnung();
    await waehleKind(lauf, lotta.name);
    await warteAnsicht(lauf, 'bildzeichen', 'bild');
    const nochmal = await tippeBild(lauf, lotta.bild);
    assert.equal(nochmal.art, 'ABGELEHNT');
    assert.match(nochmal.meldung, /eben abgelehnt.*nicht noch einmal/);
    await pause(800);
    assert.equal((await lauf.abgeschickt()).length, 0, 'nichts wird noch einmal abgeschickt');
    assert.equal((await lauf.anmeldung()).offen, false);
    assert.match(await meldungBz(lauf), /^Lotta P\.: /);
    // Andere Kinder melden sich weiter an
    const zoe = kind('Zoë Z.');
    await waehleKind(lauf, zoe.name);
    await warteAnsicht(lauf, 'bildzeichen', 'bild');
    assert.equal((await tippeBild(lauf, zoe.bild)).art, 'KARTE');
    assert.equal((await lauf.wartePhase('ANGEMELDET', 'ABGELEHNT', 'FEHLER')).phase, 'ANGEMELDET');
    assert.equal(felder((await lauf.abgeschickt())[0]).username, zoe.kennung);
    await lauf.abmelden();
  });

  it('das Startfenster bekommt nie Kennung, Karte oder das richtige Bild – nur Klassen, Namen und neutrale Kennzahlen', async () => {
    const auswahl = await lauf.start.evaluate(() => window.bycs.bildzeichenAuswahl());
    assert.deepEqual(Object.keys(auswahl).sort(), ['bilder', 'klassen', 'version']);
    for (const klasse of auswahl.klassen) {
      assert.deepEqual(Object.keys(klasse).sort(), ['kinder', 'name']);
      for (const c of klasse.kinder) {
        assert.deepEqual(Object.keys(c).sort(), ['id', 'name']);
        assert.match(c.id, /^[A-Za-z0-9_-]{12}$/, 'neutrale Kennzahl');
      }
    }
    assert.deepEqual(auswahl.bilder.map((b) => b.nr), BILDZEICHEN.map((b) => b.nr), 'immer alle 50, in fester Reihenfolge');
    const dom = await lauf.start.evaluate(() => document.documentElement.outerHTML);

    alleAntworten.push(...await antworten(lauf));
    assert.ok(alleAntworten.some((a) => a.kanal === 'bycs:bz-bild' && a.antwort.art === 'KARTE'), 'es gab richtige Bilder');
    assert.ok(alleAntworten.filter((a) => a.kanal === 'bycs:bz-bild').length >= 10);
    const verboteneSchluessel = new Set(['karte', 'kennung', 'bild', 'u', 'p', 'passwort', 'eintraege']);
    const pruefe = (wert, wo) => {
      if (typeof wert === 'string') {
        for (const g of geheim) assert.ok(!wert.includes(g), `${wo}: geheimer Wert in einer Antwort an das Startfenster`);
      } else if (wert && typeof wert === 'object') {
        for (const [schluesselName, inhalt] of Object.entries(wert)) {
          // "kennung" gibt es nur als Kennung des Schul-Schlüssels (4 Zeichen, steht auf jeder Karte)
          const schluesselKennungErlaubt = schluesselName === 'kennung' && (inhalt === null || /^[0-9A-F]{4}$/.test(inhalt));
          assert.ok(!verboteneSchluessel.has(schluesselName) || schluesselKennungErlaubt, `${wo}: Feld "${schluesselName}"`);
          pruefe(inhalt, wo);
        }
      }
    };
    for (const a of alleAntworten) pruefe(a.antwort, a.kanal);
    for (const g of geheim) assert.ok(!dom.includes(g), 'nichts Geheimes im Startfenster');
    // Eine Antwort auf ein Bild verrät nicht, welches Bild richtig gewesen wäre
    for (const a of alleAntworten.filter((x) => x.kanal === 'bycs:bz-bild')) {
      for (const feld of Object.keys(a.antwort)) assert.ok(['art', 'danach', 'restMs', 'meldung'].includes(feld), feld);
    }
    // Neutrale Kennzahlen werden bei jedem Start neu ausgelost
    const ids = new Set(alleAntworten.filter((a) => a.kanal === 'bycs:bz-auswahl').map((a) => a.antwort.klassen[0].kinder[0].id));
    assert.ok(ids.size >= 2, 'die Kennzahlen sind nach einem Neustart andere');
  });
});

// =====================================================================================
describe('Lehrkraft-PIN: prüfen, Wartezeit nach 5 Fehlern, ändern, vergessen', () => {
  let ordner;
  let lauf;
  const schluessel = neuerTestSchluessel();
  before(async () => {
    ordner = await neuerDatenOrdner();
    lauf = await starteProgramm({ datenOrdner: ordner, umgebung: MIT_KAMERA });
    await richteBildzeichenEin(lauf, schluessel, await listeFuer(schluessel));
  });
  after(async () => { await beende(lauf); await rm(ordner, { recursive: true, force: true }); });

  it('ohne PIN geht nichts – auch nicht direkt über die Brücke', async () => {
    const { start } = lauf;
    const stand = await start.evaluate(() => window.bycs.lehrkraftStand());
    assert.deepEqual(Object.keys(stand).sort(), ['einrichten', 'freigegeben', 'liste', 'pin', 'schluessel', 'wartenMs']);
    assert.equal(stand.freigegeben, false);
    const liste2 = await listeFuer(schluessel, KINDER.slice(0, 2));
    for (const aufruf of [
      () => start.evaluate((t) => window.bycs.listeLaden(t, 'ersetzen', '', ''), liste2),
      () => start.evaluate((t) => window.bycs.listeLaden(t, 'ersetzen', '271828', '271828'), liste2),
      () => start.evaluate(() => window.bycs.listeEntfernen(0)),
      () => start.evaluate(() => window.bycs.entsperren('alle')),
      () => start.evaluate(() => window.bycs.pinAendern('480613', '271828', '271828')),
    ]) {
      const erg = await aufruf();
      assert.equal(erg.ok, false);
      assert.equal(erg.freigabeNoetig, true);
    }
    assert.equal((await lauf.stand()).bildzeichen.kinder, 7, 'die Liste ist unverändert');
  });

  it('falsche PIN: nach 5 Fehlern 5 Minuten (hier verkürzt) warten – auch über einen Neustart', async () => {
    const { start } = lauf;
    await start.click('#knopf-lehrkraft');
    await start.waitForFunction(() => document.body.dataset.lkModus === 'pin');
    for (let i = 1; i <= 4; i++) {
      await start.fill('#eingabe-lk-pin', `11${i}9375`);
      await start.press('#eingabe-lk-pin', 'Enter');
      await start.waitForFunction((n) => document.getElementById('meldung-lehrkraft').textContent.includes(n === 4 ? 'Noch 1 Versuch,' : `Noch ${5 - n} Versuche`), i);
    }
    const fuenfte = await start.evaluate(() => window.bycs.lehrkraftAnmelden('000000'));
    assert.equal(fuenfte.ok, false);
    assert.ok(fuenfte.wartenMs > 0);
    assert.match(fuenfte.meldung, /5-mal falsch eingegeben.*warten/);
    // Während der Wartezeit hilft auch die richtige PIN nicht
    const richtigAberZuFrueh = await start.evaluate((p) => window.bycs.lehrkraftAnmelden(p), PIN);
    assert.equal(richtigAberZuFrueh.ok, false);
    assert.ok(richtigAberZuFrueh.wartenMs > 0);

    await beende(lauf);
    lauf = await starteProgramm({ datenOrdner: ordner, umgebung: MIT_KAMERA });
    assert.ok((await lauf.start.evaluate(() => window.bycs.lehrkraftStand())).wartenMs > 0, 'die Wartezeit gilt nach dem Neustart weiter');
    assert.equal((await lauf.start.evaluate((p) => window.bycs.lehrkraftAnmelden(p), PIN)).ok, false);
    await pause(PIN_SPERRE_MS + 300);
    assert.deepEqual(await lauf.start.evaluate((p) => window.bycs.lehrkraftAnmelden(p), PIN), { ok: true });
    const stand = await lauf.start.evaluate(() => window.bycs.lehrkraftStand());
    assert.equal(stand.freigegeben, true);
    // Auch freigegeben: keine Kennungen, keine Bildzeichen
    assert.deepEqual(Object.keys(stand).sort(), ['allesGesperrt', 'einrichten', 'freigegeben', 'gesperrt', 'kinder', 'liste', 'listen', 'listenFehler', 'pin', 'schluessel', 'wartenMs']);
    await lauf.start.evaluate(() => window.bycs.lehrkraftAbmelden());
  });

  it('PIN ändern: nur mit der bisherigen PIN; danach gilt nur noch die neue', async () => {
    const { start } = lauf;
    await lehrkraftAnmelden(lauf, PIN);
    await start.fill('#eingabe-lk-alt', '999111');
    await start.fill('#eingabe-lk-aendern', PIN_NEU);
    await start.fill('#eingabe-lk-aendern2', PIN_NEU);
    await start.click('#knopf-lk-pin-aendern');
    await start.waitForFunction(() => /bisherige PIN stimmt nicht/.test(document.getElementById('meldung-lehrkraft').textContent));
    await start.fill('#eingabe-lk-alt', PIN);
    await start.fill('#eingabe-lk-aendern', PIN_NEU);
    await start.fill('#eingabe-lk-aendern2', PIN_NEU);
    await start.click('#knopf-lk-pin-aendern');
    await start.waitForFunction(() => /neue Lehrkraft-PIN gilt ab sofort/.test(document.getElementById('meldung-lehrkraft').textContent));
    await start.click('#knopf-lk-fertig');
    assert.equal((await start.evaluate((p) => window.bycs.lehrkraftAnmelden(p), PIN)).ok, false);
    assert.equal((await start.evaluate((p) => window.bycs.lehrkraftAnmelden(p), PIN_NEU)).ok, true);
    await start.evaluate(() => window.bycs.lehrkraftAbmelden());
  });

  it('PIN vergessen: nur mit dem Schul-Schlüssel dieses Computers', async () => {
    const { start } = lauf;
    await start.click('#knopf-lehrkraft');
    await start.waitForFunction(() => document.body.dataset.lkModus === 'pin');
    await start.click('#knopf-lk-vergessen');
    await start.waitForFunction(() => document.body.dataset.lkModus === 'vergessen');
    await start.fill('#eingabe-lk-neu', PIN);
    await start.fill('#eingabe-lk-neu2', PIN);
    await start.fill('#eingabe-lk-schluessel', neuerTestSchluessel());
    await start.click('#knopf-lk-schluessel-ok');
    await start.waitForFunction(() => /nicht der Schul-Schlüssel, der auf diesem Computer eingerichtet ist/.test(document.getElementById('meldung-lehrkraft').textContent));
    // Richtiger Schlüssel – als Datei
    await start.setInputFiles('#eingabe-lk-schluessel-datei', { name: 'schul-schluessel.txt', mimeType: 'text/plain', buffer: Buffer.from(schluessel) });
    await start.waitForFunction(() => document.body.dataset.lkModus === 'bereich', null, { timeout: 10_000 });
    assert.match(await start.textContent('#meldung-lehrkraft'), /neue Lehrkraft-PIN ist festgelegt/);
    await start.click('#knopf-lk-fertig');
    assert.equal((await start.evaluate((p) => window.bycs.lehrkraftAnmelden(p), PIN_NEU)).ok, false);
    assert.equal((await start.evaluate((p) => window.bycs.lehrkraftAnmelden(p), PIN)).ok, true);
    await start.evaluate(() => window.bycs.lehrkraftAbmelden());
  });

  it('veränderte PIN-Datei oder gelöschte Zähler-Datei: keine Hintertür', async () => {
    await beende(lauf);
    // Jemand trägt die Fehlversuche aus der PIN-Datei aus / setzt einen eigenen Hash ein
    const pinDatei = datei(ordner, 'pin');
    const huelle = JSON.parse(readFileSync(pinDatei, 'utf8'));
    const inhalt = JSON.parse(huelle.inhalt);
    inhalt.fehler = 0;
    inhalt.salz = 'AAAAAAAAAAAAAAAAAAAAAA';
    writeFileSync(pinDatei, JSON.stringify({ ...huelle, inhalt: JSON.stringify(inhalt) }));
    // … und löscht die Zähler-Datei
    unlinkSync(datei(ordner, 'zaehler'));

    lauf = await starteProgramm({ datenOrdner: ordner, umgebung: OHNE_KAMERA });
    const { start } = lauf;
    await warteAnsicht(lauf, 'bildzeichen', 'klasse');
    // Alle Kinder gesperrt, bis die Lehrkraft entsperrt
    assert.equal((await waehleKind(lauf, 'Paula B.')).art, 'GESPERRT');
    assert.equal((await waehleKind(lauf, 'Ole T.')).art, 'GESPERRT');
    // Die veränderte PIN gilt nicht mehr: nur "PIN vergessen" mit dem Schul-Schlüssel hilft
    const erg = await start.evaluate((p) => window.bycs.lehrkraftAnmelden(p), PIN);
    assert.equal(erg.ok, false);
    assert.equal(erg.pinFehlt, true);
    await menueLehrkraft(lauf);
    await start.waitForFunction(() => document.body.dataset.ansicht === 'lehrkraft' && document.body.dataset.lkModus === 'vergessen');
    assert.deepEqual(await lauf.nachVorn(), ['LEHRKRAFT'], 'das Menü holt das Startfenster nach vorn');
    assert.match(await start.textContent('#lk-erklaerung'), /keine gültige Lehrkraft-PIN/);
    await start.fill('#eingabe-lk-neu', PIN);
    await start.fill('#eingabe-lk-neu2', PIN);
    await start.fill('#eingabe-lk-schluessel', schluessel);
    await start.click('#knopf-lk-schluessel-ok');
    await start.waitForFunction(() => document.body.dataset.lkModus === 'bereich', null, { timeout: 10_000 });
    assert.match(await start.textContent('#lk-gesperrt-stand'), /ALLE Kinder gesperrt/);
    await start.click('#knopf-lk-alle-entsperren');
    await start.waitForFunction(() => /Alle Kinder sind entsperrt/.test(document.getElementById('meldung-lehrkraft').textContent));
    await start.click('#knopf-lk-fertig');
    await warteAnsicht(lauf, 'bildzeichen', 'klasse');
    assert.deepEqual(await waehleKind(lauf, 'Paula B.'), { art: 'FREI' });
  });
});

// =====================================================================================
describe('Schul-Schlüssel ändern oder entfernen: PC-Liste, PIN und Zähler gehen mit', () => {
  let ordner;
  let lauf;
  const schluesselA = neuerTestSchluessel();
  const schluesselB = neuerTestSchluessel();
  let listeA;
  before(async () => {
    ordner = await neuerDatenOrdner();
    listeA = await listeFuer(schluesselA);
    lauf = await starteProgramm({ datenOrdner: ordner, umgebung: OHNE_KAMERA });
    await richteBildzeichenEin(lauf, schluesselA, listeA);
  });
  after(async () => { await beende(lauf); await rm(ordner, { recursive: true, force: true }); });

  it('weitere Liste hinzufügen und eine Liste entfernen', async () => {
    const { start } = lauf;
    const zusatz = await listeFuer(schluesselA, [{ kennung: 'neu.kind', passwort: 'Neu-Kind-11', name: 'Neues Kind', klasse: '4c', bild: 9 }]);
    merkeGeheim('neu.kind');
    merkeGeheim('Neu-Kind-11');
    await lehrkraftAnmelden(lauf);
    await start.click('#knopf-lk-hinzufuegen');
    await start.waitForFunction(() => document.body.dataset.lkModus === 'laden');
    await start.fill('#eingabe-lk-liste', zusatz);
    await start.click('#knopf-lk-liste-ok');
    await start.waitForFunction(() => document.body.dataset.lkModus === 'bereich' && /8 Kinder zur Auswahl/.test(document.getElementById('meldung-lehrkraft').textContent));
    assert.equal(await start.locator('#lk-listen li').count(), 2);
    assert.equal((await lauf.stand()).bildzeichen.kinder, 8);
    // Zweite Liste entfernen: erst beim zweiten Klick
    await start.click('#lk-listen li:nth-child(2) button');
    assert.equal(await start.textContent('#lk-listen li:nth-child(2) button'), 'Wirklich entfernen?');
    await start.click('#lk-listen li:nth-child(2) button');
    await start.waitForFunction(() => /Die PC-Liste wurde entfernt/.test(document.getElementById('meldung-lehrkraft').textContent));
    assert.equal((await lauf.stand()).bildzeichen.kinder, 7);
    assert.deepEqual(JSON.parse(readFileSync(datei(ordner, 'listen'), 'utf8')).listen, [listeA]);
    await start.click('#knopf-lk-fertig');
    await warteAnsicht(lauf, 'bildzeichen', 'klasse');
  });

  it('ein anderer Schul-Schlüssel entfernt Liste, PIN und Zähler – mit Hinweis', async () => {
    const { start } = lauf;
    // Ein Fehlversuch, damit es Zähler gibt
    await waehleKind(lauf, 'Anton A.');
    await warteAnsicht(lauf, 'bildzeichen', 'bild');
    await tippeBild(lauf, falschesBild(kind('Anton A.')));
    for (const name of Object.keys(DATEIEN)) assert.equal(existsSync(datei(ordner, name)), true, name);

    assert.equal((await start.evaluate((k) => window.bycs.schluesselBestaetigen(k, 'text'), schluesselA)).ok, true);
    const erg = await start.evaluate((k) => window.bycs.schluesselSetzen(k, 'text'), schluesselB);
    assert.equal(erg.ok, true);
    assert.match(erg.meldung, /PC-Liste.*entfernt/);
    for (const name of Object.keys(DATEIEN)) assert.equal(existsSync(datei(ordner, name)), false, `${name} ist entfernt`);
    assert.deepEqual((await lauf.stand()).bildzeichen, { liste: false, kinder: 0, version: (await lauf.stand()).bildzeichen.version });
    await warteAnsicht(lauf, 'bereit');
    assert.equal(await start.isVisible('#knopf-bildzeichen'), false);
    const stand = await start.evaluate(() => window.bycs.lehrkraftStand());
    assert.equal(stand.einrichten, true, 'die Einrichtung beginnt von vorn');
    // Die alte Liste passt nicht zum neuen Schlüssel
    const alt = await start.evaluate(([t, p]) => window.bycs.listeLaden(t, 'ersetzen', p, p), [listeA, PIN]);
    assert.equal(alt.ok, false);
    assert.match(alt.meldung, /anderen Schul-Schlüssel/);
  });

  it('Schlüssel entfernen nimmt Liste, PIN und Zähler mit', async () => {
    const { start } = lauf;
    const listeB = await listeFuer(schluesselB);
    assert.equal((await start.evaluate(([t, p]) => window.bycs.listeLaden(t, 'ersetzen', p, p), [listeB, PIN])).ok, true);
    for (const name of Object.keys(DATEIEN)) assert.equal(existsSync(datei(ordner, name)), true, name);
    assert.equal((await start.evaluate((k) => window.bycs.schluesselBestaetigen(k, 'text'), schluesselB)).ok, true);
    assert.equal((await start.evaluate(() => window.bycs.schluesselLoeschen())).ok, true);
    for (const name of Object.keys(DATEIEN)) assert.equal(existsSync(datei(ordner, name)), false, `${name} ist entfernt`);
    assert.equal((await lauf.stand()).bildzeichen.liste, false);
  });
});

// =====================================================================================
describe('Bildzeichen: nichts Geheimes in der Ausgabe', () => {
  it('weder Zugangsdaten noch Listen, Karten, PINs, Schlüssel oder Namen der Kinder stehen in der Ausgabe', () => {
    const ausgabe = gesamteAusgabe();
    assert.ok(ausgabe.includes('Bildzeichen-Anmeldung angenommen'), 'es wurde überhaupt etwas mitgeschrieben');
    assert.ok(geheim.size >= 30);
    for (const wert of geheim) assert.ok(!ausgabe.includes(wert), 'ein geheimer Wert steht in der Ausgabe');
    for (const k of KINDER) assert.ok(!ausgabe.includes(k.name), 'ein Name steht in der Ausgabe');
    assert.ok(!/username=|password=|session_code=/.test(ausgabe));
  });
});
