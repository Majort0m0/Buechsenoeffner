// Bewahrt den Schul-Schlüssel auf diesem Computer auf – verschlüsselt mit dem sicheren Speicher
// des Betriebssystems (Electron "safeStorage": Schlüsselbund auf dem Mac, DPAPI unter Windows).
//
// Bewusst ohne festen Bezug auf Electron: der sichere Speicher wird hereingereicht. So lässt sich
// das Verhalten auch ohne Electron prüfen (z. B. "sicherer Speicher nicht vorhanden").
//
// In der Datei steht NIE der Schlüssel im Klartext – nur das, was der sichere Speicher daraus macht,
// und die ungefährliche Kennung (4 Zeichen) zum Wiedererkennen.

import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { istSchluesselGueltig, schluesselKennung } from './gemeinsam.js';

export const DATEINAME = 'schul-schluessel.verschluesselt.json';
const FORMAT = 'bycs-karten-login/schluessel/1';
const MAX_DATEI_BYTES = 16 * 1024;

/**
 * @param {{ safeStorage: object, ordner: string, plattform?: string }} abh
 */
export function erstelleSchluesselSpeicher({ safeStorage, ordner, plattform = process.platform }) {
  const datei = path.join(ordner, DATEINAME);

  /** Kann dieser Computer gerade sicher verschlüsseln? */
  async function verfuegbar() {
    try {
      if (!safeStorage) return false;
      // Linux ohne Schlüsselbund: Electron würde nur zum Schein verschlüsseln – das zählt nicht.
      if (plattform === 'linux' && typeof safeStorage.getSelectedStorageBackend === 'function'
        && ['basic_text', 'unknown'].includes(safeStorage.getSelectedStorageBackend())) return false;
      if (typeof safeStorage.isAsyncEncryptionAvailable === 'function') {
        return (await safeStorage.isAsyncEncryptionAvailable()) === true;
      }
      return safeStorage.isEncryptionAvailable() === true;
    } catch {
      return false;
    }
  }

  async function verschluessele(klartext) {
    const ergebnis = typeof safeStorage.encryptStringAsync === 'function'
      ? await safeStorage.encryptStringAsync(klartext)
      : safeStorage.encryptString(klartext);
    return Buffer.from(ergebnis);
  }

  /**
   * @returns {Promise<{klartext: unknown, erneuern: boolean}>} `erneuern`: Der sichere Speicher hat
   *   seinen eigenen Schlüssel gewechselt und bittet darum, die Daten neu verschlüsselt abzulegen.
   */
  async function entschluessele(chiffrat) {
    if (typeof safeStorage.decryptStringAsync === 'function') {
      const ergebnis = await safeStorage.decryptStringAsync(chiffrat);
      if (typeof ergebnis === 'string') return { klartext: ergebnis, erneuern: false };
      return { klartext: ergebnis?.result, erneuern: ergebnis?.shouldReEncrypt === true };
    }
    return { klartext: safeStorage.decryptString(chiffrat), erneuern: false };
  }

  /**
   * Gespeicherten Schlüssel laden.
   *   OK                – Schlüssel gefunden und entschlüsselt
   *   KEINER            – es ist noch nichts gespeichert
   *   NICHT_VERFUEGBAR  – es gibt eine Datei, aber der sichere Speicher steht nicht bereit
   *   UNLESBAR          – Datei beschädigt oder von einem anderen Computer/Benutzer
   * @returns {Promise<{status:'OK', schluessel:string, kennung:string} | {status:'KEINER'|'NICHT_VERFUEGBAR'|'UNLESBAR', kennung?:string}>}
   */
  async function lade() {
    let roh;
    try {
      roh = await readFile(datei);
    } catch (e) {
      return { status: e && e.code === 'ENOENT' ? 'KEINER' : 'UNLESBAR' };
    }
    if (roh.length > MAX_DATEI_BYTES) return { status: 'UNLESBAR' };
    let huelle;
    try { huelle = JSON.parse(roh.toString('utf8')); } catch { huelle = null; }
    if (!huelle || huelle.format !== FORMAT || typeof huelle.daten !== 'string') return { status: 'UNLESBAR' };
    const kennung = typeof huelle.kennung === 'string' && /^[0-9A-F]{4}$/.test(huelle.kennung) ? huelle.kennung : undefined;
    if (!(await verfuegbar())) return { status: 'NICHT_VERFUEGBAR', kennung };
    let klartext;
    let erneuern;
    try {
      ({ klartext, erneuern } = await entschluessele(Buffer.from(huelle.daten, 'base64')));
      if (typeof klartext !== 'string' || !istSchluesselGueltig(klartext)) return { status: 'UNLESBAR', kennung };
    } catch {
      return { status: 'UNLESBAR', kennung };
    }
    // Auf Wunsch des sicheren Speichers gleich neu verschlüsselt ablegen. Klappt das nicht, bleibt
    // die bisherige Datei einfach bestehen.
    if (erneuern) await speichere(klartext);
    return { status: 'OK', schluessel: klartext, kennung: await schluesselKennung(klartext) };
  }

  /**
   * Schlüssel verschlüsselt ablegen. Gelingt das nicht, bleibt eine vorhandene Datei unverändert.
   * @returns {Promise<{gespeichert:true} | {gespeichert:false, grund:'UNGUELTIG'|'NICHT_VERFUEGBAR'|'SCHREIBFEHLER'}>}
   */
  async function speichere(schluessel) {
    if (!istSchluesselGueltig(schluessel)) return { gespeichert: false, grund: 'UNGUELTIG' };
    if (!(await verfuegbar())) return { gespeichert: false, grund: 'NICHT_VERFUEGBAR' };
    let chiffrat;
    try {
      chiffrat = await verschluessele(schluessel);
      // Sicherheitsnetz: Steht der Schlüssel lesbar im Ergebnis, wurde gar nicht verschlüsselt.
      if (chiffrat.length === 0 || chiffrat.includes(Buffer.from(schluessel, 'utf8'))) {
        return { gespeichert: false, grund: 'NICHT_VERFUEGBAR' };
      }
      // Gegenprobe, bevor etwas auf die Festplatte kommt.
      if ((await entschluessele(chiffrat)).klartext !== schluessel) return { gespeichert: false, grund: 'NICHT_VERFUEGBAR' };
    } catch {
      return { gespeichert: false, grund: 'NICHT_VERFUEGBAR' };
    }
    const vorlaeufig = `${datei}.neu`;
    try {
      await mkdir(ordner, { recursive: true });
      const inhalt = JSON.stringify({ format: FORMAT, kennung: await schluesselKennung(schluessel), daten: chiffrat.toString('base64') });
      await writeFile(vorlaeufig, inhalt, { mode: 0o600 });
      await rename(vorlaeufig, datei);
      return { gespeichert: true };
    } catch {
      await rm(vorlaeufig, { force: true }).catch(() => {});
      return { gespeichert: false, grund: 'SCHREIBFEHLER' };
    }
  }

  /** Gespeicherten Schlüssel von diesem Computer entfernen. */
  async function loesche() {
    try {
      await rm(datei, { force: true });
      return true;
    } catch {
      return false;
    }
  }

  return { datei, verfuegbar, lade, speichere, loesche };
}
