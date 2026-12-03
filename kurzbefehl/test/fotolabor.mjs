// „Fotolabor“ für die Tests: erzeugt Fotos von Anmeldekarten, wie sie die Kamera eines iPads liefert,
// und spielt die Bild-Aktionen des Kurzbefehls nach („Bildgröße ändern“, „Bild konvertieren“).
//
// Die Karte wird so gezeichnet wie im Kartengenerator: Visitenkarte 85 × 55 mm, links der QR-Code
// 40 × 40 mm einschließlich 4 Module weißem Rand, Fehlerkorrektur M, Byte-Modus (dieselbe Bibliothek
// qrcode-generator 2.0.4 wie karten/webapp/js/qr.js). Die Karte liegt in einem größeren Bild auf einem
// unruhigen Hintergrund – auf Wunsch klein, gedreht, gespiegelt (Frontkamera), unscharf, mit Rauschen
// und ungleichmäßigem Licht – und wird als JPEG gespeichert. Gezeichnet wird in einer leeren Seite der
// jeweiligen Browser-Engine (ohne Netz); heraus kommen die Bytes der Bilddatei.
//
// Alles ist erfunden; der Zufall ist reproduzierbar (feste Saat), damit sich ein Fehlschlag wiederholen lässt.

import { readFileSync } from 'node:fs';

import qrcode from 'qrcode-generator';

import { QR_LESER_DATEI } from '../lib/skript.mjs';

/** Wie im Kartengenerator (karten/webapp/js/qr.js und css/karte.css). */
export const KARTE_MM = Object.freeze({ breite: 85, hoehe: 55, qr: 40, qrLinks: 2.5, ruhezone: 4 });

/**
 * QR-Muster wie im Kartengenerator: kleinste passende Größe, Fehlerkorrektur M, Byte-Modus.
 * Der Text wird als UTF-8 geschrieben (die Karten enthalten ohnehin nur ASCII).
 * @returns {string[]} eine Zeile pro Modulreihe, „1“ = dunkel
 */
export function qrMuster(text) {
  const qr = qrcode(0, 'M');
  // qrcode-generator schreibt im Byte-Modus nur die unteren 8 Bit jedes Zeichens – deshalb die
  // UTF-8-Bytes als einzelne Zeichen übergeben.
  qr.addData(Buffer.from(String(text), 'utf8').toString('latin1'), 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, z) => Array.from({ length: n }, (__, s) => (qr.isDark(z, s) ? '1' : '0')).join(''));
}

/** Standard-Szene: so ungefähr sieht ein Foto aus, wenn ein Kind die Karte vor die iPad-Kamera hält. */
export const STANDARD_SZENE = Object.freeze({
  breite: 1600, hoehe: 1200,   // so groß kommt das Foto nach „Bildgröße ändern“ (längste Kante 1600)
  karte: 640,                  // Breite der Karte im Bild in Pixeln
  x: 0.5, y: 0.5,              // Mitte der Karte (Anteil von Breite und Höhe)
  winkel: 7,                   // Drehung in Grad
  gespiegelt: false,           // Frontkamera mit gespiegeltem Bild
  unschaerfe: 0,               // > 1: Bild um diesen Faktor verkleinern und wieder vergrößern (wirkt unscharf)
  rauschen: 6,                 // Stärke des Bildrauschens (0 bis 255)
  schatten: 0.25,              // ungleichmäßiges Licht: so dunkel wird es zur Seite hin (0 bis 1)
  qualitaet: 0.8,              // JPEG-Qualität
  saat: 1,                     // Zufall für Hintergrund und Rauschen
  ohneCode: false,             // Karte ohne QR-Code (nur Text)
  plakat: null,                // Text eines zweiten QR-Codes im Hintergrund (großes Plakat links oben)
});

