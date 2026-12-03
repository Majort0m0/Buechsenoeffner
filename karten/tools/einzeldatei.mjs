// Baut die Einzeldatei des Kartengenerators: einzeldatei/ByCS-Kartengenerator.html
// Aufruf (im Ordner karten/):  npm run einzeldatei
//
// Die Einzeldatei ist dieselbe App wie im Ordner webapp/ – nur steckt alles in einer einzigen HTML-Datei:
// Programmtext (mit esbuild gebündelt), Stylesheets, der QR-Leser jsQR, die 50 Bilder der Bildzeichen (als
// data:-Adressen, eingebunden nur als <img>), die Symbole und die Beschreibung für den Home-Bildschirm.
// So lässt sie sich per Doppelklick öffnen (file://), auf einen USB-Stick legen oder auf einen Webserver stellen.
//
// Grundsätze:
//   - Quelle ist der Ordner webapp/. Wo die Einzeldatei etwas anders machen muss, steht das unten in ERSETZUNGEN
//     (Programmtext) bzw. in baueHtml() (Seite) – jede Stelle muss genau einmal gefunden werden, sonst bricht der
//     Bau mit einer Meldung ab. So fällt sofort auf, wenn sich die Web-App so ändert, dass die Einzeldatei nachziehen muss.
//   - Der Bau ist deterministisch: zweimal bauen ergibt dieselben Bytes (keine Uhrzeit, keine Zufallswerte).
//     Ein Test (test/statisch.test.mjs) baut die Datei im Speicher und vergleicht sie mit der abgelegten.
//   - Die strengen Regeln (Content-Security-Policy) erlauben nur genau die eingebetteten Skripte und Stile
//     (über ihre SHA-256-Prüfsummen) – kein 'unsafe-inline', kein 'unsafe-eval'.
//   - In der Datei steht keine Adresse nach außen (einzige Ausnahme: der Name des SVG-Formats, der nie aufgerufen wird).
//     Die Lizenzhinweise nennen ihre Web-Adressen deshalb ohne „https://“.

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

import { BILDZEICHEN } from '../webapp/js/bildzeichen.js';

const KARTEN = fileURLToPath(new URL('../', import.meta.url));
const WEBAPP = join(KARTEN, 'webapp');
const EIGENES = join(KARTEN, 'tools', 'einzeldatei');

export const DATEINAME = 'ByCS-Kartengenerator.html';
export const ZIEL = join(KARTEN, 'einzeldatei', DATEINAME);

const lies = (...teile) => readFileSync(join(...teile), 'utf8');
const liesBytes = (...teile) => readFileSync(join(...teile));

/** Der einzige Name einer "Adresse", der in der Datei vorkommen darf: das SVG-Format (wird nie aufgerufen). */
export const SVG_NAMENSRAUM = 'http://www.w3.org/2000/svg';

// ---------------------------------------------------------------------------------------------
// Änderungen am Programmtext der Web-App – nur für die Einzeldatei, die Dateien in webapp/ bleiben unverändert
// ---------------------------------------------------------------------------------------------

