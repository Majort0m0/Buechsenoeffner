// Macht aus der lesbaren Vorlage (bycs-login-kurzbefehl.js) das fertige Skript für den Kurzbefehl:
// QR-Leser (lib/qr-leser.js) und Schul-Schlüssel einsetzen, Kommentarzeilen entfernen, Umlaute für den
// sicheren Transport umschreiben.
//
// Der Schlüssel wird hier nur in den Skript-Text geschrieben – nie auf den Bildschirm, nie in eine
// Fehlermeldung.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { istSchluesselGueltig } from '../../shared/bycs-karte.js';

/**
 * Steht in der Vorlage an der Stelle, an die der Kurzbefehl die Variable „Base64-Codiert“ setzt –
 * also das Foto der Karte als Base64-Text.
 */
export const MARKE_KARTE = 'KARTE_HIER_EINSETZEN';
/** Steht in der Vorlage an der Stelle des Schul-Schlüssels. */
export const MARKE_SCHLUESSEL = 'SCHUL_SCHLUESSEL_HIER_EINSETZEN';
/** Steht in der Vorlage an der Stelle, an die der Bau den QR-Leser (lib/qr-leser.js) setzt. */
export const MARKE_QR_LESER = 'QR_LESER_HIER_EINSETZEN';
/** Dieses unsichtbare Zeichen steht in einer Kurzbefehl-Datei dort, wo eine Variable eingesetzt wird. */
export const PLATZHALTER = '\uFFFC';

export const VORLAGE_DATEI = fileURLToPath(new URL('../bycs-login-kurzbefehl.js', import.meta.url));
/** Der gebündelte QR-Leser jsQR (erzeugt mit „npm run qr-leser“, siehe lib/erzeuge-qr-leser.mjs). */
export const QR_LESER_DATEI = fileURLToPath(new URL('./qr-leser.js', import.meta.url));
/** Der Lizenztext von jsQR – gehört überall dazu, wo der QR-Leser mitgeliefert wird. */
export const QR_LESER_LIZENZ_DATEI = fileURLToPath(new URL('./qr-leser-LIZENZ.txt', import.meta.url));

/** Liest die Vorlage von der Platte. */
export function ladeVorlage() {
  return readFileSync(VORLAGE_DATEI, 'utf8');
}

const anzahl = (text, teil) => text.split(teil).length - 1;

/**
 * Prüft den gebündelten QR-Leser so streng, wie das Skript es braucht. Wirft sonst einen Fehler.
 * Er besteht aus genau zwei Zeilen: dem Lizenzhinweis als Kommentar und einem einzigen Ausdruck.
 */
export function pruefeQrLeser(text) {
  const fehler = (grund) => new Error(`Der QR-Leser (lib/qr-leser.js) passt nicht: ${grund}`);
  if (typeof text !== 'string') throw fehler('Er fehlt.');
  const zeilen = text.split('\n');
  if (zeilen.length !== 2) throw fehler('Er muss aus genau zwei Zeilen bestehen (Lizenzhinweis und Programm).');
  const [hinweis, ausdruck] = zeilen;
  if (!/^\/\*! QR-Leser: jsQR [0-9.]+ .*Apache License 2\.0.*qr-leser-LIZENZ\.txt.*\*\/$/.test(hinweis) || hinweis.indexOf('*/') !== hinweis.length - 2) throw fehler('Der Lizenzhinweis fehlt in der ersten Zeile.');
  if (/[^\x20-\x7e]/.test(text.replace('\n', ''))) throw fehler('Er enthält Zeichen außerhalb von ASCII oder Steuerzeichen.');
  // Im Skript darf es außer um die Stelle für das Foto kein schräges Anführungszeichen geben.
  if (text.includes('`')) throw fehler('Er enthält ein schräges Anführungszeichen (`).');
  // Der Bau entfernt Zeilen, die mit // beginnen – das Programm darf nicht so beginnen.
  if (!/^\(/.test(ausdruck) || !/\)$/.test(ausdruck)) throw fehler('Das Programm ist kein einzelner Ausdruck in Klammern.');
  for (const marke of [MARKE_KARTE, MARKE_SCHLUESSEL, MARKE_QR_LESER, PLATZHALTER, 'completion']) {
    if (text.includes(marke)) throw fehler(`Er enthält ${marke === PLATZHALTER ? 'das Platzhalter-Zeichen' : marke}.`);
  }
  return text;
}

/** Liest den gebündelten QR-Leser aus lib/qr-leser.js (ohne esbuild – das braucht nur „npm run qr-leser“). */
export function ladeQrLeser() {
  return pruefeQrLeser(readFileSync(QR_LESER_DATEI, 'utf8').replace(/\n$/, ''));
}

/**
 * Setzt den QR-Leser an seine Stelle in der Vorlage (die Zeile `var leseQrCode = QR_LESER_HIER_EINSETZEN;`).
 * Die übrige Vorlage bleibt unverändert – so lässt sie sich auch lesbar ausführen (für Tests).
 */
