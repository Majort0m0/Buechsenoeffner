// Klassenlisten (CSV) lesen: Zeichensatz erkennen, Trennzeichen erkennen, Spalten zuordnen, Zeilen prüfen.
//
// Reine Funktionen ohne Seitenbezug – laufen im Browser und (für die Tests) in Node.
// Nichts in dieser Datei schreibt Inhalte in Protokolle oder Fehlermeldungen.

import { pruefeZugangsdaten } from './pruefung.js';
import { bildzeichen, findeBildzeichen, verteileBildzeichen, ANZAHL_BILDZEICHEN } from './bildzeichen.js';

export const TRENNZEICHEN = [';', ',', '\t'];
export const TRENNZEICHEN_NAME = { ';': 'Semikolon', ',': 'Komma', '\t': 'Tabulator' };

/** Bedeutungen, die eine Spalte haben kann. */
export const ROLLEN = ['name', 'vorname', 'nachname', 'klasse', 'kennung', 'passwort', 'bild'];
export const ROLLEN_NAME = {
  name: 'Name (Vor- und Nachname)',
  vorname: 'Vorname',
  nachname: 'Nachname',
  klasse: 'Klasse',
  kennung: 'ByCS-Kennung',
  passwort: 'Passwort',
  bild: 'Bildzeichen',
};

export const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_ZEILEN = 5000;

/** Fehler mit einer Meldung, die man der Lehrkraft direkt zeigen kann (enthält nie Inhalte der Datei). */
export class ListenFehler extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ListenFehler';
    this.code = code;
  }
}

// ---------------------------------------------------------------------------------------------
// 1. Bytes -> Text
// ---------------------------------------------------------------------------------------------

function beginntMit(b, ...werte) {
  return b.length >= werte.length && werte.every((w, i) => b[i] === w);
}

/** Zeichensätze, die nur geraten werden können (die Datei sagt nicht, welcher es ist). */
export const GERATENE_ZEICHENSAETZE = Object.freeze(['Windows-1252', 'Mac Roman']);

const DEUTSCHE_BUCHSTABEN = 'äöüÄÖÜß';
const AKZENT_BUCHSTABE = /[À-ÖØ-öø-ÿ]/; // Buchstaben mit Akzent aus Westeuropa (é, ç, ñ, å …)
/** Satzzeichen, die beide Zeichensätze kennen (an verschiedenen Stellen) – sie sagen nichts darüber, welcher es ist. */
const NEUTRAL = '€„“”‚‘’–—…•«»';
const BUCHSTABE = /\p{L}/u;
const KLEINBUCHSTABE = /\p{Ll}/u;

/**
 * Wie gut passt ein Text zu einer deutschen Klassenliste? Bewertet werden nur Zeichen außerhalb von ASCII:
 * Umlaute und ß zählen viel, andere Buchstaben mit Akzent etwas, alles andere (§ † Ÿ š ‰ ˆ ¸ ÷ ﬂ) zählt dagegen.
 * Untypisch sind auch ein Großbuchstabe mitten in einem Wort ("RenÈ") und ein Buchstabe mit Akzent, der ganz
 * allein zwischen Ziffern oder Satzzeichen steht ("5Ä").
 * (Beide Lesarten bestehen nur aus Zeichen der Grundebene von Unicode – deshalb genügt hier der Zugriff per Index.)
 */
function deutschPunkte(text) {
  let punkte = 0;
  for (let i = 0; i < text.length; i++) {
    const zeichen = text[i];
    if (zeichen < '\u0080' || NEUTRAL.includes(zeichen)) continue;
    const vorher = i > 0 ? text[i - 1] : '';
    const nachher = i + 1 < text.length ? text[i + 1] : '';
    const mittenImWort = zeichen !== zeichen.toLowerCase() && KLEINBUCHSTABE.test(vorher);
    const imWort = BUCHSTABE.test(vorher) || BUCHSTABE.test(nachher);
    if (imWort && !mittenImWort && DEUTSCHE_BUCHSTABEN.includes(zeichen)) punkte += 2;
    else if (imWort && !mittenImWort && AKZENT_BUCHSTABE.test(zeichen)) punkte += 1;
    else punkte -= 2;
  }
  return punkte;
}

/**
 * Kein gültiges UTF-8: Die Datei stammt aus einer älteren Tabellenkalkulation. Excel unter Windows schreibt dann
 * Windows-1252, Excel am Mac die alte Mac-Kodierung (Mac Roman). Beide Lesarten werden gebildet; genommen wird die,
 * die eher nach deutschen Namen aussieht (bei Gleichstand Windows-1252).
 */
function dekodiereAlt(b) {
  const windows = new TextDecoder('windows-1252').decode(b);
  let mac = null;
  try { mac = new TextDecoder('macintosh').decode(b); } catch { mac = null; } // sehr alte Browser kennen ihn nicht
  if (mac !== null && deutschPunkte(mac) > deutschPunkte(windows)) return { text: mac, kodierung: 'Mac Roman' };
  return { text: windows, kodierung: 'Windows-1252' };
}

/**
 * Datei-Bytes in Text umwandeln.
 * Reihenfolge: Kennzeichen am Dateianfang (BOM) -> gültiges UTF-8 -> sonst Windows-1252 oder Mac Roman
 * (ältere Excel-Exporte; welcher von beiden, wird geraten – siehe dekodiereAlt).
 * @param {Uint8Array|ArrayBuffer} eingabe
 * @returns {{text:string, kodierung:'UTF-8'|'UTF-16'|'Windows-1252'|'Mac Roman'}}
 */
