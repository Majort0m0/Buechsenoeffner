// Merkt sich die wenigen Einstellungen des Programms in einer kleinen Datei im Benutzer-Datenordner.
// Hier steht nichts Geheimes – nur, welche ByCS-Seite nach dem Scannen geöffnet wird.

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { STANDARD_ZIEL, ZIELE } from './regeln.js';

export const DATEINAME = 'einstellungen.json';

/** Macht aus beliebigem Inhalt gültige Einstellungen. */
export function bereinige(roh) {
  const ziel = roh && typeof roh.ziel === 'string' && Object.hasOwn(ZIELE, roh.ziel) ? roh.ziel : STANDARD_ZIEL;
  return { ziel };
}

/** @param {{ ordner: string }} abh */
export function erstelleEinstellungen({ ordner }) {
  const datei = path.join(ordner, DATEINAME);

  async function lade() {
    try {
      const roh = await readFile(datei, 'utf8');
      if (roh.length > 4096) return bereinige(null);
      return bereinige(JSON.parse(roh));
    } catch {
      return bereinige(null);
    }
  }

  async function speichere(werte) {
    const sauber = bereinige(werte);
    try {
      await mkdir(ordner, { recursive: true });
      const vorlaeufig = `${datei}.neu`;
      await writeFile(vorlaeufig, `${JSON.stringify(sauber, null, 2)}\n`);
      await rename(vorlaeufig, datei);
      return true;
    } catch {
      return false;
    }
  }

  return { datei, lade, speichere };
}
