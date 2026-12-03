// Die Lehrkraft-PIN schützt die Lehrkraft-Funktionen am Computer (PC-Liste laden, Kinder entsperren …).
//
//   - Gespeichert wird nie die PIN selbst, sondern nur ein langsamer, gesalzener Hash (scrypt aus
//     node:crypto). Vor dem Hashen wird die PIN zusätzlich mit einem Schlüssel verrührt, der aus dem
//     Schul-Schlüssel abgeleitet ist ("Pfeffer"): Wer nur die Datei hat, kann die PIN nicht einmal
//     durch Ausprobieren aller Zahlen finden.
//   - Die Datei trägt ein Prüfsiegel (geschuetzte-datei.js): Eine selbst eingetragene PIN oder
//     gelöschte Fehlversuche fallen auf. Eine veränderte Datei gilt als "keine gültige PIN" – dann
//     hilft nur noch "PIN vergessen" mit dem Schul-Schlüssel.
//   - Nach 5 falschen Eingaben muss 5 Minuten gewartet werden – auch über einen Neustart hinweg
//     (Wartezeit: siehe uhr.js). Geprüft wird immer eine Eingabe nach der anderen, nie mehrere
//     gleichzeitig.
//
// Ohne Electron, damit es sich einzeln prüfen lässt.

import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { promisify } from 'node:util';

import { entferneDatei, leiteSchluesselAb, liesVersiegelt, schreibeVersiegelt } from './geschuetzte-datei.js';

const scryptAsync = promisify(scrypt);

export const DATEINAME = 'lehrkraft-pin.json';
const FORMAT = 'bycs-karten-login/lehrkraft-pin/1';
export const PIN_MIN = 6;
export const PIN_MAX = 20;
export const MAX_FEHLER = 5;
export const SPERRE_MS = 5 * 60 * 1000;
/** scrypt mit 32 MiB Arbeitsspeicher – auf einem Schul-PC etwa eine Zehntelsekunde pro Prüfung. */
const SCRYPT = Object.freeze({ N: 2 ** 15, r: 8, p: 1, laenge: 32 });

/** 111111, 123456, 987654, 890123 … */
function zuEinfach(pin) {
  if (/^(\d)\1+$/.test(pin)) return true;
  const schritte = new Set();
  for (let i = 1; i < pin.length; i++) schritte.add((Number(pin[i]) - Number(pin[i - 1]) + 10) % 10);
  return schritte.size === 1 && (schritte.has(1) || schritte.has(9));
}

/**
 * Taugt die PIN? (Mit `wiederholung`: stimmt auch die zweite Eingabe?)
 * @returns {null | 'LEER'|'NUR_ZIFFERN'|'ZU_KURZ'|'ZU_LANG'|'ZU_EINFACH'|'UNGLEICH'}
 */
export function pinFehler(pin, wiederholung) {
  const p = typeof pin === 'string' ? pin.trim() : '';
  if (!p) return 'LEER';
  if (!/^\d+$/.test(p)) return 'NUR_ZIFFERN';
  if (p.length < PIN_MIN) return 'ZU_KURZ';
  if (p.length > PIN_MAX) return 'ZU_LANG';
  if (zuEinfach(p)) return 'ZU_EINFACH';
  if (wiederholung !== undefined && p !== (typeof wiederholung === 'string' ? wiederholung.trim() : '')) return 'UNGLEICH';
  return null;
}

export function pinFehlerText(code) {
  switch (code) {
    case 'LEER': return 'Bitte eine PIN eingeben.';
    case 'NUR_ZIFFERN': return 'Die PIN besteht nur aus Ziffern (0 bis 9).';
    case 'ZU_KURZ': return `Die PIN muss mindestens ${PIN_MIN} Ziffern haben.`;
    case 'ZU_LANG': return `Die PIN darf höchstens ${PIN_MAX} Ziffern haben.`;
    case 'ZU_EINFACH': return 'Diese PIN ist zu leicht zu erraten (zum Beispiel 123456 oder 111111). Bitte eine andere PIN wählen.';
    case 'UNGLEICH': return 'Die beiden Eingaben der neuen PIN stimmen nicht überein. Bitte zweimal gleich eingeben.';
    default: return 'Diese PIN geht nicht.';
  }
}

const zweierPotenz = (n) => Number.isInteger(n) && n >= 2 ** 14 && n <= 2 ** 20 && (n & (n - 1)) === 0;

function gueltigerEintrag(d) {
  return !!d && typeof d === 'object' && d.verfahren === 'scrypt' && zweierPotenz(d.N)
    && Number.isInteger(d.r) && d.r >= 1 && d.r <= 32 && Number.isInteger(d.p) && d.p >= 1 && d.p <= 4
    && Number.isInteger(d.laenge) && d.laenge >= 16 && d.laenge <= 64
    && typeof d.salz === 'string' && /^[A-Za-z0-9_-]{22,}$/.test(d.salz)
    && typeof d.hash === 'string' && /^[A-Za-z0-9_-]{22,}$/.test(d.hash);
}

/**
 * @param {{ ordner: string, uhr: ReturnType<import('./uhr.js').erstelleUhr>, sperreMs?: number, maxFehler?: number }} abh
 */
