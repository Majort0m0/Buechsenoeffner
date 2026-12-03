// Erzeugt die Symbole der Web-App (für Browser-Tab, Lesezeichen und den iPad-Home-Bildschirm).
// Aufruf (im Ordner karten/):  npm run icons
//
// Die Bilder liegen fertig im Ordner webapp/icons/ – dieses Skript braucht man nur, wenn das Symbol
// geändert werden soll. Es zeichnet das Symbol als SVG und lässt daraus mit einem unsichtbaren
// Chromium (Playwright, im Hauptordner des Projekts installiert) die PNG-Bilder berechnen.

import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ZIEL = fileURLToPath(new URL('../webapp/icons/', import.meta.url));
const BLAU = '#0b5cab';

/**
 * Das Symbol: eine weiße Karte mit angedeutetem QR-Code auf blauem Grund.
 * @param {{rund:boolean, skala:number}} opt rund = abgerundete Ecken mit durchsichtigem Rand;
 *   skala = Größe der Karte im Bild (kleiner für Symbole, die das Gerät selbst zuschneidet)
 */
export function symbolSvg({ rund, skala }) {
  const auge = (x, y) => `<rect x="${x + 6}" y="${y + 6}" width="48" height="48" rx="9" fill="none" stroke="#10243a" stroke-width="12"/>`
    + `<rect x="${x + 21}" y="${y + 21}" width="18" height="18" rx="3" fill="#10243a"/>`;
  const punkt = (x, y) => `<rect x="${x}" y="${y}" width="18" height="18" rx="3" fill="#10243a"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">`
    + `<rect width="512" height="512" rx="${rund ? 96 : 0}" fill="${BLAU}"/>`
    + `<g transform="translate(256 256) scale(${skala}) translate(-256 -256)">`
    + `<rect x="48" y="128" width="416" height="256" rx="28" fill="#ffffff"/>`
    + auge(80, 160) + auge(170, 160) + auge(80, 250)
    + punkt(176, 256) + punkt(206, 256) + punkt(176, 286) + punkt(206, 316) + punkt(176, 316)
    + punkt(146, 196) + punkt(146, 286) + punkt(110, 226) + punkt(206, 226)
    + `<rect x="276" y="176" width="156" height="30" rx="9" fill="${BLAU}"/>`
    + `<rect x="276" y="226" width="110" height="20" rx="7" fill="#9db7d6"/>`
    + `<rect x="276" y="262" width="136" height="20" rx="7" fill="#9db7d6"/>`
    + `<rect x="276" y="318" width="84" height="16" rx="6" fill="#c9d7e8"/>`
    + `</g></svg>`;
}

const BILDER = [
  // Browser und Android: abgerundet, Ecken durchsichtig
  { datei: 'icon-192.png', kante: 192, rund: true, skala: 1 },
  { datei: 'icon-512.png', kante: 512, rund: true, skala: 1 },
  // "maskable": das Gerät schneidet selbst zu, deshalb voller Grund und kleineres Motiv
  { datei: 'icon-maskable-512.png', kante: 512, rund: false, skala: 0.8 },
  // iPad/iPhone: voller Grund ohne Durchsichtigkeit (iOS rundet die Ecken selbst)
  { datei: 'apple-touch-icon.png', kante: 180, rund: false, skala: 0.9 },
];

mkdirSync(ZIEL, { recursive: true });
writeFileSync(ZIEL + 'icon.svg', symbolSvg({ rund: true, skala: 1 }) + '\n');
console.log('geschrieben: webapp/icons/icon.svg');

const browser = await chromium.launch();
try {
  for (const { datei, kante, rund, skala } of BILDER) {
    const page = await browser.newPage({ viewport: { width: kante, height: kante }, deviceScaleFactor: 1 });
    const svg = symbolSvg({ rund, skala }).replace('<svg ', `<svg width="${kante}" height="${kante}" `);
    await page.setContent(`<!DOCTYPE html><html><body style="margin:0;background:transparent">${svg}</body></html>`);
    const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: kante, height: kante } });
    writeFileSync(ZIEL + datei, png);
    await page.close();
    console.log(`geschrieben: webapp/icons/${datei} (${kante} × ${kante})`);
  }
} finally {
  await browser.close();
}
console.log('Fertig.');
