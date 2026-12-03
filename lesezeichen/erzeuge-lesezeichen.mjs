#!/usr/bin/env node
// Erzeugt aus dem lesbaren Quelltext (bycs-lesezeichen.src.js) und einem Schul-Schlüssel den Text
// für das Lesezeichen – PROTOTYP zur Machbarkeitsstudie, siehe BEWERTUNG.md.
//
// Aufruf:   node erzeuge-lesezeichen.mjs --schluessel <Datei mit dem Schul-Schlüssel> [--ausgabe <Ordner>]
//
// Ergebnis (im Ordner "ausgabe", wenn nichts anderes angegeben ist):
//   lesezeichen.txt               der Lesezeichen-Text (eine einzige lange Zeile, beginnt mit "javascript:")
//   lesezeichen-einrichten.html   eine Seite mit Anleitung und einem Knopf zum Ziehen in die Lesezeichen-Leiste
//
// ACHTUNG: Beide Dateien enthalten den Schul-Schlüssel im Klartext – das liegt in der Natur eines
// Lesezeichens und ist einer der Hauptgründe für die zurückhaltende Bewertung. Auf dem Bildschirm
// gibt dieses Skript den Schlüssel nie aus, nur seine vierstellige Kennung.

import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { istSchluesselGueltig, schluesselKennung } from '../shared/bycs-karte.js';
import { LOGIN_HOST } from '../shared/login-fill.js';

const HIER = path.dirname(fileURLToPath(import.meta.url));
const QUELLTEXT = path.join(HIER, 'bycs-lesezeichen.src.js');

/**
 * Firefox speichert keine längeren Lesezeichen-Adressen (Quelltext von Firefox: DB_URL_LENGTH_MAX in
 * toolkit/components/places/PlacesUtils.sys.mjs). Chrome und Edge erlauben bis zu 2 MiB (url::kMaxURLChars).
 * Für Safari wurde keine dokumentierte Grenze gefunden – nicht geprüft.
 */
export const GRENZE_FIREFOX = 65536;
export const NAME_DES_LESEZEICHENS = 'ByCS-Karte';
export const HINWEIS_FREMDE_SEITE = 'Das ist nicht die ByCS-Anmeldeseite.\n\nBitte zuerst die Lernplattform öffnen. Sobald die Anmeldeseite (auth.bycs.de) zu sehen ist, noch einmal auf dieses Lesezeichen klicken.';

const nurAscii = (text) => text.replace(/[^\x20-\x7e]/g, (z) => `\\u${z.charCodeAt(0).toString(16).padStart(4, '0')}`);

/**
 * Die Wächter-Zeile steht ganz vorn im Lesezeichen und läuft als Allererstes: Ist die offene Seite
 * nicht https://auth.bycs.de, gibt es nur einen Hinweis – der Rest des Lesezeichens (Kamera,
 * Entschlüsselung, Schul-Schlüssel) wird dann gar nicht erst ausgeführt.
 * Sie benutzt absichtlich nur `location` (kann eine Seite nicht fälschen) und `alert`.
 *
 * `alert` kann eine fremde Seite allerdings durch eine eigene Funktion ersetzen. Ohne den
 * "strengen Modus" (STRENG, ganz am Anfang des Lesezeichens) könnte diese Funktion über
 * `alert.caller` bzw. den Aufrufstapel an den gesamten Quelltext des Lesezeichens kommen – samt
 * Schul-Schlüssel. Das wurde mit einer Test-Falle nachgewiesen (Chromium und WebKit); der strenge
 * Modus verhindert es (Test "eine fremde Seite kann … nicht herauslesen").
 */
export function waechterZeile() {
  return `if(location.protocol!=="https:"||location.host!==${JSON.stringify(LOGIN_HOST)}){alert(${nurAscii(JSON.stringify(HINWEIS_FREMDE_SEITE))});return}`;
}

/** Steht als allererste Anweisung im Lesezeichen: macht das ganze Programm "streng" (siehe oben). */
export const STRENG = '"use strict";';

/**
 * Macht aus JavaScript-Text den Adress-Teil eines Lesezeichens. Kodiert wird nur, was sonst
 * verloren ginge oder Ärger macht: "%" (würde vom Browser als Kodierung gelesen), Leerraum und
 * Zeilenumbrüche (werden sonst entfernt), "#" sowie Anführungszeichen und spitze Klammern.
 * Alles andere bleibt, wie es ist – sonst würde das Lesezeichen für Firefox zu lang.
 */
