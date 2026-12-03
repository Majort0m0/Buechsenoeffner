// Verwaltung des Schul-Schlüssels.
//
// Grundregel: Der Schlüssel steht nur im Arbeitsspeicher dieser Seite. Schließt oder lädt man die
// Seite neu, ist er weg. Nur wenn die Lehrkraft ausdrücklich "in diesem Browser speichern" ankreuzt,
// wird er im Speicher des Browsers (localStorage) abgelegt – und beim Abwählen sofort wieder gelöscht.
// Das geht nur, wenn die Seite vom eigenen Computer kommt (siehe darfImBrowserSpeichern).
// Der Schlüssel wird nie protokolliert und nie in eine Adresse (URL) geschrieben.
//
// "Gesichert" heißt hier: Die Lehrkraft hat bestätigt, dass sie den Schlüssel sicher abgelegt hat – am besten,
// indem sie die heruntergeladene Datei zur Kontrolle wieder auswählt. Ein Klick auf "Herunterladen", "Kopieren"
// oder "Teilen" allein genügt nicht: Ob die Datei wirklich angekommen ist, kann die Seite nicht wissen.
// Auch das Ablegen im Browser zählt NICHT als Sicherung – Browser räumen ihren Speicher auf (Safari z. B. nach
// einigen Wochen ohne Besuch der Seite), und dann wären alle gedruckten Karten wertlos.

import { istSchluesselGueltig, neuerSchluessel, schluesselKennung } from './bycs-karte.js';
import { zustand, melde } from './zustand.js';

const SPEICHER_NAME = 'bycs-karten.schul-schluessel';
/** Merker (ohne Geheimnis): Der im Browser abgelegte Schlüssel wurde noch nie als Datei gesichert. */
const SPEICHER_UNGESICHERT = 'bycs-karten.schluessel-noch-nicht-gesichert';

/** Adressen, unter denen nur dieser Computer selbst die Seite erreicht (so startet sie der mitgelieferte Server). */
const NUR_DIESER_COMPUTER = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * Darf der Schlüssel hier im Browser abgelegt werden? Nur, wenn die Seite vom eigenen Computer kommt.
 * Der Speicher des Browsers gehört zur Adresse der Seite (Schema, Rechnername, Anschluss) – nicht zum Unterordner.
 * Auf einer Schul-Homepage könnte deshalb jede andere Seite derselben Adresse (zum Beispiel ein Zusatz des
 * Homepage-Baukastens) den Schlüssel lesen oder gegen einen eigenen austauschen. Dort lädt die Lehrkraft den
 * Schlüssel bei jedem Besuch aus der Datei.
 */
export function darfImBrowserSpeichern() {
  try { return NUR_DIESER_COMPUTER.has(String(globalThis.location?.hostname ?? '')); } catch { return false; }
}

function speicher() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

/** Ist ein Schlüssel im Browser abgelegt? */
export function istImBrowserGespeichert() {
  try { return speicher()?.getItem(SPEICHER_NAME) != null; } catch { return false; }
}

function schreibeInBrowser(s) {
  s.setItem(SPEICHER_NAME, zustand.schluessel);
  if (zustand.schluesselUngesichert) s.setItem(SPEICHER_UNGESICHERT, '1');
  else s.removeItem(SPEICHER_UNGESICHERT);
}

function loescheAusBrowser() {
  const s = speicher();
  try { s?.removeItem(SPEICHER_NAME); s?.removeItem(SPEICHER_UNGESICHERT); } catch { /* nichts zu tun */ }
}

/** Ablegen im Browser ein- oder ausschalten. @returns {boolean} hat es geklappt? */
export function speichereImBrowser(an) {
  try {
    if (an && !darfImBrowserSpeichern()) return false;
    if (an && zustand.schluessel) {
      const s = speicher();
      if (!s) return false;
      schreibeInBrowser(s);
      if (s.getItem(SPEICHER_NAME) !== zustand.schluessel) return false; // manche Browser nehmen im privaten Modus nichts an
    } else {
      loescheAusBrowser();
    }
    melde('schluessel');
    return true;
  } catch {
    return false;
  }
}

/**
 * Schlüssel übernehmen (eingefügt, aus Datei oder neu erzeugt).
 * @returns {Promise<boolean>} false, wenn der Text kein gültiger Schlüssel ist
 */
