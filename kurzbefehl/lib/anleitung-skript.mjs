#!/usr/bin/env node
// Hält den Anhang der ANLEITUNG.md aktuell: Dort steht das Skript zum Kopieren (ohne Schul-Schlüssel).
//
// Aufruf:   node lib/anleitung-skript.mjs        (oder: npm run anleitung)
//
// Ein Test prüft, dass der Anhang zum aktuellen Stand von bycs-login-kurzbefehl.js passt.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { skriptOhneSchluessel } from './skript.mjs';

export const ANLEITUNG_DATEI = fileURLToPath(new URL('../ANLEITUNG.md', import.meta.url));
export const ANFANG = '<!-- SKRIPT-ANFANG: Dieser Block wird mit „npm run anleitung“ erzeugt – bitte nicht von Hand ändern. -->';
export const ENDE = '<!-- SKRIPT-ENDE -->';

/** Der Block, der zwischen den beiden Marken in der Anleitung stehen muss. */
export function skriptBlock() {
  return `${ANFANG}\n\`\`\`js\n${skriptOhneSchluessel()}\n\`\`\`\n${ENDE}`;
}

/** Setzt den aktuellen Block in den Text der Anleitung ein. Wirft, wenn die Marken fehlen. */
export function mitAktuellemSkript(anleitung) {
  const von = anleitung.indexOf(ANFANG);
  const bis = anleitung.indexOf(ENDE);
  if (von < 0 || bis < von) throw new Error('In ANLEITUNG.md fehlen die Marken für das Skript im Anhang.');
  return anleitung.slice(0, von) + skriptBlock() + anleitung.slice(bis + ENDE.length);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const alt = readFileSync(ANLEITUNG_DATEI, 'utf8');
  const neu = mitAktuellemSkript(alt);
  if (neu === alt) {
    console.log('Der Anhang der ANLEITUNG.md ist bereits aktuell.');
  } else {
    writeFileSync(ANLEITUNG_DATEI, neu);
    console.log('Der Anhang der ANLEITUNG.md wurde aktualisiert.');
  }
}