export function dekodiere(eingabe) {
  const b = eingabe instanceof Uint8Array ? eingabe : new Uint8Array(eingabe);
  if (b.length > MAX_BYTES) {
    throw new ListenFehler('ZU_GROSS', 'Die Datei ist ungewöhnlich groß (mehr als 5 MB). Eine Klassenliste ist viel kleiner – bitte prüfen Sie, ob es die richtige Datei ist.');
  }
  if (beginntMit(b, 0x50, 0x4B, 0x03, 0x04) || beginntMit(b, 0xD0, 0xCF, 0x11, 0xE0)) {
    throw new ListenFehler('TABELLENDATEI', 'Das ist eine Excel- oder Numbers-Datei, keine CSV-Datei. Bitte in der Tabellenkalkulation „Speichern unter“ bzw. „Exportieren“ wählen und als „CSV UTF-8 (durch Trennzeichen getrennt)“ speichern.');
  }
  if (beginntMit(b, 0x25, 0x50, 0x44, 0x46)) {
    throw new ListenFehler('PDF', 'Das ist eine PDF-Datei. Benötigt wird eine Tabelle im CSV-Format.');
  }

  if (beginntMit(b, 0xEF, 0xBB, 0xBF)) {
    return { text: new TextDecoder('utf-8').decode(b.subarray(3)), kodierung: 'UTF-8' };
  }
  if (beginntMit(b, 0xFF, 0xFE)) return { text: new TextDecoder('utf-16le').decode(b.subarray(2)), kodierung: 'UTF-16' };
  if (beginntMit(b, 0xFE, 0xFF)) return { text: new TextDecoder('utf-16be').decode(b.subarray(2)), kodierung: 'UTF-16' };

  // UTF-16 ohne Kennzeichen (selten): jedes zweite Byte ist 0
  const probe = b.subarray(0, Math.min(b.length, 400));
  let nullGerade = 0;
  let nullUngerade = 0;
  for (let i = 0; i < probe.length; i++) if (probe[i] === 0) { if (i % 2) nullUngerade++; else nullGerade++; }
  if (probe.length >= 8 && nullGerade + nullUngerade > probe.length / 4) {
    const le = nullUngerade >= nullGerade;
    return { text: new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(b), kodierung: 'UTF-16' };
  }
  if (nullGerade + nullUngerade > 0) {
    throw new ListenFehler('KEIN_TEXT', 'Das ist keine Textdatei. Benötigt wird eine Tabelle im CSV-Format.');
  }

  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(b), kodierung: 'UTF-8' };
  } catch {
    return dekodiereAlt(b);
  }
}

// ---------------------------------------------------------------------------------------------
// 2. Text -> Zeilen und Felder
// ---------------------------------------------------------------------------------------------

/**
 * CSV-Text zerlegen. Versteht Felder in Anführungszeichen (auch mit Trennzeichen, Zeilenumbruch
 * und verdoppelten Anführungszeichen darin) und alle üblichen Zeilenenden.
 * @param {{offenesAnfuehrungszeichen?:boolean}|null} [info] wird ausgefüllt: Blieb am Ende ein Anführungszeichen offen?
 * @returns {string[][]} alle Datensätze, auch leere (damit die Zeilennummern zur Tabelle passen)
 */
export function zerlege(text, trenn, maxZeilen = Infinity, info = null) {
  const zeilen = [];
  let zeile = [];
  let feld = '';
  let inAnf = false; // gerade innerhalb von "…"
  let hatteAnf = false; // dieses Feld begann mit einem Anführungszeichen
  const n = text.length;
  let i = 0;

  const feldEnde = () => { zeile.push(feld); feld = ''; hatteAnf = false; };
  const zeilenEnde = () => { feldEnde(); zeilen.push(zeile); zeile = []; };

  while (i < n) {
    const c = text[i];
    if (inAnf) {
      if (c === '"') {
        if (text[i + 1] === '"') { feld += '"'; i += 2; continue; }
        inAnf = false; i++; continue;
      }
      feld += c; i++; continue;
    }
    if (c === '"' && !hatteAnf && feld.trim() === '') { inAnf = true; hatteAnf = true; feld = ''; i++; continue; }
    if (c === trenn) { feldEnde(); i++; continue; }
    if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      i++;
      zeilenEnde();
      if (zeilen.length >= maxZeilen) return zeilen;
      continue;
    }
    feld += c; i++;
  }
  if (info) info.offenesAnfuehrungszeichen = inAnf;
  if (feld !== '' || hatteAnf || zeile.length > 0) zeilenEnde();
  return zeilen;
}

const istLeer = (zeile) => zeile.every((f) => f.trim() === '');

/** Erste Zeile "sep=;" (Hinweis für Excel) erkennen. */
function sepZeile(text) {
  const m = /^sep=(.)\r?(\n|$)/i.exec(text);
  return m && TRENNZEICHEN.includes(m[1]) ? { trenn: m[1], laenge: m[0].length } : null;
}

/**
 * Trennzeichen erraten: Welches Zeichen ergibt in (fast) allen Zeilen gleich viele Spalten –
 * und mit welchem Zeichen entstehen Überschriften, die man kennt (Kennung, Passwort …)?
 * @returns {{trennzeichen:string, sicher:boolean}}
 */
export function erkenneTrennzeichen(text) {
  const GRENZE = 20000;
  const abgeschnitten = text.length > GRENZE;
  const probe = abgeschnitten ? text.slice(0, GRENZE) : text;
  const ergebnisse = [];
  for (const t of TRENNZEICHEN) {
    let zeilen = zerlege(probe, t, 40);
    if (abgeschnitten && zeilen.length > 1) zeilen = zeilen.slice(0, -1); // letzte Zeile ist evtl. unvollständig
    zeilen = zeilen.filter((z) => !istLeer(z));
    if (!zeilen.length) continue;
    const zaehler = new Map();
    for (const z of zeilen) zaehler.set(z.length, (zaehler.get(z.length) ?? 0) + 1);
    let spalten = 1;
    let treffer = 0;
    for (const [anzahl, wieOft] of zaehler) {
      if (wieOft > treffer || (wieOft === treffer && anzahl > spalten)) { spalten = anzahl; treffer = wieOft; }
    }
    if (spalten < 2) continue;
    const anteil = treffer / zeilen.length;
    const kopfTreffer = findeKopfzeile(zeilen)?.erkannt ?? 0; // so viele bekannte Überschriften entstehen mit diesem Zeichen
    ergebnisse.push({ t, spalten, anteil, kopfTreffer, punkte: anteil * 1000 + spalten + kopfTreffer * 200 });
  }
  if (!ergebnisse.length) return { trennzeichen: ';', sicher: false };
  ergebnisse.sort((a, b) => b.punkte - a.punkte);
  const [erstes, zweites] = ergebnisse;
  const eindeutig = !zweites || erstes.punkte - zweites.punkte >= 50;
  return { trennzeichen: erstes.t, sicher: eindeutig && (erstes.anteil >= 0.9 || erstes.kopfTreffer >= 2) };
}

