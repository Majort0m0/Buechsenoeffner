#!/usr/bin/env node
// Bündelt den QR-Leser „jsQR“ für das Skript des Kurzbefehls.
//
// Das Skript im Kurzbefehl bekommt ein Foto der Karte und muss den QR-Code darauf selbst finden. Dafür
// steckt die Bibliothek jsQR (Version 1.4.0, Apache-Lizenz 2.0 – dieselbe, die auch der Kartengenerator
// und das Desktop-Programm benutzen) im Skript. Dieses Programm erzeugt daraus zwei Dateien, die fertig
// im Ordner liegen und mit ins Paket kommen:
//
//   lib/qr-leser.js          jsQR als ein einziger Ausdruck (verkleinert, nur ASCII), mit Lizenzhinweis
//   lib/qr-leser-LIZENZ.txt  der Lizenztext von jsQR (Apache License 2.0)
//
// Eine Änderung an jsQR: Die große Zeichentabelle für den japanischen „Kanji-Modus“ (rund 83 KB, gut
// zwei Drittel der Bibliothek) wird durch eine leere Tabelle ersetzt. Die Karten verwenden diesen Modus
// nie (der Kartengenerator schreibt den Text im „Byte-Modus“). Ein fremder QR-Code mit japanischen
// Schriftzeichen ergibt dann statt dieser Zeichen nur Nullzeichen – und damit, wie jeder fremde Code, die
// Meldung „Das ist keine ByCS-Anmeldekarte“. So bleibt das Skript bei gut 50 statt über 130 KB.
//
// Nur für Entwickler: Die Lehrkraft braucht dieses Programm nicht. Vorher einmal „npm install“.
// Aufruf:   npm run qr-leser
//
// Ein Test prüft, dass lib/qr-leser.js genau dem entspricht, was dieses Programm erzeugt.

import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { QR_LESER_DATEI, QR_LESER_LIZENZ_DATEI, pruefeQrLeser } from './skript.mjs';

const HIER = path.dirname(fileURLToPath(import.meta.url));
const KURZBEFEHL = path.resolve(HIER, '..');
const require = createRequire(import.meta.url);

/** Genau diese Fassungen werden gebündelt (siehe package.json). */
export const JSQR_FASSUNG = '1.4.0';
export const ESBUILD_FASSUNG = '0.28.2';

/** Steht vor dem Ausdruck im Skript – der Hinweis, den die Apache-Lizenz verlangt. */
export const LIZENZ_HINWEIS = `/*! QR-Leser: jsQR ${JSQR_FASSUNG} (https://github.com/cozmo/jsQR), (c) Cosmo Wolfe und Mitwirkende. `
  + 'Apache License 2.0 - der Lizenztext steht in der Datei qr-leser-LIZENZ.txt (Ordner kurzbefehl/lib) '
  + 'und unter https://www.apache.org/licenses/LICENSE-2.0 . Geaendert fuer den Kurzbefehl: verkleinert, und die Zeichentabelle '
  + 'fuer den japanischen Kanji-Modus ist entfernt (die Karten verwenden ihn nie). */';

/** So beginnt und endet die Kanji-Tabelle in jsQR 1.4.0 (dist/jsQR.js). */
const KANJI_TABELLE = /exports\.shiftJISTable = \{\n(?:    0x[0-9A-F]+: 0x[0-9A-F]+,\n)+\};\n/;

/** esbuild-Erweiterung: ersetzt in jsQR die Kanji-Tabelle durch eine leere Tabelle (siehe oben). */
const ohneKanjiTabelle = {
  name: 'ohne-kanji-tabelle',
  setup(bau) {
    bau.onLoad({ filter: /[\\/]jsqr[\\/]dist[\\/]jsQR\.js$/ }, (angabe) => {
      const quelle = readFileSync(angabe.path, 'utf8');
      const treffer = quelle.match(new RegExp(KANJI_TABELLE.source, 'g')) ?? [];
      if (treffer.length !== 1 || treffer[0].length < 50_000) throw new Error('Die Kanji-Tabelle wurde in jsQR nicht genau einmal gefunden.');
      return { contents: quelle.replace(KANJI_TABELLE, 'exports.shiftJISTable = {};\n'), loader: 'js' };
    });
  },
};

const GLOBALER_NAME = '__bycsQrLeser';

/**
 * Bündelt jsQR neu (braucht esbuild und jsqr aus „npm install“).
 * @returns {Promise<{text: string, lizenz: string}>}
 */
export async function erzeugeQrLeser() {
  const jsqrPaket = JSON.parse(readFileSync(require.resolve('jsqr/package.json'), 'utf8'));
  if (jsqrPaket.version !== JSQR_FASSUNG) throw new Error(`Erwartet wird jsqr ${JSQR_FASSUNG}, installiert ist ${jsqrPaket.version}. Bitte „npm install“ ausführen.`);
  const { build, version } = await import('esbuild');
  if (version !== ESBUILD_FASSUNG) throw new Error(`Erwartet wird esbuild ${ESBUILD_FASSUNG}, installiert ist ${version}. Bitte „npm install“ ausführen.`);

  const ergebnis = await build({
    stdin: { contents: "module.exports = require('jsqr').default;", resolveDir: KURZBEFEHL, sourcefile: 'qr-leser-eingang.js', loader: 'js' },
    bundle: true,
    minify: true,
    format: 'iife',
    globalName: GLOBALER_NAME,
    write: false,
    charset: 'ascii',
    legalComments: 'none',
    logLevel: 'silent',
    target: ['safari15'],
    // Keine schrägen Anführungszeichen erzeugen (Vorlagen-Texte) – das Skript hat genau ein Paar davon.
    supported: { 'template-literal': false },
    plugins: [ohneKanjiTabelle],
  });
  const roh = ergebnis.outputFiles[0].text.trim();
  // esbuild schreibt „var __bycsQrLeser=(()=>{…})();“ – gebraucht wird nur der Ausdruck in der Mitte.
  const anfang = `var ${GLOBALER_NAME}=`;
  if (!roh.startsWith(anfang) || !roh.endsWith(';')) throw new Error('esbuild hat eine unerwartete Form geliefert.');
  const ausdruck = roh.slice(anfang.length, -1);
  if (ausdruck.includes('\n')) throw new Error('esbuild hat mehr als eine Zeile geliefert.');
  const text = pruefeQrLeser(`${LIZENZ_HINWEIS}\n${ausdruck}`);
  const lizenz = readFileSync(path.join(path.dirname(require.resolve('jsqr/package.json')), 'LICENSE'), 'utf8');
  return { text, lizenz };
}

// Vergleich der echten Pfade: Liegt der Ordner hinter einem Verweis (z. B. /var -> /private/var), soll das Programm trotzdem laufen.
const echterPfad = (p) => { try { return realpathSync(p); } catch { return path.resolve(p); } };
if (process.argv[1] && echterPfad(process.argv[1]) === echterPfad(fileURLToPath(import.meta.url))) {
  const { text, lizenz } = await erzeugeQrLeser();
  writeFileSync(QR_LESER_DATEI, `${text}\n`);
  writeFileSync(QR_LESER_LIZENZ_DATEI, lizenz);
  console.log(`geschrieben: lib/qr-leser.js (${Buffer.byteLength(text)} Bytes) und lib/qr-leser-LIZENZ.txt`);
}
