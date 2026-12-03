// Das Programm in der echten Electron-Laufzeit – im Prüfbetrieb:
// kein Internet (die ByCS-Seiten sind ein lokaler Nachbau), keine sichtbaren Fenster, eigener
// Datenordner, erfundene Zugangsdaten. Kein Test berührt den echten ByCS-Server.

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, pbkdf2Sync } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { neuerSchluessel, schluesselKennung, verschluesseln } from '../../shared/bycs-karte.js';
import { sichereWebEinstellungen } from '../src/main/anmeldung.js';
import { ERIKA, MAX, SONDER, beendeAlle, gesamteAusgabe, neuerDatenOrdner, pause, schreibeKameraDatei, starteProgramm, warteBis, zeichneQr } from './hilfe.mjs';

const ANMELDE_URL = 'https://auth.bycs.de/realms/bycs/protocol/openid-connect/auth?client_id=test&response_type=code';
const KURSE_URL = 'https://lernplattform.bycs.de/my/courses.php';
const SCHLUESSEL_DATEI = 'schul-schluessel.verschluesselt.json';

/** Karten mit veraltetem Passwort – und jeweils die neu gedruckte mit dem richtigen. */
const MORITZ_ALT = Object.freeze({ u: 'moritz.mueller', p: 'Altes-Passwort-1' });
const JONAS_ALT = Object.freeze({ u: 'jonas.weber', p: 'Veraltet-2024' });
const JONAS_NEU = Object.freeze({ u: 'jonas.weber', p: 'Richtig-2026' });
const LENA_ALT = Object.freeze({ u: 'lena.huber', p: 'Vergessen-77' });

/** Alles, was auf keinen Fall in einer Ausgabe auftauchen darf. */
const geheim = new Set([MAX.u, MAX.p, ERIKA.u, ERIKA.p, SONDER.u, SONDER.p, MORITZ_ALT.p, JONAS_ALT.p, JONAS_NEU.p, LENA_ALT.p]);
const merkeGeheim = (wert) => { geheim.add(wert); return wert; };
const neuerTestSchluessel = () => merkeGeheim(neuerSchluessel());
const karteFuer = async (daten, schluessel) => merkeGeheim(await verschluesseln(daten, schluessel));

const felder = (anfrage) => Object.fromEntries(new URLSearchParams(anfrage.body ?? ''));

/** Karte "scannen" und warten, bis die Anmeldung eine der Phasen erreicht hat. */
async function melde(lauf, schluessel, { daten = MAX, szenario = {}, phasen = ['ANGEMELDET', 'ABGELEHNT', 'FEHLER', 'ZWISCHENSCHRITT'] } = {}) {
  await lauf.setzeSzenario(szenario);
  await lauf.leereAufzeichnung();
  const antwort = await lauf.scanne(await karteFuer(daten, schluessel));
  assert.equal(antwort.art, 'KARTE', antwort.meldung);
  return lauf.wartePhase(...phasen);
}

after(beendeAlle);

// =====================================================================================
describe('Schul-Schlüssel einrichten, speichern, ersetzen', () => {
  let ordner;
  let lauf;
  const schluesselA = neuerTestSchluessel();
  let schluesselB = neuerTestSchluessel();
  before(async () => { ordner = await neuerDatenOrdner(); });
  after(async () => { await lauf?.beende(); await rm(ordner, { recursive: true, force: true }); });

  it('erster Start: der Schlüssel wird verlangt, Unsinn freundlich abgelehnt', async () => {
    lauf = await starteProgramm({ datenOrdner: ordner });
    const { start } = lauf;
    assert.equal(await start.evaluate(() => document.body.dataset.ansicht), 'schluessel');
    assert.equal(await start.textContent('#schluessel-titel'), 'Schul-Schlüssel einrichten');
    assert.match(await start.textContent('#schluessel-erklaerung'), /braucht es einmalig den Schul-Schlüssel Ihrer Schule/);
    assert.equal((await lauf.stand()).schluessel.vorhanden, false);
    assert.equal(await start.isVisible('#knopf-scannen'), false, 'ohne Schlüssel gibt es noch kein "Karte scannen"');

    await start.fill('#eingabe-schluessel', 'das ist kein Schlüssel');
    await start.click('#knopf-schluessel-ok');
    await start.waitForFunction(() => document.getElementById('meldung-schluessel').dataset.art === 'fehler');
    assert.match(await start.textContent('#meldung-schluessel'), /kein Schul-Schlüssel gefunden/);
    assert.equal(await start.inputValue('#eingabe-schluessel'), '', 'das Eingabefeld wird geleert');
    assert.equal(existsSync(path.join(ordner, SCHLUESSEL_DATEI)), false);

    // ohne Schlüssel wird keine Karte angenommen
    const antwort = await lauf.scanne(await karteFuer(MAX, schluesselA));
    assert.equal(antwort.art, 'FEHLER');
    assert.match(antwort.meldung, /Schul-Schlüssel fehlt/);
    assert.equal((await lauf.anmeldung()).offen, false);
  });

  it('Schlüssel einfügen: wird übernommen, Kennung angezeigt, verschlüsselt gespeichert', async () => {
    const { start } = lauf;
    await start.fill('#eingabe-schluessel', `  ${schluesselA}\n`);
    await start.click('#knopf-schluessel-ok');
    await start.waitForFunction(() => document.body.dataset.ansicht === 'bereit');
    const kennung = await schluesselKennung(schluesselA);
    assert.equal(await start.textContent('#schluessel-kennung'), `Kennung ${kennung}`);
    assert.match(await start.textContent('#schluessel-ablage'), /auf diesem Computer gespeichert/);
    assert.match(await start.textContent('#meldung-bereit'), new RegExp(`Kennung ${kennung}.*verschlüsselt gespeichert`));
    assert.equal(await start.isVisible('#knopf-scannen'), true);
    assert.equal(await start.textContent('#knopf-scannen'), 'Karte scannen');

    const stand = await lauf.stand();
    assert.deepEqual(stand.schluessel, { vorhanden: true, kennung, dauerhaft: true, hinweis: '' });
    assert.ok(!JSON.stringify(stand).includes(schluesselA), 'der Stand für die Oberfläche enthält den Schlüssel nicht');

    const datei = path.join(ordner, SCHLUESSEL_DATEI);
    const roh = readFileSync(datei, 'utf8');
    assert.ok(!roh.includes(schluesselA), 'der Schlüssel steht nicht lesbar in der Datei');
    if (process.platform !== 'win32') assert.equal((await stat(datei)).mode & 0o077, 0);
  });

  it('im Prüfbetrieb wird der echte Schlüsselbund des Benutzers nicht benutzt', { skip: process.platform !== 'darwin' && 'nur auf dem Mac' }, () => {
    // Chromiums Nachbau-Schlüsselbund verschlüsselt mit einem festen, bekannten Kennwort. Lässt sich
    // die Datei damit öffnen, war der echte Schlüsselbund nicht beteiligt.
    const chiffrat = Buffer.from(JSON.parse(readFileSync(path.join(ordner, SCHLUESSEL_DATEI), 'utf8')).daten, 'base64');
    assert.equal(chiffrat.subarray(0, 3).toString('latin1'), 'v10');
    const nachbau = pbkdf2Sync('mock_password', 'saltysalt', 1003, 16, 'sha1');
    const entschluessler = createDecipheriv('aes-128-cbc', nachbau, Buffer.alloc(16, 0x20));
    const klar = Buffer.concat([entschluessler.update(chiffrat.subarray(3)), entschluessler.final()]).toString('utf8');
    assert.equal(klar, schluesselA);
  });

  it('nach einem Neustart ist der Schlüssel wieder da', async () => {
    await lauf.beende();
    lauf = await starteProgramm({ datenOrdner: ordner });
    assert.equal(await lauf.start.evaluate(() => document.body.dataset.ansicht), 'bereit');
    assert.deepEqual((await lauf.stand()).schluessel, { vorhanden: true, kennung: await schluesselKennung(schluesselA), dauerhaft: true, hinweis: '' });
    // und er funktioniert: eine Karte mit diesem Schlüssel wird angenommen
    const stand = await melde(lauf, schluesselA);
    assert.equal(stand.phase, 'ANGEMELDET');
    await lauf.abmelden();
  });

  it('Schlüssel ersetzen: erst den bisherigen bestätigen, dann den neuen laden (Datei aus dem Kartengenerator)', async () => {
    const { start } = lauf;
    while ((await schluesselKennung(schluesselB)) === (await schluesselKennung(schluesselA))) schluesselB = neuerTestSchluessel();
    const kennungA = await schluesselKennung(schluesselA);
    const dateiB = { name: `schul-schluessel-${await schluesselKennung(schluesselB)}.txt`, mimeType: 'text/plain', buffer: Buffer.from(schluesselB) };
    await start.click('#knopf-schluessel-aendern');
    assert.equal(await start.evaluate(() => document.body.dataset.ansicht), 'schluessel');
    assert.equal(await start.evaluate(() => document.body.dataset.schluesselModus), 'bestaetigen');
    assert.equal(await start.textContent('#schluessel-titel'), 'Schul-Schlüssel ändern');
    assert.match(await start.textContent('#schluessel-erklaerung'), new RegExp(`Kennung ${kennungA} eingerichtet.*zuerst GENAU DIESEN Schlüssel`), 'die Erklärung nennt den bisher eingerichteten Schlüssel');
    assert.equal(await start.textContent('#knopf-schluessel-ok'), 'Bisherigen Schlüssel bestätigen');
    assert.equal(await start.isVisible('#knopf-schluessel-entfernen'), false, 'Entfernen gibt es erst nach der Bestätigung');

    // Ein anderer Schlüssel zählt nicht als Bestätigung – und ersetzt auch nichts.
    await start.setInputFiles('#eingabe-schluessel-datei', dateiB);
    await start.waitForFunction(() => document.getElementById('meldung-schluessel').dataset.art === 'fehler');
    assert.match(await start.textContent('#meldung-schluessel'), new RegExp(`nicht der Schul-Schlüssel, der auf diesem Computer eingerichtet ist \\(Kennung ${kennungA}\\)`));
    assert.equal((await lauf.stand()).schluessel.kennung, kennungA);
    assert.equal(await start.evaluate(() => document.body.dataset.schluesselModus), 'bestaetigen');

    // Der bisherige Schlüssel (eingefügt) bestätigt – dann den neuen aus der Datei laden.
    await start.fill('#eingabe-schluessel', schluesselA);
    await start.click('#knopf-schluessel-ok');
    await start.waitForFunction(() => document.body.dataset.schluesselModus === 'aendern');
    assert.equal(await start.isVisible('#knopf-schluessel-entfernen'), true);
    assert.equal(await start.textContent('#knopf-schluessel-ok'), 'Schlüssel übernehmen');
    // Die Datei enthält genau die 43 Zeichen (so erzeugt sie der Kartengenerator).
    await start.setInputFiles('#eingabe-schluessel-datei', dateiB);
    await start.waitForFunction(() => document.body.dataset.ansicht === 'bereit');
    assert.equal(await start.textContent('#schluessel-kennung'), `Kennung ${await schluesselKennung(schluesselB)}`);

    // Karten mit dem alten Schlüssel passen jetzt nicht mehr – mit verständlicher Auskunft
    const alt = await lauf.scanne(await karteFuer(MAX, schluesselA));
    assert.equal(alt.art, 'FEHLER');
    assert.match(alt.meldung, /anderen Schul-Schlüssel/);
    assert.ok(alt.meldung.includes(`Karte: Kennung ${await schluesselKennung(schluesselA)}`));
    assert.ok(alt.meldung.includes(`dieser Computer: Kennung ${await schluesselKennung(schluesselB)}`));
    assert.equal((await lauf.anmeldung()).offen, false);
  });

  it('eine falsche Datei wird abgelehnt, der vorhandene Schlüssel bleibt', async () => {
    const { start } = lauf;
    await start.click('#knopf-schluessel-aendern');
    await start.setInputFiles('#eingabe-schluessel-datei', { name: 'einkaufsliste.txt', mimeType: 'text/plain', buffer: Buffer.from('Milch, Brot, Äpfel') });
    await start.waitForFunction(() => document.getElementById('meldung-schluessel').dataset.art === 'fehler');
    assert.match(await start.textContent('#meldung-schluessel'), /In der Datei wurde kein Schul-Schlüssel gefunden/);
    await start.click('#knopf-schluessel-abbrechen');
    assert.equal(await start.evaluate(() => document.body.dataset.ansicht), 'bereit');
    assert.equal((await lauf.stand()).schluessel.kennung, await schluesselKennung(schluesselB));
  });

  it('ohne den bisherigen Schlüssel lässt sich nichts ändern oder entfernen – auch nicht direkt über die Brücke', async () => {
    const { start } = lauf;
    const kennungB = await schluesselKennung(schluesselB);
    const datei = path.join(ordner, SCHLUESSEL_DATEI);
    const fremd = neuerTestSchluessel();
    const setzen = await start.evaluate((k) => window.bycs.schluesselSetzen(k, 'text'), fremd);
    assert.equal(setzen.ok, false);
    assert.equal(setzen.freigabeNoetig, true);
    assert.match(setzen.meldung, /zuerst den bisherigen Schul-Schlüssel/);
    const loeschen = await start.evaluate(() => window.bycs.schluesselLoeschen());
    assert.equal(loeschen.ok, false);
    assert.equal(loeschen.freigabeNoetig, true);
    assert.equal((await lauf.stand()).schluessel.kennung, kennungB);
    assert.equal(existsSync(datei), true, 'die Schlüssel-Datei ist noch da');

    // Bestätigen und dann „Zurück, nichts ändern“: Die Bestätigung verfällt sofort.
    await start.click('#knopf-schluessel-aendern');
    await start.fill('#eingabe-schluessel', schluesselB);
    await start.click('#knopf-schluessel-ok');
    await start.waitForFunction(() => document.body.dataset.schluesselModus === 'aendern');
    await start.click('#knopf-schluessel-abbrechen');
    assert.equal(await start.evaluate(() => document.body.dataset.ansicht), 'bereit');
    await warteBis(async () => (await start.evaluate((k) => window.bycs.schluesselSetzen(k, 'text'), fremd)).freigabeNoetig === true, { was: 'Bestätigung verfallen' });
    assert.equal((await lauf.stand()).schluessel.kennung, kennungB);
    // Eine bloße Bestätigung ohne Schlüssel ändert nichts.
    assert.equal((await start.evaluate(() => window.bycs.schluesselBestaetigen('', 'text'))).ok, false);
  });

  it('Schlüssel entfernen: nach der Bestätigung, mit zwei Klicks – die Datei ist danach weg', async () => {
    const { start } = lauf;
    await start.click('#knopf-schluessel-aendern');
    await start.setInputFiles('#eingabe-schluessel-datei', { name: 'schul-schluessel.txt', mimeType: 'text/plain', buffer: Buffer.from(schluesselB) });
    await start.waitForFunction(() => document.body.dataset.schluesselModus === 'aendern');
    await start.click('#knopf-schluessel-entfernen');
    assert.match(await start.textContent('#knopf-schluessel-entfernen'), /Wirklich entfernen/);
    assert.equal((await lauf.stand()).schluessel.vorhanden, true, 'ein Klick allein entfernt nichts');
    await start.click('#knopf-schluessel-entfernen');
    await warteBis(async () => !(await lauf.stand()).schluessel.vorhanden, { was: 'Schlüssel entfernt' });
    assert.equal(await start.evaluate(() => document.body.dataset.ansicht), 'schluessel');
    assert.equal(existsSync(path.join(ordner, SCHLUESSEL_DATEI)), false);
  });
});

