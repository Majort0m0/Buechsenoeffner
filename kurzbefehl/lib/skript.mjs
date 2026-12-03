// Macht aus der lesbaren Vorlage (bycs-login-kurzbefehl.js) das fertige Skript für den Kurzbefehl:
// Schul-Schlüssel einsetzen, Kommentarzeilen entfernen, Umlaute für den sicheren Transport umschreiben.
//
// Der Schlüssel wird hier nur in den Skript-Text geschrieben – nie auf den Bildschirm, nie in eine
// Fehlermeldung.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { istSchluesselGueltig } from '../../shared/bycs-karte.js';

/** Steht in der Vorlage an der Stelle, an die der Kurzbefehl die Variable „Base64-Codiert“ setzt. */
export const MARKE_KARTE = 'KARTE_HIER_EINSETZEN';
/** Steht in der Vorlage an der Stelle des Schul-Schlüssels. */
export const MARKE_SCHLUESSEL = 'SCHUL_SCHLUESSEL_HIER_EINSETZEN';
/** Dieses unsichtbare Zeichen steht in einer Kurzbefehl-Datei dort, wo eine Variable eingesetzt wird. */
export const PLATZHALTER = '\uFFFC';

export const VORLAGE_DATEI = fileURLToPath(new URL('../bycs-login-kurzbefehl.js', import.meta.url));

/** Liest die Vorlage von der Platte. */
export function ladeVorlage() {
  return readFileSync(VORLAGE_DATEI, 'utf8');
}

const anzahl = (text, teil) => text.split(teil).length - 1;

/** Prüft, dass die Vorlage so aussieht, wie der Bau es voraussetzt. Wirft sonst einen Fehler. */
export function pruefeVorlage(vorlage) {
  const fehler = (text) => new Error(`Die Vorlage bycs-login-kurzbefehl.js passt nicht: ${text}`);
  if (typeof vorlage !== 'string' || vorlage.length === 0) throw fehler('Sie ist leer.');
  if (anzahl(vorlage, MARKE_KARTE) !== 1) throw fehler(`Die Marke ${MARKE_KARTE} muss genau einmal vorkommen.`);
  if (anzahl(vorlage, MARKE_SCHLUESSEL) !== 1) throw fehler(`Die Marke ${MARKE_SCHLUESSEL} muss genau einmal vorkommen.`);
  // Die Karte muss zwischen schrägen Anführungszeichen stehen – nur dort ist Base64-Text (auch mit
  // Zeilenumbrüchen) garantiert harmlos. Es darf keine weiteren schrägen Anführungszeichen geben.
  if (!vorlage.includes(`\`${MARKE_KARTE}\``)) throw fehler('Die Marke für die Karte muss direkt zwischen zwei schrägen Anführungszeichen (`) stehen.');
  if (anzahl(vorlage, '`') !== 2) throw fehler('Außer um die Marke für die Karte darf kein schräges Anführungszeichen (`) vorkommen.');
  if (!vorlage.includes(`'${MARKE_SCHLUESSEL}'`)) throw fehler('Die Marke für den Schlüssel muss direkt zwischen zwei einfachen Anführungszeichen stehen.');
  if (vorlage.includes(PLATZHALTER)) throw fehler('Sie enthält das Zeichen, das Kurzbefehle für Variablen verwendet.');
  if (!vorlage.includes('completion(')) throw fehler('Der Aufruf completion(...) fehlt.');
}

