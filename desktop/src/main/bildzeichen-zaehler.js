// Zählt falsch angetippte Bildzeichen – für jedes Kind einzeln und nur auf diesem Computer.
//
// Regeln:
//   - 3 falsche Bilder in Folge  -> 5 Minuten warten (die Restzeit wird angezeigt).
//   - 6 falsche Bilder insgesamt (seit dem letzten richtigen Bild oder dem Entsperren)
//                                -> gesperrt, bis die Lehrkraft entsperrt.
//   - Das richtige Bild setzt alles zurück.
//
// Gespeichert wird im Datenordner – ohne Namen und ohne Kennungen: Jedes Kind steht dort nur unter
// einem Fingerabdruck seiner Kennung (HMAC-SHA-256 mit einem Schlüssel, der aus dem Schul-Schlüssel
// abgeleitet ist). Die Datei trägt ein Prüfsiegel. Fehlt sie, obwohl eine PC-Liste geladen ist, oder
// wurde sie verändert, gilt sicherheitshalber JEDES Kind als gesperrt, bis die Lehrkraft entsperrt.
//
// Ohne Electron, damit es sich einzeln prüfen lässt.

import { createHmac } from 'node:crypto';
import path from 'node:path';

import { kennungsform } from './gemeinsam.js';
import { entferneDatei, leiteSchluesselAb, liesVersiegelt, schreibeVersiegelt } from './geschuetzte-datei.js';

export const DATEINAME = 'bildzeichen-zaehler.json';
const FORMAT = 'bycs-karten-login/bildzeichen-zaehler/1';
export const FOLGE_GRENZE = 3;
export const GESAMT_GRENZE = 6;
export const WARTEN_MS = 5 * 60 * 1000;
const MAX_KINDER = 5000;

const ganzzahl = (wert, hoechstens) => (Number.isInteger(wert) && wert > 0 ? Math.min(wert, hoechstens) : 0);

/**
 * @param {{ ordner: string, uhr: ReturnType<import('./uhr.js').erstelleUhr>, wartenMs?: number, folgeGrenze?: number, gesamtGrenze?: number }} abh
 */
