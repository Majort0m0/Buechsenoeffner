#!/usr/bin/env node
// Schreibt die Datei Skript-Vorlage.txt: das Skript zum Kopieren für den Bau von Hand (ANLEITUNG.md,
// Abschnitt 3), ohne Schul-Schlüssel.
//
// Aufruf:   node lib/anleitung-skript.mjs        (oder: npm run anleitung)
//
// Früher stand das Skript im Anhang der Anleitung. Seit der QR-Leser darin steckt, ist es rund 60 KB
// groß – als eigene Datei lässt es sich leichter öffnen, ganz markieren und kopieren.
// Ein Test prüft, dass die Datei zum aktuellen Stand von bycs-login-kurzbefehl.js passt.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { skriptOhneSchluessel } from './skript.mjs';

export const ANLEITUNG_DATEI = fileURLToPath(new URL('../ANLEITUNG.md', import.meta.url));
export const SKRIPT_VORLAGE = 'Skript-Vorlage.txt';
export const SKRIPT_VORLAGE_DATEI = fileURLToPath(new URL(`../${SKRIPT_VORLAGE}`, import.meta.url));

/** Der Inhalt, den Skript-Vorlage.txt haben muss. */
export const skriptVorlage = () => `${skriptOhneSchluessel()}\n`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let alt = null;
  try { alt = readFileSync(SKRIPT_VORLAGE_DATEI, 'utf8'); } catch { /* gibt es noch nicht */ }
  const neu = skriptVorlage();
  if (neu === alt) {
    console.log(`${SKRIPT_VORLAGE} ist bereits aktuell.`);
  } else {
    writeFileSync(SKRIPT_VORLAGE_DATEI, neu);
    console.log(`${SKRIPT_VORLAGE} wurde aktualisiert.`);
  }
}