export async function setzeSchluessel(text, { neu = false } = {}) {
  const schluessel = String(text ?? '').trim();
  if (!istSchluesselGueltig(schluessel)) return false;
  zustand.schluessel = schluessel;
  zustand.schluesselKennung = await schluesselKennung(schluessel);
  zustand.schluesselUngesichert = neu;
  // Ein bisher im Browser abgelegter anderer Schlüssel wird nicht stillschweigend behalten.
  if (darfImBrowserSpeichern() && istImBrowserGespeichert()) {
    try { schreibeInBrowser(speicher()); } catch { /* dann eben nicht */ }
  }
  melde('schluessel');
  return true;
}

export async function erzeugeSchluessel() {
  await setzeSchluessel(neuerSchluessel(), { neu: true });
}

/** Schlüssel von dieser Seite entfernen – auch aus dem Browser-Speicher. */
export function entferneSchluessel() {
  zustand.schluessel = null;
  zustand.schluesselKennung = null;
  zustand.schluesselUngesichert = false;
  loescheAusBrowser();
  melde('schluessel');
}

/**
 * Beim Start: einen früher bewusst im Browser abgelegten Schlüssel wieder laden.
 * Auf einem Webserver (nicht 127.0.0.1/localhost) wird nichts geladen: Ein Eintrag dort kann von einer anderen
 * Seite derselben Adresse stammen. Er wird gelöscht, damit dort auch kein Schlüssel liegen bleibt.
 * @returns {Promise<boolean>} wurde ein Schlüssel geladen?
 */
export async function ladeGespeichertenSchluessel() {
  if (!darfImBrowserSpeichern()) {
    if (istImBrowserGespeichert()) loescheAusBrowser();
    return false;
  }
  let text = null;
  let ungesichert = false;
  try {
    text = speicher()?.getItem(SPEICHER_NAME) ?? null;
    ungesichert = speicher()?.getItem(SPEICHER_UNGESICHERT) === '1';
  } catch { text = null; }
  if (text === null) return false;
  if (!istSchluesselGueltig(text)) {
    loescheAusBrowser();
    return false;
  }
  zustand.schluessel = text.trim();
  zustand.schluesselKennung = await schluesselKennung(zustand.schluessel);
  zustand.schluesselUngesichert = ungesichert;
  melde('schluessel');
  return true;
}

/** Die Lehrkraft hat bestätigt, dass der Schlüssel sicher abgelegt ist – die Warnung "noch nicht gesichert" kann weg. */
export function markiereGesichert() {
  if (!zustand.schluesselUngesichert) return;
  zustand.schluesselUngesichert = false;
  try { speicher()?.removeItem(SPEICHER_UNGESICHERT); } catch { /* nichts zu tun */ }
  melde('schluessel');
}

/** Wäre der Schlüssel unwiederbringlich weg, wenn die Seite jetzt geschlossen wird? */
export function gehtBeimSchliessenVerloren() {
  return Boolean(zustand.schluessel) && zustand.schluesselUngesichert && !istImBrowserGespeichert();
}

/**
 * Schlüssel aus dem Inhalt einer Datei oder aus eingefügtem Text herauslesen.
 * Üblich ist eine Datei, die nur die 43 Zeichen enthält; zusätzlicher Text drumherum stört aber nicht.
 * @returns {string|null}
 */
export function findeSchluessel(text) {
  const t = String(text ?? '').replace(/^\uFEFF/, '').trim();
  if (istSchluesselGueltig(t)) return t;
  // alle zusammenhängenden Zeichenfolgen aus Schlüssel-Zeichen, die genau 43 Zeichen lang sind
  const treffer = t.split(/[^A-Za-z0-9_-]+/).filter((teil) => teil.length === 43);
  const gueltig = [...new Set(treffer.filter(istSchluesselGueltig))];
  return gueltig.length === 1 ? gueltig[0] : null;
}

/** Enthält dieser Datei-Inhalt genau den geladenen Schlüssel? (Kontrolle, ob die Schlüssel-Datei richtig gespeichert wurde) */
export function istDateiDesGeladenenSchluessels(text) {
  return Boolean(zustand.schluessel) && findeSchluessel(text) === zustand.schluessel;
}

/** Dateiname für die Schlüssel-Datei – enthält nur die ungefährliche Kennung. */
export function schluesselDateiname() {
  return `schul-schluessel-${zustand.schluesselKennung ?? 'unbekannt'}.txt`;
}

/**
 * Inhalt der Schlüssel-Datei: genau die 43 Zeichen des Schlüssels, sonst nichts (auch kein Zeilenende).
 * So können Kurzbefehl und Anmeldeprogramm die Datei unverändert einlesen.
 */
export function schluesselDateiInhalt() {
  return String(zustand.schluessel ?? '');
}
