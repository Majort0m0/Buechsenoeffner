// Verschlüsselte Klassenliste "BYCSLISTE1" für die Bildzeichen-Anmeldung an Computern ohne Kamera.
//
// Der Kartengenerator erstellt sie, das Programm am Computer liest sie ein. Sie enthält für jedes Kind
// Name, Klasse, die Nummer seines geheimen Bildzeichens und seine Karte (BYCS1-Text mit Kennung und
// Passwort, siehe bycs-karte.js) – alles zusammen noch einmal mit dem Schul-Schlüssel verschlüsselt.
// Die Zuordnung „Kind ↔ Bildzeichen“ ist damit ohne Schul-Schlüssel nicht lesbar.
//
// Datei-Text: "BYCSLISTE1:" + base64url( schluesselId(2) || nonce(12) || chiffrat || tag(16) )
// Verfahren:  AES-256-GCM mit dem Schul-Schlüssel, Zusatzdaten (AAD) = "BYCSLISTE1"
//             (andere AAD als bei Karten: eine Liste lässt sich nie als Karte ausgeben und umgekehrt)
// Klartext:   UTF-8-JSON { v: 1, erstellt: "<ISO-Zeit>", eintraege: [ { kennung, name, klasse, bild, karte } ] }
//
// Wichtig zur Einordnung: Ein Computer, der die Liste und den Schul-Schlüssel hat, kann jede Karte
// darin entschlüsseln. Das Bildzeichen schützt nur am Bildschirm (zusammen mit der Sperre nach
// Fehlversuchen im Programm), nicht gegen jemanden, der die Daten des Computers ausliest.

import {
  toBase64Url, fromBase64Url, istSchluesselGueltig, istKartenText, verschluesseln, entschluesseln,
} from './bycs-karte.js';
import { bildzeichen } from './bildzeichen.js';

export const PREFIX_LISTE = 'BYCSLISTE1:';
const AAD = new TextEncoder().encode('BYCSLISTE1');
const ID_BYTES = 2;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const MAX_EINTRAEGE = 2000;

export class ListenFehler extends Error {
  /** @param {'KEINE_LISTE'|'SCHLUESSEL_UNGUELTIG'|'ANDERER_SCHLUESSEL'|'BESCHAEDIGT'|'INHALT_UNGUELTIG'|'DOPPELT'} code */
  constructor(code, message) {
    super(message);
    this.name = 'ListenFehler';
    this.code = code;
  }
}

const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('WebCrypto ist hier nicht verfügbar.');
  return s;
};

function schluesselBytes(schluessel) {
  if (!istSchluesselGueltig(schluessel)) {
    throw new ListenFehler('SCHLUESSEL_UNGUELTIG', 'Der Schul-Schlüssel ist ungültig (erwartet werden 43 Zeichen).');
  }
  return fromBase64Url(String(schluessel).trim());
}

const schluesselId = async (roh) => new Uint8Array(await subtle().digest('SHA-256', roh)).slice(0, ID_BYTES);
const aes = (roh, zweck) => subtle().importKey('raw', roh, { name: 'AES-GCM' }, false, [zweck]);

/** Vergleichsform einer Kennung (Groß-/Kleinschreibung und Leerraum am Rand spielen keine Rolle). */
export const kennungsform = (kennung) => String(kennung ?? '').trim().toLowerCase();

/** Sieht ein Text wie eine PC-Liste aus? */
export function istListenText(text) {
  return typeof text === 'string' && text.trim().startsWith(PREFIX_LISTE);
}

function pruefeEintrag(e, i) {
  const wo = `Eintrag ${i + 1}`;
  if (!e || typeof e !== 'object') throw new ListenFehler('INHALT_UNGUELTIG', `${wo} ist ungültig.`);
  if (typeof e.kennung !== 'string' || !e.kennung.trim()) throw new ListenFehler('INHALT_UNGUELTIG', `${wo}: Die Kennung fehlt.`);
  if (typeof e.name !== 'string' || !e.name.trim()) throw new ListenFehler('INHALT_UNGUELTIG', `${wo}: Der Name fehlt.`);
  if (typeof e.klasse !== 'string') throw new ListenFehler('INHALT_UNGUELTIG', `${wo}: Die Klasse ist ungültig.`);
  if (!Number.isInteger(e.bild) || !bildzeichen(e.bild)) throw new ListenFehler('INHALT_UNGUELTIG', `${wo}: Das Bildzeichen ist ungültig.`);
  if (!istKartenText(e.karte)) throw new ListenFehler('INHALT_UNGUELTIG', `${wo}: Die Karte fehlt.`);
}

/**
 * PC-Liste erstellen.
 * @param {{kennung:string, passwort:string, name:string, klasse?:string, bild:number}[]} kinder
 * @param {string} schluessel Schul-Schlüssel
 * @param {{ erstellt?: string }} [optionen]
 * @returns {Promise<string>} Text für die Datei
 */
