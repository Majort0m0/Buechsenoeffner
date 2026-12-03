// Schreibt ein JavaScript-Objekt als Apple-„Property List“ im XML-Format.
// Unterstützt genau das, was eine Kurzbefehl-Datei braucht: Wörterbuch, Liste, Text, ganze Zahl, Wahrheitswert.

const KOPF = '<?xml version="1.0" encoding="UTF-8"?>\n'
  + '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n'
  + '<plist version="1.0">\n';

/** Text so maskieren, dass er in XML unverändert wieder herauskommt. */
export function xmlText(text) {
  const s = String(text);
  // In XML 1.0 verbotene Zeichen (Steuerzeichen, einzelne Surrogat-Hälften, U+FFFE/U+FFFF) gar nicht erst zulassen.
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/.test(s) || !s.isWellFormed()) {
    throw new Error('Der Text enthält Zeichen, die in einer Kurzbefehl-Datei nicht erlaubt sind.');
  }
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;');
}

function knoten(wert, einzug) {
  const innen = einzug + '\t';
  if (typeof wert === 'string') return `${einzug}<string>${xmlText(wert)}</string>\n`;
  if (typeof wert === 'boolean') return `${einzug}<${wert ? 'true' : 'false'}/>\n`;
  if (typeof wert === 'number') {
    if (!Number.isSafeInteger(wert)) throw new Error('In einer Kurzbefehl-Datei sind hier nur ganze Zahlen vorgesehen.');
    return `${einzug}<integer>${wert}</integer>\n`;
  }
  if (Array.isArray(wert)) {
    if (wert.length === 0) return `${einzug}<array/>\n`;
    return `${einzug}<array>\n${wert.map((w) => knoten(w, innen)).join('')}${einzug}</array>\n`;
  }
  if (wert && typeof wert === 'object') {
    const eintraege = Object.entries(wert);
    if (eintraege.length === 0) return `${einzug}<dict/>\n`;
    return `${einzug}<dict>\n${eintraege.map(([k, w]) => `${innen}<key>${xmlText(k)}</key>\n${knoten(w, innen)}`).join('')}${einzug}</dict>\n`;
  }
  throw new Error(`Dieser Wert passt nicht in eine Kurzbefehl-Datei: ${typeof wert}`);
}

/** @returns {string} vollständige XML-Property-List */
export function zuPlistXml(wurzel) {
  return `${KOPF}${knoten(wurzel, '')}</plist>\n`;
}