export function setzeQrLeserEin(vorlage, qrLeser = ladeQrLeser()) {
  pruefeQrLeser(qrLeser);
  if (anzahl(vorlage, MARKE_QR_LESER) !== 1) throw new Error(`Die Marke ${MARKE_QR_LESER} muss genau einmal in der Vorlage stehen.`);
  return vorlage.replace(MARKE_QR_LESER, () => qrLeser);
}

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
  if (anzahl(vorlage, MARKE_QR_LESER) !== 1) throw fehler(`Die Marke ${MARKE_QR_LESER} muss genau einmal vorkommen.`);
  if (!vorlage.includes(` = ${MARKE_QR_LESER};`)) throw fehler('Die Marke für den QR-Leser muss als Wert einer Zuweisung stehen (… = QR_LESER_HIER_EINSETZEN;).');
  if (vorlage.includes(PLATZHALTER)) throw fehler('Sie enthält das Zeichen, das Kurzbefehle für Variablen verwendet.');
  if (!vorlage.includes('completion(')) throw fehler('Der Aufruf completion(...) fehlt.');
}

/** Alles außerhalb von ASCII als \uXXXX schreiben – so überlebt der Text jeden Kopierweg unverändert. */
export function nurAscii(text) {
  return text.replace(/[^\x00-\x7f]/g, (zeichen) => `\\u${zeichen.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

/**
 * Die Vorlage für den Transport aufbereiten: reine Kommentarzeilen und Leerzeilen weglassen (das
 * Skript wird kürzer und enthält dann außerhalb der Meldungstexte keine Umlaute mehr), den QR-Leser
 * einsetzen und alles außerhalb von ASCII umschreiben. Die Marken für Karte und Schlüssel bleiben stehen.
 */
function aufbereitet(vorlage, qrLeser) {
  pruefeVorlage(vorlage);
  const zeilen = vorlage.split(/\r?\n/).filter((zeile) => !/^\s*\/\//.test(zeile) && zeile.trim() !== '');
  return nurAscii(setzeQrLeserEin(zeilen.join('\n'), qrLeser));
}

function pruefeErgebnis(skript) {
  if (anzahl(skript, MARKE_KARTE) !== 1) throw new Error('Interner Fehler: Die Marke für die Karte steht nicht genau einmal im Skript.');
  if (anzahl(skript, '`') !== 2) throw new Error('Interner Fehler: Im Skript stehen schräge Anführungszeichen außerhalb der Stelle für das Foto.');
  if (skript.includes(MARKE_QR_LESER)) throw new Error('Interner Fehler: Der QR-Leser wurde nicht eingesetzt.');
  if (/[^\x00-\x7f]/.test(skript)) throw new Error('Interner Fehler: Das Skript enthält noch Zeichen außerhalb von ASCII.');
  return skript;
}

/**
 * Das Skript OHNE Schul-Schlüssel – für den Anhang der Anleitung. Wer es von dort kopiert, setzt
 * den Schlüssel auf dem iPad von Hand an die Stelle der Marke.
 */
export function skriptOhneSchluessel({ vorlage = ladeVorlage(), qrLeser = ladeQrLeser() } = {}) {
  const kopf = [
    '// ByCS-Anmeldung mit QR-Karte - Skript fuer die Aktion "JavaScript auf Webseite ausfuehren".',
    '// Vor dem Benutzen muessen zwei Stellen ersetzt werden: der Schul-Schluessel und die Stelle fuer die Karte.',
    '// Wie das geht, steht in ANLEITUNG.md, Abschnitt 3.',
  ];
  const skript = pruefeErgebnis(`${kopf.join('\n')}\n${aufbereitet(vorlage, qrLeser)}`);
  if (anzahl(skript, MARKE_SCHLUESSEL) !== 1) throw new Error('Interner Fehler: Die Marke für den Schlüssel steht nicht genau einmal im Skript.');
  return skript;
}

/**
 * Fertiges Skript mit eingesetztem Schul-Schlüssel. Die Marke für die Karte bleibt stehen.
 * Das Ergebnis besteht nur aus ASCII-Zeichen und ENTHÄLT DEN SCHLÜSSEL.
 * @param {string} schluessel Schul-Schlüssel (43 Zeichen)
 * @param {{vorlage?: string, kennung?: string, qrLeser?: string}} [angaben] kennung = ungefährliche Kurz-Kennung des Schlüssels
 */
export function fertigesSkript(schluessel, { vorlage = ladeVorlage(), kennung = '', qrLeser = ladeQrLeser() } = {}) {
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
  const skript = pruefeErgebnis(`${kopf.join('\n')}\n${aufbereitet(vorlage, qrLeser)}`.replace(`'${MARKE_SCHLUESSEL}'`, () => `'${k}'`));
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
 * Setzt einen Text wortwörtlich an die Stelle der Karte – so, wie es die Kurzbefehle-App mit der
 * Variable „Base64-Codiert“ (dem Foto als Base64-Text) macht. Nur für Tests und zur Veranschaulichung.
 */
export function setzeKarteEin(skript, text) {
  const { vor, nach } = teileAnKartenMarke(skript);
  return vor + String(text) + nach;
}
