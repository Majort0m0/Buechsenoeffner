// Zeichnet das Programm-Symbol (build/icon.png, 1024 x 1024 Bildpunkte): eine weiße Karte mit einem
// angedeuteten QR-Code auf blauem Grund. Aus dieser einen Datei erzeugt das Bau-Werkzeug die
// Symbole für Mac und Windows.
//
// Aufruf im Ordner desktop/:  node scripts/erzeuge-symbol.mjs
// Kommt ohne zusätzliche Bibliotheken aus (das PNG-Format wird hier von Hand geschrieben).

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const GROESSE = 1024;
const ZIEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'build', 'icon.png');

const BLAU = [11, 92, 173];
const DUNKEL = [16, 42, 84];
const WEISS = [255, 255, 255];

/** Liegt der Punkt in einem Rechteck mit runden Ecken? */
function imRundeck(x, y, links, oben, breite, hoehe, radius) {
  if (x < links || y < oben || x >= links + breite || y >= oben + hoehe) return false;
  const dx = Math.max(links + radius - x, x - (links + breite - radius), 0);
  const dy = Math.max(oben + radius - y, y - (oben + hoehe - radius), 0);
  return dx * dx + dy * dy <= radius * radius;
}

// Angedeuteter QR-Code: 11 x 11 Felder mit den drei typischen Eck-Quadraten.
const FELDER = 11;
const muster = Array.from({ length: FELDER }, () => new Array(FELDER).fill(false));
const eckQuadrat = (z0, s0) => {
  for (let z = 0; z < 3; z++) for (let s = 0; s < 3; s++) muster[z0 + z][s0 + s] = true;
};
eckQuadrat(0, 0);
eckQuadrat(0, FELDER - 3);
eckQuadrat(FELDER - 3, 0);
// fest gewähltes, unregelmäßiges Muster für die übrigen Felder
const PUNKTE = ['4,0', '5,1', '6,0', '4,2', '0,4', '2,4', '1,5', '0,6', '2,6', '4,4', '6,4', '5,5', '4,6', '6,6', '8,4', '10,4', '9,5', '8,6', '10,6', '4,8', '6,8', '5,9', '4,10', '6,10', '8,8', '9,9', '10,10', '8,10', '10,8', '7,2', '2,7', '7,7'];
for (const punkt of PUNKTE) {
  const [s, z] = punkt.split(',').map(Number);
  muster[z][s] = true;
}

/** Farbe und Deckkraft eines Punktes der Zeichnung. */
function farbeBei(x, y) {
  // Grundfläche: blaues Quadrat mit runden Ecken (mit Rand, wie bei Mac-Symbolen üblich)
  if (!imRundeck(x, y, 100, 100, 824, 824, 186)) return null;
  // weiße Karte
  const karte = { links: 232, oben: 232, breite: 560, hoehe: 560, radius: 56 };
  if (!imRundeck(x, y, karte.links, karte.oben, karte.breite, karte.hoehe, karte.radius)) return BLAU;
  // QR-Muster auf der Karte
  const rand = 62;
  const feld = (karte.breite - 2 * rand) / FELDER;
  const s = Math.floor((x - karte.links - rand) / feld);
  const z = Math.floor((y - karte.oben - rand) / feld);
  if (s < 0 || z < 0 || s >= FELDER || z >= FELDER || !muster[z][s]) return WEISS;
  // Eck-Quadrate: außen dunkel, innen ein heller Ring
  for (const [z0, s0] of [[0, 0], [0, FELDER - 3], [FELDER - 3, 0]]) {
    if (z >= z0 && z < z0 + 3 && s >= s0 && s < s0 + 3) {
      const fx = (x - karte.links - rand) / feld - s0;
      const fy = (y - karte.oben - rand) / feld - z0;
      const abstand = Math.max(Math.abs(fx - 1.5), Math.abs(fy - 1.5));
      return abstand > 1.02 || abstand < 0.62 ? DUNKEL : WEISS;
    }
  }
  return DUNKEL;
}

// Zeichnen mit Kantenglättung (jeder Bildpunkt wird 3 x 3-fach abgetastet).
const STUFEN = 3;
const bild = Buffer.alloc(GROESSE * GROESSE * 4);
for (let y = 0; y < GROESSE; y++) {
  for (let x = 0; x < GROESSE; x++) {
    let r = 0; let g = 0; let b = 0; let a = 0;
    for (let sy = 0; sy < STUFEN; sy++) {
      for (let sx = 0; sx < STUFEN; sx++) {
        const farbe = farbeBei(x + (sx + 0.5) / STUFEN, y + (sy + 0.5) / STUFEN);
        if (farbe) { r += farbe[0]; g += farbe[1]; b += farbe[2]; a += 1; }
      }
    }
    const i = (y * GROESSE + x) * 4;
    if (a > 0) { bild[i] = Math.round(r / a); bild[i + 1] = Math.round(g / a); bild[i + 2] = Math.round(b / a); }
    bild[i + 3] = Math.round((a / (STUFEN * STUFEN)) * 255);
  }
}

// ---- PNG schreiben ----
const crcTabelle = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(daten) {
  let c = 0xffffffff;
  for (const byte of daten) c = crcTabelle[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function abschnitt(art, daten) {
  const kopf = Buffer.alloc(8);
  kopf.writeUInt32BE(daten.length, 0);
  kopf.write(art, 4, 'latin1');
  const pruef = Buffer.alloc(4);
  pruef.writeUInt32BE(crc(Buffer.concat([kopf.subarray(4), daten])), 0);
  return Buffer.concat([kopf, daten, pruef]);
}
const kopfDaten = Buffer.alloc(13);
kopfDaten.writeUInt32BE(GROESSE, 0);
kopfDaten.writeUInt32BE(GROESSE, 4);
kopfDaten[8] = 8; // 8 Bit je Farbkanal
kopfDaten[9] = 6; // Farbe mit Deckkraft (RGBA)
const zeilen = Buffer.alloc(GROESSE * (GROESSE * 4 + 1));
for (let y = 0; y < GROESSE; y++) bild.copy(zeilen, y * (GROESSE * 4 + 1) + 1, y * GROESSE * 4, (y + 1) * GROESSE * 4);
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  abschnitt('IHDR', kopfDaten),
  abschnitt('IDAT', deflateSync(zeilen, { level: 9 })),
  abschnitt('IEND', Buffer.alloc(0)),
]);
mkdirSync(path.dirname(ZIEL), { recursive: true });
writeFileSync(ZIEL, png);
console.log(`Symbol geschrieben: ${ZIEL} (${png.length} Bytes)`);