/** Alles außerhalb von ASCII als \uXXXX schreiben – so überlebt der Text jeden Kopierweg unverändert. */
export function nurAscii(text) {
  return text.replace(/[^\x00-\x7f]/g, (zeichen) => `\\u${zeichen.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

/**
 * Die Vorlage für den Transport aufbereiten: reine Kommentarzeilen und Leerzeilen weglassen (das
 * Skript wird kürzer und enthält dann außerhalb der Meldungstexte keine Umlaute mehr) und alles
 * außerhalb von ASCII umschreiben. Beide Marken bleiben stehen.
 */
function aufbereitet(vorlage) {
  pruefeVorlage(vorlage);
  const zeilen = vorlage.split(/\r?\n/).filter((zeile) => !/^\s*\/\//.test(zeile) && zeile.trim() !== '');
  return nurAscii(zeilen.join('\n'));
}

function pruefeErgebnis(skript) {
  if (anzahl(skript, MARKE_KARTE) !== 1) throw new Error('Interner Fehler: Die Marke für die Karte steht nicht genau einmal im Skript.');
  if (/[^\x00-\x7f]/.test(skript)) throw new Error('Interner Fehler: Das Skript enthält noch Zeichen außerhalb von ASCII.');
  return skript;
}

/**
 * Das Skript OHNE Schul-Schlüssel – für den Anhang der Anleitung. Wer es von dort kopiert, setzt
 * den Schlüssel auf dem iPad von Hand an die Stelle der Marke.
 */
export function skriptOhneSchluessel({ vorlage = ladeVorlage() } = {}) {
  const kopf = [
    '// ByCS-Anmeldung mit QR-Karte - Skript fuer die Aktion "JavaScript auf Webseite ausfuehren".',
    '// Vor dem Benutzen muessen zwei Stellen ersetzt werden: der Schul-Schluessel und die Stelle fuer die Karte.',
    '// Wie das geht, steht in ANLEITUNG.md, Abschnitt 3.',
  ];
  const skript = pruefeErgebnis(`${kopf.join('\n')}\n${aufbereitet(vorlage)}`);
  if (anzahl(skript, MARKE_SCHLUESSEL) !== 1) throw new Error('Interner Fehler: Die Marke für den Schlüssel steht nicht genau einmal im Skript.');
  return skript;
}

/**
 * Fertiges Skript mit eingesetztem Schul-Schlüssel. Die Marke für die Karte bleibt stehen.
 * Das Ergebnis besteht nur aus ASCII-Zeichen und ENTHÄLT DEN SCHLÜSSEL.
 * @param {string} schluessel Schul-Schlüssel (43 Zeichen)
 * @param {{vorlage?: string, kennung?: string}} [angaben] kennung = ungefährliche Kurz-Kennung des Schlüssels
 */
export function fertigesSkript(schluessel, { vorlage = ladeVorlage(), kennung = '' } = {}) {
  const k = String(schluessel ?? '').trim();
  // Doppelt geprüft: nur die 64 erlaubten Zeichen (keines davon kann im Skript etwas anrichten) und richtige Länge.
  if (!/^[A-Za-z0-9_-]{43}$/.test(k) || !istSchluesselGueltig(k)) {
    throw new Error('Der Schul-Schlüssel ist ungültig (erwartet werden 43 Zeichen aus dem Kartengenerator).');
  }
  if (kennung && !/^[0-9A-F]{4}$/.test(kennung)) throw new Error('Die Schlüssel-Kennung hat eine unerwartete Form.');
  const kopf = [
    '// ByCS-Anmeldung mit QR-Karte - Skript fuer die Aktion "JavaScript auf Webseite ausfuehren".',
    '// ACHTUNG: Enthaelt den Schul-Schluessel. Bitte nicht weitergeben und nichts veraendern.',
    ...(kennung ? [`// Schluessel-Kennung: ${kennung}`] : []),
  ];
  const skript = pruefeErgebnis(`${kopf.join('\n')}\n${aufbereitet(vorlage)}`.replace(`'${MARKE_SCHLUESSEL}'`, () => `'${k}'`));
  if (skript.includes(MARKE_SCHLUESSEL) || anzahl(skript, k) !== 1) throw new Error('Interner Fehler beim Einsetzen des Schlüssels.');
  return skript;
}

/**
 * Teilt das fertige Skript an der Marke für die Karte.
 * @returns {{vor: string, nach: string}} Text vor und nach der Stelle, an die die Variable kommt
 */
export function teileAnKartenMarke(skript) {
  const stelle = skript.indexOf(MARKE_KARTE);
  if (stelle < 0 || skript.indexOf(MARKE_KARTE, stelle + 1) >= 0) throw new Error('Die Marke für die Karte muss genau einmal im Skript stehen.');
  const vor = skript.slice(0, stelle);
  const nach = skript.slice(stelle + MARKE_KARTE.length);
  if (!vor.endsWith('`') || !nach.startsWith('`')) throw new Error('Die Marke für die Karte muss zwischen schrägen Anführungszeichen stehen.');
  return { vor, nach };
}

/**
 * Setzt einen Text wortwörtlich an die Stelle der Karte – so, wie es die Kurzbefehle-App mit einer
 * Variable macht. Nur für Tests und zur Veranschaulichung.
 */
export function setzeKarteEin(skript, text) {
  const { vor, nach } = teileAnKartenMarke(skript);
  return vor + String(text) + nach;
}