/** Zeichnet in der Seite – wird als Text in den Browser übertragen und darf nichts von außen benutzen. */
async function zeichneInSeite({ muster, plakatMuster, szene, karteMm }) {
  const s = szene;
  const leinwand = document.createElement('canvas');
  leinwand.width = s.breite;
  leinwand.height = s.hoehe;
  const g = leinwand.getContext('2d');
  let a = s.saat >>> 0;
  const zufall = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // Hintergrund: Tisch mit Maserung, ein paar Gegenstände und Linien
  g.fillStyle = '#8a6a4a';
  g.fillRect(0, 0, s.breite, s.hoehe);
  for (let i = 0; i < 160; i++) {
    g.strokeStyle = `rgba(${60 + Math.floor(zufall() * 60)}, ${40 + Math.floor(zufall() * 40)}, 20, ${0.15 + zufall() * 0.3})`;
    g.lineWidth = 1 + zufall() * 6;
    g.beginPath();
    const y0 = zufall() * s.hoehe;
    g.moveTo(0, y0);
    g.bezierCurveTo(s.breite / 3, y0 + (zufall() - 0.5) * 80, (2 * s.breite) / 3, y0 + (zufall() - 0.5) * 80, s.breite, y0 + (zufall() - 0.5) * 60);
    g.stroke();
  }
  for (let i = 0; i < 14; i++) {
    g.fillStyle = `hsl(${Math.floor(zufall() * 360)}, ${30 + Math.floor(zufall() * 50)}%, ${25 + Math.floor(zufall() * 50)}%)`;
    g.save();
    g.translate(zufall() * s.breite, zufall() * s.hoehe);
    g.rotate(zufall() * Math.PI);
    g.fillRect(-60, -30, 60 + zufall() * 260, 30 + zufall() * 120);
    g.restore();
  }

  // Ein Plakat mit einem anderen QR-Code
  if (plakatMuster) {
    const modul = 12;
    const rand = 4 * modul;
    g.fillStyle = '#ffffff';
    g.fillRect(40, 40, plakatMuster.length * modul + 2 * rand, plakatMuster.length * modul + 2 * rand);
    g.fillStyle = '#111111';
    g.beginPath();
    plakatMuster.forEach((zeile, z) => [...zeile].forEach((m, sp) => { if (m === '1') g.rect(40 + rand + sp * modul, 40 + rand + z * modul, modul, modul); }));
    g.fill('nonzero');
  }

  // Die Karte
  const pxProMm = s.karte / karteMm.breite;
  g.save();
  g.translate(s.x * s.breite, s.y * s.hoehe);
  if (s.gespiegelt) g.scale(-1, 1);
  g.rotate((s.winkel * Math.PI) / 180);
  g.translate((-karteMm.breite * pxProMm) / 2, (-karteMm.hoehe * pxProMm) / 2);
  g.shadowColor = 'rgba(0, 0, 0, 0.45)';
  g.shadowBlur = 18;
  g.shadowOffsetX = 6;
  g.shadowOffsetY = 8;
  g.fillStyle = '#fbfbf7';
  g.fillRect(0, 0, karteMm.breite * pxProMm, karteMm.hoehe * pxProMm);
  g.shadowColor = 'transparent';
  const qrOben = (karteMm.hoehe - karteMm.qr) / 2;
  if (!s.ohneCode) {
    const n = muster.length;
    const modul = (karteMm.qr * pxProMm) / (n + 2 * karteMm.ruhezone);
    const x0 = karteMm.qrLinks * pxProMm + karteMm.ruhezone * modul;
    const y0 = qrOben * pxProMm + karteMm.ruhezone * modul;
    // alle dunklen Module als eine Fläche (so entstehen zwischen Nachbarmodulen keine hellen Haarlinien)
    g.fillStyle = '#111111';
    g.beginPath();
    for (let z = 0; z < n; z++) {
      for (let sp = 0; sp < n; sp++) {
        if (muster[z][sp] === '1') g.rect(x0 + sp * modul, y0 + z * modul, modul, modul);
      }
    }
    g.fill('nonzero');
  } else {
    g.strokeStyle = '#999999';
    g.lineWidth = 2;
    g.strokeRect(karteMm.qrLinks * pxProMm, qrOben * pxProMm, karteMm.qr * pxProMm, karteMm.qr * pxProMm);
  }
  // rechts: Titel, Name, Klasse (nur als Ablenkung für den QR-Leser)
  const textX = (karteMm.qrLinks + karteMm.qr + 2.5) * pxProMm;
  g.fillStyle = '#444444';
  g.font = `${Math.round(2.2 * pxProMm)}px sans-serif`;
  g.fillText('BYCS-ANMELDUNG', textX, 14 * pxProMm);
  g.fillStyle = '#000000';
  g.font = `bold ${Math.round(4.3 * pxProMm)}px sans-serif`;
  g.fillText('Mia Muster', textX, 22 * pxProMm);
  g.font = `${Math.round(3.2 * pxProMm)}px sans-serif`;
  g.fillText('Klasse 3b', textX, 28 * pxProMm);
  g.restore();

  // ungleichmäßiges Licht
  if (s.schatten > 0) {
    const verlauf = g.createLinearGradient(0, 0, s.breite, s.hoehe);
    verlauf.addColorStop(0, `rgba(0, 0, 0, ${s.schatten})`);
    verlauf.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
    verlauf.addColorStop(1, `rgba(255, 255, 220, ${s.schatten * 0.6})`);
    g.fillStyle = verlauf;
    g.fillRect(0, 0, s.breite, s.hoehe);
  }

  // unscharf: verkleinern und wieder vergrößern
  if (s.unschaerfe > 1) {
    const klein = document.createElement('canvas');
    klein.width = Math.max(1, Math.round(s.breite / s.unschaerfe));
    klein.height = Math.max(1, Math.round(s.hoehe / s.unschaerfe));
    const k = klein.getContext('2d');
    k.imageSmoothingQuality = 'high';
    k.drawImage(leinwand, 0, 0, klein.width, klein.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(klein, 0, 0, s.breite, s.hoehe);
  }

  // Bildrauschen
  if (s.rauschen > 0) {
    const bild = g.getImageData(0, 0, s.breite, s.hoehe);
    const d = bild.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = (zufall() - 0.5) * 2 * s.rauschen;
      d[i] += r; d[i + 1] += r; d[i + 2] += r;
    }
    g.putImageData(bild, 0, 0);
  }

  const url = leinwand.toDataURL('image/jpeg', s.qualitaet);
  leinwand.width = 0;
  return url.slice(url.indexOf(',') + 1);
}

