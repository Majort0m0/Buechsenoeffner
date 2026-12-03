// Gemeinsame Helfer für die Tests des Lesezeichen-Prototyps.
//
// Wichtig – und überall gleich:
//   - Kein Test berührt einen echten ByCS-Server. Die Anmeldeseite ist der lokale Nachbau aus
//     ../../test/fixtures/, der dem Browser unter https://auth.bycs.de/… untergeschoben wird.
//     Jede andere Netzwerkanfrage wird abgebrochen (und mitgezählt).
//   - Kein Test schaltet die echte Kamera ein. Das Kamerabild kommt aus einer Zeichenfläche;
//     Chromium wird zusätzlich immer mit "nur Attrappen-Kamera" gestartet.
//   - Es werden nur erfundene Zugangsdaten und frisch gewürfelte Schlüssel verwendet.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import encodeQR from 'qr';

export const FIXTURE = readFileSync(fileURLToPath(new URL('../../test/fixtures/anmeldeseite.html', import.meta.url)), 'utf8');
export const LOGIN_URL = 'https://auth.bycs.de/realms/bycs/protocol/openid-connect/auth?client_id=test';
export const ACTION_OK = 'https://auth.bycs.de/realms/bycs/login-actions/authenticate?session_code=TEST';

/** Die Kopfzeilen, die die echte Anmeldeseite laut Messung der Hauptsitzung schickt (kein Permissions-Policy). */
export const ECHTE_KOPFZEILEN = Object.freeze({
  'content-security-policy': "frame-src 'self'; frame-ancestors 'self' *.mebis.bayern.de *.bycs-int.de *.bycs.bayern.de *.bycs.de; object-src 'none';",
  'x-frame-options': 'SAMEORIGIN',
});

/** Startoptionen: Chromium darf nie an eine echte Kamera. */
export const CHROMIUM_START = Object.freeze({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });

/** QR-Code als Raster aus wahr/falsch (mit hellem Rand), z. B. für die Kamera-Attrappe. */
export const qrRaster = (text) => encodeQR(text, 'raw', { border: 4 });

/**
 * Läuft IN der Seite, bevor sie lädt: ersetzt die Kamera durch eine Zeichenfläche.
 * `window.__kamera.zeige(raster)` hält eine andere "Karte" ins Bild, `zeige(null)` nimmt sie weg.
 */
function kameraAttrappe({ raster, fehlerName, ohneEingebautenLeser }) {
  if (ohneEingebautenLeser) { try { delete window.BarcodeDetector; } catch { /* dann eben nicht */ } }
  const zustand = { aufrufe: 0, spuren: [], raster, zeige(neu) { zustand.raster = neu; } };
  window.__kamera = zustand;
  if (!navigator.mediaDevices) return;
  const strom = () => {
    const breite = 640, hoehe = 480;
    const flaeche = document.createElement('canvas');
    flaeche.width = breite; flaeche.height = hoehe;
    const stift = flaeche.getContext('2d');
    let wechsel = 0;
    const male = () => {
      stift.fillStyle = '#8c8c8c'; stift.fillRect(0, 0, breite, hoehe);
      const r = zustand.raster;
      if (r) {
        const punkt = Math.max(2, Math.floor(400 / r.length));
        const kante = r.length * punkt;
        const x0 = Math.floor((breite - kante) / 2), y0 = Math.floor((hoehe - kante) / 2);
        stift.fillStyle = '#fff'; stift.fillRect(x0 - 20, y0 - 20, kante + 40, kante + 40);
        stift.fillStyle = '#000';
        for (let y = 0; y < r.length; y++) for (let x = 0; x < r.length; x++) if (r[y][x]) stift.fillRect(x0 + x * punkt, y0 + y * punkt, punkt, punkt);
      }
      stift.fillStyle = (wechsel++ % 2) ? '#8b8b8b' : '#8d8d8d'; stift.fillRect(0, 0, 4, 4); // hält den Bildstrom in Gang
    };
    male();
    const uhr = setInterval(male, 80);
    const s = flaeche.captureStream(12);
    for (const spur of s.getTracks()) { zustand.spuren.push(spur); spur.addEventListener('ended', () => clearInterval(uhr)); }
    return s;
  };
  // Am Prototyp ersetzen, nicht am Objekt navigator.mediaDevices: WebKit legt dieses Objekt
  // gelegentlich neu an, dann wäre eine Ersetzung am Objekt verloren (beobachtet in den Tests).
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    configurable: true,
    writable: true,
    value: async () => {
      zustand.aufrufe++;
      if (fehlerName) throw new DOMException('von der Test-Attrappe', fehlerName);
      return strom();
    },
  });
}

