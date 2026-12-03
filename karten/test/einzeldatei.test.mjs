// Die Einzeldatei (einzeldatei/ByCS-Kartengenerator.html) in echten Browser-Engines (Chromium und WebKit, die Engine
// von Safari) – auf beide Arten geöffnet, wie die Lehrkraft sie benutzt:
//   1. als Datei (file://) – Doppelklick, auch vom USB-Stick,
//   2. von einem ganz schlichten Webserver aus einem Unterordner (wie eine Schul-Homepage; ohne jede Kopfzeile).
// Dass die abgelegte Datei genau dem aktuellen Quelltext entspricht, prüft test/statisch.test.mjs.
//
// Der Webserver läuft nur während des Tests auf 127.0.0.1. Kein Test spricht mit einem ByCS-Server.
// Alle Zugangsdaten und Kinder sind erfunden; jeder Test benutzt einen Wegwerf-Schlüssel.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

// Entschlüsselt und geöffnet wird bewusst mit den ORIGINALEN aus shared/, nicht mit dem, was in der Einzeldatei steckt.
import * as original from '../../shared/bycs-karte.js';
import { oeffneListe, zugangAusEintrag } from '../../shared/bycs-liste.js';
import { BILDZEICHEN } from '../../shared/bildzeichen.js';
import {
  ENGINES, MAX, starteFremdfalle, beobachteFehler, geheZu, erzeugeSchluessel, ladeSchluessel, fuelleEinzelkarte, ladeListe,
  bogenFertig, leseQrVonSeite, leseQrAusPng, qrPng, listenTabelle,
} from './hilfe.mjs';

const NAME = 'ByCS-Kartengenerator.html';
const DATEI = fileURLToPath(new URL(`../einzeldatei/${NAME}`, import.meta.url));
const DATEI_URL = pathToFileURL(DATEI).href;
const UNTERORDNER = '/schule/it/anmeldekarten/';
const SVG_PRAEFIX = 'data:image/svg+xml,';
const svgDatei = (datei) => readFileSync(new URL(`../../shared/bildzeichen/${datei}`, import.meta.url), 'utf8');
const nrVon = (name) => BILDZEICHEN.find((b) => b.name === name)?.nr;

/** Dieselbe Datei mit "frame-ancestors" in den Regeln – nur für die Messung, was Browser damit in einem meta-Tag machen. */
const MIT_FRAME_ANCESTORS = 'mit-frame-ancestors.html';
function mitFrameAncestors() {
  const html = readFileSync(DATEI, 'utf8');
  const neu = html.replace("form-action 'none'\">", "form-action 'none'; frame-ancestors 'none'\">");
  assert.notEqual(neu, html, 'die Regeln wurden für die Messung ergänzt');
  return neu;
}

let server;
let ursprung;
let falle;
let ordner;
/** Was der schlichte Server beantwortet hat: "200 /pfad" oder "404 /pfad" */
const beantwortet = [];

before(async () => {
  // Der schlichte Webserver: liefert NUR die Einzeldatei aus dem Unterordner – ohne Zeichensatz und ohne jede andere Kopfzeile.
  // Alles andere beantwortet er mit 404 (und schreibt es mit). Braucht die Seite noch etwas, fällt es so auf.
  server = createServer((req, res) => {
    const pfad = decodeURIComponent(new URL(req.url, 'http://lokal').pathname);
    let inhalt = null;
    if (pfad === `${UNTERORDNER}${NAME}`) inhalt = readFileSync(DATEI);
    if (pfad === `${UNTERORDNER}${MIT_FRAME_ANCESTORS}`) inhalt = Buffer.from(mitFrameAncestors(), 'utf8');
    beantwortet.push(`${inhalt ? 200 : 404} ${pfad}`);
    if (!inhalt) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('nicht gefunden'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(inhalt);
  });
  await new Promise((fertig) => server.listen({ port: 0, host: '127.0.0.1' }, fertig));
  ursprung = `http://127.0.0.1:${server.address().port}`;
  falle = await starteFremdfalle();
  // Hilfsdateien (Video für die Ersatz-Kamera, Seiten zum Einbetten) in einem eigenen Unterordner; er wird am Ende gelöscht
  ordner = mkdtempSync(join(fileURLToPath(new URL('.', import.meta.url)), '.tmp-einzeldatei-'));
});
after(async () => {
  await new Promise((zu) => { server.close(() => zu()); server.closeAllConnections?.(); });
  await falle?.schliessen();
  if (ordner) rmSync(ordner, { recursive: true, force: true });
});

const ARTEN = [
  { art: 'datei', titel: 'als Datei (file://)', url: () => DATEI_URL },
  { art: 'server', titel: 'vom schlichten Webserver im Unterordner', url: () => `${ursprung}${UNTERORDNER}${NAME}` },
];

/** Sammelt alle Verstöße gegen die Regeln der Seite (Content-Security-Policy) – von Anfang an. */
function sammleVerstoesse() {
  window.__verstoesse = [];
  document.addEventListener('securitypolicyviolation', (e) => {
    window.__verstoesse.push(`${e.effectiveDirective || e.violatedDirective} ${String(e.blockedURI).slice(0, 60)}`);
  });
}

// Ersetzt im Test die Kamera: Die Seite bekommt einen Videostrom, der ein vom Test vorgegebenes Bild zeigt
// (wie in app.test.mjs). Die echte Kamera-Schnittstelle prüft der Test „Kamera über die echte Schnittstelle“ unten.
function falscheKamera() {
  const flaeche = document.createElement('canvas');
  flaeche.width = 1280;
  flaeche.height = 720;
  const stift = flaeche.getContext('2d');
  let bild = null;
  let zaehler = 0;
  const male = () => {
    stift.fillStyle = zaehler++ % 2 ? '#8a8f96' : '#8b9097';
    stift.fillRect(0, 0, 1280, 720);
    if (bild) {
      stift.fillStyle = '#ffffff';
      stift.fillRect(340, 60, 600, 600);
      stift.drawImage(bild, 360, 80, 560, 560);
    }
  };
  male();
  setInterval(male, 80);
  const stroeme = [];
  window.__kamera = {
    async zeige(base64) {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      bild = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      male();
    },
    laufendeSpuren: () => stroeme.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length,
  };
  const geraete = {
    getUserMedia: async () => { const strom = flaeche.captureStream(12); stroeme.push(strom); return strom; },
    enumerateDevices: async () => [],
  };
  Object.defineProperty(navigator, 'mediaDevices', { value: geraete, configurable: true });
}

/**
 * Verstöße, die in WebKit nicht von der App kommen (wie WEBKIT_STIL_MELDUNG in hilfe.mjs, hier als Ereignis gemessen):
 * WebKit meldet "style-src-attr inline" für jedes Auswahlfeld (<select>, eingebaute Gestaltung) und "style-src-elem inline",
 * wenn das Testwerkzeug für ein Bildschirmfoto kurz eine eigene Stil-Angabe einfügt. Beides lehnt die Regel zu Recht ab.
 * In Chromium bleibt die Liste vollständig leer; in beiden Engines muss sie unmittelbar nach dem Start leer sein.
 */
let istWebKit = false;
const ohneWebKitStil = (verstoesse) => (istWebKit ? verstoesse.filter((v) => !/^style-src-(attr|elem) inline$/.test(v.trim())) : verstoesse);

/** Neue Seite mit gestarteter Einzeldatei; alle Anfragen des Kontexts werden mitgeschrieben. */
async function oeffne(browser, url, { kontext = {}, vorher } = {}) {
  const context = await browser.newContext({ deviceScaleFactor: 3, viewport: { width: 1200, height: 900 }, locale: 'de-DE', ...kontext });
  const anfragen = [];
  context.on('request', (anfrage) => anfragen.push(anfrage.url()));
  await context.addInitScript(sammleVerstoesse);
  if (vorher) await vorher(context);
  const page = await context.newPage();
  const { fehler, foto } = beobachteFehler(page);
  await page.goto(url);
  await page.waitForFunction(() => document.documentElement.dataset.app === 'bereit');
  /** Anfragen an etwas anderes als die Einzeldatei selbst (data: und blob: entstehen in der Seite und bleiben dort) */
  const fremde = () => anfragen.filter((a) => a !== url && !a.startsWith(`${url}#`) && !/^(data|blob|about):/.test(a));
  return { context, page, fehler, foto, anfragen, fremde };
}

/** Einen Knopf drücken, der einen Download startet. @returns {Promise<{name:string, bytes:Buffer}>} */
async function herunterladen(page, knopf) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click(knopf)]);
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