/** Bild verkleinern/vergrößern (längste Kante) und als PNG zurückgeben – wie „Bildgröße ändern“. */
async function verkleinereInSeite({ b64, kante }) {
  const bytes = Uint8Array.from(atob(b64), (z) => z.charCodeAt(0));
  const bild = await createImageBitmap(new Blob([bytes]));
  const faktor = kante / Math.max(bild.width, bild.height);
  const leinwand = document.createElement('canvas');
  leinwand.width = Math.max(1, Math.round(bild.width * faktor));
  leinwand.height = Math.max(1, Math.round(bild.height * faktor));
  const g = leinwand.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bild, 0, 0, leinwand.width, leinwand.height);
  const url = leinwand.toDataURL('image/png');
  return { b64: url.slice(url.indexOf(',') + 1), breite: leinwand.width, hoehe: leinwand.height };
}

/** Bild als JPEG neu speichern – wie „Bild konvertieren“ (eine Zeichenfläche übernimmt keine Metadaten). */
async function alsJpegInSeite({ b64, qualitaet }) {
  const bytes = Uint8Array.from(atob(b64), (z) => z.charCodeAt(0));
  const bild = await createImageBitmap(new Blob([bytes]));
  const leinwand = document.createElement('canvas');
  leinwand.width = bild.width;
  leinwand.height = bild.height;
  leinwand.getContext('2d').drawImage(bild, 0, 0);
  const url = leinwand.toDataURL('image/jpeg', qualitaet);
  return url.slice(url.indexOf(',') + 1);
}

