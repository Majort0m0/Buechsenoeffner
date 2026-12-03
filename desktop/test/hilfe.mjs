// Gemeinsame Helfer für die Tests des Desktop-Programms.
//
// Wichtig: Kein Test spricht mit dem echten ByCS. Das Programm läuft im Prüfbetrieb (siehe
// src/main/testmodus.js): ohne Internet, ohne sichtbare Fenster, mit eigenem Datenordner.

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { _electron } from 'playwright';

const require = createRequire(import.meta.url);

export const DESKTOP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PROJEKT = path.resolve(DESKTOP, '..');
/** Pfad zum Electron-Programm aus desktop/node_modules. */
export const ELECTRON = require('electron');
const QRCode = require('qrcode');

/** Frei erfundene Zugangsdaten für die Tests. */
export const MAX = Object.freeze({ u: 'max.muster', p: 'Geheim-1234' });
export const ERIKA = Object.freeze({ u: 'erika.beispiel', p: 'Auch-Geheim-5678' });
export const SONDER = Object.freeze({ u: 'jürgen.müßig', p: 'Päss "wort" \\ 1 € & mehr=?' });

export const pause = (ms) => new Promise((fertig) => setTimeout(fertig, ms));

/** Wartet, bis `pruefung` etwas Wahres liefert, und gibt es zurück. */
export async function warteBis(pruefung, { zeit = 15_000, schritt = 50, was = 'Bedingung' } = {}) {
  const ende = Date.now() + zeit;
  let letzter;
  for (;;) {
    letzter = await pruefung();
    if (letzter) return letzter;
    if (Date.now() > ende) throw new Error(`Zeit abgelaufen beim Warten auf: ${was}`);
    await pause(schritt);
  }
}

/** Alles, was gestartete Programme auf die Konsole geschrieben haben (für die Prüfung auf Geheimnisse). */
const ausgaben = [];
export const gesamteAusgabe = () => ausgaben.join('');

const laufende = new Set();

const NETZ_SCHALTER = 'BYCS_TEST_ECHTES_NETZ';

function saubereUmgebung() {
  const env = { ...process.env };
  for (const name of ['ELECTRON_RUN_AS_NODE', 'NODE_OPTIONS', 'NODE_TEST_CONTEXT', 'BYCS_TEST_KAMERA_DATEI', 'BYCS_TEST_KAMERA_ANZAHL', 'BYCS_TEST_KAMERA_GESPERRT', 'BYCS_TEST_OHNE_TRESOR', 'BYCS_TEST_WARTEZEIT_MS', 'BYCS_TEST_ANTWORTFRIST_MS', 'BYCS_TEST_KIND_WARTEN_MS', 'BYCS_TEST_PIN_SPERRE_MS', NETZ_SCHALTER]) delete env[name];
  return env;
}

export const neuerDatenOrdner = () => mkdtemp(path.join(tmpdir(), 'bycs-desktop-test-'));

/**
 * Startet das Programm im Prüfbetrieb (unsichtbar, ohne Internet).
 *
 * `echtesNetz: true` ist ausschließlich für die EINE echte Probe-Anmeldung von Hand gedacht
 * (live-anmeldung.mjs). Kein automatischer Test darf das setzen – ein Test in paket.test.mjs wacht darüber.
 * @param {{ umgebung?: Record<string,string>, datenOrdner?: string, kameraDatei?: string, echtesNetz?: boolean }} [opt]
 */
