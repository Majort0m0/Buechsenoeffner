// Tests für die Tabelle der Klassenliste zum Bearbeiten (Editor) und das Sammeln einzelner Karten – in Chromium und WebKit.
// Alle Namen, Kennungen und Passwörter sind erfunden; jeder Test erzeugt einen eigenen Wegwerf-Schlüssel.
//
// Geprüft wird, was eine Lehrkraft tut und sieht:
//  - eine Liste selbst eintragen – nur mit der Tastatur (Tab, Eingabetaste); jede Änderung wird sofort geprüft
//  - eine Datei laden, in der Tabelle ändern und dann drucken, als CSV speichern und als PC-Liste ausgeben
//  - Bildzeichen je Zeile aus den 50 Bildern wählen
//  - einzelne Karten mit „Zur Liste hinzufügen“ sammeln (10 pro Blatt, CSV, PC-Liste)
//  - Konten aus der Beispiel-Datei werden deutlich als erfunden gekennzeichnet
//  - Passwörter verdeckt, nichts im Browser gespeichert, Rückfrage beim Verlassen nur bei ungespeicherten Änderungen

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Entschlüsselt und geöffnet wird hier bewusst mit den ORIGINALEN aus shared/, nicht mit den Kopien der Web-App.
import * as original from '../../shared/bycs-karte.js';
import { oeffneListe, zugangAusEintrag } from '../../shared/bycs-liste.js';
import { BILDZEICHEN } from '../../shared/bildzeichen.js';
import { beispielDatei, BEISPIEL_ZEILEN, leseListe } from '../webapp/js/csv.js';
import {
  ENGINES, starteTestServer, starteFremdfalle, erstelleNetzwaechter, oeffneApp, geheZu,
  ladeSchluessel, fuelleEinzelkarte, ladeListe, nachListe, bogenFertig, leseQrVonSeite, listenTabelle,
} from './hilfe.mjs';

let server;
let falle;
let waechter;

before(async () => {
  server = await starteTestServer();
  falle = await starteFremdfalle();
  waechter = erstelleNetzwaechter(server.ursprung);
});
after(async () => {
  await falle?.schliessen();
  await server?.schliessen();
});

const nrVon = (name) => BILDZEICHEN.find((b) => b.name === name).nr;

/** Einen Knopf drücken, der einen Download startet. @returns {Promise<{name:string, bytes:Buffer}>} */
async function herunterladen(page, knopf) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click(knopf)]);
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

/** Gespeicherte CSV-Datei: Kennzeichen (BOM) am Anfang prüfen und die Zeilen zurückgeben (ohne das leere Ende). */
function csvZeilen(bytes) {
  assert.deepEqual([...bytes.subarray(0, 3)], [0xEF, 0xBB, 0xBF], 'UTF-8 mit Kennzeichen (BOM) – daran erkennt Excel die Umlaute');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(3));
  const zeilen = text.split('\r\n');
  assert.equal(zeilen.at(-1), '', 'jede Zeile endet mit CR LF');
  return zeilen.slice(0, -1);
}

/** Ein Feld der Tabelle (Zeile wie in der Tabellenkalkulation). */
const feld = (page, zeile, name) => page.locator(`#liste-tabelle input[data-feld="${name}"][aria-label$=", Zeile ${zeile}"]`);
/** Den Löschen-Knopf einer Zeile. */
const loeschKnopf = (page, zeile) => page.locator(`#liste-tabelle button[aria-label="Zeile ${zeile} löschen"]`);
/** Den Bildzeichen-Knopf einer Zeile. */
const bildKnopf = (page, zeile) => page.locator(`#liste-tabelle .bildknopf[aria-label^="Bildzeichen, Zeile ${zeile}:"]`);

/** Welches Feld hat gerade den Cursor? (Beschriftung, z. B. "Kennung, Zeile 3") */
const fokus = (page) => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.id ?? '');

/** Würde der Browser beim Schließen oder Neuladen nachfragen? */
const wuerdeWarnen = (page) => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });

/** Was liegt im Speicher des Browsers für diese Seite? */
const speicherStand = (page) => page.evaluate(async () => {
  const zaehle = async (f) => { try { return await f(); } catch (e) { return `nicht verfügbar (${e.name})`; } };
  return {
    localStorage: await zaehle(() => localStorage.length),
    sessionStorage: await zaehle(() => sessionStorage.length),
    indexedDB: await zaehle(async () => (typeof indexedDB.databases === 'function' ? (await indexedDB.databases()).length : 'keine Abfrage möglich')),
    cookies: await zaehle(() => document.cookie.length),
  };
});
const speicherLeer = (stand) => Object.values(stand).every((wert) => wert === 0 || wert === 'keine Abfrage möglich');

/** Sind alle Passwort-Felder der Tabelle verdeckt (Punkte statt Zeichen)? */
const passwoerterVerdeckt = (page) => page.$$eval('#liste-tabelle input[data-feld="passwort"]', (felder) => felder.map((f) => f.type === 'password' || getComputedStyle(f).webkitTextSecurity === 'disc'));

/** Was beim Drucken auf die Karten kommt, umstellen und auf den neuen Bogen warten. */
async function stelleInhaltEin(page, inhalt) {
  await geheZu(page, 'drucken');
  await page.check(`#druck-inhalt-${inhalt}`);
  await bogenFertig(page);
}

