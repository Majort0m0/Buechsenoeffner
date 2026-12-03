// Schreibt die Beispiel-Klassenliste als Datei neben die Anleitung (beispiel-klassenliste.csv).
// Aufruf (im Ordner karten/):  npm run beispiel
//
// Der Inhalt ist derselbe, den die Web-App über den Knopf "Beispiel-Datei herunterladen" liefert
// (frei erfundene Namen). Ein Test prüft, dass Datei und App übereinstimmen.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beispielDatei } from '../webapp/js/csv.js';

const ziel = fileURLToPath(new URL('../beispiel-klassenliste.csv', import.meta.url));
writeFileSync(ziel, beispielDatei());
console.log('geschrieben: beispiel-klassenliste.csv');
