// Gemeinsame Helfer für die Tests des Kartengenerators.
//
// Grundsätze:
//   - Es wird nur gegen einen lokalen Server getestet, der im Test selbst auf 127.0.0.1 gestartet und
//     am Ende wieder beendet wird. Kein Test spricht mit einem ByCS-Server.
//   - Zugangsdaten in den Tests sind erfunden.
//   - Jede Netzwerkanfrage aller Browser-Seiten wird mitgeschrieben (siehe Netzwächter).

import { createServer } from 'node:http';
import { chromium, webkit } from 'playwright';
import jsQR from 'jsqr';
import qrcode from 'qrcode-generator';
import { PNG } from 'pngjs';
import { starteServer } from '../server.mjs';

export const ENGINES = [['Chromium', chromium], ['WebKit (wie Safari)', webkit]];

/** CSS-Pixel je Millimeter (96 Pixel = 1 Zoll = 25,4 mm) */
export const PX_JE_MM = 96 / 25.4;
export const inMm = (px) => px / PX_JE_MM;

/** Erfundene Zugangsdaten für die Tests */
export const MAX = { name: 'Max Muster', klasse: '5a', kennung: 'max.muster', passwort: 'Geheim-1234' };

// ---------------------------------------------------------------------------------------------
// Lokaler Server
// ---------------------------------------------------------------------------------------------

export async function starteTestServer() {
  const server = await starteServer({ port: 0 });
  return { ...server, ursprung: server.url.replace(/\/$/, '') };
}

// ---------------------------------------------------------------------------------------------
// Netzwächter: Was versuchen die Seiten zu laden?
// ---------------------------------------------------------------------------------------------

/**
 * "Fremdfalle": ein Stellvertreter-Server (Proxy) auf 127.0.0.1, über den der Browser ALLES schicken
 * muss, was nicht an 127.0.0.1 geht. Er leitet nichts weiter, sondern schreibt nur mit und lehnt ab.
 * So fällt auch auf, was nicht von einer Seite selbst, sondern z. B. von einem Hintergrund-Skript käme –
 * und es verlässt trotzdem nichts den Computer.
 */
export function starteFremdfalle() {
  const gesehen = [];
  const server = createServer((req, res) => {
    gesehen.push(`${req.method} ${req.url}`);
    res.writeHead(502, { 'Content-Type': 'text/plain', Connection: 'close' });
    res.end('abgelehnt');
  });
  server.on('connect', (req, socket) => {
    gesehen.push(`CONNECT ${req.url}`);
    socket.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n');
  });
  return new Promise((fertig) => {
    server.listen({ port: 0, host: '127.0.0.1' }, () => {
      const { port } = server.address();
      fertig({
        gesehen,
        adresse: `http://127.0.0.1:${port}`,
        schliessen: () => new Promise((zu) => { server.close(() => zu()); server.closeAllConnections?.(); }),
      });
    });
  });
}

/** Schreibt die Adressen aller Anfragen mit, die Seiten eines Browser-Kontexts stellen. */
export function erstelleNetzwaechter(ursprung) {
  const anfragen = [];
  const istLokal = (url) => url === ursprung || url.startsWith(`${ursprung}/`) || /^(blob|data|about):/.test(url);
  return {
    anfragen,
    beobachte(context) { context.on('request', (anfrage) => anfragen.push(anfrage.url())); },
    fremde: () => anfragen.filter((url) => !istLokal(url)),
    lokale: () => anfragen.filter((url) => url.startsWith(`${ursprung}/`)),
  };
}

// ---------------------------------------------------------------------------------------------
// Seite öffnen und bedienen
// ---------------------------------------------------------------------------------------------

/**
 * Neue Seite mit gestarteter App.
 * @param {import('playwright').Browser} browser
 * @param {{url:string, waechter?:ReturnType<typeof erstelleNetzwaechter>, kontext?:object, vorher?:(context:any)=>Promise<void>, hash?:string}} opt
 */