// =====================================================================================
describe('Computer ohne sicheren Speicher', () => {
  let ordner;
  let lauf;
  const schluessel = neuerTestSchluessel();
  before(async () => { ordner = await neuerDatenOrdner(); });
  after(async () => { await lauf?.beende(); await rm(ordner, { recursive: true, force: true }); });

  it('sagt es deutlich und behält den Schlüssel nur für diese Sitzung', async () => {
    lauf = await starteProgramm({ datenOrdner: ordner, umgebung: { BYCS_TEST_OHNE_TRESOR: '1' } });
    const erg = await lauf.richteSchluesselEin(schluessel);
    assert.equal(erg.ok, true);
    assert.equal(erg.dauerhaft, false);
    assert.match(erg.meldung, /nicht sicher speichern/);
    assert.match(await lauf.start.textContent('#schluessel-ablage'), /nur bis zum Beenden/);
    assert.match(await lauf.start.textContent('#schluessel-hinweis'), /nicht sicher speichern.*neu eingegeben/);
    assert.equal(existsSync(path.join(ordner, SCHLUESSEL_DATEI)), false, 'es wird nichts auf die Festplatte geschrieben');
    // in dieser Sitzung funktioniert er trotzdem
    assert.equal((await melde(lauf, schluessel)).phase, 'ANGEMELDET');
    await lauf.abmelden();
  });

  it('nach dem Neustart ist er weg', async () => {
    await lauf.beende();
    lauf = await starteProgramm({ datenOrdner: ordner, umgebung: { BYCS_TEST_OHNE_TRESOR: '1' } });
    assert.equal(await lauf.start.evaluate(() => document.body.dataset.ansicht), 'schluessel');
    assert.equal((await lauf.stand()).schluessel.vorhanden, false);
  });
});