export async function starteProgramm({ umgebung = {}, datenOrdner, kameraDatei, echtesNetz = false } = {}) {
  if (Object.hasOwn(umgebung, NETZ_SCHALTER)) throw new Error('Das echte Internet lässt sich nicht über "umgebung" einschalten.');
  const eigenerOrdner = !datenOrdner;
  const ordner = datenOrdner ?? await neuerDatenOrdner();
  const app = await _electron.launch({
    executablePath: ELECTRON,
    args: [DESKTOP],
    cwd: DESKTOP,
    env: {
      ...saubereUmgebung(),
      BYCS_TESTMODUS: '1',
      BYCS_TEST_USERDATA: ordner,
      ELECTRON_ENABLE_LOGGING: '1', // auch Meldungen aus den Fenstern landen in der Ausgabe
      ...(kameraDatei ? { BYCS_TEST_KAMERA_DATEI: kameraDatei } : {}),
      ...umgebung,
      ...(echtesNetz === true ? { [NETZ_SCHALTER]: 'einmal-live' } : {}),
    },
    timeout: 30_000,
  });
  const prozess = app.process();
  let eigene = '';
  const merke = (stueck) => { ausgaben.push(String(stueck)); eigene += String(stueck); };
  prozess.stdout?.on('data', merke);
  prozess.stderr?.on('data', merke);

  const start = await app.firstWindow();
  await start.waitForFunction(() => document.body.dataset.ansicht && document.body.dataset.ansicht !== 'laden', null, { timeout: 15_000 });

  const lauf = {
    app,
    start,
    ordner,
    ausgabe: () => eigene,
    /** Im Hauptprogramm ausführen. `T` ist der Prüf-Zustand aus testmodus.js. */
    haupt: (funktion, argument) => app.evaluate(funktion, argument),
    stand: () => app.evaluate(() => globalThis.__bycsTest.teile.zustand()),
    anmeldung: () => app.evaluate(() => globalThis.__bycsTest.teile.zustand().anmeldung),
    einblick: () => app.evaluate(() => globalThis.__bycsTest.teile.anmeldung.einblick()),
    anfragen: () => app.evaluate(() => globalThis.__bycsTest.anfragen.map((a) => ({ ...a }))),
    abgeschickt: async () => (await lauf.anfragen()).filter((a) => a.methode === 'POST'),
    extern: () => app.evaluate(() => [...globalThis.__bycsTest.extern]),
    nachVorn: () => app.evaluate(() => [...globalThis.__bycsTest.nachVorn]),
    sitzungen: () => app.evaluate(() => globalThis.__bycsTest.sitzungen.map((s) => ({ ...s }))),
    setzeSzenario: (szenario) => app.evaluate((_electron, s) => {
      globalThis.__bycsTest.szenario = { start: 'UMLEITUNG', fehlerVorher: false, nachAbsenden: 'ERFOLG', ...s };
    }, szenario ?? {}),
    leereAufzeichnung: () => app.evaluate(() => { globalThis.__bycsTest.anfragen.length = 0; globalThis.__bycsTest.extern.length = 0; globalThis.__bycsTest.nachVorn.length = 0; }),
    /** Schul-Schlüssel über die Oberfläche einrichten (wie Einfügen und "Übernehmen"). */
    richteSchluesselEin: async (schluessel) => {
      const erg = await start.evaluate((k) => window.bycs.schluesselSetzen(k, 'text'), schluessel);
      await start.waitForFunction(() => document.body.dataset.ansicht === 'bereit', null, { timeout: 10_000 });
      return erg;
    },
    /** So, als hätte die Kamera diesen QR-Text gelesen. */
    scanne: (kartenText) => start.evaluate((t) => window.bycs.karteGelesen(t), kartenText),
    /** Wartet, bis die Anmeldung eine der Phasen erreicht hat. */
    wartePhase: (...phasen) => warteBis(async () => {
      const a = await lauf.anmeldung();
      return phasen.includes(a.phase) ? a : null;
    }, { was: `Phase ${phasen.join('/')}` }),
    /** Das ByCS-Fenster als Playwright-Seite (oder undefined). */
    bycsFenster: () => app.windows().find((w) => w.url().startsWith('https://')),
    bycsFensterAlle: () => app.windows().filter((w) => !w.url().startsWith('bycs-app://')),
    abmelden: async () => {
      await start.evaluate(() => window.bycs.abmelden());
      await warteBis(async () => !(await lauf.anmeldung()).offen, { was: 'Abmeldung' });
    },
    beende: async () => {
      laufende.delete(lauf);
      await Promise.race([app.close().catch(() => {}), pause(8000)]);
      if (prozess.exitCode === null && prozess.signalCode === null) {
        prozess.kill('SIGKILL');
        await pause(300);
      }
      if (eigenerOrdner) await rm(ordner, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
    },
  };
  laufende.add(lauf);
  return lauf;
}

/** Notbremse für "after": beendet alles, was noch läuft. */
export async function beendeAlle() {
  for (const lauf of [...laufende]) await lauf.beende();
}

// ---------- QR-Code als Bild ----------

/**
 * Zeichnet einen QR-Code in ein Graustufenbild.
 * @returns {{ breite: number, hoehe: number, grau: Uint8Array, module: number }}
 */
export function zeichneQr(text, { breite = 640, hoehe = 480, modul = 6, mitteX, mitteY, hell = 232, dunkel = 28, drehungGrad = 0, hintergrund = 205 } = {}) {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const n = qr.modules.size;
  const cx = mitteX ?? breite / 2;
  const cy = mitteY ?? hoehe / 2;
  const winkel = (drehungGrad * Math.PI) / 180;
  const cos = Math.cos(winkel);
  const sin = Math.sin(winkel);
  const rand = 4; // heller Rand um den Code ("Ruhezone"), in Modulen
  const grau = new Uint8Array(breite * hoehe).fill(hintergrund);
  for (let y = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      // Bildpunkt zurück in das Raster des QR-Codes drehen
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const u = (dx * cos + dy * sin) / modul + n / 2;
      const v = (-dx * sin + dy * cos) / modul + n / 2;
      if (u < -rand || v < -rand || u >= n + rand || v >= n + rand) continue;
      const spalte = Math.floor(u);
      const zeile = Math.floor(v);
      const istDunkel = spalte >= 0 && zeile >= 0 && spalte < n && zeile < n && qr.modules.get(zeile, spalte) === 1;
      grau[y * breite + x] = istDunkel ? dunkel : hell;
    }
  }
  return { breite, hoehe, grau, module: n };
}

/** Graustufenbild -> Bilddaten, wie sie die Kamera-Leinwand im Programm liefert (RGBA). */
export function alsRgba({ breite, hoehe, grau }) {
  const rgba = new Uint8ClampedArray(breite * hoehe * 4);
  for (let i = 0; i < grau.length; i++) {
    rgba[i * 4] = grau[i];
    rgba[i * 4 + 1] = grau[i];
    rgba[i * 4 + 2] = grau[i];
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}

/**
 * Schreibt das Bild als kurzes Video (Y4M). Chromium kann eine solche Datei im Prüfbetrieb als
 * Kamera verwenden – so sieht das Programm den QR-Code wie durch eine echte Webcam.
 */
export async function schreibeKameraDatei(pfad, bild, bilder = 6) {
  const { breite, hoehe, grau } = bild;
  if (breite % 2 || hoehe % 2) throw new Error('Breite und Höhe müssen gerade sein.');
  const farbe = Buffer.alloc((breite / 2) * (hoehe / 2), 128);
  const teile = [Buffer.from(`YUV4MPEG2 W${breite} H${hoehe} F10:1 Ip A1:1 C420jpeg\n`, 'latin1')];
  for (let i = 0; i < bilder; i++) teile.push(Buffer.from('FRAME\n', 'latin1'), Buffer.from(grau), farbe, farbe);
  await writeFile(pfad, Buffer.concat(teile));
  return pfad;
}
