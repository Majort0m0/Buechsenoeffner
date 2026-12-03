// Findet den Schul-Schlüssel in eingefügtem Text oder im Inhalt einer Schlüssel-Datei.
// Bewusst großzügig: Der Schlüssel darf allein dastehen, in einer Zeile wie "Schul-Schlüssel: …"
// oder in einer JSON-Datei stecken. Ohne Electron, damit es sich einzeln testen lässt.

import { istSchluesselGueltig } from './gemeinsam.js';

/** Dateien, die größer sind, sind sicher keine Schlüssel-Datei. */
export const MAX_DATEI_BYTES = 64 * 1024;

// Ein Schlüssel besteht aus genau 43 Zeichen (Buchstaben, Ziffern, "-" und "_").
// Auch die verwandte Schreibweise mit "+" und "/" sowie ein angehängtes "=" werden verstanden.
const MUSTER = /(?<![A-Za-z0-9_\-+/])[A-Za-z0-9_\-+/]{43}(?![A-Za-z0-9_\-+/])=?/g;

function normalisiere(kandidat) {
  return kandidat.replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function ausText(text) {
  const funde = new Set();
  for (const treffer of text.match(MUSTER) ?? []) {
    const k = normalisiere(treffer);
    if (istSchluesselGueltig(k)) funde.add(k);
  }
  return [...funde];
}

/** Durchsucht JSON: zuerst Felder, deren Name nach "Schlüssel" klingt, dann alle Textfelder. */
function ausJson(wert) {
  const benannt = new Set();
  const alle = new Set();
  const besuche = (v, name, tiefe) => {
    if (tiefe > 6) return;
    if (typeof v === 'string') {
      for (const k of ausText(v)) {
        alle.add(k);
        if (/schl(ü|ue|u)ssel|key/i.test(name)) benannt.add(k);
      }
    } else if (Array.isArray(v)) {
      for (const e of v.slice(0, 200)) besuche(e, name, tiefe + 1);
    } else if (v && typeof v === 'object') {
      for (const [n, e] of Object.entries(v).slice(0, 200)) besuche(e, n, tiefe + 1);
    }
  };
  besuche(wert, '', 0);
  return benannt.size > 0 ? [...benannt] : [...alle];
}

/**
 * @param {string} text eingefügter Text oder Dateiinhalt
 * @returns {{schluessel: string} | {fehler: 'LEER'|'KEINER'|'MEHRERE'}}
 */
export function findeSchluessel(text) {
  if (typeof text !== 'string') return { fehler: 'LEER' };
  const inhalt = text.trim(); // trim() entfernt auch ein unsichtbares Byte-Order-Mark am Dateianfang
  if (!inhalt) return { fehler: 'LEER' };
  if (inhalt.length > MAX_DATEI_BYTES) return { fehler: 'KEINER' };

  let funde = null;
  if (inhalt.startsWith('{') || inhalt.startsWith('[')) {
    try { funde = ausJson(JSON.parse(inhalt)); } catch { funde = null; }
  }
  if (!funde || funde.length === 0) funde = ausText(inhalt);

  if (funde.length === 0) return { fehler: 'KEINER' };
  if (funde.length > 1) return { fehler: 'MEHRERE' };
  return { schluessel: funde[0] };
}

/** Verständliche Meldung zu einem Fehlercode von findeSchluessel(). */
export function schluesselFehlerText(fehler, woher = 'text') {
  const quelle = woher === 'datei' ? 'In der Datei' : 'Im eingefügten Text';
  switch (fehler) {
    case 'LEER':
      return woher === 'datei' ? 'Die Datei ist leer.' : 'Bitte zuerst den Schul-Schlüssel einfügen.';
    case 'MEHRERE':
      return `${quelle} stehen mehrere verschiedene Schlüssel. Bitte nur den einen Schul-Schlüssel verwenden.`;
    default:
      return `${quelle} wurde kein Schul-Schlüssel gefunden. Ein Schul-Schlüssel besteht aus 43 Zeichen und kommt aus dem Kartengenerator.`;
  }
}