export async function erstelleListe(kinder, schluessel, { erstellt = new Date().toISOString() } = {}) {
  const roh = schluesselBytes(schluessel);
  if (!Array.isArray(kinder) || kinder.length === 0) throw new ListenFehler('INHALT_UNGUELTIG', 'Die Liste ist leer.');
  if (kinder.length > MAX_EINTRAEGE) throw new ListenFehler('INHALT_UNGUELTIG', `Höchstens ${MAX_EINTRAEGE} Kinder pro Liste.`);
  const gesehen = new Set();
  const eintraege = [];
  for (const [i, k] of kinder.entries()) {
    const kennung = String(k?.kennung ?? '').trim();
    if (!kennung) throw new ListenFehler('INHALT_UNGUELTIG', `Eintrag ${i + 1}: Die Kennung fehlt.`);
    if (!String(k?.passwort ?? '')) throw new ListenFehler('INHALT_UNGUELTIG', `Eintrag ${i + 1}: Das Passwort fehlt.`);
    if (gesehen.has(kennungsform(kennung))) throw new ListenFehler('DOPPELT', `Eintrag ${i + 1}: Diese Kennung kommt doppelt vor.`);
    gesehen.add(kennungsform(kennung));
    const e = {
      kennung,
      name: String(k?.name ?? '').trim(),
      klasse: String(k?.klasse ?? '').trim(),
      bild: typeof k?.bild === 'number' ? k.bild : Number(k?.bild),
      karte: await verschluesseln({ u: kennung, p: String(k.passwort) }, schluessel),
    };
    pruefeEintrag(e, i);
    eintraege.push(e);
  }
  const klartext = new TextEncoder().encode(JSON.stringify({ v: 1, erstellt: String(erstellt), eintraege }));
  const nonce = globalThis.crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const chiffrat = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: nonce, additionalData: AAD }, await aes(roh, 'encrypt'), klartext));
  const aus = new Uint8Array(ID_BYTES + NONCE_BYTES + chiffrat.length);
  aus.set(await schluesselId(roh), 0);
  aus.set(nonce, ID_BYTES);
  aus.set(chiffrat, ID_BYTES + NONCE_BYTES);
  return PREFIX_LISTE + toBase64Url(aus);
}

/**
 * PC-Liste öffnen. Die Karten darin bleiben verschlüsselt (siehe zugangAusEintrag).
 * @returns {Promise<{ v: 1, erstellt: string, eintraege: {kennung:string, name:string, klasse:string, bild:number, karte:string}[] }>}
 */
export async function oeffneListe(text, schluessel) {
  if (!istListenText(text)) throw new ListenFehler('KEINE_LISTE', 'Das ist keine PC-Liste aus dem Kartengenerator.');
  const roh = schluesselBytes(schluessel);
  let bytes;
  try { bytes = fromBase64Url(text.trim().slice(PREFIX_LISTE.length)); } catch { bytes = null; }
  if (!bytes || bytes.length < ID_BYTES + NONCE_BYTES + TAG_BYTES + 1) {
    throw new ListenFehler('BESCHAEDIGT', 'Die Liste ist beschädigt oder unvollständig.');
  }
  const id = await schluesselId(roh);
  if (bytes[0] !== id[0] || bytes[1] !== id[1]) {
    throw new ListenFehler('ANDERER_SCHLUESSEL', 'Diese Liste wurde mit einem anderen Schul-Schlüssel erstellt.');
  }
  let klar;
  try {
    klar = await subtle().decrypt({ name: 'AES-GCM', iv: bytes.slice(ID_BYTES, ID_BYTES + NONCE_BYTES), additionalData: AAD }, await aes(roh, 'decrypt'), bytes.slice(ID_BYTES + NONCE_BYTES));
  } catch {
    throw new ListenFehler('BESCHAEDIGT', 'Die Liste ist beschädigt oder wurde mit einem anderen Schul-Schlüssel erstellt.');
  }
  let daten;
  try { daten = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(klar)); } catch { daten = null; }
  if (!daten || daten.v !== 1 || !Array.isArray(daten.eintraege) || daten.eintraege.length === 0 || daten.eintraege.length > MAX_EINTRAEGE) {
    throw new ListenFehler('INHALT_UNGUELTIG', 'Die Liste hat einen unbekannten Inhalt.');
  }
  const gesehen = new Set();
  const eintraege = daten.eintraege.map((e, i) => {
    pruefeEintrag(e, i);
    const form = kennungsform(e.kennung);
    if (gesehen.has(form)) throw new ListenFehler('DOPPELT', `Eintrag ${i + 1}: Diese Kennung kommt doppelt vor.`);
    gesehen.add(form);
    return Object.freeze({ kennung: e.kennung.trim(), name: e.name.trim(), klasse: e.klasse.trim(), bild: e.bild, karte: e.karte });
  });
  return { v: 1, erstellt: String(daten.erstellt ?? ''), eintraege };
}

/**
 * Zugangsdaten eines Eintrags – erst aufrufen, wenn das richtige Bildzeichen gewählt wurde.
 * Prüft zusätzlich, dass die Karte wirklich zur Kennung des Eintrags gehört.
 * @returns {Promise<{u:string, p:string}>}
 */
export async function zugangAusEintrag(eintrag, schluessel) {
  const zugang = await entschluesseln(eintrag?.karte, schluessel);
  if (kennungsform(zugang.u) !== kennungsform(eintrag?.kennung)) {
    throw new ListenFehler('INHALT_UNGUELTIG', 'Karte und Eintrag passen nicht zusammen.');
  }
  return zugang;
}

/**
 * Zwei geöffnete Listen zusammenführen (zum Beispiel mehrere Klassen auf einem Computer).
 * Einträge der neuen Liste ersetzen solche mit derselben Kennung; sortiert nach Klasse, dann Name.
 */
export function fuehreListenZusammen(alteEintraege, neueEintraege) {
  const nachKennung = new Map();
  for (const e of [...(alteEintraege ?? []), ...(neueEintraege ?? [])]) nachKennung.set(kennungsform(e.kennung), e);
  const vergleich = new Intl.Collator('de', { sensitivity: 'base', numeric: true });
  return [...nachKennung.values()].sort((a, b) => vergleich.compare(a.klasse, b.klasse) || vergleich.compare(a.name, b.name));
}