export function erstelleBildzeichenZaehler({ ordner, uhr, wartenMs = WARTEN_MS, folgeGrenze = FOLGE_GRENZE, gesamtGrenze = GESAMT_GRENZE }) {
  const datei = path.join(ordner, DATEINAME);
  let siegelSchluessel = null;
  let kindSchluessel = null;
  /** Fingerabdruck der Kennung -> { folge, gesamt, gesperrt, ende } */
  const kinder = new Map();
  let allesGesperrt = false;

  const fingerabdruck = (kennung) => createHmac('sha256', kindSchluessel).update(kennungsform(kennung)).digest('base64url');

  function speichere() {
    if (!siegelSchluessel) return Promise.resolve(false);
    const liste = {};
    for (const [abdruck, k] of kinder) {
      const warten = uhr.alsSpeicher(k.ende);
      if (!k.folge && !k.gesamt && !k.gesperrt && !warten) continue;
      liste[abdruck] = { folge: k.folge, gesamt: k.gesamt, gesperrt: k.gesperrt, ...(warten ? { warten } : {}) };
    }
    return schreibeVersiegelt(datei, { format: FORMAT, schluessel: siegelSchluessel, daten: { allesGesperrt, kinder: liste } });
  }

  function vergiss() {
    siegelSchluessel = null;
    kindSchluessel = null;
    kinder.clear();
    allesGesperrt = false;
  }

  /**
   * Zähler mit dem Schul-Schlüssel laden.
   * @param {string} schulSchluessel
   * @param {{ listeVorhanden: boolean }} a Liegt eine PC-Liste auf diesem Computer?
   * @returns {Promise<'OK'|'LEER'|'FEHLT'|'UNGUELTIG'>}
   */
  async function lade(schulSchluessel, { listeVorhanden }) {
    vergiss();
    siegelSchluessel = leiteSchluesselAb(schulSchluessel, 'bildzeichen-zaehler/siegel/1');
    kindSchluessel = leiteSchluesselAb(schulSchluessel, 'bildzeichen-zaehler/kind/1');
    const erg = await liesVersiegelt(datei, { format: FORMAT, schluessel: siegelSchluessel, maxBytes: 2 * 1024 * 1024 });
    const daten = erg.status === 'OK' ? erg.daten : null;
    if (daten && typeof daten === 'object' && daten.kinder && typeof daten.kinder === 'object' && !Array.isArray(daten.kinder)) {
      allesGesperrt = daten.allesGesperrt === true;
      for (const [abdruck, k] of Object.entries(daten.kinder).slice(0, MAX_KINDER)) {
        if (!/^[A-Za-z0-9_-]{43}$/.test(abdruck) || !k || typeof k !== 'object') continue;
        kinder.set(abdruck, {
          folge: ganzzahl(k.folge, folgeGrenze - 1),
          gesamt: ganzzahl(k.gesamt, gesamtGrenze),
          gesperrt: k.gesperrt === true,
          ende: uhr.ausSpeicher(k.warten, wartenMs),
        });
      }
      return 'OK';
    }
    if (erg.status === 'FEHLT' && !listeVorhanden) return 'LEER';
    // Datei fehlt (obwohl eine Liste da ist), ist beschädigt oder wurde verändert: Niemand weiß, wie
    // oft schon falsch geraten wurde. Deshalb ist jedes Kind gesperrt, bis die Lehrkraft entsperrt.
    allesGesperrt = true;
    await speichere();
    return erg.status === 'FEHLT' ? 'FEHLT' : 'UNGUELTIG';
  }

  /**
   * @returns {{ art: 'FREI'|'WARTEN'|'GESPERRT', restMs: number, gesamt: number }}
   */
  function stand(kennung) {
    if (!kindSchluessel || allesGesperrt) return { art: 'GESPERRT', restMs: 0, gesamt: 0 };
    const k = kinder.get(fingerabdruck(kennung));
    if (!k) return { art: 'FREI', restMs: 0, gesamt: 0 };
    if (k.gesperrt) return { art: 'GESPERRT', restMs: 0, gesamt: k.gesamt };
    const rest = uhr.restMs(k.ende);
    return rest > 0 ? { art: 'WARTEN', restMs: rest, gesamt: k.gesamt } : { art: 'FREI', restMs: 0, gesamt: k.gesamt };
  }

  /** Ein falsches Bild. Liefert den Stand danach. */
  async function falsch(kennung) {
    if (!kindSchluessel) return stand(kennung);
    const abdruck = fingerabdruck(kennung);
    const k = kinder.get(abdruck) ?? { folge: 0, gesamt: 0, gesperrt: false, ende: 0 };
    k.folge += 1;
    k.gesamt += 1;
    if (k.gesamt >= gesamtGrenze) {
      k.gesperrt = true;
      k.folge = 0;
      k.ende = 0;
    } else if (k.folge >= folgeGrenze) {
      k.folge = 0;
      k.ende = uhr.endeIn(wartenMs);
    }
    kinder.set(abdruck, k);
    await speichere();
    return stand(kennung);
  }

  /** Das richtige Bild: Alle Zähler dieses Kindes beginnen von vorn. */
  async function richtig(kennung) {
    if (!kindSchluessel) return;
    if (kinder.delete(fingerabdruck(kennung))) await speichere();
  }

  /** Die Lehrkraft entsperrt ein Kind (Zähler auf null, Wartezeit vorbei). */
  async function entsperre(kennung) {
    if (!kindSchluessel) return false;
    kinder.delete(fingerabdruck(kennung));
    return speichere();
  }

  /** Die Lehrkraft entsperrt alle Kinder – auch nach einer fehlenden oder veränderten Zähler-Datei. */
  async function entsperreAlle() {
    if (!siegelSchluessel) return false;
    kinder.clear();
    allesGesperrt = false;
    return speichere();
  }

  /** Zähler von Kindern, die in keiner Liste mehr stehen, vergessen. */
  async function bereinige(kennungen) {
    if (!kindSchluessel) return;
    const bleiben = new Set(kennungen.map(fingerabdruck));
    let geaendert = false;
    for (const abdruck of [...kinder.keys()]) {
      if (!bleiben.has(abdruck)) {
        kinder.delete(abdruck);
        geaendert = true;
      }
    }
    if (geaendert) await speichere();
  }

  /** Zähler-Datei entfernen (wenn der Schul-Schlüssel geändert oder entfernt wird). */
  async function entferne() {
    kinder.clear();
    allesGesperrt = false;
    return entferneDatei(datei);
  }

  return {
    datei,
    lade,
    stand,
    falsch,
    richtig,
    entsperre,
    entsperreAlle,
    bereinige,
    entferne,
    vergiss,
    istAllesGesperrt: () => allesGesperrt,
  };
}
