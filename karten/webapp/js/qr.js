// QR-Code als Vektorgrafik (SVG) – gestochen scharf im Druck.
// Fehlerkorrektur-Stufe M, Ruhezone (weißer Rand) 4 Module, wie in der QR-Norm empfohlen.

import qrcode from '../vendor/qrcode-generator.js';

export const FEHLERKORREKTUR = 'M';
export const RUHEZONE = 4;
const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * QR-Muster berechnen.
 * @param {string} text Inhalt (hier immer ASCII: "BYCS1:" + base64url)
 * @returns {{anzahl:number, dunkel:(zeile:number, spalte:number)=>boolean}} anzahl = Module je Kante (ohne Ruhezone)
 */
export function qrMuster(text) {
  const qr = qrcode(0, FEHLERKORREKTUR); // 0 = kleinste passende Größe
  qr.addData(String(text), 'Byte');
  qr.make();
  return { anzahl: qr.getModuleCount(), dunkel: (zeile, spalte) => qr.isDark(zeile, spalte) };
}

/** Pfadbeschreibung für alle dunklen Module; nebeneinanderliegende werden zu einem Streifen verbunden. */
export function qrPfad(muster, rand = RUHEZONE) {
  const { anzahl, dunkel } = muster;
  let d = '';
  for (let z = 0; z < anzahl; z++) {
    let s = 0;
    while (s < anzahl) {
      if (!dunkel(z, s)) { s++; continue; }
      const start = s;
      while (s < anzahl && dunkel(z, s)) s++;
      d += `M${start + rand} ${z + rand}h${s - start}v1h${start - s}z`;
    }
  }
  return d;
}

/**
 * Fertiges SVG-Element. Die Größe bestimmt das Stylesheet (in mm); das Bild selbst ist frei skalierbar.
 * @param {string} text
 * @param {{beschriftung?:string}} [opt]
 * @returns {SVGSVGElement}
 */
export function qrSvg(text, { beschriftung = 'QR-Code der Anmeldekarte' } = {}) {
  const muster = qrMuster(text);
  const kante = muster.anzahl + 2 * RUHEZONE;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${kante} ${kante}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', beschriftung);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.dataset.module = String(muster.anzahl);
  svg.dataset.ruhezone = String(RUHEZONE);
  svg.classList.add('qr');

  const grund = document.createElementNS(SVG_NS, 'rect');
  grund.setAttribute('width', String(kante));
  grund.setAttribute('height', String(kante));
  grund.setAttribute('fill', '#ffffff');

  const pfad = document.createElementNS(SVG_NS, 'path');
  pfad.setAttribute('d', qrPfad(muster));
  pfad.setAttribute('fill', '#000000');

  svg.append(grund, pfad);
  return svg;
}