export function erstelleLehrkraftPin({ ordner, uhr, sperreMs = SPERRE_MS, maxFehler = MAX_FEHLER }) {
  const datei = path.join(ordner, DATEINAME);
  let siegelSchluessel = null;
  let pfeffer = null;
  /** 'KEINE' (noch nie festgelegt) | 'OK' | 'UNGUELTIG' (Datei verändert, beschädigt oder von einem anderen Schul-Schlüssel) */
  let status = 'KEINE';
  let eintrag = null;
  let fehler = 0;
  let sperreEnde = 0;
  let kette = Promise.resolve();

  /** Eins nach dem anderen – nie zwei Prüfungen gleichzeitig. */
  const nacheinander = (schritt) => {
    const lauf = kette.then(schritt);
    kette = lauf.catch(() => {});
    return lauf;
  };

  function speichere() {
    if (!siegelSchluessel || !eintrag) return Promise.resolve(false);
    return schreibeVersiegelt(datei, {
      format: FORMAT,
      schluessel: siegelSchluessel,
      daten: { ...eintrag, fehler, warten: uhr.alsSpeicher(sperreEnde) },
    });
  }

  function berechne(pin, w) {
    const vorbereitet = createHmac('sha256', pfeffer).update(String(pin).trim()).digest();
    return scryptAsync(vorbereitet, Buffer.from(w.salz, 'base64url'), w.laenge, { N: w.N, r: w.r, p: w.p, maxmem: 256 * w.N * w.r * w.p + 1024 * 1024 });
  }

  function vergiss() {
    siegelSchluessel = null;
    pfeffer = null;
    status = 'KEINE';
    eintrag = null;
    fehler = 0;
    sperreEnde = 0;
  }

  /** Gespeicherte PIN (Hash) mit dem Schul-Schlüssel laden. */
  function lade(schulSchluessel) {
    return nacheinander(async () => {
      vergiss();
      siegelSchluessel = leiteSchluesselAb(schulSchluessel, 'lehrkraft-pin/siegel/1');
      pfeffer = leiteSchluesselAb(schulSchluessel, 'lehrkraft-pin/pfeffer/1');
      const erg = await liesVersiegelt(datei, { format: FORMAT, schluessel: siegelSchluessel });
      if (erg.status === 'FEHLT') return status;
      if (erg.status !== 'OK' || !gueltigerEintrag(erg.daten)) {
        status = 'UNGUELTIG';
        return status;
      }
      const d = erg.daten;
      eintrag = { verfahren: 'scrypt', N: d.N, r: d.r, p: d.p, laenge: d.laenge, salz: d.salz, hash: d.hash };
      fehler = Number.isInteger(d.fehler) && d.fehler > 0 ? Math.min(d.fehler, maxFehler - 1) : 0;
      sperreEnde = uhr.ausSpeicher(d.warten, sperreMs);
      status = 'OK';
      return status;
    });
  }

  /** @returns {{ status: 'KEINE'|'OK'|'UNGUELTIG', wartenMs: number }} */
  const stand = () => ({ status, wartenMs: status === 'OK' ? uhr.restMs(sperreEnde) : 0 });

  /**
   * PIN prüfen.
   * @returns {Promise<{ok:true} | {ok:false, grund:'KEINE_PIN'} | {ok:false, grund:'WARTEN', wartenMs:number} | {ok:false, grund:'FALSCH', uebrig:number}>}
   */
  function pruefe(pin) {
    return nacheinander(async () => {
      if (status !== 'OK' || !pfeffer) return { ok: false, grund: 'KEINE_PIN' };
      const warten = uhr.restMs(sperreEnde);
      if (warten > 0) return { ok: false, grund: 'WARTEN', wartenMs: warten };
      let richtig = false;
      if (typeof pin === 'string' && pin.length > 0 && pin.length <= 100) {
        const berechnet = await berechne(pin, eintrag);
        const gespeichert = Buffer.from(eintrag.hash, 'base64url');
        richtig = berechnet.length === gespeichert.length && timingSafeEqual(berechnet, gespeichert);
      }
      if (richtig) {
        if (fehler !== 0 || sperreEnde !== 0) {
          fehler = 0;
          sperreEnde = 0;
          await speichere();
        }
        return { ok: true };
      }
      fehler += 1;
      if (fehler >= maxFehler) {
        fehler = 0;
        sperreEnde = uhr.endeIn(sperreMs);
      }
      await speichere();
      const wartenMs = uhr.restMs(sperreEnde);
      return wartenMs > 0 ? { ok: false, grund: 'WARTEN', wartenMs } : { ok: false, grund: 'FALSCH', uebrig: maxFehler - fehler };
    });
  }

  /**
   * Neue PIN festlegen. Ob das gerade erlaubt ist, entscheidet der Aufrufer.
   * @returns {Promise<boolean>} gespeichert?
   */
  function setze(pin) {
    return nacheinander(async () => {
      if (!pfeffer || pinFehler(pin)) return false;
      const werte = { verfahren: 'scrypt', ...SCRYPT, salz: randomBytes(16).toString('base64url') };
      const hash = (await berechne(pin, werte)).toString('base64url');
      eintrag = { ...werte, hash };
      fehler = 0;
      sperreEnde = 0;
      status = 'OK';
      return speichere();
    });
  }

  /** PIN-Datei entfernen (wenn der Schul-Schlüssel geändert oder entfernt wird). */
  function entferne() {
    return nacheinander(async () => {
      status = 'KEINE';
      eintrag = null;
      fehler = 0;
      sperreEnde = 0;
      return entferneDatei(datei);
    });
  }

  return { datei, lade, stand, pruefe, setze, entferne, vergiss };
}
