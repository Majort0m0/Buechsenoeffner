// Kopiert das gemeinsame Kartenformat, die Bildzeichen (Programmteil, 50 Bilder, Lizenz), die PC-Liste und die beiden
// QR-Bibliotheken in den Ordner webapp/.
// Aufruf (im Ordner karten/):  npm run sync
// Nötig nur, wenn sich etwas in shared/ geändert hat oder eine Bibliothek aktualisiert wurde.

import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KOPIEN } from './kopien.mjs';

const basis = new URL('../', import.meta.url);

for (const { von, nach } of KOPIEN) {
  const quelle = fileURLToPath(new URL(von, basis));
  const ziel = fileURLToPath(new URL(nach, basis));
  mkdirSync(dirname(ziel), { recursive: true });
  copyFileSync(quelle, ziel);
  console.log(`kopiert: ${von}  ->  ${nach}`);
}
console.log('Fertig.');
