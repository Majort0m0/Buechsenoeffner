// Kleine Dateien im Datenordner, die niemand unbemerkt verändern soll (Lehrkraft-PIN, Zähler der
// falschen Bildzeichen).
//
// Sie sind NICHT verschlüsselt – es steht nichts Geheimes darin (keine Namen, keine Kennungen, die
// PIN nur als langsamer, gesalzener Hash). Sie tragen aber ein Prüfsiegel (HMAC-SHA-256) mit einem
// Schlüssel, der aus dem Schul-Schlüssel abgeleitet ist. Wer den Schul-Schlüssel nicht hat, kann
// den Inhalt nicht so verändern, dass das Siegel noch passt – zum Beispiel keine eigene PIN
// eintragen oder Fehlversuche löschen. (Eine ältere Kopie der Datei zurückzulegen, erkennt das
// Siegel nicht.)
//
// Ohne Electron, damit es sich einzeln prüfen lässt.

import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Eigener Schlüssel für einen Zweck, abgeleitet aus dem Schul-Schlüssel (HKDF-SHA-256). Aus dem
 * abgeleiteten Schlüssel lässt sich der Schul-Schlüssel nicht zurückrechnen.
 * @param {string} schulSchluessel 43 Zeichen (base64url)
 * @param {string} zweck z. B. "pin/1"
 */
export function leiteSchluesselAb(schulSchluessel, zweck) {
  const roh = Buffer.from(String(schulSchluessel ?? '').trim(), 'base64url');
  if (roh.length !== 32) throw new Error('Schul-Schlüssel ungültig');
  return Buffer.from(hkdfSync('sha256', roh, Buffer.from('bycs-karten-login'), Buffer.from(String(zweck)), 32));
}

const siegel = (schluessel, format, inhalt) => createHmac('sha256', schluessel).update(`${format}\n${inhalt}`).digest();

/** Schreibt erst eine vorläufige Datei und benennt sie dann um – so entsteht nie eine halbe Datei. */
export async function schreibeSicher(datei, text) {
  const vorlaeufig = `${datei}.neu`;
  try {
    await mkdir(path.dirname(datei), { recursive: true });
    await writeFile(vorlaeufig, text, { mode: 0o600 });
    await rename(vorlaeufig, datei);
    return true;
  } catch {
    await rm(vorlaeufig, { force: true }).catch(() => {});
    return false;
  }
}

/**
 * Datei mit Prüfsiegel schreiben.
 * @param {string} datei
 * @param {{ format: string, daten: unknown, schluessel: Buffer }} a
 * @returns {Promise<boolean>} gespeichert?
 */
export async function schreibeVersiegelt(datei, { format, daten, schluessel }) {
  const inhalt = JSON.stringify(daten);
  const mac = siegel(schluessel, format, inhalt).toString('base64url');
  return schreibeSicher(datei, `${JSON.stringify({ format, inhalt, mac })}\n`);
}

/**
 * Datei mit Prüfsiegel lesen.
 *   OK        – gelesen, Siegel passt
 *   FEHLT     – es gibt keine solche Datei
 *   UNGUELTIG – Datei beschädigt, verändert oder mit einem anderen Schul-Schlüssel versiegelt
 * @returns {Promise<{status:'OK', daten:any} | {status:'FEHLT'|'UNGUELTIG'}>}
 */
export async function liesVersiegelt(datei, { format, schluessel, maxBytes = 256 * 1024 }) {
  let roh;
  try {
    roh = await readFile(datei);
  } catch (e) {
    return { status: e && e.code === 'ENOENT' ? 'FEHLT' : 'UNGUELTIG' };
  }
  if (roh.length > maxBytes) return { status: 'UNGUELTIG' };
  let huelle;
  try { huelle = JSON.parse(roh.toString('utf8')); } catch { huelle = null; }
  if (!huelle || huelle.format !== format || typeof huelle.inhalt !== 'string' || typeof huelle.mac !== 'string') return { status: 'UNGUELTIG' };
  const erwartet = siegel(schluessel, format, huelle.inhalt);
  const gelesen = Buffer.from(huelle.mac, 'base64url');
  if (gelesen.length !== erwartet.length || !timingSafeEqual(gelesen, erwartet)) return { status: 'UNGUELTIG' };
  try {
    return { status: 'OK', daten: JSON.parse(huelle.inhalt) };
  } catch {
    return { status: 'UNGUELTIG' };
  }
}

/** Datei entfernen (fehlt sie schon, ist das auch recht). */
export async function entferneDatei(datei) {
  try {
    await rm(datei, { force: true });
    await rm(`${datei}.neu`, { force: true });
    return true;
  } catch {
    return false;
  }
}