export async function oeffneApp(browser, { url, waechter, kontext = {}, vorher, hash = '', warteAuf = 'bereit' }) {
  const context = await browser.newContext({ deviceScaleFactor: 3, viewport: { width: 1200, height: 900 }, locale: 'de-DE', ...kontext });
  waechter?.beobachte(context);
  if (vorher) await vorher(context);
  const page = await context.newPage();
  const { fehler, foto } = beobachteFehler(page);
  await page.goto(url + hash);
  await page.waitForFunction((soll) => document.documentElement.dataset.app === soll, warteAuf);
  return { context, page, fehler, foto };
}

// Eine einzige Konsolen-Meldung wird in WebKit nicht als Fehler der App gewertet:
//   "Refused to apply a stylesheet because … does not appear in the style-src directive …"
// Sie entsteht dort aus zwei Gründen, die beide NICHT von der App kommen (mit eigenen Messungen belegt):
//   1. Das Testwerkzeug fügt für ein Bildschirmfoto kurz eine eigene Stil-Angabe in die Seite ein.
//   2. WebKit meldet sie bei JEDEM Auswahlfeld (<select>) – auch auf einer leeren Seite ohne die App –,
//      weil es die eigene, eingebaute Gestaltung des Auswahlfelds an den Regeln der Seite misst.
// In beiden Fällen lehnen die strengen Regeln der App (Content-Security-Policy) etwas zu Recht ab.
// Dass die App selbst keine solchen Stil-Angaben benutzt, sichern zwei andere Prüfungen: In Chromium muss
// die Konsole vollständig leer bleiben, und statisch.test.mjs durchsucht den Quelltext danach.
const WEBKIT_STIL_MELDUNG = /^Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline' does not appear in the style-src directive/;

/**
 * Skriptfehler und Fehlermeldungen der Konsole einer Seite sammeln.
 * @returns {{fehler:string[], foto:(locator:any, opt?:object)=>Promise<Buffer>}}
 */