/**
 * Öffnet eine Seite, in der NUR der Nachbau erreichbar ist.
 * @param {import('playwright').Browser} browser
 * @param {object} [o]
 * @param {string} [o.url] Adresse, unter der der Nachbau erscheint
 * @param {string} [o.action] Ziel des Formulars
 * @param {string} [o.fehler] HTML einer Fehlermeldung, die die Seite schon anzeigt
 * @param {string} [o.inhalt] ganz anderer Seiteninhalt statt des Nachbaus
 * @param {Record<string,string>} [o.kopfzeilen] Antwort-Kopfzeilen der Seite
 * @param {number} [o.antwortNachMs] so lange lässt die Antwort auf das Absenden auf sich warten
 * @param {boolean} [o.seiteBleibt] true = Antwort "204 Kein Inhalt": Der Browser bleibt nach dem Absenden auf
 *   derselben Seite. So lässt sich prüfen, was ein weiterer Klick auf DIESER Seite tut. (Auf eine noch
 *   laufende Absendung kann Playwright in Chromium nicht zugreifen, in WebKit schon – darum dieser Weg.)
 * @param {object|false} [o.kamera] Einstellungen der Kamera-Attrappe; false = keine Attrappe einbauen
 * @param {(route: import('playwright').Route) => Promise<boolean>|boolean} [o.zusatz] eigene Antworten für weitere Adressen
 */