export const ERSETZUNGEN = [
  {
    datei: 'js/karte.js',
    grund: 'Die Bilder der Bildzeichen stecken als data:-Adresse in der Datei (weiterhin nur als <img>).',
    alt: "import { el } from './hilfen.js';",
    neu: "import { el } from './hilfen.js';\nimport { bildzeichenAdresse } from 'einzeldatei:bildzeichen';",
  },
  {
    datei: 'js/karte.js',
    grund: 'Die Bilder der Bildzeichen stecken als data:-Adresse in der Datei (weiterhin nur als <img>).',
    alt: 'src: `bildzeichen/${b.datei}`',
    neu: 'src: bildzeichenAdresse(b.datei)',
  },
  {
    datei: 'js/scanner.js',
    grund: 'Der QR-Leser ist eingebaut (tools/einzeldatei/qr-leser.js) – es gibt nichts nachzuladen.',
    alt: "skript.src = new URL('../vendor/jsQR.js', import.meta.url).href;",
    neu: 'misslungen(); return; // Einzeldatei: jsQR ist eingebaut, eine Datei zum Nachladen gibt es nicht',
  },
  {
    datei: 'js/schluessel.js',
    grund: 'Im Browser speichern nur bei http:// oder https:// auf diesem Computer – als Datei geöffnet (file://) nie, '
      + 'auch nicht bei einer Adresse wie file://127.0.0.1/…: Dort teilen sich in Chrome und Edge alle Dateien einen Speicher.',
    alt: "try { return NUR_DIESER_COMPUTER.has(String(globalThis.location?.hostname ?? '')); } catch { return false; }",
    neu: "try { return /^https?:$/.test(String(globalThis.location?.protocol ?? '')) && NUR_DIESER_COMPUTER.has(String(globalThis.location?.hostname ?? '')); } catch { return false; }",
  },
  {
    datei: 'js/ui-schluessel.js',
    grund: 'Als Datei geöffnet: eigene kurze Erklärung, warum der Schlüssel nicht gespeichert wird.',
    alt: "$('#schluessel-merken-web').hidden = darfSpeichern;",
    neu: "const alsDatei = location.protocol === 'file:';\n  $('#schluessel-merken-web').hidden = darfSpeichern || alsDatei;\n  $('#schluessel-merken-datei').hidden = darfSpeichern || !alsDatei;",
  },
  {
    datei: 'js/main.js',
    grund: 'Neben der Einzeldatei gibt es keine Start-Dateien.',
    alt: "'So geht es: Starten Sie den Kartengenerator am Mac mit „Kartengenerator starten.command“ oder unter Windows mit „Kartengenerator starten.bat“. Oder bitten Sie",
    neu: "'So geht es: Speichern Sie die Datei „ByCS-Kartengenerator.html“ auf diesem Computer und öffnen Sie sie dort mit einem Doppelklick. Oder bitten Sie",
  },
  {
    datei: 'js/ui-druck.js',
    grund: 'Einen Ordner „webapp“ gibt es bei der Einzeldatei nicht.',
    alt: "Hilft das nicht, wurde der Ordner '\n        + '„webapp“ vermutlich nicht vollständig kopiert.'",
    neu: "Hilft das nicht, ist die Datei '\n        + 'vermutlich unvollständig – bitte holen Sie sie noch einmal.'",
  },
];

/** Genau eine Stelle ersetzen – sonst abbrechen (dann hat sich die Web-App geändert, und die Einzeldatei muss nachziehen). */
function ersetzeGenau(text, alt, neu, wo) {
  const anzahl = typeof alt === 'string' ? text.split(alt).length - 1 : [...text.matchAll(new RegExp(alt.source, `${alt.flags.replace('g', '')}g`))].length;
  if (anzahl !== 1) {
    throw new Error(`Einzeldatei: In ${wo} wurde die Stelle ${anzahl === 0 ? 'nicht' : `${anzahl}-mal statt einmal`} gefunden: ${String(alt).slice(0, 120)}`);
  }
  return text.replace(alt, () => neu);
}

// ---------------------------------------------------------------------------------------------
// Eingebettete Inhalte
// ---------------------------------------------------------------------------------------------

/** SVG als data:-Adresse (Prozent-Kodierung: Beim Zurückwandeln entstehen genau die Bytes der Datei). */
export const svgAdresse = (svg) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
const pngAdresse = (bytes) => `data:image/png;base64,${bytes.toString('base64')}`;

/** Die 50 Bilder als kleines Modul: Dateiname -> data:-Adresse (Reihenfolge = Nummern 1–50). */
function bildzeichenModul() {
  const zeilen = BILDZEICHEN.map((b) => `  ${JSON.stringify(b.datei)}: ${JSON.stringify(svgAdresse(lies(WEBAPP, 'bildzeichen', b.datei)))},`);
  return [
    '// Die 50 Bilder der Bildzeichen (Twemoji, CC BY 4.0) – Inhalt der Dateien in webapp/bildzeichen/, unverändert.',
    'const ADRESSEN = {',
    ...zeilen,
    '};',
    'export function bildzeichenAdresse(datei) {',
    '  return Object.prototype.hasOwnProperty.call(ADRESSEN, datei) ? ADRESSEN[datei] : "";',
    '}',
    '',
  ].join('\n');
}