// =====================================================================================
describe('Anmeldung mit der Karte', () => {
  let lauf;
  const schluessel = neuerTestSchluessel();
  before(async () => {
    lauf = await starteProgramm();
    await lauf.richteSchluesselEin(schluessel);
  });
  after(async () => { await lauf?.beende(); });
  beforeEach(async () => {
    if ((await lauf.anmeldung()).offen) await lauf.abmelden();
    await lauf.setzeSzenario({});
    await lauf.leereAufzeichnung();
  });

  it('füllt die Anmeldeseite aus und schickt genau einmal ab – mit den Daten der Karte', async () => {
    const stand = await melde(lauf, schluessel, { daten: SONDER });
    assert.equal(stand.phase, 'ANGEMELDET');
    assert.equal(stand.art, 'ok');

    const anfragen = await lauf.anfragen();
    assert.deepEqual(anfragen.map((a) => `${a.methode} ${new URL(a.url).host}${new URL(a.url).pathname}`), [
      'GET lernplattform.bycs.de/',
      'GET auth.bycs.de/realms/bycs/protocol/openid-connect/auth',
      'POST auth.bycs.de/realms/bycs/login-actions/authenticate',
      'GET lernplattform.bycs.de/my/courses.php',
    ]);
    const abgeschickt = anfragen.filter((a) => a.methode === 'POST');
    assert.equal(abgeschickt.length, 1);
    assert.equal(felder(abgeschickt[0]).username, SONDER.u);
    assert.equal(felder(abgeschickt[0]).password, SONDER.p);

    const seite = await warteBis(() => lauf.bycsFenster(), { was: 'ByCS-Fenster' });
    assert.equal(seite.url(), KURSE_URL);
    assert.equal((await lauf.einblick()).datenImSpeicher, false, 'die Zugangsdaten sind nach dem Ausfüllen verworfen');
    assert.match(await lauf.start.textContent('#meldung-anmeldung'), /Anmeldung hat geklappt/);
    assert.equal(await lauf.start.textContent('#knopf-abmelden'), 'Abmelden / Nächste Karte');

    await pause(800);
    assert.equal((await lauf.abgeschickt()).length, 1, 'es bleibt bei einer Absendung');

    // Solange alles gut läuft, drängt sich das Startfenster nicht vor das ByCS-Fenster – nach dem Abmelden kommt es nach vorn.
    assert.deepEqual(await lauf.nachVorn(), []);
    await lauf.abmelden();
    assert.deepEqual(await lauf.nachVorn(), ['GESCHLOSSEN']);
  });

  it('falsches Passwort: Die Anmeldeseite erscheint erneut – es gibt KEINEN zweiten Versuch', async () => {
    const stand = await melde(lauf, schluessel, { daten: MORITZ_ALT, szenario: { nachAbsenden: 'FALSCH' } });
    assert.equal(stand.phase, 'ABGELEHNT');
    assert.equal(stand.art, 'fehler');
    assert.match(stand.meldung, /Ungültige Kennung oder ungültiges Passwort/, 'der Grund von der Anmeldeseite wird genannt');
    assert.match(stand.meldung, /kein zweiter Versuch/);
    assert.equal((await lauf.einblick()).herkunft, 'karte');
    assert.match(await lauf.start.textContent('#meldung-anmeldung'), /nicht angenommen.*Ungültige Kennung/);
    assert.equal(await lauf.start.getAttribute('#meldung-anmeldung', 'data-art'), 'fehler');
    assert.equal(await lauf.start.textContent('#knopf-abmelden'), 'ByCS-Fenster schließen', 'nach einer Ablehnung heißt der Knopf nicht „Nächste Karte“');
    assert.deepEqual(await lauf.nachVorn(), ['FEHLER'], 'das Startfenster mit der Begründung kommt nach vorn');

    await pause(1500);
    assert.equal((await lauf.abgeschickt()).length, 1, 'genau eine Absendung');
    const seite = lauf.bycsFenster();
    assert.equal(await seite.inputValue('#input-username'), '', 'die erneut gezeigte Seite wird nicht ausgefüllt');
    assert.equal(await seite.inputValue('#input-password'), '');

    // Selbst wenn die Anmeldeseite danach noch einmal frisch erscheint, passiert nichts mehr.
    await lauf.setzeSzenario({});
    await seite.evaluate((url) => { location.href = url; }, ANMELDE_URL).catch(() => {});
    await warteBis(async () => (await lauf.anfragen()).filter((a) => a.methode === 'GET' && a.url === ANMELDE_URL).length >= 2, { was: 'Anmeldeseite erneut geladen' });
    await pause(1000);
    assert.equal((await lauf.abgeschickt()).length, 1);
    assert.equal(await seite.inputValue('#input-password'), '');
    assert.equal((await lauf.anmeldung()).phase, 'ABGELEHNT', 'die Begründung bleibt stehen');
  });

  it('eine abgelehnte Karte wird bis zum Programmende nicht noch einmal angenommen – mit neuem Passwort schon', async () => {
    const stand = await melde(lauf, schluessel, { daten: JONAS_ALT, szenario: { nachAbsenden: 'FALSCH' } });
    assert.equal(stand.phase, 'ABGELEHNT');
    assert.equal((await lauf.abgeschickt()).length, 1);
    await lauf.abmelden();
    await lauf.setzeSzenario({});
    await lauf.leereAufzeichnung();

    // Dieselbe Karte noch einmal – auch neu verschlüsselt, also wie eine neu gedruckte Karte mit denselben Daten
    for (let i = 0; i < 3; i++) {
      const nochmal = await lauf.scanne(await karteFuer(JONAS_ALT, schluessel));
      assert.equal(nochmal.art, 'GESPERRT');
      assert.match(nochmal.meldung, /eben abgelehnt.*nicht noch einmal an.*Lehrkraft/);
    }
    assert.equal((await lauf.anmeldung()).offen, false, 'kein ByCS-Fenster');
    assert.equal(lauf.bycsFensterAlle().length, 0);
    assert.deepEqual(await lauf.anfragen(), [], 'keine einzige Anfrage an ByCS');
    assert.equal((await lauf.haupt(() => globalThis.__bycsTest.teile.gedaechtnis())).abgelehnt >= 1, true);

    // Die neu gedruckte Karte mit dem richtigen Passwort funktioniert sofort.
    const neu = await melde(lauf, schluessel, { daten: JONAS_NEU });
    assert.equal(neu.phase, 'ANGEMELDET');
    const abgeschickt = await lauf.abgeschickt();
    assert.equal(abgeschickt.length, 1);
    assert.deepEqual([felder(abgeschickt[0]).username, felder(abgeschickt[0]).password], [JONAS_NEU.u, JONAS_NEU.p]);
    // Im Datenordner steht davon nichts (das Gedächtnis lebt nur im Arbeitsspeicher).
    const dateien = await lauf.haupt(({ app }) => {
      const fs = process.getBuiltinModule('node:fs');
      return fs.readdirSync(app.getPath('userData')).filter((n) => /\.json$/.test(n)).map((n) => fs.readFileSync(`${app.getPath('userData')}/${n}`, 'utf8'));
    });
    for (const inhalt of dateien) assert.ok(!/jonas|abgelehnt/i.test(inhalt));
  });

  it('die Anmeldeseite war schon abgeschickt (Markierung der Ausfüll-Regeln): ruhiger Hinweis, nichts abgeschickt', async () => {
    const stand = await melde(lauf, schluessel, { szenario: { start: 'SCHON_MARKIERT' } });
    assert.equal(stand.phase, 'FEHLER');
    assert.equal(stand.art, 'hinweis');
    assert.match(stand.meldung, /schon abgeschickt worden.*nicht noch einmal ab/);
    await pause(800);
    assert.equal((await lauf.abgeschickt()).length, 0);
    const seite = lauf.bycsFenster();
    assert.equal(await seite.inputValue('#input-username'), '', 'die Ausfüll-Regeln haben nichts eingetragen');
    assert.equal(await seite.inputValue('#input-password'), '');
    assert.equal((await lauf.einblick()).datenImSpeicher, false);
    assert.deepEqual(await lauf.nachVorn(), [], 'ein Hinweis holt das Startfenster nicht nach vorn');
    assert.equal(await lauf.start.getAttribute('#meldung-anmeldung', 'data-art'), 'hinweis');
  });

  it('nach dem Abschicken eine Fehlerseite von ByCS: Fehler mit dem Text der Seite, kein zweiter Versuch', async () => {
    const stand = await melde(lauf, schluessel, { szenario: { nachAbsenden: 'FEHLERSEITE' } });
    assert.equal(stand.phase, 'FEHLER');
    assert.equal(stand.art, 'fehler');
    assert.match(stand.meldung, /Nach dem Abschicken zeigte ByCS eine Fehlermeldung: „Die Sitzung ist abgelaufen/);
    await pause(800);
    assert.equal((await lauf.abgeschickt()).length, 1);
    assert.equal(await lauf.start.textContent('#knopf-abmelden'), 'ByCS-Fenster schließen');
  });

  it('zeigt die Anmeldeseite schon vorher einen Fehler, wird gar nichts abgeschickt', async () => {
    const stand = await melde(lauf, schluessel, { szenario: { fehlerVorher: true } });
    assert.equal(stand.phase, 'FEHLER');
    assert.match(stand.meldung, /zeigte bereits eine Fehlermeldung.*Ungültige Kennung/);
    assert.match(stand.meldung, /nichts abgeschickt/);
    await pause(800);
    assert.equal((await lauf.abgeschickt()).length, 0);
    const seite = lauf.bycsFenster();
    assert.equal(await seite.inputValue('#input-username'), '');
    assert.equal(await seite.inputValue('#input-password'), '');
    assert.equal((await lauf.einblick()).datenImSpeicher, false);
  });

  it('eine Anmeldeseite ohne Formular: ein Versuch, danach nie wieder – auch wenn später ein Formular kommt', async () => {
    const stand = await melde(lauf, schluessel, { szenario: { start: 'KEIN_FORMULAR' } });
    assert.equal(stand.phase, 'FEHLER');
    assert.match(stand.meldung, /kein Anmeldeformular gefunden/);
    assert.equal((await lauf.einblick()).datenImSpeicher, false);

    await lauf.setzeSzenario({});
    const seite = lauf.bycsFenster();
    await seite.evaluate((url) => { location.href = `${url}&nochmal=1`; }, ANMELDE_URL);
    await seite.waitForSelector('#kc-form-login');
    await pause(1000);
    assert.equal((await lauf.abgeschickt()).length, 0);
    assert.equal(await seite.inputValue('#input-username'), '');
  });

  it('ein Formular auf einem ANDEREN Rechner wird nie ausgefüllt (Lernplattform selbst)', async () => {
    await lauf.setzeSzenario({ start: 'FORMULAR' });
    await lauf.leereAufzeichnung();
    assert.equal((await lauf.scanne(await karteFuer(MAX, schluessel))).art, 'KARTE');
    const seite = await warteBis(() => lauf.bycsFenster(), { was: 'ByCS-Fenster' });
    await seite.waitForSelector('#kc-form-login');
    await pause(1200);
    assert.equal(new URL(seite.url()).host, 'lernplattform.bycs.de');
    assert.equal(await seite.inputValue('#input-username'), '');
    assert.equal(await seite.inputValue('#input-password'), '');
    assert.equal((await lauf.abgeschickt()).length, 0);
    assert.equal((await lauf.anmeldung()).phase, 'LAEDT', 'das Programm wartet weiter auf die echte Anmeldeseite');
  });

  it('ein Formular auf einem anderen ByCS-Rechner (nicht auth.bycs.de) wird nie ausgefüllt', async () => {
    await lauf.setzeSzenario({ start: 'ANDERER_BYCS_RECHNER' });
    await lauf.leereAufzeichnung();
    assert.equal((await lauf.scanne(await karteFuer(MAX, schluessel))).art, 'KARTE');
    const seite = await warteBis(() => lauf.bycsFenster(), { was: 'ByCS-Fenster' });
    await seite.waitForSelector('#kc-form-login');
    await pause(1200);
    assert.equal(new URL(seite.url()).host, 'auth-test.bycs.de');
    assert.equal(await seite.inputValue('#input-username'), '');
    assert.equal(await seite.inputValue('#input-password'), '');
    assert.equal((await lauf.abgeschickt()).length, 0);
  });

  it('eine Umleitung zu einem fremden Rechner wird gar nicht erst geladen', async () => {
    await lauf.setzeSzenario({ start: 'FREMD' });
    await lauf.leereAufzeichnung();
    assert.equal((await lauf.scanne(await karteFuer(MAX, schluessel))).art, 'KARTE');
    await warteBis(async () => (await lauf.extern()).length > 0, { was: 'Übergabe an den Browser' });
    await pause(800);
    assert.deepEqual(await lauf.extern(), ['https://auth.bycs.de.example.org/realms/bycs/anmeldung']);
    const anfragen = await lauf.anfragen();
    assert.ok(!anfragen.some((a) => a.url.includes('example.org')), 'der fremde Rechner wurde nie angefragt');
    assert.equal(anfragen.filter((a) => a.methode === 'POST').length, 0);
    assert.ok(!lauf.app.windows().some((w) => w.url().includes('example.org')));
  });

  it('ByCS verlangt nach dem Abschicken noch etwas (z. B. neues Passwort): Hinweis, kein zweiter Versuch', async () => {
    const stand = await melde(lauf, schluessel, { szenario: { nachAbsenden: 'ZWISCHENSCHRITT' } });
    assert.equal(stand.phase, 'ZWISCHENSCHRITT');
    assert.match(stand.meldung, /im ByCS-Fenster weitermachen/);
    await pause(800);
    assert.equal((await lauf.abgeschickt()).length, 1);
  });

  it('keine Internetverbindung: verständliche Meldung, Zugangsdaten werden verworfen', async () => {
    const stand = await melde(lauf, schluessel, { szenario: { start: 'NETZFEHLER' } });
    assert.equal(stand.phase, 'FEHLER');
    assert.match(stand.meldung, /konnte nicht geladen werden.*Internetverbindung/);
    assert.equal((await lauf.einblick()).datenImSpeicher, false);
    assert.equal((await lauf.abgeschickt()).length, 0);
  });

  it('solange ein ByCS-Fenster offen ist, wird keine zweite Karte angenommen', async () => {
    assert.equal((await melde(lauf, schluessel)).phase, 'ANGEMELDET');
    const zweite = await lauf.scanne(await karteFuer(ERIKA, schluessel));
    assert.equal(zweite.art, 'BELEGT');
    assert.match(zweite.meldung, /Abmelden \/ Nächste Karte/);
    assert.equal(lauf.bycsFensterAlle().length, 1);
    assert.equal((await lauf.abgeschickt()).length, 1);
    assert.equal(felder((await lauf.abgeschickt())[0]).username, MAX.u);
  });

  it('andere QR-Codes und kaputte Karten: freundlicher Hinweis, kein Fenster', async () => {
    for (const text of ['https://example.org/speisekarte', 'Hallo', 'BYCS2:abc', '']) {
      const antwort = await lauf.scanne(text);
      assert.equal(antwort.art, 'FREMD', text);
      assert.match(antwort.meldung, /keine ByCS-Anmeldekarte/);
    }
    const karte = await karteFuer(MAX, schluessel);
    const kaputt = await lauf.scanne(karte.slice(0, karte.length - 5));
    assert.equal(kaputt.art, 'FEHLER');
    assert.match(kaputt.meldung, /nicht richtig gelesen/);
    const sehrLang = await lauf.scanne(`BYCS1:${'A'.repeat(5000)}`);
    assert.equal(sehrLang.art, 'FREMD');
    assert.equal((await lauf.anmeldung()).offen, false);
    assert.equal(lauf.bycsFensterAlle().length, 0);
    assert.equal((await lauf.anfragen()).length, 0);
  });

  it('jeder Scan bekommt eine frische Sitzung, die nicht gespeichert wird; Abmelden löscht alles', async () => {
    // --- erster Scan ---
    assert.equal((await melde(lauf, schluessel, { daten: MAX })).phase, 'ANGEMELDET');
    const erste = await lauf.einblick();
    const seite1 = lauf.bycsFenster();
    await seite1.waitForFunction(() => document.cookie.includes('NachbauSitzung='));
    const cookie1 = await seite1.evaluate(() => document.cookie);
    assert.equal(await seite1.evaluate(() => localStorage.getItem('nachbau')), 'angemeldet');
    const sitzungNr1 = (await lauf.sitzungen()).length - 1;
    const info1 = (await lauf.sitzungen())[sitzungNr1];
    assert.equal(info1.gespeichert, false, 'die Sitzung lebt nur im Arbeitsspeicher');
    assert.equal(info1.speicherPfad, null, 'sie hat keinen Ordner auf der Festplatte');
    assert.ok((await lauf.haupt((_e, nr) => globalThis.__bycsTest.sitzungsObjekte[nr].cookies.get({}), sitzungNr1)).length > 0);

    // --- abmelden ---
    await lauf.abmelden();
    assert.equal(lauf.bycsFensterAlle().length, 0, 'das ByCS-Fenster ist zu');
    assert.deepEqual(await lauf.haupt((_e, nr) => globalThis.__bycsTest.sitzungsObjekte[nr].cookies.get({}), sitzungNr1), [], 'Cookies der alten Sitzung sind gelöscht');
    const danach = await lauf.anmeldung();
    assert.equal(danach.phase, 'KEINE');
    assert.match(danach.meldung, /Abgemeldet.*gelöscht/);

    // --- zweiter Scan: hält an der Anmeldeseite an, damit wir die leere Sitzung ansehen können ---
    await lauf.setzeSzenario({ fehlerVorher: true });
    await lauf.leereAufzeichnung();
    assert.equal((await lauf.scanne(await karteFuer(ERIKA, schluessel))).art, 'KARTE');
    await lauf.wartePhase('FEHLER');
    const zweite = await lauf.einblick();
    assert.notEqual(zweite.partition, erste.partition, 'neue Sitzung für jeden Scan');
    assert.ok(!zweite.partition.startsWith('persist:'));
    const sitzungNr2 = (await lauf.sitzungen()).length - 1;
    assert.equal(sitzungNr2, sitzungNr1 + 1);
    assert.deepEqual(await lauf.haupt((_e, nr) => globalThis.__bycsTest.sitzungsObjekte[nr].cookies.get({}), sitzungNr2), [], 'die neue Sitzung beginnt leer');

    // und im Fenster selbst ist von der ersten Anmeldung nichts zu sehen
    await lauf.setzeSzenario({});
    const seite2 = lauf.bycsFenster();
    await seite2.evaluate(() => { location.href = 'https://lernplattform.bycs.de/leer'; });
    await seite2.waitForURL('https://lernplattform.bycs.de/leer');
    assert.equal(await seite2.evaluate(() => document.cookie), '');
    assert.equal(await seite2.evaluate(() => localStorage.getItem('nachbau')), null);
    assert.ok(cookie1.length > 0);

    // im Datenordner liegt nichts von den Anmeldungen
    const dateien = await lauf.haupt(({ app }) => {
      const fs = process.getBuiltinModule('node:fs');
      return fs.readdirSync(app.getPath('userData'), { recursive: true }).map(String);
    });
    assert.ok(!dateien.some((d) => /bycs-scan|Partitions/i.test(d)), 'kein Ordner für Scan-Sitzungen');
  });

  it('das ByCS-Fenster von Hand schließen gilt als Abmelden', async () => {
    assert.equal((await melde(lauf, schluessel)).phase, 'ANGEMELDET');
    const sitzungNr = (await lauf.sitzungen()).length - 1;
    await lauf.haupt(() => globalThis.__bycsTest.teile.anmeldung.aktuellesFenster().close());
    await warteBis(async () => !(await lauf.anmeldung()).offen, { was: 'Fenster geschlossen' });
    assert.match((await lauf.anmeldung()).meldung, /ByCS-Fenster wurde geschlossen.*gelöscht/);
    await warteBis(async () => (await lauf.haupt((_e, nr) => globalThis.__bycsTest.sitzungsObjekte[nr].cookies.get({}), sitzungNr)).length === 0, { was: 'Cookies gelöscht' });
    assert.equal(await lauf.start.evaluate(() => document.body.dataset.ansicht), 'bereit');
    assert.match(await lauf.start.textContent('#meldung-bereit'), /ByCS-Fenster wurde geschlossen/);
  });

  it('Ziel "ByCS-Portal" lässt sich einstellen und bleibt gespeichert', async () => {
    const { start } = lauf;
    assert.deepEqual(await start.$$eval('#ziel-wahl option', (o) => o.map((e) => [e.value, e.textContent])), [['lernplattform', 'ByCS-Lernplattform'], ['portal', 'ByCS-Portal']]);
    assert.equal(await start.inputValue('#ziel-wahl'), 'lernplattform');
    await start.selectOption('#ziel-wahl', 'portal');
    await warteBis(async () => (await lauf.stand()).ziel === 'portal', { was: 'Ziel gespeichert' });
    assert.deepEqual(JSON.parse(readFileSync(path.join(lauf.ordner, 'einstellungen.json'), 'utf8')), { ziel: 'portal' });

    assert.equal((await melde(lauf, schluessel)).phase, 'ANGEMELDET');
    assert.equal((await lauf.anfragen())[0].url, 'https://portal.bycs.de/');
    await lauf.abmelden();

    // unbekannte Ziele werden nicht angenommen
    assert.deepEqual(await start.evaluate(() => window.bycs.zielSetzen('https://example.org/')), { ok: false });
    assert.equal((await lauf.stand()).ziel, 'portal');
    await start.selectOption('#ziel-wahl', 'lernplattform');
    await warteBis(async () => (await lauf.stand()).ziel === 'lernplattform', { was: 'Ziel zurückgestellt' });
  });
});