// ---------------------------------------------------------------------------------------------
// 3. Spalten erkennen
// ---------------------------------------------------------------------------------------------

/** Überschrift vereinheitlichen: klein, ohne Umlaut-Punkte, ohne Leer- und Sonderzeichen. */
export function normalisiere(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u')
    .replace(/[^a-z0-9]/g, '');
}

const SYNONYME_ROH = {
  vorname: ['Vorname', 'Vornamen', 'Rufname', 'Firstname', 'First name', 'Given name', 'Forename'],
  nachname: ['Nachname', 'Familienname', 'Zuname', 'Lastname', 'Last name', 'Surname', 'Family name'],
  name: ['Name', 'Schüler', 'Schülerin', 'Schülername', 'Schüler/in', 'Schülerin/Schüler', 'Vollständiger Name', 'Voller Name',
    'Anzeigename', 'Displayname', 'Full name', 'Vor- und Nachname', 'Vorname Nachname', 'Vorname und Nachname', 'Nachname, Vorname', 'Name, Vorname',
    'Nachname und Vorname', 'Kind', 'Teilnehmer', 'Teilnehmerin'],
  klasse: ['Klasse', 'Klassen', 'Kl', 'Kl.', 'Klassenname', 'Klassenbezeichnung', 'Class', 'Lerngruppe', 'Gruppe', 'Jahrgangsstufe'],
  kennung: ['Kennung', 'ByCS-Kennung', 'ByCS Kennung', 'Benutzerkennung', 'Nutzerkennung', 'Benutzername', 'Benutzer', 'Nutzername', 'Nutzer',
    'Anmeldename', 'Anmeldekennung', 'Login', 'Loginname', 'Login-Name', 'Loginkennung', 'Username', 'User', 'User-ID', 'Userid', 'Account', 'Konto', 'Kontoname', 'mebis-Kennung'],
  passwort: ['Passwort', 'Kennwort', 'Initialpasswort', 'Initialkennwort', 'Startpasswort', 'Startkennwort', 'Erstpasswort', 'Einmalpasswort',
    'Einmalkennwort', 'Password', 'Initial password', 'PW', 'Pwd', 'Pass', 'Passwd'],
  bild: ['Bildzeichen', 'Bild', 'Bilder', 'Bild-Nr', 'Bildnummer', 'Bildname', 'Geheimes Bild', 'Geheimbild', 'Geheimzeichen', 'Kennbild',
    'Symbol', 'Emoji', 'Emojis', 'Piktogramm', 'Icon'],
};

const SYNONYME = new Map();
for (const [rolle, liste] of Object.entries(SYNONYME_ROH)) for (const s of liste) SYNONYME.set(normalisiere(s), rolle);

// Reihenfolge ist wichtig: "Benutzername" enthält "name", ist aber die Kennung; "Bildname" ist das Bildzeichen.
// Für das Bildzeichen absichtlich nicht einfach "bild" – sonst wäre auch "Bildungsgang" gemeint.
const MUSTER = [
  ['passwort', /passwor|kennwor|password|passwd/],
  ['kennung', /kennung|benutzer|nutzer|login|username|account|anmeldename/],
  ['bild', /bildzeichen|geheimbild|geheimzeichen|emoji|symbol|piktogramm/],
  ['klasse', /klasse/],
  ['vorname', /vorname|rufname|firstname|givenname/],
  ['nachname', /nachname|familienname|lastname|surname/],
  ['name', /name/],
];

/** Bedeutung einer einzelnen Überschrift. @returns {{rolle:string|null, genau:boolean}} */
export function rolleVonUeberschrift(titel) {
  const n = normalisiere(titel);
  if (!n) return { rolle: null, genau: false };
  if (SYNONYME.has(n)) return { rolle: SYNONYME.get(n), genau: true };
  for (const [rolle, muster] of MUSTER) if (muster.test(n)) return { rolle, genau: false };
  return { rolle: null, genau: false };
}

const leereZuordnung = () => ({ name: -1, vorname: -1, nachname: -1, klasse: -1, kennung: -1, passwort: -1, bild: -1 });
/** Spalte einer Bedeutung; fehlt die Angabe (ältere Zuordnungen ohne Bildzeichen), gibt es die Spalte nicht. */
const spalteVon = (zuordnung, rolle) => zuordnung?.[rolle] ?? -1;

/**
 * Überschriften einer Zeile den Bedeutungen zuordnen.
 * @returns {{zuordnung:Record<string,number>, erkannt:number, doppelt:string[]}}
 */
export function ordneZu(kopf) {
  const zuordnung = leereZuordnung();
  const genau = {};
  const doppelt = new Set();
  kopf.forEach((titel, index) => {
    const { rolle, genau: istGenau } = rolleVonUeberschrift(titel);
    if (!rolle) return;
    if (zuordnung[rolle] === -1) { zuordnung[rolle] = index; genau[rolle] = istGenau; return; }
    // zweite Spalte mit derselben Bedeutung: genaue Treffer gehen vor, sonst bleibt die erste
    doppelt.add(rolle);
    if (istGenau && !genau[rolle]) { zuordnung[rolle] = index; genau[rolle] = true; }
  });
  // "Name; Vorname; …" ist eine übliche Schreibweise: dann ist "Name" der Nachname.
  if (zuordnung.name !== -1 && zuordnung.vorname !== -1 && zuordnung.nachname === -1) {
    zuordnung.nachname = zuordnung.name;
    zuordnung.name = -1;
  }
  const erkannt = ROLLEN.filter((r) => spalteVon(zuordnung, r) !== -1).length;
  return { zuordnung, erkannt, doppelt: [...doppelt] };
}

/** Kopfzeile suchen (auch wenn darüber noch eine Titelzeile steht). */
function findeKopfzeile(zeilen) {
  let beste = null;
  const grenze = Math.min(zeilen.length, 10);
  for (let i = 0; i < grenze; i++) {
    if (istLeer(zeilen[i])) continue;
    const treffer = ordneZu(zeilen[i]);
    const vollstaendig = treffer.zuordnung.kennung !== -1 && treffer.zuordnung.passwort !== -1;
    if (vollstaendig) return { index: i, ...treffer };
    if (treffer.erkannt > 0 && (!beste || treffer.erkannt > beste.erkannt)) beste = { index: i, ...treffer };
  }
  return beste;
}

