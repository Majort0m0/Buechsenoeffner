// Der Zustand der App. Er lebt ausschließlich im Arbeitsspeicher dieser Seite:
// Namen, Kennungen und Passwörter werden nirgends gespeichert und nirgendwohin gesendet.
// (Einzige Ausnahme: der Schul-Schlüssel, wenn die Lehrkraft das ausdrücklich ankreuzt – siehe schluessel.js.)

import { pruefeZugangsdaten } from './pruefung.js';
import { brauchtBild } from './karte.js';

export const zustand = {
  /** Schul-Schlüssel (43 Zeichen) oder null */
  schluessel: null,
  /** 4 Zeichen zum Vergleichen, nicht geheim */
  schluesselKennung: null,
  /** true, solange ein hier neu erzeugter Schlüssel noch nicht gesichert wurde */
  schluesselUngesichert: false,

  /** Eingaben der einzelnen Karte; bild = Nummer des Bildzeichens (1–50) oder null */
  einzel: { name: '', klasse: '', kennung: '', passwort: '', bild: null },

  /** Karten aus der Klassenliste (siehe csv.js: baueKarten und teileBildzeichenZu) */
  liste: [],
  /** Name der geladenen Liste, nur für die Anzeige */
  listenName: '',
  /** Hat die geladene Liste eine Spalte mit Bildzeichen (mit mindestens einem gültigen Eintrag)? */
  listeMitBildzeichen: false,
  /** So viele Kinder haben ein neu zugeteiltes Bildzeichen, das noch nicht als Klassenliste gespeichert wurde */
  bildzeichenUngespeichert: 0,

  /** Was zeigt der Druckbogen? 'liste' oder 'einzel' */
  druckQuelle: 'liste',
  /** inhalt: Was steht auf der Karte? 'qr' | 'bild' | 'beides' – oder null: automatisch (siehe kartenInhalt) */
  optionen: { schnittlinien: true, kennungZeigen: true, kontrollmass: true, inhalt: null },
};

const lauscher = new Set();

/** Über Änderungen Bescheid geben. thema: 'schluessel' | 'einzel' | 'liste' | 'druck' */
export function melde(thema) {
  for (const f of lauscher) f(thema);
}

export function beiAenderung(f) {
  lauscher.add(f);
}

/** Karten der Liste, die gedruckt werden können (ohne Fehler). */
export function druckbareListe() {
  return zustand.liste.filter((k) => k.fehler.length === 0);
}

/**
 * Was steht auf den Karten dieser Quelle? Hat die Lehrkraft beim Drucken etwas gewählt, gilt das. Sonst: QR-Code und
 * Bildzeichen, sobald es Bildzeichen gibt (Spalte in der Liste bzw. bei der einzelnen Karte gewählt) – andernfalls nur der QR-Code.
 * @param {'liste'|'einzel'|null} quelle
 * @returns {'qr'|'bild'|'beides'}
 */
export function kartenInhalt(quelle) {
  if (zustand.optionen.inhalt) return zustand.optionen.inhalt;
  const vorhanden = quelle === 'einzel' ? zustand.einzel.bild != null : quelle === 'liste' && zustand.listeMitBildzeichen;
  return vorhanden ? 'beides' : 'qr';
}

/** Karten der Liste, die mit diesem Inhalt gedruckt werden können (für Bildzeichen-Karten braucht jedes Kind ein Bildzeichen). */
export function listenKartenFuer(inhalt) {
  return druckbareListe().filter((k) => !brauchtBild(inhalt) || k.bild);
}

/** Eingaben der einzelnen Karte beurteilen: fehler = so entsteht keine Karte; hinweise = bitte prüfen. */
export function einzelPruefung() {
  return pruefeZugangsdaten(zustand.einzel.kennung, zustand.einzel.passwort);
}

/** Ergeben die Eingaben der einzelnen Karte eine Karte? (Kennung und Passwort vorhanden und nicht zu lang) */
export function einzelErgibtKarte() {
  return einzelPruefung().fehler.length === 0;
}
