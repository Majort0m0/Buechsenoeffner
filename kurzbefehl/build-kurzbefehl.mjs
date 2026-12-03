#!/usr/bin/env node
// Baut den iPad-Kurzbefehl „ByCS-Anmeldung“ aus der Vorlage und dem Schul-Schlüssel.
//
// Aufruf:   node build-kurzbefehl.mjs <Datei mit dem Schul-Schlüssel> [--ausgabe <Ordner>] [--name <Name>] [--signieren | --ohne-signatur]
//
// Ergebnis (im Ordner "dist", wenn nichts anderes angegeben ist):
//   ByCS-Anmeldung.shortcut              der fertige, signierte Kurzbefehl – diese Datei kommt auf die iPads
//   unsigniert/ByCS-Anmeldung.shortcut   derselbe Kurzbefehl vor dem Signieren (iPads nehmen ihn so nicht an)
//   ByCS-Anmeldung-Skript.txt            das Skript zum Einfügen, falls der Kurzbefehl von Hand gebaut wird
//
// Signiert wird nur mit ausdrücklicher Zustimmung, denn dabei geht eine Kopie des Kurzbefehls – samt
// Schul-Schlüssel – an Apple:
//   - im Terminal: Das Programm fragt nach. Nur „ja“ (oder „j“) gilt als Zustimmung. Was vor der Frage
//     schon getippt wurde (etwa ein zweites Drücken der Eingabetaste), wird verworfen.
//   - ohne Terminal (ein anderes Programm startet den Bau): nur mit der Angabe --signieren.
//
// ACHTUNG: Alle drei Dateien enthalten den Schul-Schlüssel. Auf dem Bildschirm gibt dieses Programm
// den Schlüssel nie aus – auch kein Stück davon –, nur seine vierstellige Kennung. Der Schlüssel wird
// nur aus einer Datei gelesen – nie direkt von der Befehlszeile, denn dort bliebe er im Verlauf des
// Terminals stehen.