/** So steht ein Beispielwert in der Spaltenübersicht, wenn er nicht gezeigt wird. */
export const BEISPIEL_VERDECKT = 'verdeckt';
const BEISPIEL_HOECHSTENS = 24;

/**
 * Beispielwert einer Spalte für die Spaltenübersicht.
 * Gezeigt wird er nur bei Spalten, die als Name, Vorname, Nachname, Klasse oder Kennung gewählt sind – deren Inhalt
 * steht ohnehin lesbar in der Prüf-Tabelle. Bei der Passwort-Spalte und bei Spalten ohne Bedeutung (dort könnte ein
 * Passwort stehen) erscheint nur "verdeckt": kein einziges Zeichen und auch nicht die Länge.
 */
function beispielWert(wert, rolle) {
  const text = einzeilig(String(wert ?? ''));
  if (!text) return '';
  if (!rolle || rolle === 'passwort') return BEISPIEL_VERDECKT;
  // Beim Bildzeichen erscheint nur der Name eines der 50 Bilder – nie der Inhalt der Zelle selbst (falls aus Versehen die
  // Passwort-Spalte als Bildzeichen gewählt wurde).
  if (rolle === 'bild') return findeBildzeichen(text)?.name ?? 'unbekannt';
  const zeichen = Array.from(text);
  return zeichen.length > BEISPIEL_HOECHSTENS ? `${zeichen.slice(0, BEISPIEL_HOECHSTENS - 1).join('')}…` : text;
}

// ---------------------------------------------------------------------------------------------
// 4. Zeilen -> Karten (mit Prüfung)
// ---------------------------------------------------------------------------------------------

const feld = (zeile, index) => (index >= 0 && index < zeile.length ? zeile[index] : '');
const einzeilig = (s) => s.replace(/\s+/g, ' ').trim();

function baueName(zeile, z) {
  const vor = einzeilig(feld(zeile, z.vorname));
  const nach = einzeilig(feld(zeile, z.nachname));
  if (vor || nach) return einzeilig(`${vor} ${nach}`);
  const name = einzeilig(feld(zeile, z.name));
  // "Muster, Max" -> "Max Muster"
  const teile = name.split(',');
  if (teile.length === 2 && teile[0].trim() && teile[1].trim()) return `${teile[1].trim()} ${teile[0].trim()}`;
  return name;
}

/**
 * Aus den Tabellenzeilen Karten bauen und jede Zeile prüfen.
 * @param {string[][]} zeilen alle Datensätze der Datei
 * @param {number} kopfIndex Index der Kopfzeile (-1 = keine Überschriften)
 * @param {Record<string,number>} zuordnung Spaltenindex je Bedeutung (-1 = nicht vorhanden)
 * @returns {{zeile:number,name:string,klasse:string,kennung:string,passwort:string,fehler:string[],hinweise:string[],
 *   bildAngabe:string,bild:number|null,bildNeu:boolean,bildHinweise:string[]}[]}
 *   `zeile` ist die Zeilennummer wie in der Tabellenkalkulation (erste Zeile = 1).
 */
export function baueKarten(zeilen, kopfIndex, zuordnung) {
  const karten = [];
  for (let i = kopfIndex + 1; i < zeilen.length; i++) {
    const roh = zeilen[i];
    if (istLeer(roh)) continue;
    const karte = {
      zeile: i + 1,
      name: baueName(roh, zuordnung),
      klasse: einzeilig(feld(roh, zuordnung.klasse)),
      kennung: feld(roh, zuordnung.kennung).trim(),
      passwort: feld(roh, zuordnung.passwort).replace(/[\r\n]+/g, ''),
      fehler: [],
      hinweise: [],
      // Bildzeichen: Angabe aus der Liste (Inhalt der Zelle); bestimmt bzw. zugeteilt wird es mit teileBildzeichenZu()
      bildAngabe: einzeilig(feld(roh, spalteVon(zuordnung, 'bild'))),
      bild: null,
      bildNeu: false,
      bildHinweise: [],
    };
    karten.push(karte);
  }

  const zuerst = new Map(); // Kennung (klein) -> erste Karte
  for (const k of karten) {
    // dieselben Regeln wie bei der einzelnen Karte: fehlende Angaben, Leerzeichen, zu lange Zugangsdaten
    const { fehler, hinweise } = pruefeZugangsdaten(k.kennung, k.passwort);
    k.fehler.push(...fehler);
    k.hinweise.push(...hinweise);
    if (k.kennung) {
      const schluessel = k.kennung.toLowerCase();
      const erste = zuerst.get(schluessel);
      if (erste) {
        k.fehler.push(`Kennung doppelt (steht schon in Zeile ${erste.zeile})`);
        erste.hinweise.push(`Diese Kennung steht noch einmal in Zeile ${k.zeile}`);
      } else {
        zuerst.set(schluessel, k);
      }
      if (!k.name) k.hinweise.push('Kein Name – auf der Karte steht dann kein Name');
    }
  }
  return karten;
}

// ---------------------------------------------------------------------------------------------
// 5. Alles zusammen
// ---------------------------------------------------------------------------------------------

/**
 * Eine Klassenliste einlesen.
 * @param {Uint8Array|ArrayBuffer|string} eingabe Datei-Bytes oder eingefügter Text
 * @returns {{
 *   kodierung:string, trennzeichen:string, zeilen:string[][], kopfIndex:number,
 *   spalten:{index:number,titel:string,beispiel:string}[],
 *   zuordnung:Record<string,number>, sicher:boolean, gruende:string[], hinweise:string[]
 * }}
 */
