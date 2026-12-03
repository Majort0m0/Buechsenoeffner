// Feste Regeln des Programms – ohne jede Abhängigkeit zu Electron, damit sie sich einzeln testen lassen.
//
//   1. Wohin darf das ByCS-Fenster navigieren?        -> navigationsEntscheidung()
//   2. Auf welcher Seite darf ausgefüllt werden?      -> istAnmeldeSeite()
//   3. Wer darf die Kamera benutzen?                  -> startfensterDarf() / webinhaltDarf()

import { LOGIN_HOST } from './gemeinsam.js';

/** Adresse der eigenen Oberfläche (wird vom Programm selbst ausgeliefert, nicht aus dem Internet). */
export const START_HOST = 'start';
export const START_SCHEMA = 'bycs-app';
export const START_URL = `${START_SCHEMA}://${START_HOST}/index.html`;
export const START_URSPRUNG = `${START_SCHEMA}://${START_HOST}`;

/** Ziele, die nach dem Scannen geöffnet werden können. */
export const ZIELE = Object.freeze({
  lernplattform: Object.freeze({ url: 'https://lernplattform.bycs.de/', name: 'ByCS-Lernplattform' }),
  portal: Object.freeze({ url: 'https://portal.bycs.de/', name: 'ByCS-Portal' }),
});
export const STANDARD_ZIEL = 'lernplattform';

const BYCS_ENDUNG = '.bycs.de';

function zerlege(urlText) {
  if (typeof urlText !== 'string' || urlText.length > 8192) return null;
  try { return new URL(urlText); } catch { return null; }
}

/**
 * Gehört die Adresse zu ByCS? Verlangt wird: https, Standard-Port, keine eingebetteten Zugangsdaten
 * und ein Rechnername, der auf ".bycs.de" endet (z. B. lernplattform.bycs.de, auth.bycs.de).
 * "bycs.de.example.org" oder "xbycs.de" gehören NICHT dazu.
 */
export function istByCSAdresse(urlText) {
  const url = zerlege(urlText);
  if (!url) return false;
  if (url.protocol !== 'https:') return false;
  if (url.username || url.password) return false;
  if (url.port !== '') return false;
  return url.hostname.endsWith(BYCS_ENDUNG) && url.hostname.length > BYCS_ENDUNG.length;
}

/**
 * Inhalt, den eine ByCS-Seite selbst im Browser erzeugt hat (die Adresse beginnt mit "blob:"),
 * zum Beispiel eine frisch erstellte PDF-Vorschau. Solcher Inhalt kommt nicht aus dem Netz, sondern
 * von der ByCS-Seite selbst – er darf im Fenster bleiben. Ausgefüllt wird dort nie.
 */
export function istByCSEigenerInhalt(urlText) {
  const url = zerlege(urlText);
  if (!url || url.protocol !== 'blob:') return false;
  return url.origin !== 'null' && istByCSAdresse(`${url.origin}/`);
}

/** Ist das eine Seite des ByCS-Anmeldedienstes (nur dort wird ausgefüllt)? */
export function istAnmeldeSeite(urlText) {
  const url = zerlege(urlText);
  if (!url) return false;
  return url.protocol === 'https:' && url.port === '' && !url.username && !url.password && url.hostname === LOGIN_HOST;
}

/**
 * Was passiert mit einer Navigation im ByCS-Fenster?
 *   'ERLAUBT'   – bleibt im Fenster (https + *.bycs.de, oder von einer solchen Seite selbst erzeugter Inhalt)
 *   'EXTERN'    – wird stattdessen im normalen Browser des Computers geöffnet (andere Internetseiten)
 *   'BLOCKIERT' – wird verworfen (alles andere: file:, javascript:, data:, eigene Schemata …)
 * @returns {'ERLAUBT'|'EXTERN'|'BLOCKIERT'}
 */
export function navigationsEntscheidung(urlText) {
  if (istByCSAdresse(urlText) || istByCSEigenerInhalt(urlText)) return 'ERLAUBT';
  return darfExternGeoeffnetWerden(urlText) ? 'EXTERN' : 'BLOCKIERT';
}

/** Nur gewöhnliche Internetadressen werden an den Browser des Computers weitergereicht. */
export function darfExternGeoeffnetWerden(urlText) {
  const url = zerlege(urlText);
  if (!url) return false;
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  return url.hostname !== '' && !url.username && !url.password;
}

/**
 * Darf das Startfenster diese Berechtigung bekommen? Einzige Ausnahme von "nein": das Kamerabild
 * (ohne Mikrofon) für die eigene Oberfläche im Hauptrahmen.
 * @param {{permission:string, mediaTypes?:string[], mediaType?:string, url?:string, istHauptrahmen?:boolean}} a
 */
export function startfensterDarf(a) {
  if (!a || a.permission !== 'media') return false;
  if (a.istHauptrahmen === false) return false;
  if (typeof a.url !== 'string' || !(a.url === START_URL || a.url.startsWith(`${START_URSPRUNG}/`))) return false;
  // Anfrage (getUserMedia): Liste der gewünschten Arten – es muss genau "video" sein.
  if (Array.isArray(a.mediaTypes)) return a.mediaTypes.length === 1 && a.mediaTypes[0] === 'video';
  // Prüfung ohne Anfrage (z. B. für die Liste der Kameras): nur für das Bild.
  return a.mediaType === 'video';
}

/** Harmlose Dinge, die ByCS-Seiten dürfen. Kamera, Mikrofon, Standort usw. gehören nicht dazu. */
const WEBINHALT_ERLAUBT = new Set(['fullscreen', 'clipboard-sanitized-write']);

/** Darf eine Internetseite im ByCS-Fenster diese Berechtigung bekommen? */
export function webinhaltDarf(permission) {
  return WEBINHALT_ERLAUBT.has(permission);
}