/** Was liegt im Speicher des Browsers für diese Seite? (localStorage, sessionStorage, IndexedDB, Cookies) */
const speicherStand = (page) => page.evaluate(async () => {
  const zaehle = async (f) => { try { return await f(); } catch (e) { return `nicht verfügbar (${e.name})`; } };
  return {
    localStorage: await zaehle(() => localStorage.length),
    sessionStorage: await zaehle(() => sessionStorage.length),
    indexedDB: await zaehle(async () => (typeof indexedDB.databases === 'function' ? (await indexedDB.databases()).length : 'keine Abfrage möglich')),
    cookies: await zaehle(() => document.cookie.length),
  };
});
const leer = (stand) => Object.values(stand).every((wert) => wert === 0 || String(wert).startsWith('nicht verfügbar') || wert === 'keine Abfrage möglich');

/** Aus einem Bild (PNG) ein kurzes Video im Format "Y4M" für die eingebaute Ersatz-Kamera von Chromium (wie kamera.test.mjs). */
function videoAusBild(png, breite = 640, hoehe = 480, bilder = 6) {
  const bild = PNG.sync.read(png);
  const kante = 400;
  const x0 = (breite - kante) / 2;
  const y0 = (hoehe - kante) / 2;
  const hell = Buffer.alloc(breite * hoehe, 150);
  for (let y = 0; y < kante; y++) for (let x = 0; x < kante; x++) {
    const i = (Math.floor(y * bild.height / kante) * bild.width + Math.floor(x * bild.width / kante)) * 4;
    hell[(y0 + y) * breite + x0 + x] = Math.round(0.299 * bild.data[i] + 0.587 * bild.data[i + 1] + 0.114 * bild.data[i + 2]);
  }
  const farbe = Buffer.alloc(breite * hoehe / 2, 128);
  const einBild = Buffer.concat([Buffer.from('FRAME\n', 'latin1'), hell, farbe]);
  return Buffer.concat([Buffer.from(`YUV4MPEG2 W${breite} H${hoehe} F10:1 Ip A1:1 C420jpeg\n`, 'latin1'), ...Array.from({ length: bilder }, () => einBild)]);
}

/**
 * Die Tabelle der Klassenliste in der Einzeldatei: einzelne Karte sammeln, eine Zeile eintippen, ein Bildzeichen aus den 50
 * wählen (Bilder als data:-Adressen), Passwörter zeigen und verbergen, als CSV speichern, drucken.
 * Prüft unterwegs alles, was die Lehrkraft sieht; Regelverstöße, Konsole und Speicher prüft der Aufrufer.
 */