export function leseListe(eingabe) {
  let text;
  let kodierung;
  if (typeof eingabe === 'string') { text = eingabe; kodierung = 'eingefügter Text'; } else ({ text, kodierung } = dekodiere(eingabe));
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  if (text.trim() === '') throw new ListenFehler('LEER', 'Die Liste ist leer.');

  const gruende = [];
  let trennzeichen;
  const sep = sepZeile(text);
  if (sep) {
    trennzeichen = sep.trenn;
    text = text.slice(sep.laenge);
  } else {
    const t = erkenneTrennzeichen(text);
    trennzeichen = t.trennzeichen;
    if (!t.sicher) gruende.push('Das Trennzeichen zwischen den Spalten ließ sich nicht sicher erkennen.');
  }

  const info = {};
  const zeilen = zerlege(text, trennzeichen, MAX_ZEILEN + 1, info);
  if (zeilen.length > MAX_ZEILEN) {
    throw new ListenFehler('ZU_VIELE_ZEILEN', `Die Liste hat mehr als ${MAX_ZEILEN} Zeilen. Bitte teilen Sie sie auf, zum Beispiel nach Klassen.`);
  }
  if (info.offenesAnfuehrungszeichen) {
    gruende.push('In der Liste wird ein Anführungszeichen (") geöffnet, aber nicht wieder geschlossen. Dadurch können Zeilen fehlen – bitte vergleichen Sie die Anzahl der Zeilen mit Ihrer Tabelle.');
  }
  const ersteZeile = zeilen.findIndex((z) => !istLeer(z));
  if (ersteZeile === -1) throw new ListenFehler('LEER', 'Die Liste ist leer.');

  const kopf = findeKopfzeile(zeilen);
  let kopfIndex;
  let zuordnung;
  if (kopf) {
    kopfIndex = kopf.index;
    zuordnung = kopf.zuordnung;
    for (const rolle of kopf.doppelt) gruende.push(`Mehrere Spalten sehen nach „${ROLLEN_NAME[rolle]}“ aus.`);
    if (zuordnung.kennung === -1) gruende.push('Es wurde keine Spalte für die ByCS-Kennung erkannt.');
    if (zuordnung.passwort === -1) gruende.push('Es wurde keine Spalte für das Passwort erkannt.');
  } else {
    kopfIndex = -1;
    zuordnung = leereZuordnung();
    gruende.push('In der ersten Zeile wurden keine bekannten Überschriften gefunden. Hat Ihre Tabelle Überschriften, setzen Sie bitte den Haken bei „Die erste Zeile enthält Überschriften“ – und wählen Sie dann bei jeder Spalte die Bedeutung.');
  }

  return {
    kodierung, trennzeichen, zeilen, kopfIndex, zuordnung, sicher: gruende.length === 0, gruende,
    hinweise: hinweiseZurListe({ kodierung, zeilen, kopfIndex, zuordnung }),
    spalten: beschreibeSpalten(zeilen, kopfIndex, zuordnung),
  };
}

/**
 * Spaltenübersicht für die manuelle Zuordnung.
 * Beispielwerte gibt es nur für Spalten mit einer Bedeutung außer "Passwort" (siehe beispielWert).
 * @param {{kopfErkannt?:boolean}} [opt] kopfErkannt=false: Die Zeile mit den Überschriften hat die Lehrkraft selbst
 *   bestimmt (Haken "erste Zeile enthält Überschriften"), die Seite hat darin keine bekannte Überschrift gefunden.
 *   Dann kann diese Zeile auch das erste Kind sein – ihre Zellen werden behandelt wie Beispielwerte.
 */
export function beschreibeSpalten(zeilen, kopfIndex, zuordnung = leereZuordnung(), { kopfErkannt = true } = {}) {
  const anzahl = zeilen.reduce((max, z) => Math.max(max, z.length), 0);
  const kopf = kopfIndex >= 0 ? zeilen[kopfIndex] : [];
  const beispielZeile = zeilen.find((z, i) => i > kopfIndex && !istLeer(z)) ?? [];
  const spalten = [];
  for (let i = 0; i < anzahl; i++) {
    const rolle = ROLLEN.find((r) => spalteVon(zuordnung, r) === i) ?? null;
    spalten.push({
      index: i,
      titel: kopfErkannt ? einzeilig(feld(kopf, i)) : beispielWert(feld(kopf, i), rolle),
      beispiel: beispielWert(feld(beispielZeile, i), rolle),
    });
  }
  return spalten;
}

/** Heißt die Passwort-Spalte nach einem Start- oder Einmalpasswort ("Initialpasswort", "Erstpasswort" …)? */
export function istStartpasswortTitel(titel) {
  return rolleVonUeberschrift(titel).rolle === 'passwort' && /initial|start|erst|einmal|anfang/.test(normalisiere(titel));
}

/**
 * Hinweise zur ganzen Liste, die die Erkennung NICHT unsicher machen, die die Lehrkraft aber lesen sollte.
 * Sie nennen nie Inhalte der Liste – höchstens eine Überschrift, und die nur, wenn die Seite die Zeile selbst als
 * Überschriften erkannt hat (kopfErkannt, siehe beschreibeSpalten).
 * @returns {string[]}
 */
export function hinweiseZurListe({ kodierung, zeilen, kopfIndex, zuordnung, kopfErkannt = true }) {
  const hinweise = [];
  if (GERATENE_ZEICHENSAETZE.includes(kodierung)) {
    hinweise.push(`Die Datei ist nicht als „CSV UTF-8“ gespeichert, deshalb musste ihr Zeichensatz geraten werden (${kodierung}). `
      + 'Bitte prüfen Sie in der Tabelle unten, ob die Umlaute in den Namen stimmen (ä, ö, ü, ß). Falls nicht: die Liste in Excel als '
      + '„CSV UTF-8 (durch Trennzeichen getrennt)“ speichern und neu laden. Enthält ein Passwort Umlaute, prüfen Sie diese Karte nach dem Drucken im Bereich „Karte prüfen“.');
  }
  const titel = kopfErkannt && kopfIndex >= 0 && zuordnung.passwort >= 0 ? einzeilig(feld(zeilen[kopfIndex], zuordnung.passwort)) : '';
  if (istStartpasswortTitel(titel)) {
    hinweise.push(`Die Passwort-Spalte heißt „${titel}“. Muss ein Kind dieses Startpasswort bei der ersten Anmeldung ändern, funktioniert seine Karte danach nicht mehr. `
      + 'Drucken Sie die Karten am besten erst, wenn die Kinder ihr endgültiges Passwort haben.');
  }
  return hinweise;
}

/** Zuordnung prüfen, bevor Karten gebaut werden. @returns {string[]} Meldungen (leer = in Ordnung) */
export function pruefeZuordnung(zuordnung) {
  const meldungen = [];
  if (zuordnung.kennung === -1) meldungen.push('Bitte wählen Sie die Spalte mit der ByCS-Kennung.');
  if (zuordnung.passwort === -1) meldungen.push('Bitte wählen Sie die Spalte mit dem Passwort.');
  const benutzt = new Map();
  for (const rolle of ROLLEN) {
    const index = spalteVon(zuordnung, rolle);
    if (index === -1) continue;
    if (benutzt.has(index)) meldungen.push(`Spalte ${index + 1} ist zweimal vergeben (${ROLLEN_NAME[benutzt.get(index)]} und ${ROLLEN_NAME[rolle]}).`);
    else benutzt.set(index, rolle);
  }
  return meldungen;
}