/** Liest ein Bild unabhängig vom Skript mit demselben QR-Leser – zur Gegenprobe, was wirklich im Foto steckt. */
async function liesInSeite({ b64, leser }) {
  const leseQrCode = new Function(`return ${leser};`)();
  const bytes = Uint8Array.from(atob(b64), (z) => z.charCodeAt(0));
  const bild = await createImageBitmap(new Blob([bytes]));
  const leinwand = document.createElement('canvas');
  leinwand.width = bild.width;
  leinwand.height = bild.height;
  const g = leinwand.getContext('2d');
  g.drawImage(bild, 0, 0);
  const code = leseQrCode(g.getImageData(0, 0, bild.width, bild.height).data, bild.width, bild.height, { inversionAttempts: 'dontInvert' });
  return { breite: bild.width, hoehe: bild.height, text: code ? code.data : null };
}

/** Größe eines JPEG oder PNG aus dem Dateikopf (ohne Bildbibliothek). */
export function bildGroesse(bytes) {
  const b = Buffer.from(bytes);
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { art: 'PNG', breite: b.readUInt32BE(16), hoehe: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marke = b[i + 1];
      const laenge = b.readUInt16BE(i + 2);
      if (marke >= 0xc0 && marke <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marke)) return { art: 'JPEG', breite: b.readUInt16BE(i + 7), hoehe: b.readUInt16BE(i + 5) };
      i += 2 + laenge;
    }
  }
  return null;
}

/**
 * Öffnet das Fotolabor in einer eigenen, leeren Seite der angegebenen Browser-Engine (ohne Netz).
 * @returns {Promise<{foto: (text: string|null, szene?: object) => Promise<Buffer>, bildwerkzeug: object, lies: (bytes: Buffer) => Promise<{breite: number, hoehe: number, text: string|null}>, schliesse: () => Promise<void>}>}
 */
export async function oeffneFotolabor(browser) {
  const context = await browser.newContext();
  await context.route('**/*', (route) => route.abort());
  const page = await context.newPage();
  await page.setContent('<!DOCTYPE html><title>Fotolabor</title>');
  const leser = readFileSync(QR_LESER_DATEI, 'utf8').split('\n')[1];

  /** Ein Foto mit einer Karte, auf der `text` als QR-Code steht (text = null: Karte ohne Code). */
  const foto = async (text, szene = {}) => {
    const s = { ...STANDARD_SZENE, ...szene };
    if (text === null) s.ohneCode = true;
    const muster = s.ohneCode ? [] : qrMuster(text);
    const b64 = await page.evaluate(zeichneInSeite, { muster, plakatMuster: s.plakat === null ? null : qrMuster(s.plakat), szene: s, karteMm: KARTE_MM });
    return Buffer.from(b64, 'base64');
  };

  /** Nachbau der Bild-Aktionen des Kurzbefehls (für spieleKurzbefehl in hilfen.mjs). */
  const bildwerkzeug = {
    verkleinere: async (bytes, kante) => Buffer.from((await page.evaluate(verkleinereInSeite, { b64: Buffer.from(bytes).toString('base64'), kante })).b64, 'base64'),
    alsJpeg: async (bytes, { qualitaet = 0.75 } = {}) => Buffer.from(await page.evaluate(alsJpegInSeite, { b64: Buffer.from(bytes).toString('base64'), qualitaet }), 'base64'),
  };

  const lies = async (bytes) => page.evaluate(liesInSeite, { b64: Buffer.from(bytes).toString('base64'), leser });

  return { foto, bildwerkzeug, lies, schliesse: async () => { await context.close(); } };
}