for (const [engineName, engine] of ENGINES) {
  describe(engineName, () => {
    let browser;
    before(async () => {
      // Alles, was nicht an 127.0.0.1 geht, müsste durch die Fremdfalle – dort wird es bemerkt und abgelehnt.
      browser = await engine.launch({ proxy: { server: falle.adresse, bypass: '127.0.0.1' } });
    });
    after(async () => { await browser?.close(); });

    const oeffne = (opt = {}) => oeffneApp(browser, { url: server.url, waechter, ...opt });

    test('Liste selbst eintragen: leere Liste, nur mit der Tastatur (Tab, Eingabetaste); jede Änderung wird sofort geprüft; Zeile löschen und zurückholen; drucken', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler, foto } = await oeffne();
      await ladeSchluessel(page, schluessel);
      await geheZu(page, 'liste');
      assert.ok(await page.isHidden('#liste-ergebnis'));

      await nachListe(page, () => page.click('#liste-neu'));
      assert.ok(await page.isVisible('#liste-editor'));
      assert.deepEqual(await page.$$eval('#liste-tabelle thead th', (th) => th.map((t) => t.innerText.trim())),
        ['Zeile', 'Vorname', 'Nachname', 'Klasse', 'Kennung', 'Passwort', 'Bildzeichen', 'Prüfung', '']);
      assert.deepEqual(await listenTabelle(page), [{
        zeile: '2', name: '', vorname: '', nachname: '', klasse: '', kennung: '', passwort: 'fehlt', bild: 'automatisch',
        pruefung: 'leere Zeile – wird übergangen', karte: '', art: 'leere-zeile',
      }], 'eine leere Zeile zum Anfangen');
      assert.equal(await fokus(page), 'Vorname, Zeile 2', 'der Cursor steht gleich im ersten Feld');
      assert.match(await page.innerText('#liste-info'), /^Quelle: selbst eingetragen · 0 Zeilen mit Daten$/);
      assert.match(await page.innerText('#liste-zusammenfassung'), /Noch keine Karten/);
      assert.ok(await page.isDisabled('#liste-weiter'));
      assert.equal(await wuerdeWarnen(page), false, 'eine leere Zeile ist noch keine Änderung');

      // Erstes Kind: Tab von Feld zu Feld, Eingabetaste -> neue Zeile
      await page.keyboard.type('Zoë');
      await page.keyboard.press('Tab');
      assert.equal(await fokus(page), 'Nachname, Zeile 2');
      await page.keyboard.type('Çelik-Weiß');
      await page.keyboard.press('Tab');
      await page.keyboard.type('5a');
      await page.keyboard.press('Tab');
      await page.keyboard.type('zoe.celik');
      // noch kein Passwort: sofort geprüft
      assert.equal((await listenTabelle(page))[0].pruefung, 'Fehler: Passwort fehlt');
      assert.equal((await listenTabelle(page))[0].art, 'mit-fehler');
      await page.keyboard.press('Tab');
      assert.equal(await fokus(page), 'Passwort, Zeile 2');
      await page.keyboard.type('Grün-Äpfel-7');
      assert.equal((await listenTabelle(page))[0].pruefung, 'in Ordnung');
      assert.match(await page.innerText('#liste-zusammenfassung'), /Alles in Ordnung: 1 Karte kann gedruckt werden/);
      assert.ok(await page.isEnabled('#liste-weiter'));
      assert.equal(await wuerdeWarnen(page), true, 'geändert und nicht gespeichert: Rückfrage beim Schließen');
      assert.ok(await page.isVisible('#liste-ungespeichert'));
      await page.keyboard.press('Enter');
      assert.equal(await fokus(page), 'Vorname, Zeile 3', 'Eingabetaste in der letzten Zeile: neue Zeile, Cursor im ersten Feld');

      // Zweites Kind – mit derselben Kennung (andere Schreibweise): Fehler in dieser Zeile, Hinweis in der ersten
      for (const [i, text] of ['Ben', 'Bär', '5a', 'ZOE.celik', 'Tinte-Mond-42'].entries()) {
        if (i) await page.keyboard.press('Tab');
        await page.keyboard.type(text);
      }
      let zeilen = await listenTabelle(page);
      assert.match(zeilen[1].pruefung, /Fehler: Kennung doppelt \(steht schon in Zeile 2\)/);
      assert.match(zeilen[0].pruefung, /Hinweis: Diese Kennung steht noch einmal in Zeile 3/);
      // berichtigen (Umschalt+Tab zurück zur Kennung): Fehler und Hinweis verschwinden sofort
      await page.keyboard.press('Shift+Tab');
      assert.equal(await fokus(page), 'Kennung, Zeile 3');
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type('ben baer');
      zeilen = await listenTabelle(page);
      assert.equal(zeilen[0].pruefung, 'in Ordnung');
      assert.match(zeilen[1].pruefung, /^Hinweis: Kennung enthält ein Leerzeichen/, 'auch die Hinweise der Prüfung kommen sofort');
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type('ben.baer');
      assert.equal((await listenTabelle(page))[1].pruefung, 'in Ordnung');

      // Eingabetaste in einer Zeile mitten in der Tabelle: gleiche Spalte, nächste Zeile; Umschalt+Eingabetaste: zurück
      await page.keyboard.press('Enter');
      assert.equal(await fokus(page), 'Vorname, Zeile 4');
      for (const [i, text] of ['Cem', 'Eck', '5b', 'cem.eck', 'Regen-Bogen-3'].entries()) {
        if (i) await page.keyboard.press('Tab');
        await page.keyboard.type(text);
      }
      await feld(page, 2, 'klasse').focus();
      await page.keyboard.press('Enter');
      assert.equal(await fokus(page), 'Klasse, Zeile 3');
      await page.keyboard.press('Shift+Enter');
      assert.equal(await fokus(page), 'Klasse, Zeile 2');
      assert.equal((await listenTabelle(page)).length, 3, 'Eingabetaste mitten in der Tabelle legt keine Zeile an');
      // In der letzten Zeile: neue Zeile – aber nur, wenn die letzte Zeile nicht leer ist
      await feld(page, 4, 'passwort').focus();
      await page.keyboard.press('Enter');
      assert.equal(await fokus(page), 'Vorname, Zeile 5');
      await page.keyboard.press('Enter');
      assert.equal(await fokus(page), 'Vorname, Zeile 5', 'aus einer leeren letzten Zeile entsteht keine weitere');
      assert.equal((await listenTabelle(page)).length, 4);
      assert.equal((await listenTabelle(page))[3].pruefung, 'leere Zeile – wird übergangen');
      assert.match(await page.innerText('#liste-info'), /3 Zeilen mit Daten$/);
      assert.match(await page.innerText('#liste-zusammenfassung'), /Alles in Ordnung: 3 Karten können gedruckt werden/);

      // Zeile löschen (per Tastatur) und zurückholen
      await loeschKnopf(page, 3).focus();
      await page.keyboard.press('Enter');
      assert.deepEqual((await listenTabelle(page)).map((z) => z.kennung), ['zoe.celik', 'cem.eck', '']);
      assert.match(await page.innerText('#liste-editor-status'), /Zeile 3 wurde gelöscht/);
      assert.equal(await fokus(page), 'Zeile 3 löschen', 'der Cursor bleibt in der Nähe: beim Löschen-Knopf der nachgerückten Zeile');
      await page.click('#liste-rueckgaengig');
      assert.deepEqual((await listenTabelle(page)).map((z) => [z.zeile, z.kennung]), [['2', 'zoe.celik'], ['3', 'ben.baer'], ['4', 'cem.eck'], ['5', '']]);
      assert.ok(await page.isHidden('#liste-rueckgaengig'));

      // Drucken: genau die Karten aus der Tabelle; der QR-Code enthält, was eingetippt wurde
      await page.click('#liste-weiter');
      await bogenFertig(page, '[data-karten="3"]');
      const namen = await page.$$eval('#druckbereich .karte .karte-name', (n) => n.map((x) => x.textContent));
      assert.deepEqual(namen, ['Zoë Çelik-Weiß', 'Ben Bär', 'Cem Eck']);
      const qrText = await leseQrVonSeite(foto, page.locator('#druckbereich .karte').first().locator('.karte-qr svg'));
      assert.deepEqual(await original.entschluesseln(qrText, schluessel), { u: 'zoe.celik', p: 'Grün-Äpfel-7' });
      assert.deepEqual(fehler, []);
      assert.deepEqual(waechter.fremde(), []);
      await context.close();
    });

    test('Datei laden -> in der Tabelle ändern -> drucken, als CSV speichern (Spalten, Trennzeichen und Zeichensatz bleiben) und als PC-Liste ausgeben', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler, foto } = await oeffne();
      await ladeSchluessel(page, schluessel);
      // Excel unter Windows: Komma, Windows-1252, eine Spalte ohne Bedeutung für die Karten ("Notiz"), eine Zeile mit Fehler
      const datei = [
        'Vorname,Nachname,Klasse,Kennung,Passwort,Notiz',
        'Jürgen,Müßig,4a,juergen.mueszig,Löwe=Brücke8,"Sitzplatz 3, Fenster"',
        'Änne,Köhler,4a,,Apfel-7,',
        'Ömer,Straße,4a,oemer.strasse,Weiß-3,AG Theater',
        'Lîa,Ñúñez,4a,lia.nunez,Señor-4,',
      ];
      await ladeListe(page, Buffer.from(datei.join('\r\n') + '\r\n', 'latin1'), 'Klasse 4a.csv');
      assert.match(await page.innerText('#liste-info'), /Zeichensatz: Windows-1252 · Trennzeichen: Komma · 4 Zeilen mit Daten/);
      assert.match(await page.innerText('#liste-hinweise'), /Zeichensatz geraten/, 'der Hinweis zum geratenen Zeichensatz bleibt');
      assert.deepEqual((await listenTabelle(page)).map((z) => [z.zeile, z.name, z.kennung, z.pruefung]), [
        ['2', 'Jürgen Müßig', 'juergen.mueszig', 'in Ordnung'],
        ['3', 'Änne Köhler', '', 'Fehler: Kennung fehlt'],
        ['4', 'Ömer Straße', 'oemer.strasse', 'in Ordnung'],
        ['5', 'Lîa Ñúñez', 'lia.nunez', 'in Ordnung'],
      ]);
      assert.equal(await wuerdeWarnen(page), false, 'nur geladen, nichts geändert: keine Rückfrage');
      assert.ok(await page.isHidden('#liste-ungespeichert'));

      // ändern: fehlende Kennung ergänzen, ein Passwort ändern, eine Zeile löschen, ein Kind dazu
      await feld(page, 3, 'kennung').fill('aenne.koehler');
      await feld(page, 2, 'passwort').fill('Neu-Löwe-9');
      await loeschKnopf(page, 5).click();
      await page.click('#liste-zeile-neu');
      assert.equal(await fokus(page), 'Vorname, Zeile 5');
      await page.keyboard.type('Theo');
      await page.keyboard.press('Tab');
      await page.keyboard.type('Thal');
      await page.keyboard.press('Tab');
      await page.keyboard.type('4a');
      await page.keyboard.press('Tab');
      await page.keyboard.type('theo.thal');
      await page.keyboard.press('Tab');
      await page.keyboard.type('Pw-Theo-5');
      assert.deepEqual((await listenTabelle(page)).map((z) => [z.zeile, z.name, z.kennung, z.pruefung]), [
        ['2', 'Jürgen Müßig', 'juergen.mueszig', 'in Ordnung'],
        ['3', 'Änne Köhler', 'aenne.koehler', 'in Ordnung'],
        ['4', 'Ömer Straße', 'oemer.strasse', 'in Ordnung'],
        ['5', 'Theo Thal', 'theo.thal', 'in Ordnung'],
      ]);
      assert.match(await page.innerText('#liste-zusammenfassung'), /Alles in Ordnung: 4 Karten können gedruckt werden/);
      assert.ok(await page.isVisible('#liste-ungespeichert'));
      assert.equal(await wuerdeWarnen(page), true);

      // drucken: die geänderten Daten stehen im QR-Code
      await page.click('#liste-weiter');
      await bogenFertig(page, '[data-karten="4"]');
      assert.deepEqual(await page.$$eval('#druckbereich .karte .karte-name', (n) => n.map((x) => x.textContent)), ['Jürgen Müßig', 'Änne Köhler', 'Ömer Straße', 'Theo Thal']);
      for (const [i, zugang] of [[0, { u: 'juergen.mueszig', p: 'Neu-Löwe-9' }], [1, { u: 'aenne.koehler', p: 'Apfel-7' }]]) {
        const qr = await leseQrVonSeite(foto, page.locator('#druckbereich .karte').nth(i).locator('.karte-qr svg'));
        assert.deepEqual(await original.entschluesseln(qr, schluessel), zugang);
      }

      // als CSV speichern: dieselbe Datei mit den Änderungen – Spalte "Notiz", Komma und Anführungszeichen bleiben; nichts dazu
      await geheZu(page, 'liste');
      assert.match(await page.innerText('#liste-ergebnis'), /„Als CSV speichern“: Die Datei enthält alle Passwörter im Klartext/);
      const gespeichert = await herunterladen(page, '#liste-csv-speichern');
      assert.equal(gespeichert.name, 'Klasse 4a.csv');
      assert.deepEqual(csvZeilen(gespeichert.bytes), [
        'Vorname,Nachname,Klasse,Kennung,Passwort,Notiz',
        'Jürgen,Müßig,4a,juergen.mueszig,Neu-Löwe-9,"Sitzplatz 3, Fenster"',
        'Änne,Köhler,4a,aenne.koehler,Apfel-7,',
        'Ömer,Straße,4a,oemer.strasse,Weiß-3,AG Theater',
        'Theo,Thal,4a,theo.thal,Pw-Theo-5,',
      ]);
      assert.match(await page.innerText('#liste-csv-status'), /Download von „Klasse 4a\.csv“ wurde gestartet[\s\S]*enthält alle Passwörter/);
      assert.ok(await page.isHidden('#liste-ungespeichert'));
      assert.equal(await wuerdeWarnen(page), false, 'gespeichert: keine Rückfrage mehr');

      // wieder geladen: dieselbe Tabelle
      const vorher = await listenTabelle(page);
      await ladeListe(page, gespeichert.bytes, gespeichert.name);
      assert.deepEqual(await listenTabelle(page), vorher);
      assert.match(await page.innerText('#liste-info'), /Zeichensatz: UTF-8 · Trennzeichen: Komma/);

      // Bildzeichen: eines in der Tabelle wählen, die anderen werden zugeteilt; mit Bildzeichen speichern; PC-Liste
      await bildKnopf(page, 4).click();
      await page.click('#bildwahl-raster button[aria-label="Eule"]');
      assert.equal((await listenTabelle(page))[2].bild, 'Eule');
      await stelleInhaltEin(page, 'beides');
      await geheZu(page, 'liste');
      const bilder = (await listenTabelle(page)).map((z) => z.bild);
      assert.equal(bilder[2], 'Eule');
      assert.ok(bilder.filter((b, i) => i !== 2).every((b) => / \(neu\)$/.test(b)), 'die anderen bekommen eines zugeteilt');
      const mitBild = await herunterladen(page, '#liste-bild-csv-speichern');
      assert.equal(mitBild.name, 'Klasse 4a mit Bildzeichen.csv');
      const mitBildZeilen = csvZeilen(mitBild.bytes);
      assert.equal(mitBildZeilen[0], 'Vorname,Nachname,Klasse,Kennung,Passwort,Notiz,Bildzeichen');
      assert.equal(mitBildZeilen[3], 'Ömer,Straße,4a,oemer.strasse,Weiß-3,AG Theater,Eule');
      assert.equal(mitBildZeilen[1], `Jürgen,Müßig,4a,juergen.mueszig,Neu-Löwe-9,"Sitzplatz 3, Fenster",${bilder[0].replace(' (neu)', '')}`);

      const pc = await herunterladen(page, '#liste-pc-speichern');
      const liste = await oeffneListe(new TextDecoder().decode(pc.bytes), schluessel);
      assert.deepEqual(liste.eintraege.map((e) => [e.name, e.kennung, e.bild]), [
        ['Jürgen Müßig', 'juergen.mueszig', nrVon(bilder[0].replace(' (neu)', ''))],
        ['Änne Köhler', 'aenne.koehler', nrVon(bilder[1].replace(' (neu)', ''))],
        ['Ömer Straße', 'oemer.strasse', nrVon('Eule')],
        ['Theo Thal', 'theo.thal', nrVon(bilder[3].replace(' (neu)', ''))],
      ]);
      assert.deepEqual(await zugangAusEintrag(liste.eintraege[0], schluessel), { u: 'juergen.mueszig', p: 'Neu-Löwe-9' });
      assert.ok(!(await page.innerText('#liste-pc-status')).includes('Beispiel'), 'keine Beispiel-Konten – kein Hinweis darauf');
      assert.deepEqual(fehler, []);
      assert.deepEqual(waechter.fremde(), []);
      await context.close();
    });

    test('Bildzeichen je Zeile wählen: alle 50 Bilder (nur als <img>), Pfeiltasten, Esc bricht ab, „Automatisch“ leert das Feld; ohne Bildzeichen in der Liste bleibt es bei QR-Karten', async () => {
      const { context, page, fehler } = await oeffne();
      await ladeListe(page, 'Name;Klasse;Kennung;Passwort\r\nMax Muster;5a;max.muster;Geheim-1234\r\nMia Musterfrau;5a;mia.musterfrau;Apfel-Wolke-27\r\n');
      assert.deepEqual(await page.$$eval('#liste-tabelle thead th', (th) => th.map((t) => t.innerText.trim())),
        ['Zeile', 'Name', 'Klasse', 'Kennung', 'Passwort', 'Bildzeichen', 'Prüfung', ''], 'ein Feld „Name“ – wie in der Datei');
      assert.deepEqual((await listenTabelle(page)).map((z) => z.bild), ['automatisch', 'automatisch']);
      assert.equal(await page.locator('#bildwahl-raster button').count(), 0, 'die 50 Bilder werden erst gebraucht, wenn die Auswahl aufgeht');

      // mit der Tastatur öffnen, wandern, wählen
      await bildKnopf(page, 2).focus();
      await page.keyboard.press('Enter');
      assert.ok(await page.isVisible('#bildwahl'));
      assert.equal(await page.innerText('#bildwahl-titel'), 'Bildzeichen für Zeile 2');
      await page.waitForFunction(() => {
        const bilder = Array.from(document.querySelectorAll('#bildwahl-raster img'));
        return bilder.length === 50 && bilder.every((b) => b.complete && b.naturalWidth > 0);
      }, null, { timeout: 15000 });
      const raster = await page.$$eval('#bildwahl-raster button', (k) => k.map((x) => [x.getAttribute('aria-label'), x.querySelector('img').getAttribute('src')]));
      assert.deepEqual(raster, BILDZEICHEN.map((b) => [b.name, `bildzeichen/${b.datei}`]));
      assert.equal(await page.locator('#bildwahl svg').count(), 0, 'Bildzeichen nur als <img>');
      assert.equal(await fokus(page), BILDZEICHEN[0].name, 'nichts gewählt: der Cursor steht auf dem ersten Bild');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowDown');
      const ziel = await fokus(page);
      assert.notEqual(ziel, BILDZEICHEN[2].name, 'Pfeil nach unten springt eine Reihe weiter');
      await page.keyboard.press('Enter');
      assert.ok(await page.isHidden('#bildwahl'));
      assert.equal(await fokus(page), `Bildzeichen, Zeile 2: ${ziel}. Ändern`, 'danach steht der Cursor wieder auf dem Feld der Zeile');
      // Ein gewähltes Bildzeichen macht Bildzeichen zum Thema: Die andere Zeile bekommt eines zugeteilt (ein anderes, als neu markiert)
      const nachWahl = (await listenTabelle(page)).map((z) => z.bild);
      assert.equal(nachWahl[0], ziel);
      assert.match(nachWahl[1], / \(neu\)$/);
      assert.notEqual(nachWahl[1], `${ziel} (neu)`, 'in derselben Klasse ein anderes Bild');
      assert.equal(await page.$eval('#liste-bild', (d) => d.open), true);

      // wieder öffnen: das gewählte ist markiert; Esc ändert nichts
      await page.keyboard.press('Enter');
      assert.deepEqual(await page.$$eval('#bildwahl-raster button[aria-pressed="true"]', (k) => k.map((x) => x.getAttribute('aria-label'))), [ziel]);
      assert.equal(await fokus(page), ziel);
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('Escape');
      assert.ok(await page.isHidden('#bildwahl'));
      assert.equal((await listenTabelle(page))[0].bild, ziel);
      // Tab bleibt in der Auswahl
      await page.keyboard.press('Enter');
      await page.focus('#bildwahl-abbrechen');
      await page.keyboard.press('Tab');
      assert.equal(await fokus(page), BILDZEICHEN[0].name);
      // "Automatisch zuteilen" leert das Feld
      await page.click('#bildwahl-automatisch');
      assert.notEqual((await listenTabelle(page))[0].bild, ziel);
      assert.ok(await page.isHidden('#bildwahl'));
      // mit der Maus: Klick neben die Auswahl schließt sie ohne Änderung
      await bildKnopf(page, 3).click();
      await page.mouse.click(5, 5);
      assert.ok(await page.isHidden('#bildwahl'));

      // gespeichert wird der Name des Bildes in der Spalte "Bildzeichen"
      await bildKnopf(page, 3).click();
      await page.click('#bildwahl-raster button[aria-label="Igel"]');
      const { bytes } = await herunterladen(page, '#liste-csv-speichern');
      const zeilen = csvZeilen(bytes);
      assert.equal(zeilen[0], 'Name;Klasse;Kennung;Passwort;Bildzeichen');
      assert.equal(zeilen[2], 'Mia Musterfrau;5a;mia.musterfrau;Apfel-Wolke-27;Igel');
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Spalten zuordnen, Überschriften-Haken, fehlende Spalten: Änderungen in der Tabelle bleiben erhalten; Spalte „Klasse“ wird beim Eintragen angelegt', async () => {
      const { context, page, fehler } = await oeffne();
      // unbekannte Überschriften: Die Tabelle erscheint erst, wenn Kennung und Passwort zugeordnet sind
      await ladeListe(page, 'A;B;C\r\nMax Muster;max.muster;Geheim-1234\r\nMia Musterfrau;mia.musterfrau;Apfel-Wolke-27\r\n');
      assert.ok(await page.isHidden('#liste-editor'));
      await page.check('#liste-kopfzeile');
      await page.selectOption('#liste-spalten select[data-spalte="0"]', 'name');
      await page.selectOption('#liste-spalten select[data-spalte="1"]', 'kennung');
      await page.selectOption('#liste-spalten select[data-spalte="2"]', 'passwort');
      assert.ok(await page.isVisible('#liste-editor'));
      assert.deepEqual((await listenTabelle(page)).map((z) => [z.zeile, z.name, z.kennung]), [['2', 'Max Muster', 'max.muster'], ['3', 'Mia Musterfrau', 'mia.musterfrau']]);

      // ändern, dann die Zuordnung umstellen: Die Änderung bleibt
      await feld(page, 2, 'kennung').fill('max.mustermann');
      await page.uncheck('#liste-kopfzeile');
      assert.deepEqual((await listenTabelle(page)).map((z) => z.kennung), ['B', 'max.mustermann', 'mia.musterfrau']);
      await page.check('#liste-kopfzeile');
      await page.selectOption('#liste-spalten select[data-spalte="0"]', '');
      await page.selectOption('#liste-spalten select[data-spalte="0"]', 'name');
      assert.deepEqual((await listenTabelle(page)).map((z) => z.kennung), ['max.mustermann', 'mia.musterfrau']);

      // Klasse fehlt in der Datei: beim Eintragen kommt die Spalte "Klasse" dazu (am Ende, mit Überschrift)
      await feld(page, 3, 'klasse').fill('5b');
      assert.equal(await page.$eval('#liste-spalten select[data-spalte="3"]', (s) => s.value), 'klasse', 'die neue Spalte ist zugeordnet');
      const { name, bytes } = await herunterladen(page, '#liste-csv-speichern');
      assert.equal(name, 'klasse.csv');
      assert.deepEqual(csvZeilen(bytes), ['A;B;C;Klasse', 'Max Muster;max.mustermann;Geheim-1234;', 'Mia Musterfrau;mia.musterfrau;Apfel-Wolke-27;5b']);
      // … und die gespeicherte Datei erkennt die Seite wieder (Überschrift "Klasse")
      const wieder = leseListe(new Uint8Array(bytes));
      assert.equal(wieder.zuordnung.klasse, 3);

      // eine Zeile, die in der Seite geleert wurde, kommt nicht in die Datei; schon in der Datei leere Zeilen bleiben
      await ladeListe(page, 'Vorname;Nachname;Kennung;Passwort\r\nMax;Muster;max.muster;Geheim-1234\r\n;;;\r\nMia;Musterfrau;mia.musterfrau;Apfel-Wolke-27\r\n');
      assert.equal((await listenTabelle(page)).length, 2, 'eine schon leere Zeile der Datei zeigt die Tabelle nicht');
      for (const f of ['vorname', 'nachname', 'kennung', 'passwort']) await feld(page, 2, f).fill('');
      assert.equal((await listenTabelle(page))[0].pruefung, 'leere Zeile – wird übergangen');
      assert.deepEqual(csvZeilen((await herunterladen(page, '#liste-csv-speichern')).bytes),
        ['Vorname;Nachname;Kennung;Passwort', ';;;', 'Mia;Musterfrau;mia.musterfrau;Apfel-Wolke-27']);
      assert.equal((await listenTabelle(page)).length, 1);
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Einzelne Karten sammeln: „Zur Liste hinzufügen“ -> Zähler und Zeile in der Klassenliste; 11 Karten = 2 Blätter mit 10 + 1 Karten (85 × 55 mm); als CSV und PC-Liste', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler, foto } = await oeffne();
      await ladeSchluessel(page, schluessel);
      await geheZu(page, 'einzeln');
      assert.ok(await page.isDisabled('#einzel-zur-liste'), 'ohne Kennung und Passwort gibt es nichts hinzuzufügen');
      assert.ok(await page.isHidden('#einzel-sammlung'));

      const kinder = Array.from({ length: 11 }, (_, i) => ({
        name: i === 1 ? 'Lena von der Heide' : `Kind${i + 1} Beispiel`, klasse: '3c', kennung: `kind${i + 1}.sammel`, passwort: `Pw-${i + 1}-Sammel`,
      }));
      for (const [i, kind] of kinder.entries()) {
        if (i === 0) await fuelleEinzelkarte(page, kind);
        else {
          // Die Klasse bleibt nach dem Hinzufügen stehen – nur Name, Kennung und Passwort neu
          assert.equal(await page.inputValue('#einzel-klasse'), '3c');
          assert.deepEqual(await Promise.all(['#einzel-name', '#einzel-kennung', '#einzel-passwort'].map((s) => page.inputValue(s))), ['', '', '']);
          assert.equal(await fokus(page), 'einzel-name', 'der Cursor steht im Feld „Name“ für die nächste Karte');
          await page.fill('#einzel-name', kind.name);
          await page.fill('#einzel-kennung', kind.kennung);
          await page.fill('#einzel-passwort', kind.passwort);
        }
        if (i === 2) {
          // eines mit Bildzeichen
          await page.click('#einzel-bild-wahl summary');
          await page.click('#einzel-bild-raster button[aria-label="Igel"]');
        }
        await page.click('#einzel-zur-liste');
        assert.match(await page.innerText('#einzel-liste-status'), new RegExp(`„${kind.name}“ steht jetzt in der Klassenliste \\(Zeile ${i + 2}\\)`));
        assert.equal(await page.innerText('#einzel-sammlung-text'), `In der Klassenliste: ${i + 1} ${i ? 'Karten' : 'Karte'}.`);
      }
      assert.equal(await page.innerText('#einzel-bild-anzeige'), 'keines gewählt', 'auch das Bildzeichen ist danach wieder frei');

      // dieselbe Kennung noch einmal: Warnung
      await page.fill('#einzel-name', 'Doppel Kind');
      await page.fill('#einzel-kennung', 'KIND1.sammel');
      await page.fill('#einzel-passwort', 'Pw-doppelt');
      await page.click('#einzel-zur-liste');
      assert.match(await page.innerText('#einzel-liste-status'), /Achtung: Diese Kennung steht schon in Zeile 2/);
      assert.match(await page.innerText('#einzel-sammlung-text'), /In der Klassenliste: 12 Karten \(1 mit Fehler – bitte dort ansehen\)\./);

      // mit einem Klick zur Liste; die doppelte Zeile wieder löschen
      await page.click('#einzel-sammlung button');
      assert.equal(await page.evaluate(() => document.body.dataset.tab), 'liste');
      let zeilen = await listenTabelle(page);
      assert.equal(zeilen.length, 12);
      assert.deepEqual([zeilen[1].vorname, zeilen[1].nachname], ['Lena', 'von der Heide'], 'der Name wird auf Vor- und Nachname verteilt');
      assert.equal(zeilen[2].bild, 'Igel');
      assert.match(zeilen[11].pruefung, /Fehler: Kennung doppelt \(steht schon in Zeile 2\)/);
      await loeschKnopf(page, 13).click();
      zeilen = await listenTabelle(page);
      assert.equal(zeilen.length, 11);
      assert.match(await page.innerText('#liste-info'), /^Quelle: selbst eingetragen · 11 Zeilen mit Daten$/);
      await geheZu(page, 'einzeln');
      assert.equal(await page.innerText('#einzel-sammlung-text'), 'In der Klassenliste: 11 Karten.');

      // drucken: 10 Karten pro A4-Blatt -> 2 Blätter; jede Karte 85 × 55 mm
      await geheZu(page, 'liste');
      await page.click('#liste-weiter');
      await bogenFertig(page, '[data-karten="11"]');
      assert.equal(await page.$eval('#druckbereich', (b) => b.dataset.seiten), '2');
      assert.deepEqual(await page.$$eval('#druckbereich .blatt', (b) => b.map((x) => x.querySelectorAll('.karte').length)), [10, 1]);
      await page.emulateMedia({ media: 'print' });
      const masse = await page.$$eval('#druckbereich .karte', (k) => k.map((x) => { const r = x.getBoundingClientRect(); return [r.width * 25.4 / 96, r.height * 25.4 / 96]; }));
      assert.ok(masse.every(([b, h]) => Math.abs(b - 85) <= 0.5 && Math.abs(h - 55) <= 0.5), JSON.stringify(masse.slice(0, 2)));
      const qr = await leseQrVonSeite(foto, page.locator('#druckbereich .karte').nth(1).locator('.karte-qr svg'));
      await page.emulateMedia({ media: 'screen' });
      assert.deepEqual(await original.entschluesseln(qr, schluessel), { u: 'kind2.sammel', p: 'Pw-2-Sammel' });

      // als CSV speichern: neue Liste mit Semikolon und Überschriften; ein gewähltes Bildzeichen -> "mit Bildzeichen"
      await geheZu(page, 'liste');
      const csv = await herunterladen(page, '#liste-csv-speichern');
      assert.equal(csv.name, 'Klassenliste mit Bildzeichen.csv');
      const csvText = csvZeilen(csv.bytes);
      assert.equal(csvText[0], 'Vorname;Nachname;Klasse;Kennung;Passwort;Bildzeichen');
      assert.match(csvText[2], /^Lena;von der Heide;3c;kind2\.sammel;Pw-2-Sammel;([^;]+)$/);
      assert.ok(BILDZEICHEN.some((b) => b.name === csvText[2].split(';')[5]), 'zugeteilt und mitgespeichert');
      assert.match(csvText[3], /^Kind3;Beispiel;3c;kind3\.sammel;Pw-3-Sammel;Igel$/);
      assert.equal(csvText.length, 12);
      // PC-Liste
      const pc = await herunterladen(page, '#liste-pc-speichern');
      assert.equal(pc.name.startsWith('PC-Liste 3c ('), true);
      const liste = await oeffneListe(new TextDecoder().decode(pc.bytes), schluessel);
      assert.equal(liste.eintraege.length, 11);
      assert.equal(liste.eintraege[1].name, 'Lena von der Heide');
      assert.equal(liste.eintraege[2].bild, nrVon('Igel'));
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Einzelne Karte zu einer geladenen Liste: Der Name kommt so hinein, wie die Liste ihn führt; bei unfertiger Zuordnung klare Meldung', async () => {
      const { context, page, fehler } = await oeffne();
      await ladeListe(page, 'Name;Klasse;Kennung;Passwort\r\nMuster, Max;5a;max.muster;Geheim-1234\r\n');
      assert.equal((await listenTabelle(page))[0].karte, 'Max Muster', 'die Prüfung sagt, wie der Name auf der Karte steht');
      await fuelleEinzelkarte(page, { name: 'Lena von der Heide', klasse: '5a', kennung: 'lena.heide', passwort: 'Pw-Lena-1' });
      await page.click('#einzel-zur-liste');
      await geheZu(page, 'liste');
      const zeilen = await listenTabelle(page);
      assert.deepEqual(zeilen.map((z) => [z.zeile, z.name, z.kennung]), [['2', 'Muster, Max', 'max.muster'], ['3', 'Lena von der Heide', 'lena.heide']]);
      assert.match(await page.innerText('#liste-info'), /Quelle: klasse\.csv/);
      const { bytes } = await herunterladen(page, '#liste-csv-speichern');
      assert.deepEqual(csvZeilen(bytes), ['Name;Klasse;Kennung;Passwort', 'Muster, Max;5a;max.muster;Geheim-1234', 'Lena von der Heide;5a;lena.heide;Pw-Lena-1']);

      // Liste ohne zugeordnete Kennung: nichts wird angehängt, die Lehrkraft erfährt warum
      await ladeListe(page, 'A;B\r\nx;y\r\n');
      await fuelleEinzelkarte(page, { name: 'Tom Neu', klasse: '5a', kennung: 'tom.neu', passwort: 'Pw-Tom-1' });
      await page.click('#einzel-zur-liste');
      assert.match(await page.innerText('#einzel-liste-status'), /Bitte ordnen Sie dort zuerst die Spalten zu/);
      assert.equal(await page.inputValue('#einzel-kennung'), 'tom.neu', 'die Eingaben bleiben stehen');
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Beispiel-Konten: deutlicher Hinweis in der Klassenliste, bei der PC-Liste und beim Drucken – mit einem echten Konto verschwindet er', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler } = await oeffne();
      await ladeSchluessel(page, schluessel);
      await geheZu(page, 'liste');
      assert.match(await page.innerText('#tab-liste'), /erfundenen Konten[\s\S]*anmelden kann man sich damit nicht/);
      const beispiel = await herunterladen(page, '#liste-beispiel');
      assert.deepEqual(beispiel.bytes, Buffer.from(beispielDatei()), 'die Beispiel-Datei ist unverändert');
      await ladeListe(page, beispiel.bytes, beispiel.name);
      const warnung = await page.innerText('#liste-beispiel-warnung');
      assert.match(warnung, /Achtung: Diese Liste enthält nur Konten aus der Beispiel-Datei/);
      assert.match(warnung, /erfundene Beispiel-Konten[\s\S]*Karten, Bildzeichen und PC-Liste ausprobieren[\s\S]*anmelden kann man sich damit nicht[\s\S]*Zeile mit einem echten Konto/);
      // in jeder Zeile "in Ordnung" – die Konten sind ja formal richtig
      assert.ok((await listenTabelle(page)).every((z) => z.pruefung === 'in Ordnung'));

      // PC-Liste: Hinweis schon vor dem Speichern und danach
      await page.$eval('#liste-bild', (d) => { d.open = true; });
      assert.match(await page.innerText('#liste-pc-status'), /Achtung: Alle Konten in dieser PC-Liste stammen aus der Beispiel-Datei[\s\S]*anmelden kann man sich damit nicht/);
      await herunterladen(page, '#liste-pc-speichern');
      assert.match(await page.innerText('#liste-pc-status'), /Download von[\s\S]*Achtung: Alle Konten in dieser PC-Liste stammen aus der Beispiel-Datei/);
      // Drucken
      await page.click('#liste-weiter');
      await bogenFertig(page);
      assert.match(await page.innerText('#druck-beispiel-hinweis'), new RegExp(`Achtung: ${BEISPIEL_ZEILEN.length - 1} Karten gehören zu einem Konto aus der Beispiel-Datei[\\s\\S]*anmelden kann man sich damit nicht`));

      // eine Zeile mit einem echten Konto dazu: Der Hinweis nennt nur noch die Beispiel-Zeilen
      await geheZu(page, 'liste');
      await page.click('#liste-zeile-neu');
      for (const [i, text] of ['Echt', 'Kind', '4a', 'echtes.kind', 'Pw-Echt-1'].entries()) {
        if (i) await page.keyboard.press('Tab');
        await page.keyboard.type(text);
      }
      const n = BEISPIEL_ZEILEN.length - 1;
      assert.match(await page.innerText('#liste-beispiel-warnung'), new RegExp(`In Zeilen ${Array.from({ length: n - 1 }, (_, i) => i + 2).join(', ')} und ${n + 1} stehen Konten aus der Beispiel-Datei`));
      assert.match(await page.innerText('#liste-pc-status'), new RegExp(`Achtung: ${n} Konten in dieser PC-Liste stammen aus der Beispiel-Datei`));
      // Beispiel-Zeilen löschen -> kein Hinweis mehr, nirgends
      for (let i = 0; i < n; i++) await loeschKnopf(page, 2).click();
      assert.equal((await listenTabelle(page)).length, 1);
      assert.ok(await page.isHidden('#liste-beispiel-warnung'));
      assert.ok(!(await page.innerText('#liste-pc-status')).includes('Beispiel'));
      await geheZu(page, 'drucken');
      await bogenFertig(page, '[data-karten="1"]');
      assert.ok(await page.isHidden('#druck-beispiel-hinweis'));

      // auch über die einzelne Karte: eine Beispiel-Kennung in die Liste -> Hinweis
      await fuelleEinzelkarte(page, { name: 'Mia Musterfrau', klasse: '5a', kennung: BEISPIEL_ZEILEN[1][3], passwort: 'Pw-Mia-1' });
      await page.click('#einzel-zur-liste');
      await geheZu(page, 'liste');
      assert.match(await page.innerText('#liste-beispiel-warnung'), /In Zeile 3 steht ein Konto aus der Beispiel-Datei/);
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Passwörter in der Tabelle verdeckt, Schalter „Passwörter zeigen“; Passwörter nie im Quelltext; die Tabelle wird nicht mitgedruckt', async () => {
      const { context, page, fehler } = await oeffne();
      await ladeSchluessel(page, original.neuerSchluessel());
      await ladeListe(page, 'Vorname;Nachname;Klasse;Kennung;Passwort\r\nMax;Muster;5a;max.muster;Geheim-1234\r\nMia;Musterfrau;5a;mia.musterfrau;Apfel-Wolke-27\r\n');
      assert.deepEqual(await passwoerterVerdeckt(page), [true, true], 'Passwörter sind zunächst verdeckt');
      assert.equal(await page.getAttribute('#liste-passwoerter-zeigen', 'aria-pressed'), 'false');
      await page.click('#liste-passwoerter-zeigen');
      assert.deepEqual(await passwoerterVerdeckt(page), [false, false]);
      assert.equal(await page.getAttribute('#liste-passwoerter-zeigen', 'aria-pressed'), 'true');
      assert.equal(await page.innerText('#liste-passwoerter-zeigen'), 'Passwörter verbergen');
      // eine neue Zeile übernimmt die Einstellung
      await page.click('#liste-zeile-neu');
      assert.deepEqual(await passwoerterVerdeckt(page), [false, false, false]);
      // wer den Bereich verlässt, findet sie danach wieder verdeckt
      await geheZu(page, 'drucken');
      await geheZu(page, 'liste');
      assert.deepEqual(await passwoerterVerdeckt(page), [true, true, true]);
      assert.equal(await page.innerText('#liste-passwoerter-zeigen'), 'Passwörter zeigen');

      // Die Passwörter stehen nur in den Feldern – nicht im Quelltext der Seite, nicht in ihrem Text
      await feld(page, 2, 'passwort').fill('Geändert-5678');
      for (const text of [await page.content(), await page.innerText('body')]) {
        for (const geheim of ['Geheim-1234', 'Geändert-5678', 'Apfel-Wolke-27']) assert.ok(!text.includes(geheim), `nicht im Text der Seite: ${geheim.slice(0, 3)}…`);
      }

      // Druck: nur der Bogen – keine Tabelle, keine Auswahl der Bildzeichen
      await geheZu(page, 'drucken');
      await bogenFertig(page, '[data-karten="2"]');
      await geheZu(page, 'liste');
      await bildKnopf(page, 2).click();
      await page.emulateMedia({ media: 'print' });
      for (const teil of ['#liste-editor', '#liste-tabelle', '#bildwahl', '#tab-liste']) assert.ok(await page.isHidden(teil), `${teil} wird nicht gedruckt`);
      if (engineName === 'Chromium') {
        // Gegenstück als PDF: so viele Seiten wie Blätter im Bogen (hier 1), obwohl Tabelle und Auswahl auf dem Bildschirm offen sind
        assert.equal(await page.evaluate(() => document.body.dataset.tab), 'liste');
        const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
        assert.equal((pdf.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length, 1);
      }
      await page.emulateMedia({ media: 'screen' });
      await page.keyboard.press('Escape');
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Rückfrage nur bei ungespeicherten Änderungen (Schließen, andere Liste laden, Liste entfernen); nichts im Browser-Speicher', async () => {
      const { context, page, fehler } = await oeffne();
      await ladeSchluessel(page, original.neuerSchluessel());
      const liste = 'Vorname;Nachname;Klasse;Kennung;Passwort\r\nMax;Muster;5a;max.muster;Geheim-1234\r\n';
      await ladeListe(page, liste);
      assert.equal(await wuerdeWarnen(page), false, 'nur geladen: keine Rückfrage');
      // ohne Änderung: eine andere Liste ersetzt sie ohne Rückfrage
      const fragen = [];
      let antwort = false;
      page.on('dialog', async (d) => { fragen.push(d.type()); if (antwort) await d.accept(); else await d.dismiss(); });
      await ladeListe(page, liste.replace('Max;Muster', 'Moritz;Muster'));
      assert.deepEqual(fragen, []);
      assert.equal((await listenTabelle(page))[0].vorname, 'Moritz');

      await feld(page, 2, 'vorname').fill('Moritz-Maximilian');
      assert.equal(await wuerdeWarnen(page), true);
      // andere Liste laden -> Rückfrage; "Abbrechen" behält die geänderte Liste
      await ladeListe(page, liste);
      assert.deepEqual(fragen, ['confirm']);
      assert.equal((await listenTabelle(page))[0].vorname, 'Moritz-Maximilian');
      // Liste entfernen -> Rückfrage; "Abbrechen" behält sie
      await page.click('#liste-entfernen');
      assert.deepEqual(fragen, ['confirm', 'confirm']);
      assert.ok(await page.isVisible('#liste-ergebnis'));
      // "Liste selbst eintragen" (neue leere Liste) -> Rückfrage
      await page.click('#liste-neu');
      assert.equal(fragen.length, 3);
      assert.equal((await listenTabelle(page))[0].vorname, 'Moritz-Maximilian');
      // gespeichert: keine Rückfrage mehr
      await herunterladen(page, '#liste-csv-speichern');
      assert.equal(await wuerdeWarnen(page), false);
      await page.click('#liste-entfernen');
      assert.equal(fragen.length, 3, 'gespeichert: Entfernen ohne Rückfrage');
      assert.ok(await page.isHidden('#liste-ergebnis'));
      // geändert und "OK": die Änderungen werden verworfen
      await ladeListe(page, liste);
      await feld(page, 2, 'kennung').fill('max.neu');
      antwort = true;
      await page.click('#liste-entfernen');
      assert.equal(fragen.length, 4);
      assert.ok(await page.isHidden('#liste-ergebnis'));
      assert.equal(await wuerdeWarnen(page), false);

      // Der Browser fragt beim Schließen wirklich nach (Seite schließen mit Rückfrage)
      await ladeListe(page, liste);
      await feld(page, 2, 'kennung').fill('max.zwei');
      await page.click('#liste-tabelle thead'); // eine echte Eingabe der Nutzerin – ohne sie fragen Browser nicht
      const stand = await speicherStand(page);
      assert.ok(speicherLeer(stand) && stand.localStorage === 0 && stand.sessionStorage === 0, `nichts im Browser-Speicher: ${JSON.stringify(stand)}`);
      const zustand = await context.storageState();
      assert.deepEqual(zustand.cookies, []);
      assert.deepEqual(zustand.origins.filter((o) => o.localStorage.length > 0), []);
      antwort = false;
      const vorher = fragen.length;
      await page.close({ runBeforeUnload: true });
      await new Promise((fertig) => { setTimeout(fertig, 300); });
      assert.deepEqual(fragen.slice(vorher), ['beforeunload'], 'Rückfrage beim Schließen');
      assert.equal(page.isClosed(), false, 'abgebrochen: die Seite bleibt offen');
      assert.deepEqual(fehler, []);
      await context.close();
    });
  });
}
