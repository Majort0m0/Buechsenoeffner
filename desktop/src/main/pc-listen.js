// Die PC-Listen für die Bildzeichen-Anmeldung auf diesem Computer.
//
// Eine PC-Liste ("BYCSLISTE1:…", Datei mit der Endung .bycsliste) erstellt der Kartengenerator. Sie
// ist mit dem Schul-Schlüssel verschlüsselt (shared/bycs-liste.js). Gespeichert wird sie GENAU SO,
// wie sie geladen wurde – verschlüsselt – in der Datei pc-listen.json im Datenordner. Geöffnet wird
// sie nur im Arbeitsspeicher des Hauptprogramms, mit dem eingerichteten Schul-Schlüssel.
//
// Mehrere Listen (zum Beispiel für mehrere Klassen) werden zusammengeführt: Kommt eine Kennung in
// mehreren Listen vor, gilt die zuletzt geladene.
//
// Ohne Electron, damit es sich einzeln prüfen lässt.

import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { fuehreListenZusammen, istListenText, ListenFehler, oeffneListe } from './gemeinsam.js';
import { entferneDatei, schreibeSicher } from './geschuetzte-datei.js';

export const DATEINAME = 'pc-listen.json';
const FORMAT = 'bycs-karten-login/pc-listen/1';
/** Größer ist keine PC-Liste (2000 Kinder ergeben etwa 1 MB). */
export const MAX_LISTENTEXT = 4 * 1024 * 1024;
export const MAX_LISTEN = 20;

/** @param {{ ordner: string }} abh */
export function erstellePcListen({ ordner }) {
  const datei = path.join(ordner, DATEINAME);
  /** Die verschlüsselten Listentexte, wie geladen. */
  let texte = [];
  /** Dazu jeweils die geöffnete Liste: { erstellt, eintraege } */
  let geoeffnet = [];
  /** Alle Kinder aller Listen, zusammengeführt. */
  let eintraege = [];
  /** Warum sich die gespeicherten Listen nicht öffnen ließen (ListenFehler-Code) – sonst null. */
  let fehler = null;
  let dateiDa = false;

  function fuehreZusammen() {
    let alle = [];
    for (const liste of geoeffnet) alle = fuehreListenZusammen(alle, liste.eintraege);
    eintraege = alle;
  }

  function leere() {
    texte = [];
    geoeffnet = [];
    eintraege = [];
    fehler = null;
    dateiDa = false;
  }

  /**
   * Gespeicherte Listen mit dem Schul-Schlüssel öffnen.
   * @returns {Promise<'KEINE'|'OK'|'FEHLER'>}
   */
  async function lade(schluessel) {
    leere();
    let roh;
    try {
      roh = await readFile(datei, 'utf8');
    } catch (e) {
      if (e && e.code === 'ENOENT') return 'KEINE';
      dateiDa = true;
      fehler = 'BESCHAEDIGT';
      return 'FEHLER';
    }
    dateiDa = true;
    let huelle;
    try { huelle = JSON.parse(roh); } catch { huelle = null; }
    const liste = huelle && huelle.format === FORMAT && Array.isArray(huelle.listen) ? huelle.listen : null;
    if (!liste || liste.length === 0 || liste.length > MAX_LISTEN || !liste.every((t) => typeof t === 'string' && t.length <= MAX_LISTENTEXT)) {
      fehler = 'BESCHAEDIGT';
      return 'FEHLER';
    }
    try {
      const offen = [];
      for (const text of liste) offen.push(await oeffneListe(text, schluessel));
      texte = liste;
      geoeffnet = offen;
    } catch (e) {
      fehler = e instanceof ListenFehler ? e.code : 'BESCHAEDIGT';
      return 'FEHLER';
    }
    fuehreZusammen();
    return 'OK';
  }

  /**
   * Eine neue Liste nur öffnen und prüfen (noch nicht übernehmen). Wirft ListenFehler.
   */
  async function oeffne(text, schluessel) {
    if (typeof text !== 'string' || text.length > MAX_LISTENTEXT || !istListenText(text)) {
      throw new ListenFehler('KEINE_LISTE', 'Das ist keine PC-Liste.');
    }
    return oeffneListe(text.trim(), schluessel);
  }

  /**
   * Eine geöffnete Liste übernehmen und speichern.
   * @param {'ersetzen'|'hinzufuegen'} modus
   * @returns {Promise<{ok:true} | {ok:false, grund:'ZU_VIELE'|'SCHREIBFEHLER'}>}
   */
  async function uebernimm(text, liste, modus) {
    const sauber = text.trim();
    let neueTexte;
    let neueListen;
    if (modus === 'hinzufuegen' && fehler === null) {
      const schon = texte.indexOf(sauber);
      neueTexte = schon >= 0 ? texte : [...texte, sauber];
      neueListen = schon >= 0 ? geoeffnet : [...geoeffnet, liste];
    } else {
      neueTexte = [sauber];
      neueListen = [liste];
    }
    if (neueTexte.length > MAX_LISTEN) return { ok: false, grund: 'ZU_VIELE' };
    if (!(await schreibeSicher(datei, `${JSON.stringify({ format: FORMAT, listen: neueTexte })}\n`))) return { ok: false, grund: 'SCHREIBFEHLER' };
    texte = neueTexte;
    geoeffnet = neueListen;
    fehler = null;
    dateiDa = true;
    fuehreZusammen();
    return { ok: true };
  }

  /**
   * Eine Liste (Nummer aus der Übersicht) oder alle entfernen.
   * @param {number|'alle'} nr
   */
  async function entferne(nr) {
    if (nr === 'alle' || fehler !== null || texte.length <= 1) {
      leere();
      return entferneDatei(datei);
    }
    if (!Number.isInteger(nr) || nr < 0 || nr >= texte.length) return false;
    const neueTexte = texte.filter((_t, i) => i !== nr);
    if (!(await schreibeSicher(datei, `${JSON.stringify({ format: FORMAT, listen: neueTexte })}\n`))) return false;
    texte = neueTexte;
    geoeffnet = geoeffnet.filter((_l, i) => i !== nr);
    fuehreZusammen();
    return true;
  }

  const vergleich = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

  return {
    datei,
    lade,
    oeffne,
    uebernimm,
    entferne,
    /** Alle Kinder (zusammengeführt) – nur für das Hauptprogramm. */
    eintraege: () => eintraege,
    /** Liegt eine Listen-Datei auf diesem Computer (auch eine, die sich nicht öffnen ließ)? */
    vorhanden: () => dateiDa,
    fehler: () => fehler,
    /** Übersicht für die Lehrkraft: ohne Kennungen, ohne Bildzeichen. */
    uebersicht: () => geoeffnet.map((l, nr) => ({
      nr,
      erstellt: l.erstellt,
      anzahl: l.eintraege.length,
      klassen: [...new Set(l.eintraege.map((e) => e.klasse))].sort((a, b) => vergleich.compare(a, b)),
    })),
    vergiss: leere,
  };
}