import { spawn } from 'node:child_process';
import { chmod, copyFile, mkdir, mkdtemp, open, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

import { istSchluesselGueltig, schluesselKennung } from '../shared/bycs-karte.js';
import { NAME_DES_KURZBEFEHLS, baueKurzbefehl, pruefeKurzbefehl } from './lib/kurzbefehl.mjs';
import { zuPlistXml } from './lib/plist.mjs';
import { fertigesSkript } from './lib/skript.mjs';

const HIER = path.dirname(fileURLToPath(import.meta.url));
export const STANDARD_AUSGABE = path.join(HIER, 'dist');
/** Größere Dateien sind sicher keine Schlüssel-Datei. */
const MAX_SCHLUESSEL_DATEI_BYTES = 64 * 1024;
/** So lange darf das Signieren höchstens dauern (es braucht eine Antwort von Apple). */
const SIGNIER_ZEIT_MS = 120_000;

/** Fehler mit einer Meldung, die man der Lehrkraft so zeigen kann. */
export class BauFehler extends Error {}

/** So lang ist das kürzeste Stück des Schlüssels, das nie auf dem Bildschirm erscheinen darf. */
export const SCHLUESSEL_STUECK = 8;
const BASE64URL_LAUF = /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g;

/**
 * Ersetzt in einem Text jedes Stück, das in mindestens 8 aufeinanderfolgenden Zeichen mit dem Schlüssel
 * übereinstimmt, durch „…“. So erscheint der Schlüssel – oder ein erkennbarer Teil davon – auch dann
 * nicht auf dem Bildschirm, wenn er zum Beispiel in einem Ordner- oder Dateinamen steckt.
 */
export function ohneSchluessel(text, schluessel) {
  const t = String(text);
  const k = String(schluessel ?? '');
  if (k.length < SCHLUESSEL_STUECK || t.length < SCHLUESSEL_STUECK) return t;
  const stuecke = new Set();
  for (let i = 0; i + SCHLUESSEL_STUECK <= k.length; i++) stuecke.add(k.slice(i, i + SCHLUESSEL_STUECK));
  const verdeckt = new Uint8Array(t.length);
  let gefunden = false;
  for (let i = 0; i + SCHLUESSEL_STUECK <= t.length; i++) {
    if (stuecke.has(t.slice(i, i + SCHLUESSEL_STUECK))) { verdeckt.fill(1, i, i + SCHLUESSEL_STUECK); gefunden = true; }
  }
  if (!gefunden) return t;
  let ergebnis = '';
  for (let i = 0; i < t.length; i++) {
    if (!verdeckt[i]) ergebnis += t[i];
    else if (i === 0 || !verdeckt[i - 1]) ergebnis += '…';
  }
  return ergebnis;
}

/** Enthält der Text den Schlüssel oder ein Stück davon (mindestens 8 Zeichen am Stück)? */
export function enthaeltSchluesselStueck(text, schluessel) {
  return ohneSchluessel(text, schluessel) !== String(text);
}

/** Sucht den Schul-Schlüssel im Inhalt einer Datei (genau ein Schlüssel muss darin stehen). */
export function leseSchluessel(inhalt) {
  const kandidaten = String(inhalt).match(BASE64URL_LAUF) ?? [];
  const gefunden = [...new Set(kandidaten.filter(istSchluesselGueltig))];
  if (gefunden.length === 0) throw new BauFehler('In der Datei wurde kein Schul-Schlüssel gefunden. Erwartet wird die Schlüssel-Datei aus dem Kartengenerator (ein Text aus genau 43 Zeichen).');
  if (gefunden.length > 1) throw new BauFehler('In der Datei stehen mehrere verschiedene Schlüssel – es darf nur einer sein.');
  return gefunden[0];
}

const HINWEIS_SCHLUESSEL_SELBST = 'Bitte nicht den Schlüssel selbst angeben, sondern die Datei, in der er steht (zum Beispiel schul-schluessel-AB12.txt aus dem Kartengenerator). Tipp: Im Terminal bleibt Getipptes im Verlauf stehen – schließen Sie das Fenster nach diesem Versuch.';

/**
 * Liest die Schlüssel-Datei. Die Angabe (der Pfad) wird in keiner Meldung wiederholt: Es könnte ein
 * versehentlich eingetippter oder eingefügter Schlüssel sein – auch mit Anführungszeichen, Leerzeichen,
 * einem Satzzeichen oder einem Tippfehler, sodass man ihm das nicht sicher ansieht.
 */
export async function leseSchluesselDatei(datei) {
  const angabe = String(datei ?? '');
  // Steckt in der Angabe ein Schlüssel? Dann (falls es keine Datei dieses Namens gibt) nur warnen.
  const schluesselInAngabe = (angabe.match(BASE64URL_LAUF) ?? []).some(istSchluesselGueltig);
  let info;
  try { info = await stat(angabe); } catch { info = null; }
  if (!info && schluesselInAngabe) throw new BauFehler(HINWEIS_SCHLUESSEL_SELBST);
  if (!info) throw new BauFehler('Die Schlüssel-Datei wurde nicht gefunden. Tipp: Die Datei aus dem Finder in das Fenster ziehen, statt ihren Namen abzutippen.');
  if (!info.isFile()) throw new BauFehler('Die Angabe ist keine Datei (vielleicht ein Ordner). Bitte die Schlüssel-Datei selbst angeben.');
  if (info.size > MAX_SCHLUESSEL_DATEI_BYTES) throw new BauFehler('Die angegebene Datei ist zu groß für eine Schlüssel-Datei.');
  let inhalt;
  try { inhalt = await readFile(angabe, 'utf8'); } catch { throw new BauFehler('Die Schlüssel-Datei konnte nicht gelesen werden.'); }
  return leseSchluessel(inhalt);
}

function pruefeName(name) {
  const n = String(name ?? '').trim();
  if (!n || n.length > 60 || /[\\/:\u0000-\u001f]/.test(n) || n.startsWith('.')) {
    throw new BauFehler('Der Name des Kurzbefehls darf höchstens 60 Zeichen haben und weder Schrägstriche noch Doppelpunkte enthalten.');
  }
  return n;
}

/**
 * Erzeugt alles, was in die Dateien kommt – ohne etwas auf die Platte zu schreiben.
 * @returns {Promise<{kennung: string, plist: string, skript: string, kurzbefehl: object}>} plist und skript ENTHALTEN DEN SCHLÜSSEL
 */
export async function erzeugeInhalte({ schluessel, name = NAME_DES_KURZBEFEHLS }) {
  if (!istSchluesselGueltig(schluessel)) throw new BauFehler('Der Schul-Schlüssel ist ungültig (erwartet werden 43 Zeichen).');
  const kurzname = pruefeName(name);
  // Der Name erscheint auf jedem iPad im Teilen-Menü – ein Stück des Schlüssels hat darin nichts zu suchen.
  if (enthaeltSchluesselStueck(kurzname, schluessel)) throw new BauFehler('Der Name des Kurzbefehls darf keinen Teil des Schul-Schlüssels enthalten.');
  const kennung = await schluesselKennung(schluessel);
  const skript = fertigesSkript(schluessel, { kennung });
  const kurzbefehl = baueKurzbefehl({ skript, kennung, name: kurzname });
  pruefeKurzbefehl(kurzbefehl);
  return { kennung, plist: zuPlistXml(kurzbefehl), skript, kurzbefehl };
}

/** Schreibt eine Datei so, dass nur das eigene Benutzerkonto sie lesen kann (wirkt auf Mac und Linux). */
async function schreibeGeheim(datei, inhalt) {
  await rm(datei, { force: true });
  await writeFile(datei, inhalt, { mode: 0o600 });
  await chmod(datei, 0o600).catch(() => {});
}

function fuehreAus(programm, argumente, zeitMs) {
  return new Promise((fertig) => {
    let ausgabe = '';
    let erledigt = false;
    const ende = (ergebnis) => { if (!erledigt) { erledigt = true; clearTimeout(wecker); fertig({ ausgabe: ausgabe.trim(), ...ergebnis }); } };
    let kind;
    try {
      kind = spawn(programm, argumente, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (fehler) {
      fertig({ ausgabe: '', gestartet: false, code: null, grund: fehler.code ?? 'START' });
      return;
    }
    const wecker = setTimeout(() => { kind.kill('SIGKILL'); ende({ gestartet: true, code: null, grund: 'ZEIT' }); }, zeitMs);
    const sammle = (stueck) => { if (ausgabe.length < 4000) ausgabe += stueck.toString('utf8'); };
    kind.stdout.on('data', sammle);
    kind.stderr.on('data', sammle);
    kind.on('error', (fehler) => ende({ gestartet: false, code: null, grund: fehler.code ?? 'START' }));
    kind.on('close', (code) => ende({ gestartet: true, code, grund: code === 0 ? null : 'CODE' }));
  });
}

/** Beginnt die Datei so, wie eine von Apple signierte Kurzbefehl-Datei beginnt (Kennzeichen "AEA1")? */
async function istSignierteDatei(datei) {
  let griff;
  try {
    griff = await open(datei, 'r');
    const { bytesRead, buffer } = await griff.read(Buffer.alloc(4), 0, 4, 0);
    return bytesRead === 4 && buffer.toString('latin1') === 'AEA1' && (await griff.stat()).size > 64;
  } catch {
    return false;
  } finally {
    await griff?.close();
  }
}

/**
 * Signiert die Kurzbefehl-Datei mit dem macOS-Befehl „shortcuts sign“.
 * @returns {Promise<{ok: true} | {ok: false, grund: string, erklaerung: string}>}
 */
export async function signiere({ eingabe, ausgabe, programm = process.env.BYCS_KURZBEFEHL_SIGNIERPROGRAMM || '/usr/bin/shortcuts', zeitMs = Number(process.env.BYCS_KURZBEFEHL_SIGNIER_ZEIT_MS) || SIGNIER_ZEIT_MS }) {
  await rm(ausgabe, { force: true });
  // „shortcuts sign“ schreibt über einen abgeschotteten Dienst von macOS. Der darf nicht überall
  // schreiben – zum Beispiel nicht auf ein zweites Laufwerk unter /Volumes („… couldn’t be saved in
  // the folder …“). Deshalb wird in einem privaten Zwischenordner im Benutzerbereich signiert (nur für
  // diesen Benutzer lesbar) und die fertige Datei erst danach an ihren Platz kopiert. Der
  // Zwischenordner wird in jedem Fall wieder gelöscht – er enthält den Schul-Schlüssel.
  let zwischen = null;
  let lauf;
  let ok = false;
  try {
    zwischen = await mkdtemp(path.join(tmpdir(), 'bycs-kurzbefehl-'));
    await chmod(zwischen, 0o700).catch(() => {});
    const ein = path.join(zwischen, 'unsigniert.shortcut');
    const aus = path.join(zwischen, 'signiert.shortcut');
    await copyFile(eingabe, ein);
    await chmod(ein, 0o600).catch(() => {});
    lauf = await fuehreAus(programm, ['sign', '--mode', 'anyone', '--input', ein, '--output', aus], zeitMs);
    if (lauf.gestartet && lauf.code === 0 && await istSignierteDatei(aus)) {
      await copyFile(aus, ausgabe);
      await chmod(ausgabe, 0o600).catch(() => {});
      ok = await istSignierteDatei(ausgabe);
    }
  } catch (fehler) {
    // fuehreAus() wirft nie – hier ging das Anlegen des Zwischenordners oder ein Kopieren schief
    lauf = { gestartet: false, code: null, grund: 'ZWISCHENORDNER', ausgabe: String(fehler?.message ?? fehler).split('\n')[0] };
  } finally {
    if (zwischen) await rm(zwischen, { recursive: true, force: true }).catch(() => {});
  }
  if (ok) return { ok: true };
  await rm(ausgabe, { force: true });

  const zeilen = [];
  let grund;
  if (lauf.grund === 'ZWISCHENORDNER') {
    grund = 'ZWISCHENORDNER';
    zeilen.push('Der Zwischenordner zum Signieren ließ sich nicht anlegen oder die signierte Datei nicht an ihren Platz kopieren.');
  } else if (!lauf.gestartet) {
    grund = 'KEIN_PROGRAMM';
    zeilen.push('Der Befehl „shortcuts“ wurde auf diesem Computer nicht gefunden. Signieren geht nur auf einem Mac (macOS 12 oder neuer).');
  } else if (lauf.grund === 'ZEIT') {
    grund = 'ZEIT';
    zeilen.push(`Das Signieren hat nach ${Math.round(zeitMs / 1000)} Sekunden noch keine Antwort geliefert und wurde abgebrochen.`);
  } else if (lauf.code === 0) {
    grund = 'KEINE_DATEI';
    zeilen.push('Der Befehl „shortcuts sign“ hat keinen Fehler gemeldet, aber keine gültige signierte Datei erzeugt.');
  } else {
    grund = 'FEHLER';
    zeilen.push('Der Befehl „shortcuts sign“ hat einen Fehler gemeldet.');
  }
  if (lauf.ausgabe) zeilen.push(`Meldung des Befehls: ${lauf.ausgabe.replace(/\s+/g, ' ').slice(0, 500)}`);
  if (grund === 'FEHLER' && /couldn.t be saved|konnte nicht gesichert|konnte nicht gespeichert/i.test(lauf.ausgabe ?? '')) {
    zeilen.push(
      'macOS hat das Speichern der signierten Datei verweigert. Bitte den Ordner „kurzbefehl“ in den',
      'eigenen Benutzerordner kopieren (zum Beispiel nach „Dokumente“) und dort noch einmal starten.',
    );
  } else if (grund !== 'KEIN_PROGRAMM' && grund !== 'ZWISCHENORDNER') {
    zeilen.push(
      'Zum Signieren braucht der Mac eine Verbindung zu Apple. Die häufigsten Ursachen:',
      '  - keine Internetverbindung (oder ein Schulnetz, das Apple-Dienste sperrt),',
      '  - auf diesem Mac ist niemand bei iCloud angemeldet (Systemeinstellungen → ganz oben auf den Namen),',
      '  - der Dienst von Apple antwortet gerade nicht – dann später noch einmal versuchen.',
    );
  }
  return { ok: false, grund, erklaerung: zeilen.join('\n') };
}

/**
 * Baut alle Dateien. Signiert wird nur, wenn ausdrücklich `signieren: true` angegeben ist – dabei geht
 * eine Kopie des Kurzbefehls samt Schul-Schlüssel an Apple.
 * @param {{schluessel: string, ausgabe?: string, name?: string, signieren?: boolean}} angaben
 */
export async function baue({ schluessel, ausgabe = STANDARD_AUSGABE, name = NAME_DES_KURZBEFEHLS, signieren = false }) {
  const kurzname = pruefeName(name);
  const inhalte = await erzeugeInhalte({ schluessel, name: kurzname });
  const ordner = path.resolve(ausgabe);
  const unsigniertOrdner = path.join(ordner, 'unsigniert');
  await mkdir(unsigniertOrdner, { recursive: true });

  const dateien = {
    signiert: path.join(ordner, `${kurzname}.shortcut`),
    unsigniert: path.join(unsigniertOrdner, `${kurzname}.shortcut`),
    skript: path.join(ordner, `${kurzname}-Skript.txt`),
  };
  await schreibeGeheim(dateien.unsigniert, inhalte.plist);
  // Die Textdatei für den Bau von Hand enthält genau das Skript, das auch im fertigen Kurzbefehl steckt –
  // nur steht an der Stelle der Variable noch die Marke für die Karte.
  await schreibeGeheim(dateien.skript, `${inhalte.skript}\n`);
  // Eine ältere signierte Datei (vielleicht mit einem anderen Schlüssel) darf nicht liegen bleiben.
  await rm(dateien.signiert, { force: true });

  let signatur = { ok: false, grund: 'NICHT_VERSUCHT', erklaerung: 'Das Signieren wurde auf Wunsch übersprungen.' };
  if (signieren === true) signatur = await signiere({ eingabe: dateien.unsigniert, ausgabe: dateien.signiert });
  return { kennung: inhalte.kennung, name: kurzname, ordner, dateien, signatur };
}

// ---------- Aufruf von der Kommandozeile ----------

/** Ehrlicher Hinweis: Was beim Signieren mit dem Kurzbefehl (und damit dem Schlüssel) geschieht. */
export const HINWEIS_SIGNIEREN = 'Zum Signieren schickt der Mac eine Kopie des Kurzbefehls – samt Schul-Schlüssel – an Apple; '
  + 'dort wird sie geprüft und signiert. Wer das nicht möchte, baut mit --ohne-signatur und richtet die iPads von Hand ein.';
/** Die Rückfrage vor dem Signieren (nur im Terminal). Ohne ausdrückliches „ja“ wird nicht signiert. */
export const FRAGE_SIGNIEREN = 'Jetzt signieren? Zum Signieren „ja“ eintippen und die Eingabetaste drücken (nur Eingabetaste = nein): ';
/** Die zweite (und dritte) Frage, wenn die Antwort weder „ja“ noch „nein“ war. */
export const FRAGE_NOCHMAL = 'Bitte „ja“ oder „nein“ eintippen: ';
/** So oft wird höchstens gefragt. Danach wird nicht signiert. */
export const MAX_FRAGEN = 3;

const normiert = (antwort) => String(antwort ?? '').trim().toLowerCase();
/** Ist die Antwort ein ausdrückliches „ja“? Nur „ja“ und „j“ zählen (Groß- und Kleinschreibung egal). */
export function istJa(antwort) {
  return ['j', 'ja'].includes(normiert(antwort));
}
/** Ist die Antwort ein „nein“? Dazu zählt auch eine leere Eingabe (nur die Eingabetaste). */
export function istNein(antwort) {
  const a = normiert(antwort);
  return a === '' || a.startsWith('n');
}

/**
 * Fragt, ob signiert werden soll. Nur ein ausdrückliches „ja“ ist eine Zustimmung. Eine leere Antwort
 * oder „nein“ heißt: nicht signieren. Bei einer unklaren Antwort wird noch einmal gefragt, höchstens
 * MAX_FRAGEN-mal. Wird die Frage abgebrochen (zum Beispiel mit ctrl-C oder ctrl-D), wird nicht signiert.
 * @returns {Promise<boolean>} true = signieren
 */
export async function frageZustimmung(frage, aus = () => {}) {
  for (let runde = 1; runde <= MAX_FRAGEN; runde++) {
    let antwort;
    try {
      antwort = await frage(runde === 1 ? FRAGE_SIGNIEREN : FRAGE_NOCHMAL);
    } catch {
      aus('');
      aus('Keine Antwort erhalten – es wird nicht signiert.');
      return false;
    }
    if (istJa(antwort)) return true;
    if (istNein(antwort)) return false;
  }
  aus('Keine eindeutige Antwort – es wird nicht signiert.');
  return false;
}

/**
 * Verwirft alles, was im Terminal schon getippt wurde, bevor die Frage erscheint – zum Beispiel ein
 * zweites, ungeduldiges Drücken der Eingabetaste nach dem Hineinziehen der Schlüssel-Datei. Sonst
 * würde das als Antwort auf eine Frage gelten, die noch gar nicht zu sehen war.
 * Wartet, bis 150 ms lang nichts mehr ankommt (höchstens 1,5 Sekunden).
 * @returns {Promise<{verworfen: number, abgebrochen: boolean}>} abgebrochen = darunter war ctrl-C
 */
export async function verwirfVorabEingaben(eingabe, { ruheMs = 150, hoechstensMs = 1500 } = {}) {
  if (!eingabe?.isTTY || typeof eingabe.setRawMode !== 'function') return { verworfen: 0, abgebrochen: false };
  let verworfen = 0;
  let abgebrochen = false;
  const vorher = Boolean(eingabe.isRaw);
  // Im Rohmodus kommt auch eine angefangene, noch nicht abgeschickte Zeile an.
  eingabe.setRawMode(true);
  try {
    await new Promise((fertig) => {
      let ruhe = null;
      let grenze = null;
      const ende = () => { clearTimeout(ruhe); clearTimeout(grenze); eingabe.off('data', verwirf); eingabe.pause(); fertig(); };
      const verwirf = (stueck) => {
        const bytes = Buffer.from(stueck);
        verworfen += bytes.length;
        if (bytes.includes(3)) abgebrochen = true;
        clearTimeout(ruhe);
        ruhe = setTimeout(ende, ruheMs);
      };
      grenze = setTimeout(ende, hoechstensMs);
      ruhe = setTimeout(ende, ruheMs);
      eingabe.on('data', verwirf);
      eingabe.resume();
    });
  } finally {
    eingabe.setRawMode(vorher);
  }
  return { verworfen, abgebrochen };
}

const HILFE = `Baut den iPad-Kurzbefehl „${NAME_DES_KURZBEFEHLS}“ (Anmeldung an ByCS mit der QR-Karte).

  node build-kurzbefehl.mjs <Schlüssel-Datei> [--ausgabe <Ordner>] [--name <Name>] [--signieren | --ohne-signatur]

  <Schlüssel-Datei>  Textdatei, in der der Schul-Schlüssel steht (43 Zeichen), zum Beispiel
                     schul-schluessel-AB12.txt aus dem Kartengenerator. Auch möglich: --schluessel <Datei>
  --ausgabe          Ordner für das Ergebnis (ohne Angabe: Ordner "dist" neben diesem Programm)
  --name             Name des Kurzbefehls, wie er auf dem iPad erscheint (ohne Angabe: ${NAME_DES_KURZBEFEHLS})
  --signieren        ohne Rückfrage signieren (nötig, wenn das Programm nicht in einem Terminal läuft)
  --ohne-signatur    nur bauen, nicht signieren (die Datei lässt sich dann nicht auf iPads laden)

Ohne --signieren und ohne --ohne-signatur fragt das Programm im Terminal nach. Signiert wird nur,
wenn Sie „ja“ eintippen. Läuft das Programm nicht in einem Terminal, wird ohne --signieren nicht signiert.

Achtung: Das Ergebnis enthält den Schul-Schlüssel. Die Dateien bitte nicht ins Internet stellen
und nicht per E-Mail verschicken. Wie es weitergeht, steht in ANLEITUNG.md.

Gut zu wissen: ${HINWEIS_SIGNIEREN}`;

/**
 * @param {string[]} argumente
 * @param {{aus?: (text: string) => void, fehler?: (text: string) => void, frage?: ((text: string) => Promise<string>) | null}} [ein_aus]
 *   frage = stellt eine Rückfrage und liefert die Antwort. Fehlt sie (Aufruf ohne Terminal), wird nicht
 *   gefragt – und dann nur mit --signieren signiert.
 */
export async function kommandozeile(argumente, { aus: ausRoh = console.log, fehler: fehlerRoh = console.error, frage = null } = {}) {
  // Sobald der Schlüssel bekannt ist, läuft jede Ausgabe durch diesen Filter: Kein Stück des Schlüssels
  // erscheint auf dem Bildschirm – auch nicht in einem Ordner- oder Dateinamen oder in der Meldung
  // eines anderen Programms.
  let schluessel = null;
  const sicher = (text) => (schluessel ? ohneSchluessel(text, schluessel) : String(text));
  const aus = (text) => ausRoh(sicher(text));
  const fehler = (text) => fehlerRoh(sicher(text));

  const mitWert = new Set(['--ausgabe', '--name', '--schluessel']);
  const schalter = new Set(['--ohne-signatur', '--signieren', '--hilfe', '--help', '-h']);
  const optionen = {};
  const frei = [];
  for (let i = 0; i < argumente.length; i++) {
    const a = argumente[i];
    if (mitWert.has(a)) {
      if (i + 1 >= argumente.length) { fehler(`Nach ${a} fehlt die Angabe.\n\n${HILFE}`); return 2; }
      optionen[a] = argumente[++i];
    } else if (schalter.has(a)) {
      optionen[a] = true;
    } else if (a.startsWith('--')) {
      // Die Angabe wird absichtlich nicht wiederholt – es könnte ein versehentlich eingetippter Schlüssel sein.
      fehler(`Eine der Angaben (sie beginnt mit „--“) kenne ich nicht.\n\n${HILFE}`); return 2;
    } else {
      frei.push(a);
    }
  }
  if (optionen['--hilfe'] || optionen['--help'] || optionen['-h'] || argumente.length === 0) { aus(HILFE); return 0; }
  const schluesselDatei = optionen['--schluessel'] ?? frei[0];
  if (!schluesselDatei || frei.length > (optionen['--schluessel'] ? 0 : 1)) {
    fehler(`Bitte genau eine Schlüssel-Datei angeben.\n\n${HILFE}`); return 2;
  }
  if (optionen['--signieren'] && optionen['--ohne-signatur']) {
    fehler(`Bitte nur eine der beiden Angaben verwenden: --signieren oder --ohne-signatur.\n\n${HILFE}`); return 2;
  }

  let ergebnis;
  // Warum nicht signiert wird: OHNE_SIGNATUR (--ohne-signatur), ABGELEHNT (keine Zustimmung im Terminal),
  // KEIN_TERMINAL (keine Rückfrage möglich und kein --signieren)
  let ohneSignaturWeil = null;
  try {
    schluessel = await leseSchluesselDatei(schluesselDatei);
    let signieren = false;
    if (optionen['--ohne-signatur']) {
      ohneSignaturWeil = 'OHNE_SIGNATUR';
    } else if (optionen['--signieren']) {
      // Ausdrücklich gewünscht. Trotzdem vorher sagen, was dabei passiert.
      aus(`Der Kurzbefehl wird signiert (Angabe --signieren). ${HINWEIS_SIGNIEREN}`);
      aus('');
      signieren = true;
    } else if (frage) {
      // Vor dem Signieren sagen, was dabei passiert – und nur mit ausdrücklichem „ja“ signieren.
      aus(`Damit iPads den Kurzbefehl annehmen, muss er signiert werden. ${HINWEIS_SIGNIEREN}`);
      signieren = await frageZustimmung(frage, aus);
      if (!signieren) ohneSignaturWeil = 'ABGELEHNT';
      aus('');
    } else {
      ohneSignaturWeil = 'KEIN_TERMINAL';
    }
    ergebnis = await baue({ schluessel, ausgabe: optionen['--ausgabe'] ?? STANDARD_AUSGABE, name: optionen['--name'] ?? NAME_DES_KURZBEFEHLS, signieren });
  } catch (f) {
    // Nur eigene, vorbereitete Meldungen zeigen – in anderen Fehlertexten könnte zu viel stehen.
    fehler(`Das hat nicht geklappt: ${f instanceof BauFehler ? f.message : `unerwarteter Fehler (${f?.name ?? 'Fehler'}). Bitte die Dateien im Ordner kurzbefehl prüfen.`}`);
    return 1;
  }

  const { kennung, name, dateien, signatur } = ergebnis;
  aus(`Kurzbefehl „${name}“ gebaut (Schlüssel-Kennung ${kennung}).`);
  if (signatur.ok) {
    aus('');
    aus('Fertig und signiert. Diese Datei kommt auf die iPads (zum Beispiel per AirDrop):');
    aus(`  ${dateien.signiert}`);
    aus('');
    aus('Außerdem liegen bereit:');
    aus(`  ${dateien.skript}   (Skript zum Einfügen, falls der Kurzbefehl von Hand gebaut wird)`);
    aus(`  ${dateien.unsigniert}   (Fassung vor dem Signieren)`);
  } else {
    const uebersprungen = signatur.grund === 'NICHT_VERSUCHT';
    const erklaerung = {
      OHNE_SIGNATUR: 'Das Signieren wurde auf Wunsch übersprungen (--ohne-signatur). Es wurde nichts an Apple geschickt.',
      ABGELEHNT: 'Es wurde nicht mit „ja“ geantwortet – deshalb wurde nichts an Apple geschickt.',
      KEIN_TERMINAL: 'Das Programm läuft nicht in einem Terminal-Fenster und kann deshalb nicht nachfragen. Ohne die Angabe --signieren wird dann nicht signiert, weil dabei eine Kopie des Kurzbefehls samt Schul-Schlüssel an Apple geht. Es wurde nichts an Apple geschickt.',
    }[ohneSignaturWeil] ?? signatur.erklaerung;
    const nochmal = {
      OHNE_SIGNATUR: '  a) Doch signieren – denselben Befehl ohne --ohne-signatur noch einmal ausführen und bei der Frage „ja“ eintippen.',
      KEIN_TERMINAL: '  a) Doch signieren – den Befehl in einem Terminal-Fenster ausführen und bei der Frage „ja“ eintippen, oder --signieren anhängen.',
    }[ohneSignaturWeil] ?? '  a) Doch signieren – denselben Befehl noch einmal ausführen und bei der Frage „ja“ eintippen.';
    aus('');
    aus(uebersprungen ? 'NICHT signiert:' : 'ACHTUNG – das Signieren hat nicht geklappt:');
    aus(uebersprungen ? erklaerung : signatur.erklaerung);
    aus('');
    aus('Der Kurzbefehl wurde trotzdem gebaut, aber iPads nehmen eine unsignierte Datei nicht an:');
    aus(`  ${dateien.unsigniert}`);
    aus('So geht es weiter (eine der beiden Möglichkeiten):');
    aus(uebersprungen ? nochmal : '  a) Später noch einmal versuchen – denselben Befehl einfach erneut ausführen.');
    aus('  b) Den Kurzbefehl auf einem iPad von Hand bauen. Das Skript dafür liegt hier:');
    aus(`     ${dateien.skript}`);
    aus('     Die Schritte stehen in ANLEITUNG.md, Abschnitt 3.');
  }
  aus('');
  aus('Achtung: Diese Dateien enthalten den Schul-Schlüssel. Bitte nicht ins Internet stellen, nicht per E-Mail');
  aus('verschicken und nach dem Einrichten der iPads wieder löschen oder sicher verwahren.');
  return signatur.ok || signatur.grund === 'NICHT_VERSUCHT' ? 0 : 3;
}

// Vergleich der echten Pfade: Liegt der Ordner hinter einem Verweis (z. B. /var -> /private/var), soll das Programm trotzdem laufen.
const echterPfad = (p) => { try { return realpathSync(p); } catch { return path.resolve(p); } };
if (process.argv[1] && echterPfad(process.argv[1]) === echterPfad(fileURLToPath(import.meta.url))) {
  // Rückfragen gibt es nur, wenn ein Mensch am Terminal sitzt – nicht, wenn ein anderes Programm dieses hier startet.
  let frage = null;
  if (process.stdin.isTTY && process.stdout.isTTY) {
    frage = async (text) => {
      // Nur was NACH dem Erscheinen der Frage getippt wird, zählt als Antwort.
      const vorab = await verwirfVorabEingaben(process.stdin);
      if (vorab.abgebrochen) throw new Error('vor der Frage abgebrochen');
      const eingabe = createInterface({ input: process.stdin, output: process.stdout });
      try { return await eingabe.question(text); } finally { eingabe.close(); }
    };
  }
  process.exitCode = await kommandozeile(process.argv.slice(2), { frage });
}