// ---------------------------------------------------------------------------------------------
// 6. Beispiel-Datei (frei erfundene Namen)
// ---------------------------------------------------------------------------------------------

export const BEISPIEL_ZEILEN = [
  ['Vorname', 'Nachname', 'Klasse', 'Kennung', 'Passwort'],
  ['Mia', 'Musterfrau', '5a', 'mia.musterfrau', 'Apfel-Wolke-27'],
  ['Ben', 'Beispiel', '5a', 'ben.beispiel', 'Tinte!Mond42'],
  ['Jürgen', 'Müßig', '5a', 'juergen.muessig', 'Löwe=Brücke8'],
  ['Çağla', 'Özdemir', '5a', 'cagla.oezdemir', 'Stern#Feld19'],
  ['Lena', 'von der Heide', '5a', 'lena.vonderheide', 'Semi;kolon"55'],
  ['Tom', 'Tester', '5a', 'tom.tester', 'Regen+Bogen7'],
];

/** Tabelle als CSV-Text schreiben (Semikolon, Anführungszeichen wo nötig, Zeilenende wie unter Windows). */
export function schreibeCsv(zeilen, trenn = ';') {
  const zelle = (w) => (/["\r\n]/.test(w) || w.includes(trenn) || w !== w.trim() ? `"${w.replace(/"/g, '""')}"` : w);
  return zeilen.map((z) => z.map(zelle).join(trenn)).join('\r\n') + '\r\n';
}

/** Text als UTF-8 mit Kennzeichen am Anfang (BOM) – daran erkennt auch Excel unter Windows, dass Umlaute in UTF-8 vorliegen. */
function mitBom(text) {
  const inhalt = new TextEncoder().encode(text);
  const bytes = new Uint8Array(inhalt.length + 3);
  bytes.set([0xEF, 0xBB, 0xBF], 0);
  bytes.set(inhalt, 3);
  return bytes;
}

/** Die Beispiel-Datei als Bytes (UTF-8 mit Kennzeichen am Anfang, damit Excel die Umlaute richtig zeigt). */
export function beispielDatei() {
  return mitBom(schreibeCsv(BEISPIEL_ZEILEN));
}

// ---------------------------------------------------------------------------------------------
// 7. Bildzeichen (Anmeldung an Computern ohne Kamera)
// ---------------------------------------------------------------------------------------------

/** Überschrift der Spalte, die beim Speichern der Liste mit Bildzeichen dazukommt. */
export const BILD_SPALTE = 'Bildzeichen';

/**
 * Hinweise zum Bildzeichen einer Zeile. Sie nennen nie den Inhalt der Zelle: Wurde aus Versehen die Passwort-Spalte
 * als Bildzeichen gewählt, stünde dort sonst ein Passwort.
 */
export const BILD_MELDUNG = Object.freeze({
  unbekannt: 'In der Spalte „Bildzeichen“ steht keines der 50 Bildzeichen. Bitte in der Liste berichtigen (Nummer 1 bis 50 oder Name des Bildes) '
    + 'oder die Zelle leeren – dann wird eines zugeteilt. Bis dahin hat dieses Kind kein Bildzeichen',
});

/** Zeilennummern als Text: "Zeile 5" bzw. "Zeilen 5, 9 und 12" */
function zeilenText(nummern) {
  if (nummern.length === 1) return `Zeile ${nummern[0]}`;
  return `Zeilen ${nummern.slice(0, -1).join(', ')} und ${nummern[nummern.length - 1]}`;
}

/** Welche Kinder gehören zu einer Klasse? Groß-/Kleinschreibung und Leerraum am Rand spielen keine Rolle ("5a" = "5A "). */
const klassenSchluessel = (klasse) => String(klasse ?? '').trim().toLocaleLowerCase('de');

/**
 * Bildzeichen der Karten bestimmen (ergänzt die Karten aus baueKarten um bild, bildNeu und bildHinweise):
 *  - Steht in der Liste ein Bildzeichen (Nummer, Name, Emoji oder Dateiname), gilt es.
 *  - Ein unbekannter Eintrag wird NICHT ersetzt: Die Zeile bekommt einen Hinweis und kein Bildzeichen.
 *  - Leere Zelle oder keine Spalte: Ein Bildzeichen wird zugeteilt – je Klasse ohne Doppelte, solange die 50 reichen; was in
 *    der Klasse schon vorkommt, wird gemieden. Zeilen mit Fehlern (werden nicht gedruckt) bekommen keines.
 *  - Kommt ein Bildzeichen in einer Klasse mehrfach vor, gibt es einen Hinweis (keinen Fehler).
 * @param {ReturnType<typeof baueKarten>} karten
 * @param {{gemerkt?:Map<number,number>, zufall?:(puffer:Uint32Array)=>void}} [opt]
 *   gemerkt: früher zugeteilte Bildzeichen je Zeilennummer. Wird gelesen und ergänzt – so behält ein Kind sein Bild, wenn die
 *   Liste neu aufgebaut wird (etwa nach dem Ändern der Spalten-Zuordnung). zufall: nur für Tests.
 * @returns {{neu:number, unbekannt:number, doppelt:number, hinweise:string[]}} Anzahlen (nur Zeilen ohne Fehler) und Hinweise zur ganzen Liste
 */
export function teileBildzeichenZu(karten, { gemerkt = new Map(), zufall } = {}) {
  const gruppen = new Map();
  for (const k of karten) {
    k.bild = null;
    k.bildNeu = false;
    k.bildHinweise = [];
    if (k.bildAngabe) {
      const b = findeBildzeichen(k.bildAngabe);
      if (b) k.bild = b.nr;
      else k.bildHinweise.push(BILD_MELDUNG.unbekannt);
    }
    const schluessel = klassenSchluessel(k.klasse);
    if (!gruppen.has(schluessel)) gruppen.set(schluessel, []);
    gruppen.get(schluessel).push(k);
  }

  const hinweise = [];
  for (const gruppe of gruppen.values()) {
    const belegt = new Set(gruppe.filter((k) => k.bild).map((k) => k.bild));
    const offen = gruppe.filter((k) => !k.bildAngabe && k.fehler.length === 0);
    // zuerst die schon früher zugeteilten behalten (sofern sie nicht inzwischen in der Klasse vorkommen und noch Bilder frei sind)
    const nochOffen = [];
    for (const k of offen) {
      const frueher = gemerkt.get(k.zeile);
      if (bildzeichen(frueher) && (!belegt.has(frueher) || belegt.size >= ANZAHL_BILDZEICHEN)) {
        k.bild = frueher;
        k.bildNeu = true;
        belegt.add(frueher);
      } else {
        nochOffen.push(k);
      }
    }
    const nummern = verteileBildzeichen(nochOffen.length, { belegt: [...belegt], zufall });
    nochOffen.forEach((k, i) => {
      k.bild = nummern[i];
      k.bildNeu = true;
      gemerkt.set(k.zeile, nummern[i]);
    });

    // Doppelte – unter den Kindern, deren Karten gedruckt werden
    const gedruckt = gruppe.filter((k) => k.bild && k.fehler.length === 0);
    const nachBild = new Map();
    for (const k of gedruckt) {
      if (!nachBild.has(k.bild)) nachBild.set(k.bild, []);
      nachBild.get(k.bild).push(k);
    }
    for (const gleiche of nachBild.values()) {
      if (gleiche.length < 2) continue;
      for (const k of gleiche) {
        const andere = gleiche.filter((x) => x !== k).map((x) => x.zeile);
        k.bildHinweise.push(`Dasselbe Bildzeichen hat ${k.klasse ? 'in dieser Klasse' : 'in dieser Liste'} auch ${zeilenText(andere)}`);
      }
    }
    if (gedruckt.length > ANZAHL_BILDZEICHEN) {
      const klasse = gedruckt[0].klasse;
      hinweise.push(`${klasse ? `In der Klasse „${klasse}“` : 'In der Liste'} stehen ${gedruckt.length} Kinder – mehr, als es Bildzeichen gibt (${ANZAHL_BILDZEICHEN}). `
        + 'Einige Bildzeichen kommen dort deshalb doppelt vor.');
    }
  }

  const ohneFehler = karten.filter((k) => k.fehler.length === 0);
  return {
    neu: ohneFehler.filter((k) => k.bildNeu).length,
    unbekannt: ohneFehler.filter((k) => k.bildAngabe && !k.bild).length,
    doppelt: ohneFehler.filter((k) => k.bildHinweise.some((h) => h.startsWith('Dasselbe Bildzeichen'))).length,
    hinweise,
  };
}

/**
 * Die geladene Liste samt Bildzeichen als CSV-Datei – damit Nachdrucke und PC-Listen später dasselbe Bild zeigen.
 * Alles bleibt, wie es war: dieselben Zeilen in derselben Reihenfolge, dieselben Spalten, dasselbe Trennzeichen. Dazu kommt
 * der Name des Bildzeichens: in leere Zellen einer schon vorhandenen Bildzeichen-Spalte, sonst in eine neue letzte Spalte
 * „Bildzeichen“ (mit dieser Überschrift, wenn die Liste eine Zeile mit Überschriften hat).
 * Kodierung: UTF-8 mit Kennzeichen am Anfang (BOM), Zeilenende wie unter Windows – so öffnet auch Excel unter Windows die
 * Umlaute richtig. Eine Zeile "sep=…" wird absichtlich nicht geschrieben: Mit ihr übergeht Excel das Kennzeichen.
 * @param {{zeilen:string[][], trennzeichen:string, kopfIndex:number, zuordnung:Record<string,number>}} liste
 * @param {ReturnType<typeof baueKarten>} karten nach teileBildzeichenZu
 * @returns {Uint8Array}
 */
export function listeMitBildzeichen({ zeilen, trennzeichen, kopfIndex, zuordnung }, karten) {
  const namen = new Map(); // Index des Datensatzes -> Name des neu zugeteilten Bildzeichens
  for (const k of karten) if (k.bildNeu && bildzeichen(k.bild)) namen.set(k.zeile - 1, bildzeichen(k.bild).name);
  const spalte = spalteVon(zuordnung, 'bild');
  const breite = zeilen.reduce((max, z) => Math.max(max, z.length), 0);
  const ergebnis = zeilen.map((zeile, i) => {
    const z = [...zeile];
    if (spalte >= 0) {
      if (namen.has(i)) {
        while (z.length <= spalte) z.push('');
        z[spalte] = namen.get(i);
      }
      return z;
    }
    if (i !== kopfIndex && !namen.has(i) && istLeer(z)) return z; // leere Zeilen bleiben leer
    while (z.length < breite) z.push('');
    z.push(i === kopfIndex ? BILD_SPALTE : (namen.get(i) ?? ''));
    return z;
  });
  return mitBom(schreibeCsv(ergebnis, trennzeichen));
}

/** Teil eines Dateinamens aus einer Angabe der Lehrkraft: ohne Zeichen, die Windows oder macOS in Dateinamen nicht erlauben. */
function dateinamenTeil(text, hoechstens = 60) {
  return Array.from(String(text ?? '').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '-').replace(/\s+/g, ' ').trim().replace(/^[.\s]+/, ''))
    .slice(0, hoechstens).join('').trim();
}

/** Dateiname für die gespeicherte Klassenliste mit Bildzeichen ("5a.csv" -> "5a mit Bildzeichen.csv"). */
export function dateinameMitBildzeichen(originalName) {
  const name = String(originalName ?? '');
  // Die Endung bleibt (.txt und .tsv öffnet Excel anders als .csv); ohne Datei: .csv
  const endung = (/\.(csv|txt|tsv)$/i.exec(name)?.[0] ?? '.csv').toLowerCase();
  const basis = dateinamenTeil(name.replace(/\.(csv|txt|tsv)$/i, '').replace(/ mit Bildzeichen$/i, ''));
  return `${basis || 'Klassenliste'} mit Bildzeichen${endung}`;
}

/**
 * Die Kinder für die PC-Liste (Computer ohne Kamera): alle Zeilen ohne Fehler – jedes Kind braucht dort einen Namen (es tippt
 * am Computer darauf) und ein gültiges Bildzeichen. Wer das nicht hat, wird mit Zeilennummer und Grund genannt.
 * @param {{bezeichnung?:string|null}} [opt] bezeichnung: Klasse für alle Kinder (nur, wenn die Liste keine Klassen-Spalte hat;
 *   null = Klasse aus der Liste; leer = keine Gruppen am Computer)
 * @returns {{kinder:{kennung:string,passwort:string,name:string,klasse:string,bild:number}[], ausgelassen:{zeile:number,grund:string}[]}}
 */
export function kinderFuerPcListe(karten, { bezeichnung = null } = {}) {
  const kinder = [];
  const ausgelassen = [];
  for (const k of karten) {
    if (k.fehler.length) continue; // diese Zeilen stehen ohnehin rot in der Tabelle und werden auch nicht gedruckt
    if (!k.name) { ausgelassen.push({ zeile: k.zeile, grund: 'kein Name' }); continue; }
    if (!bildzeichen(k.bild)) { ausgelassen.push({ zeile: k.zeile, grund: 'kein gültiges Bildzeichen' }); continue; }
    const klasse = bezeichnung === null ? k.klasse : einzeilig(String(bezeichnung));
    kinder.push({ kennung: k.kennung, passwort: k.passwort, name: k.name, klasse, bild: k.bild });
  }
  return { kinder, ausgelassen };
}

/**
 * Dateiname der PC-Liste, zum Beispiel "PC-Liste 4a (AB12).bycsliste". Haben nicht alle Kinder dieselbe Klasse, steht dort
 * das Datum. Die Schlüssel-Kennung zeigt, zu welchem Schul-Schlüssel die Liste gehört.
 */
export function pcListenDateiname(kinder, schluesselKennung, jetzt = new Date()) {
  const klassen = new Set(kinder.map((k) => k.klasse));
  const klasse = klassen.size === 1 ? dateinamenTeil([...klassen][0], 40) : '';
  const datum = `${jetzt.getFullYear()}-${String(jetzt.getMonth() + 1).padStart(2, '0')}-${String(jetzt.getDate()).padStart(2, '0')}`;
  return `PC-Liste ${klasse || datum} (${dateinamenTeil(schluesselKennung, 8)}).bycsliste`;
}

// ---------------------------------------------------------------------------------------------
// 8. Liste in der Seite bearbeiten oder selbst eintragen
// ---------------------------------------------------------------------------------------------

/** Überschriften für Spalten, die die Seite selbst anlegt – dieselben, die die Erkennung oben sicher wiederfindet. */
export const SPALTEN_TITEL = Object.freeze({
  vorname: 'Vorname', nachname: 'Nachname', name: 'Name', klasse: 'Klasse', kennung: 'Kennung', passwort: 'Passwort', bild: BILD_SPALTE,
});
/** Spalten einer Liste, die in der Seite neu angefangen wird (in dieser Reihenfolge). */
export const NEUE_LISTE_ROLLEN = Object.freeze(['vorname', 'nachname', 'klasse', 'kennung', 'passwort', 'bild']);

/**
 * Eine leere Liste mit Überschriften – so, als wäre eine Datei mit nur dieser Kopfzeile geladen worden (Trennzeichen Semikolon).
 * @returns {{trennzeichen:string, zeilen:string[][], kopfIndex:number, zuordnung:Record<string,number>}}
 */
export function neueListe() {
  const zuordnung = leereZuordnung();
  NEUE_LISTE_ROLLEN.forEach((rolle, i) => { zuordnung[rolle] = i; });
  return { trennzeichen: ';', zeilen: [NEUE_LISTE_ROLLEN.map((rolle) => SPALTEN_TITEL[rolle])], kopfIndex: 0, zuordnung };
}

/**
 * Einen ganzen Namen auf Vor- und Nachname verteilen: das erste Wort ist der Vorname, der Rest der Nachname
 * ("Lena von der Heide" -> "Lena" / "von der Heide"). Zusammengesetzt steht auf der Karte wieder genau derselbe Name.
 */
export function teileName(name) {
  const text = einzeilig(String(name ?? ''));
  const i = text.indexOf(' ');
  return i < 0 ? { vorname: text, nachname: '' } : { vorname: text.slice(0, i), nachname: text.slice(i + 1) };
}

/** So erklärt die Seite die Konten aus der Beispiel-Datei (Klassenliste, PC-Liste, Drucken). */
export const BEISPIEL_TEXT = 'Das sind erfundene Beispiel-Konten. Damit können Sie Karten, Bildzeichen und PC-Liste ausprobieren – '
  + 'anmelden kann man sich damit nicht. Für einen echten Test tragen Sie eine Zeile mit einem echten Konto ein.';

const BEISPIEL_KENNUNGEN = new Set(BEISPIEL_ZEILEN.slice(1).map((zeile) => zeile[3].toLowerCase()));

/**
 * Stammt diese Kennung aus der Beispiel-Datei? Diese Konten sind erfunden – damit lassen sich Karten, Bildzeichen und
 * PC-Liste ausprobieren, anmelden kann man sich damit nicht.
 */
export function istBeispielKennung(kennung) {
  return BEISPIEL_KENNUNGEN.has(String(kennung ?? '').trim().toLowerCase());
}

/** Dateiname für die gespeicherte Liste (ohne Bildzeichen): wie die geladene Datei – sonst "Klassenliste.csv". */
export function dateinameListe(originalName) {
  const name = String(originalName ?? '');
  const endung = (/\.(csv|txt|tsv)$/i.exec(name)?.[0] ?? '.csv').toLowerCase();
  const basis = dateinamenTeil(name.replace(/\.(csv|txt|tsv)$/i, ''));
  return `${basis || 'Klassenliste'}${endung}`;
}

/**
 * Die Tabelle unverändert als CSV-Datei (UTF-8 mit Kennzeichen am Anfang, Zeilenende wie unter Windows) – für das Speichern,
 * wenn Bildzeichen kein Thema sind: Dann kommt keine Spalte "Bildzeichen" dazu und es wird nichts zugeteilt.
 * @param {{zeilen:string[][], trennzeichen:string}} liste
 */
export function listeAlsCsv({ zeilen, trennzeichen }) {
  return mitBom(schreibeCsv(zeilen, trennzeichen));
}