export function beobachteFehler(page) {
  const fehler = [];
  const istWebKit = page.context().browser()?.browserType().name() === 'webkit';
  page.on('pageerror', (e) => fehler.push(`Skriptfehler: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (istWebKit && WEBKIT_STIL_MELDUNG.test(m.text())) return;
    fehler.push(`Konsole: ${m.text()}`);
  });
  const foto = (locator, opt = {}) => locator.screenshot(opt);
  return { fehler, foto };
}

export const geheZu = (page, bereich) => page.click(`#reiter-${bereich}`);

/** Neuen Schul-Schlüssel in der Seite erzeugen (samt Rückfrage). @returns {Promise<string>} die angezeigte Schlüssel-Kennung */
export async function erzeugeSchluessel(page) {
  await geheZu(page, 'schluessel');
  await page.click('#schluessel-neu');
  await page.click('#schluessel-neu-ja');
  await page.waitForFunction(() => /^[0-9A-F]{4}$/.test(document.documentElement.dataset.schluessel ?? ''));
  return page.evaluate(() => document.documentElement.dataset.schluessel);
}

/** Vorhandenen Schul-Schlüssel einfügen und übernehmen. */
export async function ladeSchluessel(page, schluessel) {
  await geheZu(page, 'schluessel');
  await page.fill('#schluessel-eingabe', schluessel);
  await page.click('#schluessel-uebernehmen');
  await page.waitForFunction(() => /^[0-9A-F]{4}$/.test(document.documentElement.dataset.schluessel ?? ''));
}

/** Felder der einzelnen Karte ausfüllen und auf die fertige Vorschau warten. */
export async function fuelleEinzelkarte(page, { name = '', klasse = '', kennung = '', passwort = '' }) {
  await geheZu(page, 'einzeln');
  await page.fill('#einzel-name', name);
  await page.fill('#einzel-klasse', klasse);
  await page.fill('#einzel-kennung', kennung);
  await page.fill('#einzel-passwort', passwort);
  await page.waitForSelector('#einzel-vorschau[data-bereit="ja"]');
}

/** Klassenliste über die Dateiauswahl laden. inhalt: Text (wird als UTF-8 gespeichert) oder Bytes. */
export async function ladeListe(page, inhalt, dateiname = 'klasse.csv') {
  await geheZu(page, 'liste');
  const buffer = typeof inhalt === 'string' ? Buffer.from(inhalt, 'utf8') : Buffer.from(inhalt);
  await nachListe(page, () => page.setInputFiles('#liste-datei', { name: dateiname, mimeType: 'text/csv', buffer }));
}

/** Eine Handlung ausführen, die eine Liste lädt, und warten, bis die Seite sie fertig verarbeitet hat. */
export async function nachListe(page, handlung) {
  const vorher = await page.$eval('#tab-liste', (t) => Number(t.dataset.stand ?? 0));
  await handlung();
  await page.waitForFunction((alt) => Number(document.querySelector('#tab-liste').dataset.stand ?? 0) > alt, vorher);
}

/**
 * Die Tabelle der Klassenliste so lesen, wie die Lehrkraft sie sieht: je Zeile die Werte der Eingabefelder und die Prüfung.
 * Vom Passwort nur, ob eines eingetragen ist – nie der Wert selbst.
 * @returns {Promise<{zeile:string, name:string, vorname:string, nachname:string, klasse:string, kennung:string,
 *   passwort:'vorhanden'|'fehlt', bild:string, pruefung:string, karte:string, art:string}[]>}
 *   name: die Namensfelder der Zeile zusammen; karte: der Name, wie er auf der Karte steht – nur, wenn er davon abweicht;
 *   bild: Text des Bildzeichen-Felds (z. B. "Igel", "Igel (neu)", "automatisch", "unbekannt"); art: Klasse der Zeile
 */
export function listenTabelle(page) {
  return page.$$eval('#liste-tabelle tbody tr', (zeilen) => zeilen.map((tr) => {
    const wert = (feld) => tr.querySelector(`input[data-feld="${feld}"]`)?.value ?? '';
    const einzeilig = (s) => s.replace(/\s+/g, ' ').trim();
    const pruefung = tr.querySelector('.pruefung');
    const aufKarte = pruefung.querySelector('.auf-karte');
    const ohneKarte = Array.from(pruefung.childNodes).filter((n) => n !== aufKarte).map((n) => n.innerText ?? n.textContent).join(' ');
    return {
      zeile: tr.cells[0].innerText.trim(),
      name: einzeilig(['vorname', 'nachname', 'name'].map(wert).join(' ')),
      vorname: wert('vorname'),
      nachname: wert('nachname'),
      klasse: einzeilig(wert('klasse')),
      kennung: wert('kennung').trim(),
      passwort: wert('passwort') ? 'vorhanden' : 'fehlt',
      bild: einzeilig(tr.querySelector('.bild-zelle').innerText),
      pruefung: einzeilig(ohneKarte),
      karte: aufKarte ? einzeilig(aufKarte.innerText).replace(/^Auf der Karte:\s*/, '') : '',
      art: tr.className,
    };
  }));
}

/** Warten, bis der Druckbogen zum aktuellen Stand der Eingaben passt. */
export const bogenFertig = (page, zusatz = '') => page.waitForSelector(`#druckbereich[data-bereit="ja"]${zusatz}`, { state: 'attached' });

/** Zum Drucken wechseln und warten, bis der Bogen fertig aufgebaut ist. */
export async function oeffneDruck(page) {
  await geheZu(page, 'drucken');
  await bogenFertig(page);
}

// ---------------------------------------------------------------------------------------------
// QR-Codes zurücklesen
// ---------------------------------------------------------------------------------------------

/** QR-Code in einem PNG-Bild lesen (mit jsQR, hier in Node). @returns {string|null} */
export function leseQrAusPng(png) {
  const bild = PNG.sync.read(png);
  const pixel = new Uint8ClampedArray(bild.data.buffer, bild.data.byteOffset, bild.data.length);
  const treffer = jsQR(pixel, bild.width, bild.height, { inversionAttempts: 'dontInvert' });
  return treffer ? treffer.data : null;
}

/**
 * Den auf der Seite dargestellten QR-Code fotografieren (Bildschirmfoto des Elements) und lesen.
 * @param {(locator:any)=>Promise<Buffer>} foto die Foto-Funktion aus oeffneApp()
 */
export async function leseQrVonSeite(foto, locator) {
  return leseQrAusPng(await foto(locator));
}

/**
 * Einen beliebigen Text als QR-Bild (PNG) erzeugen – für Prüfungen mit Codes, die KEINE Anmeldekarte sind.
 * @param {string} text
 * @param {number} [modulPx] Kantenlänge eines Moduls in Pixeln
 */
export function qrPng(text, modulPx = 8) {
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  const kante = (n + 8) * modulPx;
  const bild = new PNG({ width: kante, height: kante });
  bild.data.fill(255);
  for (let z = 0; z < n; z++) for (let s = 0; s < n; s++) {
    if (!qr.isDark(z, s)) continue;
    for (let y = 0; y < modulPx; y++) for (let x = 0; x < modulPx; x++) {
      const i = (((z + 4) * modulPx + y) * kante + (s + 4) * modulPx + x) * 4;
      bild.data[i] = 0; bild.data[i + 1] = 0; bild.data[i + 2] = 0;
    }
  }
  return PNG.sync.write(bild);
}

/** Ein einfarbig weißes Bild (PNG) – ein "Foto" ohne QR-Code. */
export function weissesPng(breite = 96, hoehe = 96) {
  const bild = new PNG({ width: breite, height: hoehe });
  bild.data.fill(255);
  return PNG.sync.write(bild);
}

/**
 * Das Modul-Muster eines erzeugten QR-Bildes aus dem SVG herauslesen (ohne Ruhezone).
 * @returns {Promise<{module:number, ruhezone:number, kante:number, muster:boolean[][], breitePx:number, hintergrund:string}>}
 */
export function leseQrMuster(locator) {
  return locator.evaluate((svg) => {
    const [, , kante] = svg.getAttribute('viewBox').split(' ').map(Number);
    const module = Number(svg.dataset.module);
    const ruhezone = Number(svg.dataset.ruhezone);
    const voll = Array.from({ length: kante }, () => new Array(kante).fill(false));
    const d = svg.querySelector('path').getAttribute('d');
    for (const teil of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      const [x, y, breite] = [Number(teil[1]), Number(teil[2]), Number(teil[3])];
      for (let i = 0; i < breite; i++) voll[y][x + i] = true;
    }
    const rand = [];
    for (let z = 0; z < kante; z++) for (let s = 0; s < kante; s++) {
      const innen = z >= ruhezone && z < kante - ruhezone && s >= ruhezone && s < kante - ruhezone;
      if (!innen && voll[z][s]) rand.push([z, s]);
    }
    const muster = voll.slice(ruhezone, kante - ruhezone).map((zeile) => zeile.slice(ruhezone, kante - ruhezone));
    const flaeche = svg.querySelector('rect');
    return {
      module, ruhezone, kante, muster,
      dunkelInRuhezone: rand.length,
      breitePx: svg.getBoundingClientRect().width,
      hintergrund: `${flaeche.getAttribute('fill')} ${flaeche.getAttribute('width')}x${flaeche.getAttribute('height')}`,
    };
  });
}

/**
 * Fehlerkorrektur-Stufe aus dem Muster ablesen (Format-Angabe nach ISO/IEC 18004, senkrechte Kopie
 * in Spalte 8). Unabhängig von der Bibliothek, die den Code erzeugt hat.
 * @returns {'L'|'M'|'Q'|'H'}
 */
export function fehlerkorrekturStufe(muster) {
  const n = muster.length;
  let bits = 0;
  for (let i = 0; i < 15; i++) {
    const zeile = i < 6 ? i : i < 8 ? i + 1 : n - 15 + i;
    if (muster[zeile][8]) bits |= 1 << i;
  }
  const stufe = ((bits ^ 0x5412) >> 13) & 0b11;
  return { 0b01: 'L', 0b00: 'M', 0b11: 'Q', 0b10: 'H' }[stufe];
}