async function editorAblauf(page, foto, schluessel) {
  await ladeSchluessel(page, schluessel);
  await fuelleEinzelkarte(page, { name: 'Lena von der Heide', klasse: '4b', kennung: 'lena.heide', passwort: 'Pässwört-€-2' });
  await page.click('#einzel-zur-liste');
  assert.equal(await page.innerText('#einzel-sammlung-text'), 'In der Klassenliste: 1 Karte.');
  await page.click('#einzel-sammlung button');
  assert.equal(await page.evaluate(() => document.body.dataset.tab), 'liste');
  await page.click('#liste-zeile-neu');
  for (const [i, text] of ['Ben', 'Bär', '4b', 'ben.baer', 'Pw-Ben-2'].entries()) {
    if (i) await page.keyboard.press('Tab');
    await page.keyboard.type(text);
  }
  assert.deepEqual((await listenTabelle(page)).map((z) => [z.zeile, z.name, z.klasse, z.kennung, z.passwort, z.pruefung]), [
    ['2', 'Lena von der Heide', '4b', 'lena.heide', 'vorhanden', 'in Ordnung'],
    ['3', 'Ben Bär', '4b', 'ben.baer', 'vorhanden', 'in Ordnung'],
  ]);
  // Bildzeichen wählen: alle 50 Bilder kommen aus der Datei selbst
  await page.click('#liste-tabelle tr:nth-child(2) .bildknopf');
  await page.waitForFunction(() => {
    const bilder = Array.from(document.querySelectorAll('#bildwahl-raster img'));
    return bilder.length === 50 && bilder.every((b) => b.complete && b.naturalWidth > 0);
  }, null, { timeout: 15000 });
  assert.ok((await page.$$eval('#bildwahl-raster img', (b) => b.map((x) => x.getAttribute('src')))).every((src) => src.startsWith(SVG_PRAEFIX)));
  await page.click('#bildwahl-raster button[aria-label="Eule"]');
  assert.equal((await listenTabelle(page))[1].bild, 'Eule');
  // Passwörter: verdeckt – zeigen – verbergen
  const verdeckt = () => page.$$eval('#liste-tabelle input[data-feld="passwort"]', (f) => f.map((x) => x.type === 'password' || getComputedStyle(x).webkitTextSecurity === 'disc'));
  assert.deepEqual(await verdeckt(), [true, true]);
  await page.click('#liste-passwoerter-zeigen');
  assert.deepEqual(await verdeckt(), [false, false]);
  await page.click('#liste-passwoerter-zeigen');
  assert.deepEqual(await verdeckt(), [true, true]);
  // als CSV speichern
  const csv = await herunterladen(page, '#liste-csv-speichern');
  assert.equal(csv.name, 'Klassenliste mit Bildzeichen.csv');
  const zeilen = new TextDecoder('utf-8', { fatal: true }).decode(csv.bytes.subarray(3)).split('\r\n');
  assert.deepEqual([...csv.bytes.subarray(0, 3)], [0xEF, 0xBB, 0xBF]);
  assert.equal(zeilen[0], 'Vorname;Nachname;Klasse;Kennung;Passwort;Bildzeichen');
  assert.match(zeilen[1], /^Lena;von der Heide;4b;lena\.heide;Pässwört-€-2;[^;]+$/);
  assert.equal(zeilen[2], 'Ben;Bär;4b;ben.baer;Pw-Ben-2;Eule');
  // drucken: zwei Karten mit QR-Code und Bild
  await page.click('#liste-weiter');
  await bogenFertig(page, '[data-karten="2"]');
  assert.equal(await page.$$eval('#druckbereich .karte img', (b) => b.filter((x) => x.complete && x.naturalWidth > 0).length), 2);
  const qr = await leseQrVonSeite(foto, page.locator('#druckbereich .karte').first().locator('.karte-qr svg'));
  assert.deepEqual(await original.entschluesseln(qr, schluessel), { u: 'lena.heide', p: 'Pässwört-€-2' });
}

/** Verdeckt die Meldung "startet nicht" die Bedienelemente? */
const meldungVerdeckt = (rahmen) => rahmen.evaluate(() => {
  const r = document.querySelector('#schluessel-neu').getBoundingClientRect();
  return document.elementFromPoint(r.left + 5, r.top + 5)?.closest('#startmeldung') !== null;
});