// =====================================================================================
describe('Karten-Daten warten nicht ewig', () => {
  let lauf;
  const schluessel = neuerTestSchluessel();
  before(async () => {
    lauf = await starteProgramm({ umgebung: { BYCS_TEST_WARTEZEIT_MS: '1500' } });
    await lauf.richteSchluesselEin(schluessel);
  });
  after(async () => { await lauf?.beende(); });

  it('erscheint die Anmeldeseite nicht rechtzeitig, werden die Daten verworfen – später wird nichts mehr ausgefüllt', async () => {
    await lauf.setzeSzenario({ start: 'FORMULAR' });
    assert.equal((await lauf.scanne(await karteFuer(MAX, schluessel))).art, 'KARTE');
    assert.equal((await lauf.einblick()).datenImSpeicher, true, 'bis zur Anmeldeseite liegen die Daten im Arbeitsspeicher');
    const stand = await lauf.wartePhase('FEHLER');
    assert.match(stand.meldung, /nicht rechtzeitig erschienen.*verworfen/);
    assert.equal((await lauf.einblick()).datenImSpeicher, false);

    await lauf.setzeSzenario({});
    const seite = lauf.bycsFenster();
    await seite.evaluate((url) => { location.href = url; }, ANMELDE_URL);
    await seite.waitForURL(ANMELDE_URL);
    await seite.waitForSelector('#kc-form-login');
    await pause(1000);
    assert.equal((await lauf.abgeschickt()).length, 0);
    assert.equal(await seite.inputValue('#input-username'), '');
  });
});