export function kodiere(code) {
  if (/[^\x00-\x7f]/.test(code)) throw new Error('Interner Fehler: Das Lesezeichen enthält Zeichen außerhalb von ASCII.');
  return code.replace(/[%\x00-\x20\x7f#"<>`]/g, (z) => `%${z.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
}

/** Sucht den Schul-Schlüssel im Inhalt einer Datei (genau ein Schlüssel muss darin stehen). */
export function leseSchluessel(inhalt) {
  const kandidaten = String(inhalt).match(/(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g) ?? [];
  const gefunden = [...new Set(kandidaten.filter(istSchluesselGueltig))];
  if (gefunden.length !== 1) {
    throw new Error(gefunden.length === 0
      ? 'In der Datei wurde kein Schul-Schlüssel gefunden (erwartet wird ein Text aus genau 43 Zeichen).'
      : 'In der Datei stehen mehrere verschiedene Schlüssel – es darf nur einer sein.');
  }
  return gefunden[0];
}

/**
 * Baut das Lesezeichen.
 * @param {{schluessel: string, wartezeitSekunden?: number}} einstellungen
 * @returns {Promise<{url: string, zeichen: number, kennung: string, passtInFirefox: boolean}>}
 *   `url` ist der komplette Lesezeichen-Text (enthält den Schul-Schlüssel!), `kennung` die ungefährliche Kurz-Kennung.
 */
export async function erzeugeLesezeichen({ schluessel, wartezeitSekunden = 60 } = {}) {
  if (!istSchluesselGueltig(schluessel)) throw new Error('Der Schul-Schlüssel ist ungültig (erwartet werden 43 Zeichen).');
  const wartezeitMs = Math.round(Number(wartezeitSekunden) * 1000);
  if (!(wartezeitMs >= 500 && wartezeitMs <= 600000)) throw new Error('Die Wartezeit muss zwischen 0,5 und 600 Sekunden liegen.');
  const kennung = await schluesselKennung(schluessel);

  const ergebnis = await build({
    entryPoints: [QUELLTEXT],
    bundle: true,
    minify: true,
    format: 'iife',
    write: false,
    charset: 'ascii',
    legalComments: 'none',
    logLevel: 'silent',
    target: ['chrome100', 'edge100', 'firefox102', 'safari15.4'],
    define: {
      __SCHUL_SCHLUESSEL__: JSON.stringify(schluessel.trim()),
      __SCHLUESSEL_KENNUNG__: JSON.stringify(kennung),
      __WARTEZEIT_MS__: String(wartezeitMs),
    },
    // Reihenfolge im fertigen Lesezeichen: strenger Modus, Wächter-Zeile, dann erst das eigentliche Programm.
    banner: { js: `${STRENG}void(()=>{${waechterZeile()}/*! Enthaelt die Bibliothek "qr" (c) Paul Miller, ZXing authors - Lizenz MIT oder Apache-2.0 */` },
    footer: { js: '})();' },
  });
  const url = `javascript:${kodiere(ergebnis.outputFiles[0].text.trim())}`;
  return { url, zeichen: url.length, kennung, passtInFirefox: url.length <= GRENZE_FIREFOX };
}

const htmlText = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Seite mit Anleitung und dem Knopf, den man in die Lesezeichen-Leiste zieht. Enthält den Schul-Schlüssel! */
export function einrichtungsSeite({ url, zeichen, kennung, passtInFirefox }) {
  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>ByCS-Karte: Lesezeichen einrichten (Prototyp)</title>
<style>
  body { font: 17px/1.5 system-ui, sans-serif; color: #1a1a1a; background: #f6f6f3; margin: 0; padding: 24px 16px; }
  main { max-width: 720px; margin: 0 auto; }
  h1 { font-size: 26px; margin: 0 0 4px; }
  h2 { font-size: 19px; margin: 28px 0 8px; }
  .warnung { background: #fff3cd; border: 1px solid #c9a227; border-radius: 10px; padding: 12px 16px; margin: 16px 0; }
  .knopf { display: inline-block; padding: 12px 26px; border-radius: 10px; background: #0b5cad; color: #fff; font-weight: 700; text-decoration: none; cursor: grab; }
  .mitte { text-align: center; margin: 20px 0; }
  li { margin: 6px 0; }
  .klein { font-size: 14px; color: #555; }
  kbd { border: 1px solid #999; border-radius: 4px; padding: 0 5px; background: #fff; font: inherit; }
</style>
</head>
<body>
<main>
  <h1>ByCS-Karte: Lesezeichen einrichten</h1>
  <p class="klein">Prototyp zur Machbarkeitsstudie – bitte zuerst die Datei BEWERTUNG.md lesen.</p>

  <div class="warnung">
    <strong>Diese Seite enthält den Schul-Schlüssel.</strong> Bitte nicht ins Internet stellen, nicht per E-Mail
    verschicken und nicht an Schülerinnen und Schüler weitergeben. Wer diese Seite oder das fertige Lesezeichen
    hat, kann zusammen mit einer (auch nur fotografierten) Karte Kennung und Passwort im Klartext lesen.
  </div>

  <h2>1. Lesezeichen-Leiste einblenden</h2>
  <ul>
    <li>Chrome und Edge: <kbd>Strg</kbd> + <kbd>Umschalt</kbd> + <kbd>B</kbd> (am Mac: <kbd>cmd</kbd> + <kbd>Umschalt</kbd> + <kbd>B</kbd>)</li>
    <li>Firefox: <kbd>Strg</kbd> + <kbd>Umschalt</kbd> + <kbd>B</kbd> (am Mac: <kbd>cmd</kbd> + <kbd>Umschalt</kbd> + <kbd>B</kbd>)</li>
    <li>Safari: Menü „Darstellung“ → „Favoritenleiste einblenden“</li>
  </ul>

  <h2>2. Diesen Knopf mit der Maus in die Lesezeichen-Leiste ziehen</h2>
  <p class="mitte"><a class="knopf" href="${htmlText(url)}">${htmlText(NAME_DES_LESEZEICHENS)}</a></p>
  <p class="klein">Nicht anklicken, sondern ziehen. (Ein Klick hier zeigt nur den Hinweis „Das ist nicht die
    ByCS-Anmeldeseite“ – daran sieht man, dass das Lesezeichen auf fremden Seiten nichts tut.)
    Klappt das Ziehen nicht: ein neues Lesezeichen von Hand anlegen und als Adresse den kompletten Inhalt der
    Datei <em>lesezeichen.txt</em> einfügen.</p>

  <h2>3. So wird es benutzt</h2>
  <ol>
    <li>Die Lernplattform öffnen, bis die ByCS-Anmeldeseite (Kennung und Passwort) zu sehen ist.</li>
    <li>In der Lesezeichen-Leiste auf „${htmlText(NAME_DES_LESEZEICHENS)}“ klicken.</li>
    <li>Beim ersten Mal fragt der Browser, ob <em>auth.bycs.de</em> die Kamera benutzen darf: „Zulassen“ wählen.</li>
    <li>Die Karte vor die Kamera halten. Die Anmeldung wird einmal abgeschickt.</li>
  </ol>

  <p class="klein">Schlüssel-Kennung: <strong>${htmlText(kennung)}</strong> · Länge des Lesezeichens: ${zeichen.toLocaleString('de-DE')} Zeichen${passtInFirefox ? '' : ' – <strong>zu lang für Firefox</strong>'}
    · enthält die Bibliothek „qr“ von Paul Miller (Lizenz MIT oder Apache 2.0).</p>
</main>
</body>
</html>
`;
}

// ---------- Aufruf von der Kommandozeile ----------

const HILFE = `Erzeugt das Lesezeichen für die ByCS-Anmeldung mit Karte (Prototyp).

  node erzeuge-lesezeichen.mjs --schluessel <Datei> [--ausgabe <Ordner>]

  --schluessel  Textdatei, in der der Schul-Schlüssel steht (43 Zeichen)
  --ausgabe     Ordner für das Ergebnis (ohne Angabe: Ordner "ausgabe" neben diesem Skript)

Achtung: Das Ergebnis enthält den Schul-Schlüssel im Klartext.`;

async function kommandozeile(argumente) {
  const wert = (name) => { const i = argumente.indexOf(name); return i >= 0 ? argumente[i + 1] : undefined; };
  if (argumente.includes('--hilfe') || argumente.includes('--help') || argumente.length === 0) { console.log(HILFE); return 0; }
  const schluesselDatei = wert('--schluessel');
  if (!schluesselDatei) { console.error('Es fehlt die Angabe --schluessel <Datei>.\n\n' + HILFE); return 2; }
  const ordner = path.resolve(wert('--ausgabe') ?? path.join(HIER, 'ausgabe'));

  let inhalt;
  try { inhalt = await readFile(schluesselDatei, 'utf8'); } catch { console.error(`Die Schlüssel-Datei konnte nicht gelesen werden: ${schluesselDatei}`); return 1; }
  let fertig;
  try { fertig = await erzeugeLesezeichen({ schluessel: leseSchluessel(inhalt) }); } catch (fehler) { console.error(`Das hat nicht geklappt: ${fehler.message}`); return 1; }

  await mkdir(ordner, { recursive: true });
  const textDatei = path.join(ordner, 'lesezeichen.txt');
  const seitenDatei = path.join(ordner, 'lesezeichen-einrichten.html');
  // 0o600: nur für das eigene Benutzerkonto lesbar (wirkt auf Mac und Linux)
  await writeFile(textDatei, fertig.url, { mode: 0o600 });
  await writeFile(seitenDatei, einrichtungsSeite(fertig), { mode: 0o600 });

  console.log(`Lesezeichen erzeugt (Schlüssel-Kennung ${fertig.kennung}, ${fertig.zeichen.toLocaleString('de-DE')} Zeichen).`);
  console.log(`  Seite zum Einrichten: ${seitenDatei}`);
  console.log(`  Reiner Text:          ${textDatei}`);
  if (!fertig.passtInFirefox) console.log(`Hinweis: Mit mehr als ${GRENZE_FIREFOX.toLocaleString('de-DE')} Zeichen ist es zu lang für Firefox.`);
  console.log('Achtung: Beide Dateien enthalten den Schul-Schlüssel. Bitte nicht ins Internet stellen und nicht per E-Mail verschicken.');
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await kommandozeile(process.argv.slice(2));
}
