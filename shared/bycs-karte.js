// Gemeinsames Kartenformat "BYCS1" für QR-Anmeldekarten.
//
// Wird unverändert vom Kartengenerator, vom Desktop-Programm und (inhaltsgleich nachgebaut)
// vom iPad-Kurzbefehl verwendet. Läuft überall, wo es WebCrypto gibt: Browser, Electron, Node >= 20.
//
// QR-Text:   "BYCS1:" + base64url( schluesselId(2) || nonce(12) || chiffrat || tag(16) )
// Klartext:  UTF-8-JSON {"u":"<Kennung>","p":"<Passwort>"}
// Verfahren: AES-256-GCM, Zusatzdaten (AAD) = "BYCS1"
// Schlüssel: 32 zufällige Bytes, als base64url-Text (43 Zeichen) gespeichert = "Schul-Schlüssel"
// schluesselId: die ersten 2 Bytes von SHA-256(Schlüssel) – nur damit eine Karte, die mit einem
//            anderen Schul-Schlüssel erstellt wurde, eine verständliche Fehlermeldung ergibt.
//
// Was die Verschlüsselung leistet: Eine verlorene oder fotografierte Karte zeigt in einer normalen
// Kamera-App nur Zeichensalat. Was sie NICHT leistet: Wer Karte UND Schul-Schlüssel hat (also ein
// eingerichtetes Gerät), kann die Zugangsdaten lesen.

export const PREFIX = 'BYCS1:';
const AAD = new TextEncoder().encode('BYCS1');
const KEY_BYTES = 32;
const NONCE_BYTES = 12;
const ID_BYTES = 2;
const TAG_BYTES = 16;

export class KartenFehler extends Error {
  /** @param {'KEIN_BYCS_CODE'|'SCHLUESSEL_UNGUELTIG'|'ANDERER_SCHLUESSEL'|'BESCHAEDIGT'|'INHALT_UNGUELTIG'} code */
  constructor(code, message) {
    super(message);
    this.name = 'KartenFehler';
    this.code = code;
  }
}

const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('WebCrypto ist hier nicht verfügbar (Seite muss über https, localhost oder als App laufen).');
  return s;
};

export function toBase64Url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('kein base64url');
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function keyBytes(keyText) {
  let bytes;
  try { bytes = fromBase64Url(String(keyText ?? '').trim()); } catch { bytes = null; }
  if (!bytes || bytes.length !== KEY_BYTES) {
    throw new KartenFehler('SCHLUESSEL_UNGUELTIG', 'Der Schul-Schlüssel ist ungültig (erwartet werden 43 Zeichen).');
  }
  return bytes;
}

/** Neuen Schul-Schlüssel erzeugen (base64url, 43 Zeichen). */
export function neuerSchluessel() {
  return toBase64Url(globalThis.crypto.getRandomValues(new Uint8Array(KEY_BYTES)));
}

/** Prüft die Form eines Schul-Schlüssels, ohne ihn zu verwenden. */
export function istSchluesselGueltig(keyText) {
  try { keyBytes(keyText); return true; } catch { return false; }
}

async function schluesselIdBytes(raw) {
  return new Uint8Array(await subtle().digest('SHA-256', raw)).slice(0, ID_BYTES);
}

/** Kurze, ungefährliche Kennung eines Schlüssels (4 Hex-Zeichen) zum Vergleichen zwischen Geräten. */
export async function schluesselKennung(keyText) {
  const id = await schluesselIdBytes(keyBytes(keyText));
  return Array.from(id, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

const importAes = (raw, usage) => subtle().importKey('raw', raw, { name: 'AES-GCM' }, false, [usage]);

/** Sieht der gescannte Text wie eine BYCS1-Karte aus? */
export function istKartenText(text) {
  return typeof text === 'string' && text.trim().startsWith(PREFIX);
}

/**
 * Zugangsdaten zu einem QR-Text verschlüsseln.
 * @param {{u:string, p:string}} daten Kennung und Passwort
 * @param {string} keyText Schul-Schlüssel
 * @returns {Promise<string>} Text für den QR-Code
 */
export async function verschluesseln(daten, keyText) {
  const u = String(daten?.u ?? '').trim();
  const p = String(daten?.p ?? '');
  if (!u || !p) throw new KartenFehler('INHALT_UNGUELTIG', 'Kennung und Passwort dürfen nicht leer sein.');
  const raw = keyBytes(keyText);
  const id = await schluesselIdBytes(raw);
  const nonce = globalThis.crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const klartext = new TextEncoder().encode(JSON.stringify({ u, p }));
  const chiffrat = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: nonce, additionalData: AAD }, await importAes(raw, 'encrypt'), klartext));
  const out = new Uint8Array(ID_BYTES + NONCE_BYTES + chiffrat.length);
  out.set(id, 0);
  out.set(nonce, ID_BYTES);
  out.set(chiffrat, ID_BYTES + NONCE_BYTES);
  return PREFIX + toBase64Url(out);
}

/**
 * QR-Text wieder zu Zugangsdaten entschlüsseln.
 * @param {string} text gescannter QR-Text
 * @param {string} keyText Schul-Schlüssel
 * @returns {Promise<{u:string, p:string}>}
 */
export async function entschluesseln(text, keyText) {
  if (!istKartenText(text)) throw new KartenFehler('KEIN_BYCS_CODE', 'Das ist keine ByCS-Anmeldekarte.');
  const raw = keyBytes(keyText);
  let bytes;
  try { bytes = fromBase64Url(text.trim().slice(PREFIX.length)); } catch { bytes = null; }
  if (!bytes || bytes.length < ID_BYTES + NONCE_BYTES + TAG_BYTES + 1) {
    throw new KartenFehler('BESCHAEDIGT', 'Die Karte ist beschädigt oder unvollständig gescannt.');
  }
  const id = await schluesselIdBytes(raw);
  if (bytes[0] !== id[0] || bytes[1] !== id[1]) {
    throw new KartenFehler('ANDERER_SCHLUESSEL', 'Diese Karte wurde mit einem anderen Schul-Schlüssel erstellt.');
  }
  const nonce = bytes.slice(ID_BYTES, ID_BYTES + NONCE_BYTES);
  const chiffrat = bytes.slice(ID_BYTES + NONCE_BYTES);
  let klar;
  try {
    klar = await subtle().decrypt({ name: 'AES-GCM', iv: nonce, additionalData: AAD }, await importAes(raw, 'decrypt'), chiffrat);
  } catch {
    throw new KartenFehler('BESCHAEDIGT', 'Die Karte ist beschädigt oder wurde mit einem anderen Schul-Schlüssel erstellt.');
  }
  let daten;
  try { daten = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(klar)); } catch { daten = null; }
  if (!daten || typeof daten.u !== 'string' || typeof daten.p !== 'string' || !daten.u || !daten.p) {
    throw new KartenFehler('INHALT_UNGUELTIG', 'Die Karte enthält keine gültigen Zugangsdaten.');
  }
  return { u: daten.u, p: daten.p };
}