// =====================================================================================
describe('Antwort von ByCS lässt auf sich warten', () => {
  let lauf;
  const schluessel = neuerTestSchluessel();
  before(async () => {
    lauf = await starteProgramm({ umgebung: { BYCS_TEST_ANTWORTFRIST_MS: '700' } });
    await lauf.richteSchluesselEin(schluessel);
  });
  after(async () => { await lauf?.beende(); });

  it('nach der Frist ein Hinweis statt „Einen Moment bitte“ – kommt die Antwort doch, ist man angemeldet; abgeschickt wird nur einmal', async () => {
    const stand = await melde(lauf, schluessel, { szenario: { nachAbsenden: 'LANGSAM', verzoegerungMs: 2500 }, phasen: ['KEINE_ANTWORT', 'ANGEMELDET', 'FEHLER'] });
    assert.equal(stand.phase, 'KEINE_ANTWORT');
    assert.equal(stand.art, 'hinweis');
    assert.match(stand.meldung, /noch nicht geantwortet/);
    assert.equal((await lauf.abgeschickt()).length, 1);
    assert.equal((await lauf.wartePhase('ANGEMELDET', 'FEHLER', 'ABGELEHNT')).phase, 'ANGEMELDET');
    assert.equal((await lauf.abgeschickt()).length, 1);
  });
});

