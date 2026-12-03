// Prüfung von Kennung und Passwort – dieselben Regeln für die einzelne Karte und für Klassenlisten.
//
// Reine Funktionen ohne Seitenbezug – laufen im Browser und (für die Tests) in Node.
// Die Meldungen enthalten nie die Zugangsdaten selbst.

/** Kennung und Passwort zusammen (als UTF-8). Mehr ergäbe einen QR-Code, der auf 40 mm zu fein für eine Kamera ist. */
export const MAX_ZUGANGSDATEN_BYTES = 400;
/** Ab so vielen Zeichen (Kennung und Passwort zusammen) wird der QR-Code merklich feiner – dann gibt es einen Hinweis. */
export const LANG_AB_ZEICHEN = 110;

export const MELDUNG = Object.freeze({
  kennungFehlt: 'Kennung fehlt',
  passwortFehlt: 'Passwort fehlt',
  zuLang: 'Kennung und Passwort sind zusammen zu lang für einen lesbaren QR-Code',
  kennungLeerzeichen: 'Kennung enthält ein Leerzeichen – bitte prüfen',
  passwortRand: 'Passwort beginnt oder endet mit einem Leerzeichen – bitte prüfen',
  sehrLang: 'Sehr lange Zugangsdaten – der QR-Code wird feiner, bitte nach dem Druck prüfen',
});

/**
 * Kennung und Passwort beurteilen.
 * @param {string} kennung Leerraum am Rand zählt nicht – er wird auch beim Verschlüsseln entfernt
 * @param {string} passwort wird nicht verändert (ein Leerzeichen kann zum Passwort gehören)
 * @returns {{fehler:string[], hinweise:string[]}} fehler: so entsteht keine Karte; hinweise: Karte entsteht, bitte prüfen
 */
export function pruefeZugangsdaten(kennung, passwort) {
  const u = String(kennung ?? '').trim();
  const p = String(passwort ?? '');
  const fehler = [];
  const hinweise = [];
  if (!u) fehler.push(MELDUNG.kennungFehlt);
  if (!p) fehler.push(MELDUNG.passwortFehlt);
  if (/\s/.test(u)) hinweise.push(MELDUNG.kennungLeerzeichen);
  if (p && p !== p.trim()) hinweise.push(MELDUNG.passwortRand);
  // Je mehr Zeichen, desto feiner wird der QR-Code. Ab einer gewissen Länge kann ihn keine Kamera mehr zuverlässig lesen.
  if (new TextEncoder().encode(u + p).length > MAX_ZUGANGSDATEN_BYTES) fehler.push(MELDUNG.zuLang);
  else if (u.length + p.length > LANG_AB_ZEICHEN) hinweise.push(MELDUNG.sehrLang);
  return { fehler, hinweise };
}