for (const [engineName, engine] of ENGINES) {
  describe(engineName, () => {
    let browser;
    before(async () => {
      // Alles, was nicht an 127.0.0.1 geht, müsste durch die Fremdfalle – dort wird es bemerkt und abgelehnt.
      browser = await engine.launch({ proxy: { server: falle.adresse, bypass: '127.0.0.1' } });
      istWebKit = engine !== chromium;
    });
    after(async () => { await browser?.close(); });

    for (const { art, titel, url } of ARTEN) {
      test(`${titel}: Schlüssel erzeugen, sichern und laden; einzelne Karte mit QR-Code und Bildzeichen; Klassenliste und Druckbogen mit Bildern; PC-Liste; Karte prüfen – ohne Regelverstoß, ohne Konsolenfehler, ohne Anfrage nach außen, nichts im Browser-Speicher`, async (t) => {
        const vorherBeantwortet = beantwortet.length;
        const vorherFalle = falle.gesehen.length;
        const { context, page, fehler, foto, fremde } = await oeffne(browser, url(), { vorher: (c) => c.addInitScript(falscheKamera) });
        const nachStart = await page.evaluate(() => window.__verstoesse.slice());
        assert.equal(await page.locator('#startmeldung').count(), 0, 'die App läuft – keine Meldung „startet nicht“');
        assert.ok(await page.isVisible('footer'));
        assert.match(await page.innerText('footer'), /Einzeldatei[\s\S]*Twemoji[\s\S]*CC BY 4\.0[\s\S]*jsQR[\s\S]*Apache-Lizenz 2\.0[\s\S]*Lizenztexte/, 'Lizenzen sichtbar im Fuß');

        // --- Schul-Schlüssel: erzeugen, als Datei herunterladen, Sicherung bestätigen ---
        const kennung = await erzeugeSchluessel(page);
        const schluesselDatei = await herunterladen(page, '#schluessel-herunterladen');
        assert.equal(schluesselDatei.name, `schul-schluessel-${kennung}.txt`);
        const schluessel = schluesselDatei.bytes.toString('utf8');
        assert.equal(schluessel.length, 43);
        assert.equal(await original.schluesselKennung(schluessel), kennung, 'die Datei enthält den angezeigten Schlüssel');
        await page.setInputFiles('#schluessel-kontrolle', { name: schluesselDatei.name, mimeType: 'text/plain', buffer: schluesselDatei.bytes });
        await page.waitForFunction(() => /richtig gespeichert/.test(document.querySelector('#schluessel-status').textContent));

        // Speichern im Browser: als Datei nie (mit kurzer Erklärung); auf diesem Computer (127.0.0.1) wie in der Web-App erlaubt
        if (art === 'datei') {
          assert.ok(await page.isHidden('#schluessel-merken'), 'kein Haken „im Browser speichern“');
          assert.ok(await page.isHidden('#schluessel-merken-web'));
          assert.match(await page.innerText('#schluessel-merken-datei'), /als Datei geöffnet[\s\S]*nie im Browser[\s\S]*Bei jeder Sitzung die Schlüssel-Datei laden/);
          // Auch wenn der (versteckte) Haken per Programm gesetzt wird, landet nichts im Speicher.
          await page.evaluate(() => { const haken = document.querySelector('#schluessel-merken'); haken.checked = true; haken.dispatchEvent(new Event('change')); });
          assert.equal(await page.isChecked('#schluessel-merken'), false);
        } else {
          assert.ok(await page.isVisible('#schluessel-merken'), 'auf 127.0.0.1 gilt die Regel der Web-App: Speichern ist erlaubt');
          assert.ok(await page.isHidden('#schluessel-merken-datei'));
        }
        assert.ok(leer(await speicherStand(page)), JSON.stringify(await speicherStand(page)));

        // Neu laden: Der Schlüssel ist weg – und kommt aus der Schlüssel-Datei wieder
        await page.reload();
        await page.waitForFunction(() => document.documentElement.dataset.app === 'bereit');
        assert.equal(await page.evaluate(() => document.documentElement.dataset.schluessel ?? ''), '', 'nach dem Neuladen ist kein Schlüssel geladen');
        await page.setInputFiles('#schluessel-datei', { name: schluesselDatei.name, mimeType: 'text/plain', buffer: schluesselDatei.bytes });
        await page.waitForFunction((k) => document.documentElement.dataset.schluessel === k, kennung);

        // --- Einzelne Karte: QR-Code und Bildzeichen ---
        const daten = { name: 'Jürgen Müßig', klasse: '4b', kennung: 'juergen.muessig', passwort: 'Pässwört-€-1' };
        await fuelleEinzelkarte(page, daten);
        await page.click('#einzel-bild-wahl summary');
        await page.waitForFunction(() => {
          const bilder = Array.from(document.querySelectorAll('#einzel-bild-raster img'));
          return bilder.length === 50 && bilder.every((b) => b.complete && b.naturalWidth > 0);
        }, null, { timeout: 15000 });
        const raster = await page.$$eval('#einzel-bild-raster button', (k) => k.map((x) => ({ name: x.getAttribute('aria-label'), src: x.querySelector('img').getAttribute('src') })));
        assert.deepEqual(raster.map((r) => r.name), BILDZEICHEN.map((b) => b.name));
        for (const [i, b] of BILDZEICHEN.entries()) {
          assert.ok(raster[i].src.startsWith(SVG_PRAEFIX), `${b.name}: Bild aus der Datei selbst`);
          assert.equal(decodeURIComponent(raster[i].src.slice(SVG_PRAEFIX.length)), svgDatei(b.datei), `${b.name}: genau das Bild aus shared/bildzeichen`);
        }
        assert.equal(await page.locator('#einzel-bild-raster svg').count(), 0, 'Bildzeichen nur als <img>, nie als eingefügtes SVG');
        await page.click('#einzel-bild-raster button[aria-label="Igel"]');
        await page.waitForSelector('#einzel-vorschau[data-bereit="ja"] .karte.beides', { state: 'attached' });
        assert.match(await page.innerText('#einzel-vorschau .karte'), /Jürgen Müßig[\s\S]*Dein geheimes Bild:\s*Igel/);
        assert.equal(await page.$eval('#einzel-vorschau .karte img', (b) => b.complete && b.naturalWidth > 0), true, 'das Bild auf der Karte ist geladen');
        const kartenBild = await foto(page.locator('#einzel-vorschau .karte-qr svg'));
        const qrText = leseQrAusPng(kartenBild);
        assert.deepEqual(await original.entschluesseln(qrText, schluessel), { u: daten.kennung, p: daten.passwort });

        // --- Klassenliste (CSV) -> Druckbogen mit Bildern ---
        const csv = [
          'Vorname;Nachname;Klasse;Kennung;Passwort;Bildzeichen',
          'Anna;Ähre;4a;anna.aehre;Pw-Anna-1;Igel',
          'Ben;Bär;4a;ben.baer;Pw-Ben-2;',
          'Emil;Eck;4a;emil.eck;Pw-Emil-5;46',
        ].join('\r\n') + '\r\n';
        await ladeListe(page, csv);
        await page.click('#liste-weiter');
        await bogenFertig(page, '[data-karten="3"]');
        assert.equal(await page.isChecked('#druck-inhalt-beides'), true);
        const bogen = await page.$$eval('#druckbereich .karte', (karten) => karten.map((k) => ({
          name: k.querySelector('.karte-name').textContent,
          bild: k.querySelector('.karte-bildname strong').textContent,
          src: k.querySelector('img').getAttribute('src'),
          geladen: k.querySelector('img').complete && k.querySelector('img').naturalWidth > 0,
        })));
        assert.deepEqual(bogen.map((k) => [k.name, k.geladen]), [['Anna Ähre', true], ['Ben Bär', true], ['Emil Eck', true]], 'alle Bilder des Bogens sind geladen');
        for (const k of bogen) {
          assert.equal(decodeURIComponent(k.src.slice(SVG_PRAEFIX.length)), svgDatei(BILDZEICHEN.find((b) => b.name === k.bild).datei), `${k.name}: Bild passt zum Namen „${k.bild}“`);
        }
        assert.equal(bogen[0].bild, 'Igel');
        assert.equal(bogen[2].bild, 'Rakete');
        const qrBen = await leseQrVonSeite(foto, page.locator('#druckbereich .karte').nth(1).locator('.karte-qr svg'));
        assert.deepEqual(await original.entschluesseln(qrBen, schluessel), { u: 'ben.baer', p: 'Pw-Ben-2' });
        // nur Bildzeichen: Karten ohne QR-Code, Bilder geladen
        await page.check('#druck-inhalt-bild');
        await bogenFertig(page, '[data-karten="3"]');
        assert.equal(await page.locator('#druckbereich .karte-qr').count(), 0);
        assert.equal(await page.$$eval('#druckbereich .karte img', (b) => b.filter((x) => x.complete && x.naturalWidth > 0).length), 3);

        // --- PC-Liste: mit dem Original aus shared/ öffnen ---
        await geheZu(page, 'liste');
        await page.$eval('#liste-bild', (d) => { d.open = true; });
        const pcListe = await herunterladen(page, '#liste-pc-speichern');
        assert.equal(pcListe.name, `PC-Liste 4a (${kennung}).bycsliste`);
        const listenText = new TextDecoder('utf-8', { fatal: true }).decode(pcListe.bytes);
        assert.ok(listenText.startsWith('BYCSLISTE1:'));
        const liste = await oeffneListe(listenText, schluessel);
        assert.deepEqual(liste.eintraege.map((e) => [e.name, e.klasse, e.kennung, e.bild]), [
          ['Anna Ähre', '4a', 'anna.aehre', nrVon('Igel')],
          ['Ben Bär', '4a', 'ben.baer', nrVon(bogen[1].bild)],
          ['Emil Eck', '4a', 'emil.eck', 46],
        ]);
        assert.deepEqual(await Promise.all(liste.eintraege.map((e) => zugangAusEintrag(e, schluessel))),
          [{ u: 'anna.aehre', p: 'Pw-Anna-1' }, { u: 'ben.baer', p: 'Pw-Ben-2' }, { u: 'emil.eck', p: 'Pw-Emil-5' }]);

        // --- Karte prüfen: die eben erzeugte Karte vor die (Ersatz-)Kamera halten und als Foto auswählen ---
        await geheZu(page, 'pruefen');
        await page.click('#pruefen-start');
        await page.waitForFunction(() => document.documentElement.dataset.kamera === 'an');
        await page.evaluate((b) => window.__kamera.zeige(b), kartenBild.toString('base64'));
        await page.waitForSelector('#pruefen-ergebnis[data-ergebnis="OK"]');
        assert.equal(await page.innerText('#pruefen-kennung'), daten.kennung);
        assert.match(await page.innerText('#pruefen-passwort'), /^•+$/, 'das Passwort bleibt verdeckt');
        await geheZu(page, 'schluessel');
        assert.equal(await page.evaluate(() => window.__kamera.laufendeSpuren()), 0, 'Bereich verlassen: Kamera aus');
        await geheZu(page, 'pruefen');
        await page.setInputFiles('#pruefen-bild', { name: 'karte.png', mimeType: 'image/png', buffer: qrPng(qrText) });
        await page.waitForSelector('#pruefen-ergebnis[data-ergebnis="OK"]');
        assert.equal(await page.innerText('#pruefen-kennung'), daten.kennung);

        // --- Nichts verlässt das Gerät, nichts bleibt im Browser ---
        assert.deepEqual(fehler, [], 'keine Fehler in der Konsole');
        assert.deepEqual(nachStart, [], 'beim Start kein Verstoß gegen die Regeln der Seite – die eingebetteten Skripte und Stile sind erlaubt');
        assert.deepEqual(ohneWebKitStil(await page.evaluate(() => window.__verstoesse)), [], 'kein Verstoß gegen die Regeln der Seite');
        assert.deepEqual(fremde(), [], 'keine Anfrage außer der Datei selbst');
        assert.deepEqual(falle.gesehen.slice(vorherFalle), [], 'am Stellvertreter für fremde Adressen ist nichts angekommen');
        if (art === 'server') {
          assert.deepEqual([...new Set(beantwortet.slice(vorherBeantwortet))], [`200 ${UNTERORDNER}${NAME}`], 'der Server wurde nur nach der Datei selbst gefragt');
        }
        const stand = await speicherStand(page);
        assert.ok(leer(stand), `nichts im Browser-Speicher: ${JSON.stringify(stand)}`);
        t.diagnostic(`${engineName}, ${titel}: Browser-Speicher am Ende ${JSON.stringify(stand)}`);
        // Chrome und Edge teilen den Speicher aller lokalen Dateien: Auch eine andere Datei findet nichts.
        if (art === 'datei') {
          const andere = join(ordner, `andere-${engineName.split(' ')[0]}.html`);
          writeFileSync(andere, '<!DOCTYPE html><html lang="de"><title>andere Datei</title></html>');
          const zweite = await context.newPage();
          await zweite.goto(pathToFileURL(andere).href);
          const standAndere = await speicherStand(zweite);
          assert.ok(leer(standAndere), `eine andere lokale Datei findet nichts: ${JSON.stringify(standAndere)}`);
          await zweite.close();
        }
        const zustand = await context.storageState();
        assert.deepEqual(zustand.cookies, []);
        assert.deepEqual(zustand.origins.filter((o) => o.localStorage.length > 0), [], 'Testwerkzeug: kein Ursprung hat Einträge im localStorage');
        await context.close();
      });

      test(`${titel}: Klassenliste in der Seite bearbeiten und einzelne Karten sammeln (Tabelle, Bildzeichen-Auswahl, CSV, Druck) – ohne Regelverstoß, ohne Konsolenfehler, ohne Anfrage nach außen, nichts im Browser-Speicher`, async () => {
        const vorherFalle = falle.gesehen.length;
        const { context, page, fehler, foto, fremde } = await oeffne(browser, url());
        await editorAblauf(page, foto, original.neuerSchluessel());
        assert.deepEqual(fehler, [], 'keine Fehler in der Konsole');
        assert.deepEqual(ohneWebKitStil(await page.evaluate(() => window.__verstoesse)), [], 'kein Verstoß gegen die Regeln der Seite');
        assert.deepEqual(fremde(), [], 'keine Anfrage außer der Datei selbst');
        assert.deepEqual(falle.gesehen.slice(vorherFalle), []);
        const stand = await speicherStand(page);
        assert.ok(leer(stand), `nichts im Browser-Speicher: ${JSON.stringify(stand)}`);
        await context.close();
      });

      test(`${titel}: Die Regeln der Seite wirken – kein fremder oder eingeschleuster Programmtext, keine Verbindung, nicht einmal zur eigenen Datei`, async () => {
        // Diese Seite löst absichtlich Verstöße aus; deshalb wird hier nicht geprüft, ob die Konsole leer bleibt.
        const { context, page } = await oeffne(browser, url());
        const vorher = falle.gesehen.length;
        const ergebnis = await page.evaluate(async () => {
          const mitFrist = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r('blockiert (keine Antwort)'), 1500))]);
          const versuche = {};
          versuche.eigeneDatei = await mitFrist(fetch(location.href).then(() => 'DURCHGELASSEN', () => 'blockiert'));
          versuche.fremd = await mitFrist(fetch('https://kartentest.invalid/sammeln', { mode: 'no-cors', method: 'POST', body: 'geheim' }).then(() => 'DURCHGELASSEN', () => 'blockiert'));
          versuche.bild = await mitFrist(new Promise((r) => { const b = new Image(); b.onload = () => r('DURCHGELASSEN'); b.onerror = () => r('blockiert'); b.src = 'https://kartentest.invalid/bild.png'; }));
          const skript = document.createElement('script');
          skript.textContent = 'window.__eingeschleust = true';
          document.head.append(skript);
          versuche.inlineSkript = window.__eingeschleust ? 'DURCHGELASSEN' : 'blockiert';
          try { versuche.eval = (0, eval)('1 + 1') === 2 ? 'DURCHGELASSEN' : 'blockiert'; } catch { versuche.eval = 'blockiert'; }
          const stil = document.createElement('style');
          stil.textContent = 'body { outline: 5px solid red; }';
          document.head.append(stil);
          await new Promise((weiter) => setTimeout(weiter, 200));
          versuche.stil = getComputedStyle(document.body).outlineStyle === 'solid' ? 'DURCHGELASSEN' : 'blockiert';
          return { versuche, verstoesse: [...new Set(window.__verstoesse.map((v) => v.split(' ')[0]))].sort() };
        });
        for (const [weg, ausgang] of Object.entries(ergebnis.versuche)) assert.match(ausgang, /^blockiert/, `Weg „${weg}“`);
        for (const regel of ['connect-src', 'img-src', 'script-src-elem', 'style-src-elem']) {
          assert.ok(ergebnis.verstoesse.includes(regel), `Verstoß gegen ${regel} wurde gemeldet (gemeldet: ${ergebnis.verstoesse.join(', ')})`);
        }
        assert.deepEqual(falle.gesehen.slice(vorher), [], 'an der Fremdfalle ist nichts angekommen');
        await context.close();
      });
    }

    test('Eingebettet in eine fremde Seite (Webserver und Datei): Die App startet nicht – frame-ancestors im meta-Tag würde der Browser ignorieren', async (t) => {
      // Die "fremden Seiten" gibt es nur in diesem Test: ein zweiter kleiner Server (andere Adresse, also für den Browser
      // eine fremde Herkunft) bzw. eine andere lokale Datei im selben Ordner wie die Einzeldatei (etwa auf einem USB-Stick).
      const fremd = createServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!DOCTYPE html><html lang="de"><title>fremde Seite</title><iframe src="${ursprung}${UNTERORDNER}${req.url.slice(1)}" width="900" height="600"></iframe></html>`);
      });
      await new Promise((fertig) => fremd.listen({ port: 0, host: '127.0.0.1' }, fertig));
      const stick = mkdtempSync(join(ordner, 'stick-'));
      copyFileSync(DATEI, join(stick, NAME));
      writeFileSync(join(stick, MIT_FRAME_ANCESTORS), mitFrameAncestors());
      for (const ziel of [NAME, MIT_FRAME_ANCESTORS]) {
        writeFileSync(join(stick, `aussen-${ziel}`), `<!DOCTYPE html><html lang="de"><title>fremde Datei</title><iframe src="${ziel}" width="900" height="600"></iframe></html>`);
      }
      const context = await browser.newContext({ locale: 'de-DE' });
      try {
        for (const [wo, aussen] of [['Webserver', (z) => `http://127.0.0.1:${fremd.address().port}/${z}`], ['Datei', (z) => pathToFileURL(join(stick, `aussen-${z}`)).href]]) {
          for (const ziel of [NAME, MIT_FRAME_ANCESTORS]) {
            const page = await context.newPage();
            const konsole = [];
            page.on('console', (m) => konsole.push(m.text()));
            await page.goto(aussen(ziel));
            const rahmen = await (await page.waitForSelector('iframe')).contentFrame();
            await rahmen.waitForFunction(() => document.documentElement.dataset.app !== undefined, null, { timeout: 10000 });
            assert.equal(await rahmen.evaluate(() => document.documentElement.dataset.app), 'gesperrt', `${wo}, ${ziel}`);
            assert.match(await rahmen.innerText('#startmeldung'), /Bitte in einem eigenen Fenster öffnen/);
            assert.equal(await rahmen.evaluate(() => getComputedStyle(document.querySelector('#startmeldung')).visibility), 'visible');
            assert.equal(await meldungVerdeckt(rahmen), true, 'die Meldung verdeckt die Bedienelemente');
            assert.equal(await rahmen.evaluate(() => document.documentElement.dataset.schluessel ?? ''), '');
            const ignoriert = konsole.filter((m) => /frame-ancestors.*ignored when delivered via (a|an HTML) <?meta>? element/i.test(m));
            if (ziel === MIT_FRAME_ANCESTORS) {
              // Messung: Die Seite wurde trotz "frame-ancestors 'none'" im Rahmen aufgebaut, und der Browser sagt warum.
              assert.equal(ignoriert.length, 1, `${wo}: Der Browser meldet, dass er frame-ancestors im meta-Tag ignoriert (Konsole: ${konsole.join(' | ')})`);
              t.diagnostic(`${engineName}, ${wo}: frame-ancestors im meta-Tag ignoriert – „${ignoriert[0]}“; Schutz der App griff trotzdem`);
            } else {
              assert.deepEqual(ignoriert, [], 'die Einzeldatei selbst enthält kein frame-ancestors (es gäbe sonst diese Meldung)');
            }
            await page.close();
          }
        }
      } finally {
        await context.close();
        await new Promise((zu) => { fremd.close(() => zu()); fremd.closeAllConnections?.(); });
      }
    });

    test('Ungeschützte Adresse (z. B. http:// im Schulnetz): klare Meldung, die zur Einzeldatei passt – ohne Verweis auf Start-Dateien', async () => {
      // 127.0.0.1 gilt immer als geschützt; die ungeschützte Lage wird deshalb für diesen Test vorgetäuscht (wie in app.test.mjs).
      const context = await browser.newContext({ locale: 'de-DE' });
      await context.addInitScript(() => Object.defineProperty(window, 'isSecureContext', { value: false }));
      const page = await context.newPage();
      await page.goto(`${ursprung}${UNTERORDNER}${NAME}`);
      await page.waitForFunction(() => document.documentElement.dataset.app === 'gesperrt');
      const text = await page.innerText('#startmeldung');
      assert.match(text, /nicht geschützt/);
      assert.match(text, /Datei „ByCS-Kartengenerator\.html“ auf diesem Computer[\s\S]*Doppelklick/);
      assert.match(text, /https:\/\//);
      assert.ok(!/starten\.(command|bat)|webapp/.test(text), 'keine Start-Dateien und kein Ordner, die es neben der Einzeldatei nicht gibt');
      assert.equal(await meldungVerdeckt(page), true, 'die Meldung verdeckt die Bedienelemente');
      await context.close();
    });

    test('Schul-Homepage mit eigener Adresse (https://…): wie die Web-App – kein Schlüssel im Browser, ein untergeschobener wird gelöscht', async () => {
      // Die Homepage gibt es nur in diesem Test: Jede Antwort kommt direkt vom Test (abgefangen), keine Anfrage geht ins Netz.
      const HOMEPAGE = 'https://homepage.schule.invalid';
      const context = await browser.newContext({ locale: 'de-DE', deviceScaleFactor: 3, viewport: { width: 1200, height: 900 } });
      try {
        const abgelehnt = [];
        await context.route('**/*', async (route) => {
          const adresse = new URL(route.request().url());
          if (adresse.origin === HOMEPAGE && adresse.pathname === '/andere-seite.html') {
            return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!DOCTYPE html><html lang="de"><title>Andere Seite</title></html>' });
          }
          if (adresse.origin === HOMEPAGE && adresse.pathname === `${UNTERORDNER}${NAME}`) {
            return route.fulfill({ status: 200, contentType: 'text/html', body: readFileSync(DATEI) });
          }
          abgelehnt.push(adresse.href);
          return route.abort();
        });
        const andere = await context.newPage();
        await andere.goto(`${HOMEPAGE}/andere-seite.html`);
        await andere.evaluate((k) => localStorage.setItem('bycs-karten.schul-schluessel', k), original.neuerSchluessel());

        const page = await context.newPage();
        const { fehler, foto } = beobachteFehler(page);
        await page.goto(`${HOMEPAGE}${UNTERORDNER}${NAME}`);
        await page.waitForFunction(() => document.documentElement.dataset.app === 'bereit');
        assert.equal(await page.evaluate(() => document.documentElement.dataset.schluessel ?? ''), '', 'der untergeschobene Schlüssel wurde nicht geladen');
        assert.deepEqual(await andere.evaluate(() => Object.keys(localStorage)), [], 'der Eintrag wurde gelöscht');

        const schluessel = original.neuerSchluessel();
        await ladeSchluessel(page, schluessel);
        assert.ok(await page.isHidden('#schluessel-merken'), 'kein Haken „im Browser speichern“');
        assert.ok(await page.isHidden('#schluessel-merken-datei'));
        assert.match(await page.innerText('#schluessel-merken-web'), /Webserver[\s\S]*nicht im Browser[\s\S]*bei jedem Besuch aus der Schlüssel-Datei/);
        await page.evaluate(() => { const haken = document.querySelector('#schluessel-merken'); haken.checked = true; haken.dispatchEvent(new Event('change')); });
        assert.deepEqual(await andere.evaluate(() => Object.keys(localStorage)), [], 'die andere Seite findet nichts');
        await fuelleEinzelkarte(page, MAX);
        const qrText = await leseQrVonSeite(foto, page.locator('#einzel-vorschau .karte-qr svg'));
        assert.deepEqual(await original.entschluesseln(qrText, schluessel), { u: MAX.kennung, p: MAX.passwort });
        assert.deepEqual(fehler, []);
        assert.deepEqual(abgelehnt.filter((a) => a !== `${HOMEPAGE}/favicon.ico`), [], 'die Seite hat nur sich selbst angefragt');
      } finally {
        await context.close();
      }
    });

    test('Schul-Homepage mit eigener Adresse (https://…): Klassenliste bearbeiten und einzelne Karten sammeln – ohne Regelverstoß, nichts im Browser-Speicher', async () => {
      const HOMEPAGE = 'https://homepage.schule.invalid';
      const context = await browser.newContext({ locale: 'de-DE', deviceScaleFactor: 3, viewport: { width: 1200, height: 900 } });
      try {
        const abgelehnt = [];
        await context.route('**/*', async (route) => {
          const adresse = new URL(route.request().url());
          if (adresse.origin === HOMEPAGE && adresse.pathname === `${UNTERORDNER}${NAME}`) {
            return route.fulfill({ status: 200, contentType: 'text/html', body: readFileSync(DATEI) });
          }
          abgelehnt.push(adresse.href);
          return route.abort();
        });
        await context.addInitScript(sammleVerstoesse);
        const page = await context.newPage();
        const { fehler, foto } = beobachteFehler(page);
        await page.goto(`${HOMEPAGE}${UNTERORDNER}${NAME}`);
        await page.waitForFunction(() => document.documentElement.dataset.app === 'bereit');
        assert.equal(await page.evaluate(() => location.protocol), 'https:');
        await editorAblauf(page, foto, original.neuerSchluessel());
        assert.deepEqual(fehler, []);
        assert.deepEqual(ohneWebKitStil(await page.evaluate(() => window.__verstoesse)), [], 'kein Verstoß gegen die Regeln der Seite');
        assert.deepEqual(abgelehnt.filter((a) => a !== `${HOMEPAGE}/favicon.ico`), [], 'die Seite hat nur sich selbst angefragt');
        const stand = await speicherStand(page);
        assert.ok(leer(stand), `nichts im Browser-Speicher: ${JSON.stringify(stand)}`);
      } finally {
        await context.close();
      }
    });

    test('Home-Bildschirm: Symbole und Beschreibung (Manifest) stecken als data:-Adressen in der Datei und lassen sich unter den Regeln der Seite laden', async (t) => {
      const { context, page, fehler } = await oeffne(browser, `${ursprung}${UNTERORDNER}${NAME}`);
      const kopf = await page.evaluate(async () => {
        const groesse = (src) => new Promise((r) => { const b = new Image(); b.onload = () => r(`${b.naturalWidth}x${b.naturalHeight}`); b.onerror = () => r('nicht geladen'); b.src = src; });
        const link = (rel) => document.querySelector(`link[rel="${rel}"]`)?.getAttribute('href') ?? '';
        const manifestAdresse = link('manifest');
        const json = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(manifestAdresse.split(',')[1]), (c) => c.charCodeAt(0))));
        return {
          manifestAdresse: manifestAdresse.slice(0, 40),
          manifest: { name: json.name, short_name: json.short_name, display: json.display, start_url: json.start_url ?? null, scope: json.scope ?? null },
          manifestSymbole: await Promise.all(json.icons.map(async (s) => `${s.sizes} ${s.purpose} ${s.src.slice(0, 15)} ${await groesse(s.src)}`)),
          appleSymbol: await groesse(link('apple-touch-icon')),
          appleAdresse: link('apple-touch-icon').slice(0, 22),
          symbole: await Promise.all(Array.from(document.querySelectorAll('link[rel="icon"]'), (l) => groesse(l.getAttribute('href')))),
          meta: Object.fromEntries(['apple-mobile-web-app-capable', 'apple-mobile-web-app-title', 'mobile-web-app-capable', 'theme-color'].map((n) => [n, document.querySelector(`meta[name="${n}"]`)?.content ?? null])),
        };
      });
      assert.equal(kopf.manifestAdresse, 'data:application/manifest+json;base64,ey');
      assert.deepEqual(kopf.manifest, { name: 'Anmeldekarten für ByCS', short_name: 'Anmeldekarten', display: 'standalone', start_url: null, scope: null });
      assert.deepEqual(kopf.manifestSymbole, [
        '192x192 any data:image/png; 192x192', '512x512 any data:image/png; 512x512', '512x512 maskable data:image/png; 512x512', `any any data:image/svg+ ${kopf.manifestSymbole[3].split(' ').pop()}`,
      ]);
      assert.notEqual(kopf.manifestSymbole[3].split(' ').pop(), 'nicht geladen');
      assert.equal(kopf.appleAdresse, 'data:image/png;base64,');
      assert.equal(kopf.appleSymbol, '180x180', 'das Symbol für den iPad-Home-Bildschirm lässt sich laden');
      assert.equal(kopf.symbole.length, 2);
      assert.ok(kopf.symbole.every((g) => g !== 'nicht geladen'));
      assert.deepEqual(kopf.meta, { 'apple-mobile-web-app-capable': 'yes', 'apple-mobile-web-app-title': 'Anmeldekarten', 'mobile-web-app-capable': 'yes', 'theme-color': '#0b5cab' });

      if (engine === chromium) {
        // Chromium sagt über seine Prüf-Schnittstelle, wie es das Manifest verstanden hat und ob die Seite installierbar ist.
        const cdp = await context.newCDPSession(page);
        const manifest = await cdp.send('Page.getAppManifest');
        assert.ok(manifest.url.startsWith('data:application/manifest+json;base64,'), 'Chromium hat das eingebettete Manifest gefunden');
        assert.deepEqual(manifest.errors, [], 'und ohne Fehler gelesen');
        assert.equal(JSON.parse(manifest.data).name, 'Anmeldekarten für ByCS');
        assert.equal(manifest.parsed?.scope, `${ursprung}${UNTERORDNER}`, 'Geltungsbereich: der Unterordner der Datei');
        const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
        assert.deepEqual(installabilityErrors, [], 'Chromium hält die Seite für installierbar');
        t.diagnostic('Chromium: eingebettetes Manifest gelesen, keine Fehler, installierbar (Geltungsbereich = Unterordner)');
      } else {
        t.diagnostic('WebKit: Symbole und Manifest nur strukturell geprüft (lassen sich laden); ob Safari am iPad sie für „Zum Home-Bildschirm“ übernimmt, ist nicht geprüft');
      }
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Kamera über die echte Kamera-Schnittstelle des Browsers – als Datei (file://) und vom Webserver', async (t) => {
      if (engine === chromium) {
        // Chromium: eingebaute Ersatz-Kamera, die ein vorgegebenes Video zeigt – darin eine Karte, die die Einzeldatei selbst erzeugt hat.
        const schluessel = original.neuerSchluessel();
        const vorab = await oeffne(browser, DATEI_URL);
        await ladeSchluessel(vorab.page, schluessel);
        await fuelleEinzelkarte(vorab.page, MAX);
        const karte = await vorab.foto(vorab.page.locator('#einzel-vorschau .karte-qr svg'));
        await vorab.context.close();
        const video = join(ordner, `karte-${Date.now()}.y4m`);
        writeFileSync(video, videoAusBild(karte));
        const kamera = await chromium.launch({
          proxy: { server: falle.adresse, bypass: '127.0.0.1' },
          args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${video}`],
        });
        try {
          for (const { titel, url } of ARTEN) {
            const { context, page, fehler, fremde } = await oeffne(kamera, url());
            await ladeSchluessel(page, schluessel);
            await geheZu(page, 'pruefen');
            assert.equal(await page.evaluate(() => /\[native code\]/.test(String(navigator.mediaDevices.getUserMedia))), true, 'die echte Kamera-Schnittstelle');
            await page.click('#pruefen-start');
            await page.waitForSelector('#pruefen-ergebnis[data-ergebnis="OK"]');
            assert.equal(await page.innerText('#pruefen-kennung'), MAX.kennung, titel);
            await page.click('#pruefen-stopp');
            assert.equal(await page.evaluate(() => document.documentElement.dataset.kamera), 'aus');
            assert.deepEqual(fehler, []);
            assert.deepEqual(await page.evaluate(() => window.__verstoesse), []);
            assert.deepEqual(fremde(), []);
            await context.close();
            t.diagnostic(`Chromium ${titel}: Kamera gestartet, Karte gelesen und entschlüsselt`);
          }
        } finally {
          await kamera.close();
        }
        return;
      }
      // WebKit: Das Testwerkzeug hat eine Ersatz-Kamera mit festem Testbild (ohne Karte). Gemessen wird, ob die Kamera
      // als Datei überhaupt startet – mit erteilter Erlaubnis und ohne.
      for (const { art, titel, url } of ARTEN) {
        const mit = await oeffne(browser, url(), { kontext: { permissions: ['camera'] } });
        await geheZu(mit.page, 'pruefen');
        await mit.page.click('#pruefen-start');
        await mit.page.waitForFunction(() => document.documentElement.dataset.kamera === 'an', null, { timeout: 10000 });
        await mit.page.waitForFunction(() => document.querySelector('#pruefen-video').videoWidth > 0, null, { timeout: 10000 });
        assert.match(await mit.page.innerText('#pruefen-status'), /Halten Sie die Karte/);
        await mit.page.click('#pruefen-stopp');
        assert.equal(await mit.page.evaluate(() => document.documentElement.dataset.kamera), 'aus');
        assert.deepEqual(mit.fehler, []);
        assert.deepEqual(mit.fremde(), []);
        await mit.context.close();

        const ohne = await oeffne(browser, url());
        await geheZu(ohne.page, 'pruefen');
        await ohne.page.click('#pruefen-start');
        await ohne.page.waitForFunction(() => /nicht freigegeben/.test(document.querySelector('#pruefen-status').textContent), null, { timeout: 10000 });
        assert.equal(await ohne.page.evaluate(() => document.documentElement.dataset.kamera), 'aus');
        await ohne.context.close();
        t.diagnostic(`WebKit ${titel} (${art}): mit Erlaubnis startet die Kamera (Testbild läuft); ohne Erlaubnis klare Meldung „nicht freigegeben“`);
      }
    });
  });
}

test('Der schlichte Server musste nur die Einzeldatei ausliefern – sie braucht keine weiteren Dateien', () => {
  assert.ok(beantwortet.length >= 8, `beantwortete Anfragen: ${beantwortet.length}`);
  assert.deepEqual(beantwortet.filter((zeile) => !zeile.startsWith('200 ')), []);
});