export async function oeffne(browser, { url = LOGIN_URL, action = ACTION_OK, fehler = '', inhalt, kopfzeilen = ECHTE_KOPFZEILEN, antwortNachMs = 0, seiteBleibt = false, kamera = {}, zusatz } = {}) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const gesendet = []; // abgeschickte Formulare
  const anfragen = []; // alles, was die Seite sonst noch laden wollte (wird abgebrochen)
  const meldungen = []; // Konsole, Seitenfehler und Hinweisfenster – darin darf nie etwas Geheimes stehen
  const hinweise = []; // Texte von alert()-Fenstern
  page.on('console', (m) => meldungen.push(`konsole: ${m.text()}`));
  page.on('pageerror', (e) => meldungen.push(`seitenfehler: ${e}`));
  page.on('dialog', (d) => { hinweise.push(d.message()); meldungen.push(`hinweis: ${d.message()}`); d.accept().catch(() => {}); });

  await context.route('**/*', async (route) => {
    const req = route.request();
    if (req.method() === 'POST') {
      gesendet.push({ url: req.url(), body: req.postData() ?? '' });
      if (antwortNachMs) await new Promise((r) => setTimeout(r, antwortNachMs));
      if (seiteBleibt) return route.fulfill({ status: 204, body: '' }).catch(() => {});
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<title>angenommen</title>ok' }).catch(() => {});
    }
    if (req.url() === url) {
      return route.fulfill({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8', ...kopfzeilen }, body: inhalt ?? FIXTURE.replace('__ACTION__', action).replace('<!--FEHLER-->', fehler) });
    }
    if (zusatz && await zusatz(route)) return;
    anfragen.push(req.url());
    return route.abort();
  });

  if (kamera !== false) {
    await page.addInitScript(kameraAttrappe, { raster: kamera.raster ?? null, fehlerName: kamera.fehlerName ?? null, ohneEingebautenLeser: kamera.ohneEingebautenLeser !== false });
  }
  await page.goto(url);

  return {
    context, page, gesendet, anfragen, meldungen, hinweise,
    /** "Klick auf das Lesezeichen": Der Browser führt die javascript:-Adresse in der offenen Seite aus. */
    klick: (lesezeichen) => page.evaluate((u) => { location.href = u; }, lesezeichen),
    status: page.locator('#bycs-lesezeichen .status'),
    fenster: page.locator('#bycs-lesezeichen dialog'),
    knopf: page.locator('#bycs-lesezeichen button'),
    /** Knopf im Fenster per DOM-Klick drücken. (Nach einer "204"-Antwort wartet Playwrights eigener
     *  Klick in Chromium endlos auf das Ende der abgebrochenen Navigation – darum dieser Weg.) */
    drueckeKnopf: () => page.evaluate(() => document.querySelector('#bycs-lesezeichen').shadowRoot.querySelector('button').click()),
    zeige: (raster) => page.evaluate((r) => window.__kamera.zeige(r), raster),
    kamera: () => page.evaluate(() => ({
      aufrufe: window.__kamera.aufrufe,
      an: window.__kamera.spuren.filter((s) => s.readyState === 'live').length,
      aus: window.__kamera.spuren.filter((s) => s.readyState === 'ended').length,
    })),
    felder: () => page.evaluate(() => ({ kennung: document.querySelector('#input-username')?.value ?? null, passwort: document.querySelector('#input-password')?.value ?? null })),
    /** Nichts Geheimes in Konsole, Fehlermeldungen, Hinweisfenstern oder abgebrochenen Adressen. */
    pruefeVerschwiegenheit(...geheimnisse) {
      const alles = [...meldungen, ...anfragen].join('\n');
      for (const g of geheimnisse) assert.ok(!alles.includes(g), 'Geheimnis in einer Meldung oder Adresse gefunden');
    },
    schliesse: () => context.close(),
  };
}

/** Wartet kurz und prüft dann – für "es passiert weiterhin nichts". */
export const warte = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Videodatei (Format Y4M) mit einem QR-Code – das versteht Chromiums eingebaute Attrappen-Kamera.
 * Damit lässt sich der echte Weg über getUserMedia prüfen, ohne dass es eine echte Kamera gibt.
 */
export function y4mMitQr(text, { breite = 640, hoehe = 480 } = {}) {
  const r = qrRaster(text);
  const punkt = Math.max(2, Math.floor(400 / r.length));
  const kante = r.length * punkt;
  const x0 = Math.floor((breite - kante) / 2), y0 = Math.floor((hoehe - kante) / 2);
  const hell = new Uint8Array(breite * hoehe).fill(140);
  for (let y = 0; y < kante; y++) for (let x = 0; x < kante; x++) hell[(y0 + y) * breite + x0 + x] = r[Math.floor(y / punkt)][Math.floor(x / punkt)] ? 20 : 235;
  const farbe = new Uint8Array((breite / 2) * (hoehe / 2) * 2).fill(128);
  const bild = Buffer.concat([Buffer.from('FRAME\n'), hell, farbe]);
  return Buffer.concat([Buffer.from(`YUV4MPEG2 W${breite} H${hoehe} F10:1 Ip A1:1 C420jpeg\n`), bild, bild, bild]);
}

/** Wartet, bis die Bedingung stimmt (oder bricht mit einer klaren Meldung ab). */
export async function bis(bedingung, was = 'Bedingung', ms = 8000) {
  const ende = Date.now() + ms;
  for (;;) {
    if (await bedingung()) return;
    if (Date.now() > ende) assert.fail(`Zeit abgelaufen beim Warten auf: ${was}`);
    await warte(40);
  }
}