// =====================================================================================
describe('Das ByCS-Fenster bleibt bei ByCS', () => {
  let lauf;
  let seite;
  const schluessel = neuerTestSchluessel();
  before(async () => {
    lauf = await starteProgramm();
    await lauf.richteSchluesselEin(schluessel);
  });
  after(async () => { await lauf?.beende(); });
  beforeEach(async () => {
    if ((await lauf.anmeldung()).offen) await lauf.abmelden();
    assert.equal((await melde(lauf, schluessel)).phase, 'ANGEMELDET');
    seite = await warteBis(() => lauf.bycsFenster(), { was: 'ByCS-Fenster' });
    await seite.waitForSelector('#link-bycs');
    await lauf.leereAufzeichnung();
  });
  const klicke = (id) => seite.evaluate((i) => document.getElementById(i).click(), id);

  it('Links zu anderen ByCS-Seiten öffnen sich im Fenster', async () => {
    await klicke('link-bycs');
    await seite.waitForURL('https://mebis.bycs.de/seite');
    assert.deepEqual(await lauf.extern(), []);
    assert.equal((await lauf.anmeldung()).phase, 'ANGEMELDET');
  });

  it('Links nach draußen öffnet der normale Browser – das Fenster bleibt, wo es ist', async () => {
    await klicke('link-fremd');
    await warteBis(async () => (await lauf.extern()).length === 1, { was: 'Übergabe an den Browser' });
    await pause(500);
    assert.deepEqual(await lauf.extern(), ['https://example.org/fremd']);
    assert.equal(seite.url(), KURSE_URL);
    assert.deepEqual(await lauf.anfragen(), [], 'die fremde Seite wurde vom Programm nicht angefragt');
  });

  it('auch ByCS ohne https (http://) bleibt nicht im Fenster', async () => {
    await klicke('link-http');
    await warteBis(async () => (await lauf.extern()).length === 1, { was: 'Übergabe an den Browser' });
    assert.deepEqual(await lauf.extern(), ['http://lernplattform.bycs.de/unverschluesselt']);
    assert.equal(seite.url(), KURSE_URL);
    assert.deepEqual(await lauf.anfragen(), []);
  });

  it('eine Umleitung nach draußen wird abgefangen', async () => {
    await klicke('link-umleitung');
    await warteBis(async () => (await lauf.extern()).length === 1, { was: 'Übergabe an den Browser' });
    await pause(500);
    assert.deepEqual(await lauf.extern(), ['https://example.org/umgeleitet']);
    assert.equal(seite.url(), KURSE_URL);
    assert.deepEqual((await lauf.anfragen()).map((a) => a.url), ['https://lernplattform.bycs.de/weiter-fremd']);
  });

  it('neues Fenster nach draußen: kein Fenster, sondern der normale Browser', async () => {
    await klicke('link-fremd-neu');
    await warteBis(async () => (await lauf.extern()).length === 1, { was: 'Übergabe an den Browser' });
    await pause(500);
    assert.deepEqual(await lauf.extern(), ['https://example.org/neues-fenster']);
    assert.equal(lauf.bycsFensterAlle().length, 1);
    assert.deepEqual(await lauf.anfragen(), []);
  });

  it('neues Fenster innerhalb von ByCS: erlaubt, gleiche Sitzung, gleiche Regeln – und beim Abmelden mit geschlossen', async () => {
    const neues = lauf.app.waitForEvent('window');
    await klicke('link-bycs-neu');
    const kind = await neues;
    await kind.waitForURL('https://drive.bycs.de/neues-fenster');
    assert.equal((await lauf.einblick()).fenster, 2);
    // gleiche Sitzung: das Cookie der Lernplattform-Sitzung ist nicht sichtbar (anderer Rechner), aber die Anfrage lief über dieselbe Sitzung
    const anfragen = await lauf.anfragen();
    const sitzungNr = (await lauf.sitzungen()).length - 1;
    assert.deepEqual(anfragen.map((a) => [a.sitzung, a.url]), [[sitzungNr, 'https://drive.bycs.de/neues-fenster']]);
    // kein Zugriff auf das Programm
    assert.deepEqual(await kind.evaluate(() => [typeof window.bycs, typeof window.require, typeof window.process]), ['undefined', 'undefined', 'undefined']);
    // auch hier: nach draußen geht es nicht
    await kind.evaluate(() => { location.href = 'https://example.org/aus-dem-zweiten-fenster'; });
    await warteBis(async () => (await lauf.extern()).length === 1, { was: 'Übergabe an den Browser' });
    assert.equal(kind.url(), 'https://drive.bycs.de/neues-fenster');

    await lauf.abmelden();
    await warteBis(() => lauf.bycsFensterAlle().length === 0, { was: 'beide Fenster sind zu' });
  });

  it('Sonder-Adressen (javascript:, file:, data:, eigene Programm-Adresse) führen nirgendwohin', async () => {
    for (const ziel of ['file:///etc/hosts', 'data:text/html,<h1>x</h1>', 'bycs-app://start/index.html', 'blob:https://example.org/3f0c9a52-1111-2222-3333-444455556666']) {
      await seite.evaluate((z) => { try { location.href = z; } catch (e) { /* vom Browser selbst abgelehnt */ } }, ziel);
      await pause(300);
      assert.equal(seite.url(), KURSE_URL, ziel);
    }
    for (const ziel of ['bycs-app://start/index.html', 'about:blank', 'file:///etc/hosts']) {
      await seite.evaluate((z) => { window.open(z); }, ziel);
    }
    await pause(500);
    assert.equal(lauf.bycsFensterAlle().length, 1, 'kein zusätzliches Fenster');
    assert.deepEqual(await lauf.extern(), [], 'nichts davon geht an den Browser');
    assert.deepEqual(await lauf.anfragen(), []);
  });

  it('von der ByCS-Seite selbst erzeugter Inhalt (z. B. eine PDF-Vorschau) darf im Fenster bleiben', async () => {
    await seite.evaluate(() => { location.href = URL.createObjectURL(new Blob(['<title>Vorschau</title><h1 id="vorschau">selbst erzeugt</h1>'], { type: 'text/html' })); });
    await seite.waitForSelector('#vorschau');
    assert.match(seite.url(), /^blob:https:\/\/lernplattform\.bycs\.de\//);
    assert.equal((await lauf.anmeldung()).offen, true, 'das Fenster bleibt offen');
    assert.deepEqual(await lauf.extern(), []);
    assert.deepEqual(await lauf.anfragen(), [], 'dafür wird nichts aus dem Netz geladen');
  });

  it('eine leere Seite (about:blank) ist harmlos: kein fremder Inhalt, nichts wird ausgefüllt', async () => {
    await seite.evaluate(() => { location.href = 'about:blank'; }).catch(() => {});
    await seite.waitForURL('about:blank');
    await pause(300);
    assert.equal((await lauf.anmeldung()).offen, true);
    assert.deepEqual(await lauf.extern(), []);
    assert.deepEqual(await lauf.anfragen(), []);
    assert.equal((await lauf.abgeschickt()).length, 0);
  });

  it('Sicherheitsnetz: landet trotzdem eine fremde Seite im Fenster, wird es geschlossen', async () => {
    // loadURL umgeht die normalen Navigations-Ereignisse – so wird das Netz darunter geprüft.
    await lauf.haupt(() => { globalThis.__bycsTest.teile.anmeldung.aktuellesFenster().webContents.loadURL('https://example.org/direkt').catch(() => {}); });
    await warteBis(async () => !(await lauf.anmeldung()).offen, { was: 'Fenster geschlossen' });
    const stand = await lauf.anmeldung();
    assert.equal(stand.art, 'fehler');
    assert.match(stand.meldung, /außerhalb von ByCS/);
    assert.equal(lauf.bycsFensterAlle().length, 0);
  });
});

// =====================================================================================
describe('Härtung der Fenster', () => {
  let lauf;
  let seite;
  const schluessel = neuerTestSchluessel();
  before(async () => {
    lauf = await starteProgramm();
    await lauf.richteSchluesselEin(schluessel);
    assert.equal((await melde(lauf, schluessel, { szenario: { fehlerVorher: true } })).phase, 'FEHLER'); // bleibt auf der Anmeldeseite stehen
    seite = await warteBis(() => lauf.bycsFenster(), { was: 'ByCS-Fenster' });
  });
  after(async () => { await lauf?.beende(); });

  it('ByCS-Fenster: abgeschottet, kein Vorab-Skript, kein Node, keine Brücke zum Programm', async () => {
    const e = await lauf.haupt(() => {
      const alle = globalThis.__bycsTest.teile.anmeldung.aktuellesFenster().webContents.getLastWebPreferences();
      return Object.fromEntries(['sandbox', 'contextIsolation', 'nodeIntegration', 'nodeIntegrationInSubFrames', 'nodeIntegrationInWorker', 'webSecurity', 'allowRunningInsecureContent', 'webviewTag', 'experimentalFeatures'].map((n) => [n, alle[n]]));
    });
    assert.equal(e.sandbox, true);
    assert.equal(e.contextIsolation, true);
    assert.equal(e.nodeIntegration, false);
    assert.equal(e.nodeIntegrationInSubFrames, false);
    assert.equal(e.nodeIntegrationInWorker, false);
    assert.equal(e.webSecurity, true);
    assert.equal(e.allowRunningInsecureContent, false);
    assert.equal(e.webviewTag, false);
    assert.equal(e.experimentalFeatures, false);
    // Vorgabe für jedes Fenster mit Internet-Inhalt: kein Vorab-Skript, keine Entwicklerwerkzeuge
    const vorgabe = sichereWebEinstellungen();
    assert.equal(vorgabe.preload, undefined);
    assert.equal(vorgabe.devTools, false);
    assert.equal(vorgabe.sandbox, true);
    assert.equal(vorgabe.contextIsolation, true);
    assert.equal(vorgabe.nodeIntegration, false);
    // auch die Sitzung bringt kein Vorab-Skript mit
    assert.deepEqual(await lauf.haupt(() => globalThis.__bycsTest.teile.anmeldung.aktuelleSitzung().getPreloadScripts().length), 0);
    assert.deepEqual(await seite.evaluate(() => [typeof window.bycs, typeof window.require, typeof window.process, typeof window.module, typeof window.Buffer]), ['undefined', 'undefined', 'undefined', 'undefined', 'undefined']);
    assert.equal(new URL(seite.url()).host, 'auth.bycs.de');
  });

  it('das Programm heißt "ByCS Karten-Login" – danach richtet sich im Alltag der Datenordner; die Tests benutzen einen eigenen', async () => {
    const e = await lauf.haupt(({ app }) => ({ name: app.getName(), daten: app.getPath('userData'), ueblich: app.getPath('appData') }));
    assert.equal(e.name, 'ByCS Karten-Login');
    assert.equal(e.daten, lauf.ordner, 'im Prüfbetrieb liegt alles im eigenen Ordner des Tests');
    assert.notEqual(path.dirname(e.daten), e.ueblich, 'also nicht dort, wo das Programm im Alltag seine Daten ablegt');
    if (process.platform === 'darwin') assert.match(e.ueblich, /\/Library\/Application Support$/);
  });

  it('ByCS sieht einen gewöhnlichen Browser (kein Programmname in der Kennung)', async () => {
    const kennung = await seite.evaluate(() => navigator.userAgent);
    assert.match(kennung, /^Mozilla\/5\.0 \(.+\) AppleWebKit\/537\.36 \(KHTML, like Gecko\) Chrome\/[\d.]+ Safari\/537\.36$/);
    assert.ok(!/electron|bycs|karten/i.test(kennung), kennung);
  });

  it('Startfenster: abgeschottet, nur die schmale Brücke "bycs"', async () => {
    const e = await lauf.haupt(() => {
      const alle = globalThis.__bycsTest.teile.startFenster().webContents.getLastWebPreferences();
      return Object.fromEntries(['sandbox', 'contextIsolation', 'nodeIntegration', 'webSecurity', 'webviewTag'].map((n) => [n, alle[n]]));
    });
    assert.equal(e.sandbox, true);
    assert.equal(e.contextIsolation, true);
    assert.equal(e.nodeIntegration, false);
    assert.equal(e.webSecurity, true);
    assert.equal(e.webviewTag, false);
    assert.deepEqual(await lauf.start.evaluate(() => [typeof window.require, typeof window.process, typeof window.module, typeof window.Buffer, typeof window.ipcRenderer, typeof window.electron]), ['undefined', 'undefined', 'undefined', 'undefined', 'undefined', 'undefined']);
    assert.deepEqual(await lauf.start.evaluate(() => Object.keys(window.bycs).sort()), [
      'abmelden', 'beiLehrkraftWunsch', 'beiZustand', 'bildzeichenAuswahl', 'bildzeichenKind', 'bildzeichenWaehlen', 'entsperren', 'fensterGross',
      'kameraErlaubnis', 'kameraStand', 'karteGelesen', 'lehrkraftAbmelden', 'lehrkraftAnmelden', 'lehrkraftStand', 'listeEntfernen', 'listeLaden',
      'pinAendern', 'pinVergessen', 'schluesselAenderungBeenden', 'schluesselBestaetigen', 'schluesselLoeschen', 'schluesselSetzen', 'zielSetzen', 'zustand',
    ]);
    assert.equal(await lauf.start.evaluate(() => Object.isFrozen(window.bycs)), true);
  });

  it('die Brücke gibt weder den Schlüssel noch Zugangsdaten heraus', async () => {
    const stand = JSON.stringify(await lauf.start.evaluate(() => window.bycs.zustand()));
    for (const wert of geheim) assert.ok(!stand.includes(wert));
    assert.deepEqual(Object.keys(JSON.parse(stand)).sort(), ['anmeldung', 'bildzeichen', 'plattform', 'schluessel', 'version', 'ziel', 'ziele']);
    assert.deepEqual(Object.keys(JSON.parse(stand).schluessel).sort(), ['dauerhaft', 'hinweis', 'kennung', 'vorhanden']);
    assert.deepEqual(Object.keys(JSON.parse(stand).bildzeichen).sort(), ['kinder', 'liste', 'version']);
  });

  it('Startfenster: lädt nichts aus dem Netz, führt keinen fremden Code aus, verlässt die eigene Seite nicht', async () => {
    const { start } = lauf;
    await lauf.leereAufzeichnung();
    assert.equal(await start.evaluate(() => fetch('https://example.org/x').then(() => 'geladen', () => 'verhindert')), 'verhindert');
    // eval: erst nach dem Ende des Prüf-Aufrufs ausführen, damit wirklich die Regeln der Seite gelten
    assert.equal(await start.evaluate(() => new Promise((fertig) => setTimeout(() => {
      try { fertig(String(eval('1+1'))); } catch (e) { fertig(e.name); } // eslint-disable-line no-eval
    }, 0))), 'EvalError', 'kein eval');
    // nachträglich eingefügter Skript-Text wird nicht ausgeführt
    assert.deepEqual(await start.evaluate(() => new Promise((fertig) => {
      let verstoss = '';
      document.addEventListener('securitypolicyviolation', (e) => { verstoss = e.violatedDirective; }, { once: true });
      const skript = document.createElement('script');
      skript.textContent = 'window.__eingeschleust = true;';
      document.head.appendChild(skript);
      setTimeout(() => fertig([typeof window.__eingeschleust, verstoss]), 200);
    })), ['undefined', 'script-src-elem']);
    // auch von der eigenen Adresse darf die Seite nichts nachladen
    assert.equal(await start.evaluate(() => fetch('bycs-app://start/start.js').then(() => 'geladen', () => 'verhindert')), 'verhindert');
    assert.equal(await start.evaluate(() => new Promise((fertig) => {
      const bild = new Image();
      bild.onload = () => fertig('geladen');
      bild.onerror = () => fertig('verhindert');
      bild.src = 'https://example.org/bild.png';
    })), 'verhindert');
    await start.evaluate(() => { location.href = 'https://example.org/weg'; });
    await start.evaluate(() => { window.open('https://example.org/neu'); });
    await pause(500);
    assert.equal(start.url(), 'bycs-app://start/index.html');
    assert.equal(lauf.app.windows().length, 2, 'Startfenster und ByCS-Fenster – sonst nichts');
    assert.deepEqual(await lauf.anfragen(), [], 'keine einzige Anfrage ins Netz');
    assert.deepEqual(await lauf.extern(), []);
  });

  it('die Programm-Adresse liefert nur die feste Dateiliste aus', async () => {
    const hole = (adresse) => lauf.start.evaluate(async (a) => {
      // gleiche Herkunft, deshalb trotz strenger Regeln abrufbar – außer das Programm lehnt ab
      const xhr = new XMLHttpRequest();
      return new Promise((fertig) => {
        xhr.onloadend = () => fertig({ status: xhr.status, csp: xhr.getResponseHeader('content-security-policy') });
        xhr.open('GET', a);
        try { xhr.send(); } catch (e) { fertig({ status: -1 }); }
      });
    }, adresse);
    // connect-src 'none' verbietet der Seite selbst das Nachladen – also direkt im Hauptprogramm fragen
    const direkt = (adresse) => lauf.haupt(async ({ session }, a) => {
      const antwort = await session.defaultSession.fetch(a);
      return { status: antwort.status, csp: antwort.headers.get('content-security-policy'), laenge: (await antwort.text()).length };
    }, adresse);
    assert.equal((await hole('bycs-app://start/start.js')).status, 0, 'die Oberfläche darf selbst nichts nachladen');

    const gut = await direkt('bycs-app://start/index.html');
    assert.equal(gut.status, 200);
    assert.match(gut.csp, /default-src 'none'/);
    assert.match(gut.csp, /script-src 'self'/);
    assert.match(gut.csp, /connect-src 'none'/);
    assert.ok(!/unsafe-inline|unsafe-eval|https?:/.test(gut.csp), gut.csp);
    assert.equal((await direkt('bycs-app://start/vendor/jsQR.js')).status, 200);
    for (const adresse of [
      'bycs-app://start/',
      'bycs-app://start/package.json',
      'bycs-app://start/../package.json',
      'bycs-app://start/%2e%2e/%2e%2e/package.json',
      'bycs-app://start/src/main/main.js',
      'bycs-app://start/vendor/../../package.json',
      'bycs-app://anders/index.html',
      'bycs-app://start/index.html/../../../../etc/hosts',
    ]) {
      assert.equal((await direkt(adresse)).status, 404, adresse);
    }
  });

  it('der Prüfbetrieb erreicht nachweislich kein Netz (auch nicht am Abfangen vorbei)', async () => {
    let treffer = 0;
    const server = createServer((_anfrage, antwort) => { treffer += 1; antwort.end('lokaler Testserver'); });
    await new Promise((fertig) => server.listen(0, '127.0.0.1', fertig));
    const { port } = server.address();
    try {
      // Gegenprobe: der Server ist wirklich erreichbar
      assert.equal(await (await fetch(`http://127.0.0.1:${port}/`)).text(), 'lokaler Testserver');
      assert.equal(treffer, 1);
      const erg = await lauf.haupt(async ({ session }, p) => {
        const ses = session.fromPartition('netz-probe');
        const versuche = async (url) => {
          try { return `erreicht (${(await ses.fetch(url, { bypassCustomProtocolHandlers: true })).status})`; } catch (e) { return String(e.message); }
        };
        const namen = async (name) => { try { await ses.resolveHost(name); return 'aufgelöst'; } catch (e) { return String(e.message); } };
        return [await versuche(`http://localhost:${p}/`), await versuche(`http://127.0.0.1:${p}/`), await namen('localhost'), await namen('irgendein-rechner.test')];
      }, port);
      for (const ergebnis of erg) assert.match(ergebnis, /ERR_NAME_NOT_RESOLVED/);
      assert.equal(treffer, 1, 'aus dem Programm kam keine einzige Anfrage an');
    } finally {
      await new Promise((fertig) => server.close(fertig));
    }
  });
});

// =====================================================================================
describe('Kamera', () => {
  let ordner;
  before(async () => { ordner = await mkdtemp(path.join(tmpdir(), 'bycs-desktop-kamera-')); });
  after(async () => { await rm(ordner, { recursive: true, force: true }); });

  it('Kamera gibt es nur für das Startfenster – und nur das Bild', async () => {
    const schluessel = neuerTestSchluessel();
    const lauf = await starteProgramm();
    try {
      await lauf.richteSchluesselEin(schluessel);
      const { start } = lauf;
      const versuch = (wunsch) => (seite) => seite.evaluate(async (w) => {
        try {
          const strom = await navigator.mediaDevices.getUserMedia(w);
          const spuren = strom.getTracks().map((s) => s.kind);
          strom.getTracks().forEach((s) => s.stop());
          return spuren;
        } catch (e) { return e.name; }
      }, wunsch);

      assert.deepEqual(await versuch({ video: true })(start), ['video'], 'das Startfenster bekommt das Kamerabild');
      assert.equal(await versuch({ audio: true })(start), 'NotAllowedError', 'kein Mikrofon');
      assert.equal(await versuch({ video: true, audio: true })(start), 'NotAllowedError', 'auch nicht zusammen mit dem Bild');
      assert.equal(await start.evaluate(() => navigator.geolocation ? new Promise((f) => navigator.geolocation.getCurrentPosition(() => f('erlaubt'), (e) => f(`abgelehnt ${e.code}`), { timeout: 3000 })) : 'fehlt'), 'abgelehnt 1', 'kein Standort');

      // ByCS-Fenster: auf der Anmeldeseite stehen bleiben und von dort aus fragen
      assert.equal((await melde(lauf, schluessel, { szenario: { fehlerVorher: true } })).phase, 'FEHLER');
      const seite = await warteBis(() => lauf.bycsFenster(), { was: 'ByCS-Fenster' });
      assert.equal(await versuch({ video: true })(seite), 'NotAllowedError', 'Internetseiten bekommen keine Kamera');
      assert.equal(await versuch({ audio: true })(seite), 'NotAllowedError');
      assert.equal(await seite.evaluate(async () => (await navigator.permissions.query({ name: 'camera' })).state), 'denied');
      assert.equal(await seite.evaluate(async () => (await navigator.permissions.query({ name: 'microphone' })).state), 'denied');
      assert.equal(await seite.evaluate(async () => (await navigator.permissions.query({ name: 'geolocation' })).state), 'denied');
      assert.equal(await seite.evaluate(async () => (await navigator.permissions.query({ name: 'notifications' })).state), 'denied');
      assert.notEqual(await seite.evaluate(() => navigator.mediaDevices.getDisplayMedia({ video: true }).then(() => 'erlaubt', (e) => e.name)), 'erlaubt', 'kein Mitschneiden des Bildschirms');
      // die Kameraliste verrät einer Internetseite keine Gerätenamen
      assert.deepEqual(await seite.evaluate(async () => (await navigator.mediaDevices.enumerateDevices()).map((g) => g.label).filter(Boolean)), []);
    } finally {
      await lauf.beende();
    }
  });

  it('kompletter Ablauf mit Kamera: Knopf "Karte scannen" -> QR-Karte im Kamerabild -> angemeldet', async () => {
    const schluessel = neuerTestSchluessel();
    const karte = await karteFuer(ERIKA, schluessel);
    const kameraDatei = await schreibeKameraDatei(path.join(ordner, 'karte.y4m'), zeichneQr(karte, { breite: 640, hoehe: 480, modul: 6, drehungGrad: 4 }));
    const lauf = await starteProgramm({ kameraDatei });
    try {
      await lauf.richteSchluesselEin(schluessel);
      const { start } = lauf;
      await start.click('#knopf-scannen');
      const stand = await lauf.wartePhase('ANGEMELDET', 'ABGELEHNT', 'FEHLER');
      assert.equal(stand.phase, 'ANGEMELDET');
      const abgeschickt = await lauf.abgeschickt();
      assert.equal(abgeschickt.length, 1);
      assert.deepEqual([felder(abgeschickt[0]).username, felder(abgeschickt[0]).password], [ERIKA.u, ERIKA.p]);
      await start.waitForFunction(() => document.body.dataset.ansicht === 'angemeldet');
      assert.equal(await start.evaluate(() => document.getElementById('kamerabild').srcObject), null, 'die Kamera ist wieder aus');

      // "Abmelden / Nächste Karte": Fenster zu – und die Kamera läuft gleich wieder für die nächste Karte.
      // Die eben abgemeldete Karte liegt (als Datei) noch vor der Kamera: In diesem Scan wird sie NICHT
      // wieder angenommen – sonst wäre das Kind sofort wieder angemeldet.
      assert.equal(await start.textContent('#knopf-abmelden'), 'Abmelden / Nächste Karte');
      await lauf.leereAufzeichnung();
      await start.click('#knopf-abmelden');
      await start.waitForFunction(() => document.body.dataset.ansicht === 'scannen');
      await start.waitForFunction(() => /gerade abgemeldet/.test(document.getElementById('meldung-scannen').textContent), null, { timeout: 15_000 });
      assert.equal(await start.getAttribute('#meldung-scannen', 'data-art'), 'hinweis');
      await pause(1500);
      assert.equal((await lauf.anmeldung()).offen, false);
      assert.deepEqual(await lauf.abgeschickt(), [], 'keine zweite Anmeldung mit derselben Karte');

      // Wer dieselbe Karte bewusst noch einmal benutzen will, startet das Scannen von Hand neu.
      await start.click('#knopf-scan-abbrechen');
      await start.click('#knopf-scannen');
      await lauf.wartePhase('ANGEMELDET');
      assert.equal((await lauf.einblick()).nr, 2);
      assert.equal((await lauf.abgeschickt()).length, 1, 'auch beim zweiten Mal genau eine Absendung');
    } finally {
      await lauf.beende();
    }
  });

  it('abgelehnte Karte bleibt vor der Kamera liegen: Kamera bleibt aus, auch von Hand wird sie nicht noch einmal abgeschickt', async () => {
    const schluessel = neuerTestSchluessel();
    const karte = await karteFuer(LENA_ALT, schluessel);
    const kameraDatei = await schreibeKameraDatei(path.join(ordner, 'abgelehnt.y4m'), zeichneQr(karte, { breite: 640, hoehe: 480, modul: 6, drehungGrad: 3 }));
    const lauf = await starteProgramm({ kameraDatei });
    try {
      await lauf.richteSchluesselEin(schluessel);
      await lauf.setzeSzenario({ nachAbsenden: 'FALSCH' });
      const { start } = lauf;
      await start.click('#knopf-scannen');
      assert.equal((await lauf.wartePhase('ABGELEHNT', 'ANGEMELDET', 'FEHLER')).phase, 'ABGELEHNT');
      await start.waitForFunction(() => document.body.dataset.ansicht === 'angemeldet');
      assert.deepEqual(await start.$$eval('#ansicht-angemeldet button', (b) => b.map((e) => e.textContent)), ['ByCS-Fenster schließen']);
      assert.match(await start.textContent('#abmelden-unterzeile'), /Kamera bleibt aus/);

      // EIN Klick – früher ging danach sofort die Kamera an und schickte dieselbe Karte noch einmal ab.
      await start.click('#knopf-abmelden');
      await warteBis(async () => !(await lauf.anmeldung()).offen, { was: 'Fenster geschlossen' });
      await pause(2500);
      assert.equal(await start.evaluate(() => document.body.dataset.ansicht), 'bereit');
      assert.equal(await start.evaluate(() => document.getElementById('kamerabild').srcObject), null, 'die Kamera bleibt aus');
      assert.equal((await lauf.abgeschickt()).length, 1, 'kein zweites Abschicken');

      // Auch wer von Hand wieder „Karte scannen“ drückt, bekommt nur einen Hinweis.
      await start.click('#knopf-scannen');
      await start.waitForFunction(() => /eben abgelehnt/.test(document.getElementById('meldung-scannen').textContent), null, { timeout: 15_000 });
      assert.equal(await start.getAttribute('#meldung-scannen', 'data-art'), 'fehler');
      await pause(1000);
      assert.equal((await lauf.anmeldung()).offen, false);
      assert.equal(lauf.app.windows().length, 1, 'kein ByCS-Fenster');
      assert.equal((await lauf.abgeschickt()).length, 1, 'insgesamt genau eine Absendung');
      await start.click('#knopf-scan-abbrechen');
    } finally {
      await lauf.beende();
    }
  });

  it('fremder QR-Code vor der Kamera: freundlicher Hinweis im Fenster, kein Fehlerdialog, keine Anmeldung', async () => {
    const schluessel = neuerTestSchluessel();
    const kameraDatei = await schreibeKameraDatei(path.join(ordner, 'fremd.y4m'), zeichneQr('https://example.org/speisekarte', { breite: 640, hoehe: 480, modul: 8 }));
    const lauf = await starteProgramm({ kameraDatei });
    try {
      await lauf.richteSchluesselEin(schluessel);
      const { start } = lauf;
      await start.click('#knopf-scannen');
      await start.waitForFunction(() => document.getElementById('meldung-scannen').dataset.art === 'hinweis', null, { timeout: 15_000 });
      assert.match(await start.textContent('#meldung-scannen'), /keine ByCS-Anmeldekarte/);
      assert.equal(await start.evaluate(() => document.body.dataset.ansicht), 'scannen', 'das Scannen läuft weiter');
      assert.equal(await start.evaluate(() => document.getElementById('kamerabild').srcObject !== null), true);
      assert.equal((await lauf.anmeldung()).offen, false);
      assert.equal(lauf.app.windows().length, 1, 'kein weiteres Fenster, kein Dialog');

      await start.click('#knopf-scan-abbrechen');
      assert.equal(await start.evaluate(() => document.body.dataset.ansicht), 'bereit');
      assert.equal(await start.evaluate(() => document.getElementById('kamerabild').srcObject), null, 'Abbrechen schaltet die Kamera aus');
      assert.deepEqual(await lauf.anfragen(), []);
    } finally {
      await lauf.beende();
    }
  });

  it('mehrere Kameras: Auswahl erscheint, Wechsel funktioniert, die Wahl wird gemerkt', async () => {
    const lauf = await starteProgramm({ umgebung: { BYCS_TEST_KAMERA_ANZAHL: '2' } });
    try {
      await lauf.richteSchluesselEin(neuerTestSchluessel());
      const { start } = lauf;
      const aktiveKamera = () => start.evaluate(() => {
        const strom = document.getElementById('kamerabild').srcObject;
        return strom ? strom.getVideoTracks()[0].getSettings().deviceId : null;
      });
      await start.click('#knopf-scannen');
      await start.waitForFunction(() => !document.getElementById('kamera-zeile').hidden, null, { timeout: 15_000 });
      const auswahl = await start.$$eval('#kamera-wahl option', (o) => o.map((e) => ({ id: e.value, name: e.textContent })));
      assert.equal(auswahl.length, 2);
      assert.ok(auswahl.every((k) => k.id && k.name && !/^Kamera \d$/.test(k.name)), 'die Kameras werden mit ihrem Namen angezeigt');
      const erste = await aktiveKamera();
      assert.equal(await start.inputValue('#kamera-wahl'), erste, 'die laufende Kamera ist ausgewählt');
      const andere = auswahl.find((k) => k.id !== erste).id;

      await start.selectOption('#kamera-wahl', andere);
      await warteBis(async () => (await aktiveKamera()) === andere, { was: 'Kamerawechsel' });
      assert.equal(await start.evaluate(() => document.body.dataset.ansicht), 'scannen');

      // abbrechen und neu starten: die gewählte Kamera wird wieder benutzt
      await start.click('#knopf-scan-abbrechen');
      assert.equal(await aktiveKamera(), null);
      await start.click('#knopf-scannen');
      await warteBis(async () => (await aktiveKamera()) === andere, { was: 'gemerkte Kamera' });
      assert.equal(await start.inputValue('#kamera-wahl'), andere);
      await start.click('#knopf-scan-abbrechen');
    } finally {
      await lauf.beende();
    }
  });

  it('gesperrte Kamera: verständliche Meldung statt Absturz', async () => {
    const lauf = await starteProgramm({ umgebung: { BYCS_TEST_KAMERA_GESPERRT: '1' } });
    try {
      await lauf.richteSchluesselEin(neuerTestSchluessel());
      await lauf.start.click('#knopf-scannen');
      await lauf.start.waitForFunction(() => document.getElementById('meldung-bereit').dataset.art === 'fehler');
      assert.match(await lauf.start.textContent('#meldung-bereit'), /darf die Kamera nicht benutzen/);
      assert.equal(await lauf.start.evaluate(() => document.body.dataset.ansicht), 'bereit');
    } finally {
      await lauf.beende();
    }
  });
});

// =====================================================================================
describe('Nichts Geheimes in der Ausgabe', () => {
  it('weder Zugangsdaten noch Schlüssel noch Kartentexte stehen in dem, was die Programme ausgegeben haben', () => {
    const ausgabe = gesamteAusgabe();
    assert.ok(ausgabe.includes('Anmeldung 1: ABGESCHICKT'), 'es wurde überhaupt etwas mitgeschrieben');
    assert.ok(geheim.size >= 20, 'es gibt genug Vergleichswerte');
    for (const wert of geheim) {
      assert.ok(!ausgabe.includes(wert), 'ein geheimer Wert steht in der Ausgabe');
      assert.ok(!ausgabe.includes(encodeURIComponent(wert)), 'ein geheimer Wert steht (als Adress-Schreibweise) in der Ausgabe');
    }
    assert.ok(!/username=|password=|session_code=/.test(ausgabe), 'keine Formularinhalte oder Sitzungs-Adressen in der Ausgabe');
  });
});
