// Liest den Text eines QR-Codes aus Bilddaten.
//
// Diese Datei läuft im Startfenster (mit den Bildern der Kamera) und – unverändert – in den
// automatischen Tests (mit einem künstlich gezeichneten QR-Code). Sie enthält keine Geheimnisse:
// Sie liefert nur den Text, der im QR-Code steht. Bei einer ByCS-Karte ist das verschlüsselter Text.

/** Breitere Kamerabilder werden vor dem Lesen auf diese Breite verkleinert (spart Rechenzeit). */
export const MAX_LESEBREITE = 1280;
/** Längere Texte stammen sicher nicht von einer ByCS-Karte. */
export const MAX_TEXTLAENGE = 4096;

/**
 * Größe, in der ein Kamerabild gelesen wird: nie größer als das Original, höchstens MAX_LESEBREITE breit.
 * @returns {{breite: number, hoehe: number}}
 */
export function leseGroesse(breite, hoehe, maxBreite = MAX_LESEBREITE) {
  const b = Math.floor(Number(breite) || 0);
  const h = Math.floor(Number(hoehe) || 0);
  if (b <= 0 || h <= 0) return { breite: 0, hoehe: 0 };
  if (b <= maxBreite) return { breite: b, hoehe: h };
  return { breite: maxBreite, hoehe: Math.max(1, Math.round((h * maxBreite) / b)) };
}

/**
 * @param {Function} jsQR die mitgelieferte Bibliothek "jsQR"
 * @returns {(rgba: Uint8ClampedArray, breite: number, hoehe: number) => (string|null)} Text des QR-Codes oder null
 */
export function erstelleLeser(jsQR) {
  if (typeof jsQR !== 'function') throw new Error('Der QR-Leser (jsQR) fehlt.');
  return function lies(rgba, breite, hoehe) {
    if (!rgba || !Number.isInteger(breite) || !Number.isInteger(hoehe) || breite <= 0 || hoehe <= 0) return null;
    if (rgba.length !== breite * hoehe * 4) return null;
    let fund = null;
    try {
      // Karten sind dunkel auf hell gedruckt – umgekehrte Farben müssen nicht probiert werden.
      fund = jsQR(rgba, breite, hoehe, { inversionAttempts: 'dontInvert' });
    } catch {
      fund = null;
    }
    const text = fund && typeof fund.data === 'string' ? fund.data : '';
    if (!text || text.length > MAX_TEXTLAENGE) return null;
    return text;
  };
}
