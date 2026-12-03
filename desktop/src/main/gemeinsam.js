// Die gemeinsamen Dateien des Projekts (Ordner shared/): das Kartenformat (bycs-karte.js), die
// Ausfüll-Regeln (login-fill.js), die 50 Bildzeichen (bildzeichen.js, Bilder in shared/bildzeichen/)
// und die verschlüsselte PC-Liste für die Bildzeichen-Anmeldung (bycs-liste.js). Sie werden NICHT
// nachgebaut, sondern unverändert geladen:
//
//   - Im Projekt (Entwicklung, Tests):   <Projektordner>/shared/…   – also die Originale.
//   - Im fertigen Programm:              <app.asar>/shared/…        – Byte für Byte dieselben Dateien,
//     eingepackt INS Programm-Archiv. Dort sind sie durch die Prüfsumme des Archivs geschützt
//     (Schalter "EnableEmbeddedAsarIntegrityValidation", siehe electron-builder.yml). Neben das
//     Archiv gelegte Dateien werden nie geladen.
//
// Welcher Fall vorliegt, ergibt sich allein aus dem Ort DIESER Datei – nicht aus Einstellungen von außen.

import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HIER = fileURLToPath(import.meta.url);

/** true, wenn diese Datei aus dem Programm-Archiv (app.asar) eines fertigen Programms geladen wurde. */
export const IM_PROGRAMM_ARCHIV = HIER.split(path.sep).includes('app.asar');

/** Ordner, aus dem die gemeinsamen Dateien kommen. */
export const GEMEINSAM_ORDNER = IM_PROGRAMM_ARCHIV
  ? path.resolve(path.dirname(HIER), '..', '..', 'shared')
  : path.resolve(path.dirname(HIER), '..', '..', '..', 'shared');

const lade = (name) => import(pathToFileURL(path.join(GEMEINSAM_ORDNER, name)).href);

const karte = await lade('bycs-karte.js');
const ausfuellen = await lade('login-fill.js');
const zeichen = await lade('bildzeichen.js');
const liste = await lade('bycs-liste.js');

/** Ordner mit den 50 Bildern (SVG) und ihrem Lizenzhinweis. */
export const BILDZEICHEN_ORDNER = path.join(GEMEINSAM_ORDNER, 'bildzeichen');

export const {
  PREFIX, KartenFehler, neuerSchluessel, istSchluesselGueltig, schluesselKennung, istKartenText,
  verschluesseln, entschluesseln, toBase64Url, fromBase64Url,
} = karte;
export const { LOGIN_HOST, SELEKTOREN, anmeldeSkript } = ausfuellen;
export const { BILDZEICHEN, ANZAHL_BILDZEICHEN, bildzeichen } = zeichen;
export const {
  PREFIX_LISTE, ListenFehler, oeffneListe, fuehreListenZusammen, istListenText, kennungsform,
} = liste;
