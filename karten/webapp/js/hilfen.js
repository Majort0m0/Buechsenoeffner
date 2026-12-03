// Kleine Helfer für die Oberfläche. Es wird bewusst nie innerHTML benutzt: Inhalte aus Listen
// (Namen, Kennungen …) landen immer als reiner Text in der Seite.

export const $ = (auswahl, wurzel = document) => wurzel.querySelector(auswahl);
export const $$ = (auswahl, wurzel = document) => Array.from(wurzel.querySelectorAll(auswahl));

/**
 * Element bauen: el('p', { class: 'klein' }, 'Text', kindElement)
 * Attribute mit Wert false/null/undefined werden weggelassen.
 */
export function el(tag, attribute = {}, ...kinder) {
  const e = document.createElement(tag);
  for (const [name, wert] of Object.entries(attribute)) {
    if (wert === false || wert === null || wert === undefined) continue;
    if (name === 'class') e.className = wert;
    else if (name === 'text') e.textContent = wert;
    else if (name.startsWith('data-')) e.setAttribute(name, wert);
    else if (name in e && typeof wert !== 'string') e[name] = wert;
    else e.setAttribute(name, wert === true ? '' : wert);
  }
  for (const kind of kinder.flat()) {
    if (kind === null || kind === undefined || kind === false) continue;
    e.append(kind);
  }
  return e;
}

export function leere(element) {
  element.replaceChildren();
  return element;
}

/** Funktion erst ausführen, wenn eine kurze Zeit lang nichts mehr passiert ist. */
export function entprellt(fn, ms = 150) {
  let zeit;
  return (...args) => {
    clearTimeout(zeit);
    zeit = setTimeout(() => fn(...args), ms);
  };
}

/** Datei aus dem Browser heraus speichern (kein Server beteiligt). */
export function ladeHerunter(dateiname, inhalt, typ = 'text/plain') {
  const blob = inhalt instanceof Blob ? inhalt : new Blob([inhalt], { type: typ });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: dateiname, class: 'versteckt' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Text in die Zwischenablage legen. @returns {Promise<boolean>} hat es geklappt? */
export async function kopiere(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* weiter mit dem älteren Weg */ }
  const feld = el('textarea', { class: 'versteckt', readonly: true, 'aria-hidden': 'true' });
  feld.value = text;
  document.body.append(feld);
  feld.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  feld.value = '';
  feld.remove();
  return ok;
}

/** Meldung in einem dafür vorgesehenen Absatz zeigen. art: '' | 'ok' | 'warnung' | 'fehler' */
export function zeigeMeldung(element, text, art = '') {
  element.textContent = text ?? '';
  element.hidden = !text;
  element.classList.remove('ok', 'warnung', 'fehler');
  if (art) element.classList.add(art);
}

const KANN_PER_STIL_VERDECKEN = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('-webkit-text-security', 'disc');

/**
 * Textfeld verdecken (Punkte statt Zeichen) oder wieder lesbar machen.
 * Verdeckt wird per Stylesheet. Die Felder sind absichtlich keine "Passwort-Felder" des Browsers –
 * sonst würde der Browser anbieten, die Passwörter der Kinder in seinem Passwort-Speicher abzulegen.
 * Nur wenn ein Browser das Verdecken per Stylesheet nicht kann, wird ersatzweise ein Passwort-Feld benutzt.
 */
export function verdecke(feld, verdeckt = true) {
  if (KANN_PER_STIL_VERDECKEN) feld.classList.toggle('geheim', verdeckt);
  else feld.type = verdeckt ? 'password' : 'text';
}

/** Schalter "Anzeigen / Verbergen" für ein verdecktes Textfeld. */
export function verbindeAnzeigeSchalter(knopf, feld) {
  let offen = false;
  const setze = (neu) => {
    offen = neu;
    verdecke(feld, !offen);
    knopf.setAttribute('aria-pressed', String(offen));
    knopf.textContent = offen ? 'Verbergen' : 'Anzeigen';
  };
  knopf.addEventListener('click', () => setze(!offen));
  setze(false);
  return { verbergen: () => setze(false) };
}