/** esbuild-Erweiterung: Änderungen aus ERSETZUNGEN anwenden und das Modul mit den Bildern bereitstellen. */
function einzeldateiErweiterung() {
  const jeDatei = new Map();
  for (const e of ERSETZUNGEN) jeDatei.set(join(WEBAPP, e.datei), [...(jeDatei.get(join(WEBAPP, e.datei)) ?? []), e]);
  const angewendet = new Set();
  return {
    angewendet,
    plugin: {
      name: 'einzeldatei',
      setup(build) {
        build.onResolve({ filter: /^einzeldatei:bildzeichen$/ }, () => ({ path: 'bildzeichen', namespace: 'einzeldatei' }));
        build.onLoad({ filter: /.*/, namespace: 'einzeldatei' }, () => ({ contents: bildzeichenModul(), loader: 'js', resolveDir: EIGENES }));
        build.onLoad({ filter: /\.js$/ }, (args) => {
          if (args.path === join(WEBAPP, 'vendor', 'jsQR.js')) {
            // jsQR ist ein "UMD"-Skript für alle Umgebungen. Unverändert eingebaut, nur in eine Funktion gehüllt, die ihm
            // die gewohnten Namen module und exports gibt – so liefert es sich als Ergebnis ab, statt etwas zu laden.
            const jsqr = readFileSync(args.path, 'utf8');
            angewendet.add('jsQR');
            return {
              contents: [
                '// webapp/vendor/jsQR.js (unverändert), als Modul verpackt',
                'const module = { exports: {} };',
                '(function (module, exports, define) {',
                jsqr.trimEnd(),
                '}).call(globalThis, module, module.exports, undefined);',
                'export default module.exports;',
                '',
              ].join('\n'),
              loader: 'js',
            };
          }
          const liste = jeDatei.get(args.path);
          if (!liste) return undefined;
          let text = readFileSync(args.path, 'utf8');
          for (const e of liste) {
            text = ersetzeGenau(text, e.alt, e.neu, `webapp/${e.datei}`);
            angewendet.add(e);
          }
          return { contents: text, loader: 'js' };
        });
      },
    },
  };
}

/** Den Programmtext der App bündeln (ein einziges Modul, ohne Verweise auf andere Dateien). */
async function buendle() {
  const { plugin, angewendet } = einzeldateiErweiterung();
  const ergebnis = await esbuild.build({
    entryPoints: [join(EIGENES, 'einstieg.js')],
    absWorkingDir: KARTEN,
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    target: 'esnext', // nichts umschreiben: Der Programmtext läuft in denselben Browsern wie die Web-App
    charset: 'utf8',
    legalComments: 'none', // die Lizenzhinweise stehen vollständig im Kopf und im Fuß der Seite
    minify: false, // lesbar lassen, damit man nachprüfen kann, was in der Datei steckt
    sourcemap: false,
    logLevel: 'silent',
    plugins: [plugin],
  });
  if (ergebnis.warnings.length) throw new Error(`Einzeldatei: esbuild warnt: ${ergebnis.warnings.map((w) => w.text).join('; ')}`);
  if (angewendet.size !== ERSETZUNGEN.length + 1) throw new Error('Einzeldatei: Nicht alle Ersetzungen wurden angewendet – wird eine Datei nicht mehr gebraucht?');
  const dateien = ergebnis.outputFiles;
  if (dateien.length !== 1) throw new Error(`Einzeldatei: esbuild lieferte ${dateien.length} Dateien statt einer`);
  return dateien[0].text;
}

/** Die Stylesheets der Web-App (in derselben Reihenfolge) plus die Zusätze der Einzeldatei. */
function stile() {
  const karte = lies(WEBAPP, 'css', 'karte.css');
  const zeichensatz = '@charset "UTF-8";\n';
  if (!karte.startsWith(zeichensatz)) throw new Error('Einzeldatei: karte.css beginnt nicht mehr mit @charset – bitte stile() anpassen');
  return [
    '/* css/app.css */', lies(WEBAPP, 'css', 'app.css').trimEnd(),
    '/* css/karte.css (ohne @charset – in einer Seite gilt deren Zeichensatz) */', karte.slice(zeichensatz.length).trimEnd(),
    '/* nur in der Einzeldatei */', lies(EIGENES, 'zusatz.css').trimEnd(),
  ].join('\n') + '\n';
}

/** Beschreibung für "Zum Home-Bildschirm" / "Installieren" – ohne start_url und scope (siehe README: relativ geht nicht). */
function manifestAdresse() {
  const m = JSON.parse(lies(WEBAPP, 'manifest.json'));
  const eingebettet = {
    name: m.name,
    short_name: m.short_name,
    description: m.description,
    lang: m.lang,
    dir: m.dir,
    display: m.display,
    background_color: m.background_color,
    theme_color: m.theme_color,
    icons: m.icons.map((s) => ({
      ...s,
      src: s.type === 'image/svg+xml' ? svgAdresse(lies(WEBAPP, s.src)) : pngAdresse(liesBytes(WEBAPP, s.src)),
    })),
  };
  return `data:application/manifest+json;base64,${Buffer.from(JSON.stringify(eingebettet), 'utf8').toString('base64')}`;
}

