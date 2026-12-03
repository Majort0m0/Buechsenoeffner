// Welche Dateien werden unverändert in den Ordner webapp/ kopiert?
// Diese Liste benutzen sowohl "npm run sync" (kopiert) als auch der Test (vergleicht).
// Pfade sind relativ zum Ordner karten/.

import { BILDZEICHEN } from '../../shared/bildzeichen.js';

/** Die 50 Bilder der Bildzeichen samt Lizenzhinweis – sie liegen in der Web-App im Ordner webapp/bildzeichen/. */
export const BILDZEICHEN_KOPIEN = [
  ...BILDZEICHEN.map((b) => ({ von: `../shared/bildzeichen/${b.datei}`, nach: `webapp/bildzeichen/${b.datei}` })),
  { von: '../shared/bildzeichen/LIZENZ.txt', nach: 'webapp/bildzeichen/LIZENZ.txt' },
];

export const KOPIEN = [
  // gemeinsames Kartenformat – muss Byte für Byte dem Original entsprechen
  { von: '../shared/bycs-karte.js', nach: 'webapp/js/bycs-karte.js' },
  // QR-Code erzeugen (MIT-Lizenz) – die ES-Modul-Fassung, als .js abgelegt, damit jeder Webserver sie richtig ausliefert
  { von: 'node_modules/qrcode-generator/dist/qrcode.mjs', nach: 'webapp/vendor/qrcode-generator.js' },
  // QR-Code lesen (Apache-2.0)
  { von: 'node_modules/jsqr/dist/jsQR.js', nach: 'webapp/vendor/jsQR.js' },
  { von: 'node_modules/jsqr/LICENSE', nach: 'webapp/vendor/jsQR-LIZENZ.txt' },
  // Bildzeichen (die 50 geheimen Bilder für Computer ohne Kamera) und die verschlüsselte PC-Liste – gemeinsam mit dem Anmeldeprogramm
  { von: '../shared/bildzeichen.js', nach: 'webapp/js/bildzeichen.js' },
  { von: '../shared/bycs-liste.js', nach: 'webapp/js/bycs-liste.js' },
  ...BILDZEICHEN_KOPIEN,
];