// ---------------------------------------------------------------------------------------------
// Lizenzen
// ---------------------------------------------------------------------------------------------

const ohneSchema = (text) => text.replace(/\b(?:https?|ftp):\/\//g, '');

const MIT_LIZENZ = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.`;

function versionVon(paket) {
  return JSON.parse(lies(KARTEN, 'node_modules', paket, 'package.json')).version;
}

/** Kurze Hinweise (für den Kommentar am Anfang der Datei) */
function lizenzKurz() {
  return [
    `Bilder der Bildzeichen: Twemoji, Copyright Twitter, Inc. und weitere Mitwirkende, Lizenz CC BY 4.0`,
    `  (Creative Commons Namensnennung 4.0 International, creativecommons.org/licenses/by/4.0/).`,
    `QR-Leser: jsQR ${versionVon('jsqr')}, Cosmo Wolfe und weitere Mitwirkende, Apache License 2.0.`,
    `QR-Erzeugung: qrcode-generator ${versionVon('qrcode-generator')}, Copyright (c) 2009 Kazuhiko Arase, MIT-Lizenz.`,
    'Die vollständigen Lizenztexte stehen im Fuß der Seite unter „Lizenztexte“.',
  ].join('\n');
}

/** Vollständige Texte (für den aufklappbaren Kasten im Fuß der Seite) */
function lizenzLang() {
  const qrKopf = lies(WEBAPP, 'vendor', 'qrcode-generator.js');
  for (const zeile of ['Copyright (c) 2009 Kazuhiko Arase', 'Licensed under the MIT license', "The word 'QR Code' is registered trademark of"]) {
    if (!qrKopf.includes(zeile)) throw new Error(`Einzeldatei: Lizenzangabe in vendor/qrcode-generator.js nicht gefunden: ${zeile}`);
  }
  return [
    'Web-Adressen sind hier ohne „https://“ wiedergegeben: Diese Datei enthält absichtlich keine aufrufbaren Adressen.',
    '',
    '========================================================================',
    'Bilder der Bildzeichen',
    '========================================================================',
    ohneSchema(lies(WEBAPP, 'bildzeichen', 'LIZENZ.txt')).trim(),
    '',
    '========================================================================',
    `QR-Leser: jsQR ${versionVon('jsqr')} (Cosmo Wolfe und weitere Mitwirkende) – Apache License 2.0`,
    'Unverändert eingebaut.',
    '========================================================================',
    ohneSchema(lies(WEBAPP, 'vendor', 'jsQR-LIZENZ.txt')).trimEnd(),
    '',
    '========================================================================',
    `QR-Erzeugung: qrcode-generator ${versionVon('qrcode-generator')} – MIT-Lizenz`,
    'Unverändert eingebaut.',
    '========================================================================',
    'QR Code Generator for JavaScript',
    'Copyright (c) 2009 Kazuhiko Arase',
    'Licensed under the MIT license.',
    "The word 'QR Code' is registered trademark of DENSO WAVE INCORPORATED.",
    '',
    MIT_LIZENZ,
  ].join('\n');
}

const htmlText = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------------------------------------------------------------------------------------------
// Die Seite
// ---------------------------------------------------------------------------------------------

export const pruefsumme = (inhalt) => `'sha256-${createHash('sha256').update(inhalt, 'utf8').digest('base64')}'`;

/** Darf dieser Text unverändert zwischen <script> und </script> (bzw. <style>) stehen? */
function pruefeBlock(inhalt, art) {
  if (inhalt.includes('\r')) throw new Error(`Einzeldatei: ${art} enthält Wagenrücklauf-Zeichen (die Prüfsumme stimmte dann nicht)`);
  if (inhalt.includes('\0')) throw new Error(`Einzeldatei: ${art} enthält ein Nullzeichen`);
  const ende = art === 'Stil' ? /<\/style/i : /<\/script|<!--/i;
  if (ende.test(inhalt)) throw new Error(`Einzeldatei: ${art} enthält eine Zeichenfolge, die den Block vorzeitig beenden würde`);
}

/** Die Regeln der Einzeldatei – Skripte und Stile nur über die Prüfsummen genau der eingebetteten Blöcke. */
export function inhaltsregeln({ skripte, stil }) {
  return [
    "default-src 'none'",
    `script-src ${skripte.map(pruefsumme).join(' ')}`,
    `style-src ${pruefsumme(stil)}`,
    'img-src data: blob:',
    "media-src 'none'",
    'manifest-src data:',
    "worker-src 'none'",
    "connect-src 'none'",
    "font-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

function baueHtml({ programm, startwache, stil }) {
  let html = lies(WEBAPP, 'index.html');
  if (html.includes('\r')) throw new Error('Einzeldatei: index.html enthält Wagenrücklauf-Zeichen');
  const ersetze = (alt, neu) => { html = ersetzeGenau(html, alt, neu, 'webapp/index.html'); };

  // Kopf: Erklärung, Lizenzhinweise und Regeln
  ersetze(/<!-- Strenge Regeln für den Browser:[\s\S]*?-->/, [
    '<!-- ByCS-Kartengenerator als Einzeldatei – dieselbe App wie im Ordner karten/webapp, nur alles in einer Datei.',
    '       Erzeugt mit „npm run einzeldatei“ (karten/tools/einzeldatei.mjs). Bitte nicht von Hand ändern: Ein Test vergleicht',
    '       diese Datei mit dem, was das Bau-Skript aus dem Quelltext erzeugt.',
    '',
    '       Strenge Regeln für den Browser (Content-Security-Policy, nächste Zeile): Ausgeführt werden nur genau die',
    '       eingebetteten Skripte und Stile (erkannt an ihrer SHA-256-Prüfsumme); keinerlei Verbindung nach außen',
    "       (connect-src 'none'), keine fremden Skripte, Schriften, Bilder oder Rahmen. Bilder nur aus dieser Datei",
    '       (data:) oder ein Foto, das die Lehrkraft selbst auswählt (blob:; es bleibt im Gerät).',
    "       Das Verbot, die Seite in fremde Seiten einzubetten (frame-ancestors), wirkt in dieser Zeile nicht – das",
    '       übernimmt die App selbst: Eingebettet startet sie nicht.',
    '',
    ...lizenzKurz().split('\n').map((z) => `       ${z}`),
    '  -->',
  ].join('\n'));
  ersetze(/<meta http-equiv="Content-Security-Policy" content="[^"]*">/,
    `<meta http-equiv="Content-Security-Policy" content="${inhaltsregeln({ skripte: [startwache, programm], stil })}">`);

  // Home-Bildschirm und Symbole: eingebettet statt eigener Dateien
  ersetze('<link rel="manifest" href="manifest.json">', `<link rel="manifest" href="${manifestAdresse()}">`);
  ersetze('<link rel="icon" href="icons/icon.svg" type="image/svg+xml">', `<link rel="icon" href="${svgAdresse(lies(WEBAPP, 'icons', 'icon.svg'))}" type="image/svg+xml">`);
  ersetze('<link rel="icon" href="icons/icon-192.png" sizes="192x192" type="image/png">', `<link rel="icon" href="${pngAdresse(liesBytes(WEBAPP, 'icons', 'icon-192.png'))}" sizes="192x192" type="image/png">`);
  ersetze('<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">', `<link rel="apple-touch-icon" href="${pngAdresse(liesBytes(WEBAPP, 'icons', 'apple-touch-icon.png'))}">`);

  // Stile, Startwache und App eingebettet
  ersetze('<link rel="stylesheet" href="css/app.css">\n  <link rel="stylesheet" href="css/karte.css">', `<style>${stil}</style>`);
  ersetze(/\n  <!-- Alle Bausteine der App gleich zu Beginn anfordern[\s\S]*?-->(?:\n  <link rel="modulepreload" href="[^"]+">)+/, '');
  ersetze('<script src="js/startwache.js"></script>', `<script>${startwache}</script>`);
  ersetze('<script type="module" src="js/main.js"></script>', `<script type="module">${programm}</script>`);

  // Meldung "startet nicht": Bei der Einzeldatei gibt es keine Start-Dateien und keinen Ordner webapp
  const anfang = html.indexOf('  <!-- Diese Meldung ist nur zu sehen, wenn die App nicht startet.');
  const ende = html.indexOf('  <noscript>');
  if (anfang < 0 || ende < anfang || html.indexOf('<div id="startmeldung"', anfang) > ende) throw new Error('Einzeldatei: Startmeldung in index.html nicht gefunden');
  html = html.slice(0, anfang) + [
    '  <!-- Diese Meldung ist nur zu sehen, wenn die App nicht startet: sofort, wenn die Startwache einen Fehler bemerkt,',
    '       sonst nach 20 Sekunden (Stylesheet). Sobald die App läuft, wird sie entfernt. -->',
    '  <div id="startmeldung" class="startmeldung">',
    '    <h1>Der Kartengenerator startet nicht</h1>',
    '    <ul>',
    '      <li>Bitte öffnen Sie die Datei in einem aktuellen Browser (Safari, Chrome, Edge oder Firefox).</li>',
    '      <li>Hilft das nicht, ist die Datei vermutlich unvollständig oder beschädigt (zum Beispiel beim Kopieren oder Herunterladen).',
    '        Bitte holen Sie sich die Datei <strong>„ByCS-Kartengenerator.html“</strong> noch einmal.</li>',
    '    </ul>',
    '  </div>',
    '',
  ].join('\n') + html.slice(ende);

  // Schul-Schlüssel: als Datei geöffnet wird er nie im Browser gespeichert
  const webErklaerung = html.match(/<p id="schluessel-merken-web" class="klein" hidden>[\s\S]*?<\/p>/)?.[0];
  if (!webErklaerung) throw new Error('Einzeldatei: Absatz #schluessel-merken-web in index.html nicht gefunden');
  ersetze(webErklaerung, [
    webErklaerung,
    '          <p id="schluessel-merken-datei" class="klein" hidden>Diese Seite wurde als Datei geöffnet. Dann speichert sie den Schlüssel',
    '            nie im Browser, denn dort teilen sich in manchen Browsern (etwa Chrome und Edge) alle geöffneten Dateien denselben Speicher.',
    '            <strong>Bei jeder Sitzung die Schlüssel-Datei laden.</strong></p>',
  ].join('\n'));

  // Fuß: Herkunft und Lizenzen aller eingebauten Teile, die vollständigen Texte zum Aufklappen
  ersetze(/<p class="klein">Bilder der Bildzeichen: Twemoji[\s\S]*?<\/p>/, [
    '<p class="klein">Einzeldatei – alles steckt in dieser einen Datei. Bilder der Bildzeichen: Twemoji (Twitter, Inc. und weitere Mitwirkende),',
    '      Lizenz CC BY 4.0. QR-Leser: jsQR (Cosmo Wolfe und weitere Mitwirkende), Apache-Lizenz 2.0. QR-Erzeugung: qrcode-generator',
    '      (Kazuhiko Arase), MIT-Lizenz.</p>',
    '    <details class="klappe lizenzen">',
    '      <summary>Lizenztexte</summary>',
    `      <pre>${htmlText(lizenzLang())}</pre>`,
    '    </details>',
  ].join('\n'));

  return html;
}

/**
 * Die Einzeldatei bauen (nur im Speicher).
 * @returns {Promise<{html:string, bytes:Buffer, regeln:string}>}
 */
export async function baueEinzeldatei() {
  // Genau diese Texte stehen zwischen <script> bzw. <style> und dem Ende-Tag – über sie werden die Prüfsummen gebildet.
  const programm = `\n${await buendle()}`;
  const startwache = lies(WEBAPP, 'js', 'startwache.js');
  const stil = `\n${stile()}`;
  pruefeBlock(programm, 'Programm');
  pruefeBlock(startwache, 'Startwache');
  pruefeBlock(stil, 'Stil');
  const html = baueHtml({ programm, startwache, stil });
  if (html.slice(0, 1024).indexOf('<meta charset="utf-8">') < 0) throw new Error('Einzeldatei: <meta charset> steht nicht in den ersten 1024 Bytes');
  return { html, bytes: Buffer.from(html, 'utf8'), regeln: inhaltsregeln({ skripte: [startwache, programm], stil }) };
}

// Direkt aufgerufen ("npm run einzeldatei"): bauen und ablegen
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { bytes } = await baueEinzeldatei();
  mkdirSync(dirname(ZIEL), { recursive: true });
  writeFileSync(ZIEL, bytes);
  console.log(`geschrieben: einzeldatei/${DATEINAME} (${(bytes.length / 1024).toFixed(0)} KB)`);
}
