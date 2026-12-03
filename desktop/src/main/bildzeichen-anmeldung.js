// Anmeldung mit Bildzeichen an Computern ohne Kamera – alle Regeln liegen hier im Hauptprogramm.
//
// Das Kind tippt im Startfenster auf seine Klasse, seinen Namen und sein Bild. Das Startfenster
// bekommt dafür nur Klassen, Anzeigenamen und neutrale Kennzahlen (zufällig, bei jeder Änderung der
// Liste neu) – nie die Kennung, nie das richtige Bild, nie die Karte. Ob das Bild stimmt, wird NUR
// hier entschieden. Stimmt es, gibt diese Datei die Karte (BYCS1-Text) an das Hauptprogramm, das
// damit denselben Weg geht wie bei einer gescannten Karte (main.js).
//
// Die Lehrkraft-Funktionen (Liste laden, entsperren, PIN ändern) gibt es nur nach Eingabe der
// Lehrkraft-PIN; "PIN vergessen" geht nur mit dem Schul-Schlüssel (das prüft main.js).
//
// Ins Protokoll kommen nur feste Stichworte und Zahlen – keine Namen, Kennungen oder Bildzeichen.

import { randomBytes } from 'node:crypto';

import { BILDZEICHEN, bildzeichen, ListenFehler } from './gemeinsam.js';
import { erstelleBildzeichenZaehler } from './bildzeichen-zaehler.js';
import { erstelleLehrkraftPin, MAX_FEHLER as PIN_MAX_FEHLER, pinFehler, pinFehlerText } from './lehrkraft-pin.js';
import { erstellePcListen, MAX_LISTEN } from './pc-listen.js';
import { restText } from './uhr.js';

/** So lange bleibt der Lehrkraft-Bereich nach der PIN offen (jede Aktion verlängert). */
export const FREIGABE_MS = 15 * 60 * 1000;

const TEXTE = Object.freeze({
  FALSCH: 'Das war nicht dein Bild.',
  GESPERRT: 'Zu viele falsche Bilder. Bitte die Lehrkraft fragen.',
  UNBEKANNT: 'Bitte tippe noch einmal auf deinen Namen.',
  SCHLUESSEL_FEHLT: 'Auf diesem Computer ist noch kein Schul-Schlüssel eingerichtet. Bitte zuerst den Schul-Schlüssel einrichten.',
  FREIGABE_NOETIG: 'Bitte zuerst die Lehrkraft-PIN eingeben.',
  PIN_FEHLT: 'Auf diesem Computer gibt es keine gültige Lehrkraft-PIN. Bitte mit „PIN vergessen?“ und dem Schul-Schlüssel eine neue PIN festlegen.',
  SCHREIBFEHLER: 'Das konnte auf diesem Computer nicht gespeichert werden (kein Schreibzugriff auf den Datenordner).',
});

/** Erst wartet das Kind, danach kann es es noch einmal versuchen. */
const wartenText = (ms, gerade) => `${gerade ? 'Du hast dreimal ein falsches Bild angetippt. ' : ''}Bitte warte ${restText(ms)}. Dann kannst du es noch einmal versuchen.`;

/** Kennung des Schlüssels, mit dem eine Liste erstellt wurde (steht unverschlüsselt vorn in der Liste). */
function listenKennung(text) {
  try {
    const roh = Buffer.from(String(text).trim().slice('BYCSLISTE1:'.length, 'BYCSLISTE1:'.length + 8), 'base64url');
    return roh.length >= 2 ? roh.subarray(0, 2).toString('hex').toUpperCase() : '';
  } catch {
    return '';
  }
}

/**
 * Verständliche Meldung zu einem Fehler beim Laden einer PC-Liste.
 * @param {string} code ListenFehler-Code
 * @param {{ text?: string, kennung?: string|null }} [a] Listentext und Kennung des Schlüssels auf diesem Computer
 */
export function listenFehlerText(code, { text = '', kennung = null } = {}) {
  switch (code) {
    case 'KEINE_LISTE':
      if (/^\s*BYCS1:/.test(text)) return 'Das ist eine einzelne Anmeldekarte, keine PC-Liste. Die PC-Liste erstellt der Kartengenerator als Datei mit der Endung „.bycsliste“.';
      return 'Das ist keine PC-Liste. Die PC-Liste erstellt der Kartengenerator als Datei mit der Endung „.bycsliste“; ihr Text beginnt mit „BYCSLISTE1:“.';
    case 'ANDERER_SCHLUESSEL': {
      const liste = listenKennung(text);
      const zusatz = liste && kennung ? ` (Liste: Kennung ${liste}, dieser Computer: Kennung ${kennung})` : '';
      return `Diese PC-Liste wurde mit einem anderen Schul-Schlüssel erstellt${zusatz}. Bitte die PC-Liste im Kartengenerator mit dem Schul-Schlüssel dieses Computers erstellen.`;
    }
    case 'SCHLUESSEL_UNGUELTIG':
      return 'Der Schul-Schlüssel auf diesem Computer ist ungültig. Bitte den Schul-Schlüssel neu einrichten.';
    case 'BESCHAEDIGT':
      return 'Die PC-Liste ist beschädigt oder unvollständig. Bitte die Datei noch einmal aus dem Kartengenerator herunterladen – oder beim Einfügen wirklich den ganzen Text kopieren.';
    case 'INHALT_UNGUELTIG':
      return 'Die PC-Liste hat einen ungültigen Inhalt. Bitte die PC-Liste im Kartengenerator neu erstellen.';
    case 'DOPPELT':
      return 'In der PC-Liste kommt eine Kennung doppelt vor. Bitte die PC-Liste im Kartengenerator neu erstellen.';
    default:
      return 'Die PC-Liste konnte nicht geöffnet werden. Bitte die Datei noch einmal aus dem Kartengenerator herunterladen.';
  }
}

/** "2. Dezember 2026" */
function datumText(iso) {
  const d = new Date(String(iso ?? ''));
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

const vergleich = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

/**
 * @param {object} abh
 * @param {string} abh.ordner Datenordner des Programms
 * @param {ReturnType<import('./uhr.js').erstelleUhr>} abh.uhr
 * @param {{ kindWartenMs?: number, pinSperreMs?: number }} [abh.zeiten] nur im Prüfbetrieb verkürzt
 * @param {(stichwort: string) => void} [abh.protokoll]
 * @param {(schluessel: string) => Promise<string>} abh.schluesselKennung
 */
export function erstelleBildzeichenAnmeldung({ ordner, uhr, zeiten = {}, protokoll = () => {}, schluesselKennung }) {
  const listen = erstellePcListen({ ordner });
  const pin = erstelleLehrkraftPin({ ordner, uhr, sperreMs: zeiten.pinSperreMs });
  const zaehler = erstelleBildzeichenZaehler({ ordner, uhr, wartenMs: zeiten.kindWartenMs });

  let schluessel = null;
  let kennung = null;
  let freigabeEnde = 0;
  let version = 0;
  /** Neutrale Kennzahl -> Eintrag der Liste (und umgekehrt). Werden bei jeder Änderung neu ausgelost. */
  let nachId = new Map();
  let idVon = new Map();
  /** Klassen und Namen für das Startfenster. */
  let klassen = [];

  function baueAuswahl() {
    nachId = new Map();
    idVon = new Map();
    const gruppen = new Map();
    for (const e of listen.eintraege()) {
      let id;
      do { id = randomBytes(9).toString('base64url'); } while (nachId.has(id));
      nachId.set(id, e);
      idVon.set(e, id);
      if (!gruppen.has(e.klasse)) gruppen.set(e.klasse, []);
      gruppen.get(e.klasse).push({ id, name: e.name });
    }
    klassen = [...gruppen.entries()]
      .sort(([a], [b]) => vergleich.compare(a, b))
      .map(([name, kinder]) => ({ name, kinder: kinder.sort((a, b) => vergleich.compare(a.name, b.name)) }));
    version += 1;
  }

  /** Namen, die in einer Klasse mehrfach vorkommen – die Kinder sähen gleiche Knöpfe. */
  function doppelteNamen() {
    const doppelt = [];
    for (const k of klassen) {
      for (let i = 1; i < k.kinder.length; i++) {
        const name = k.kinder[i].name;
        if (vergleich.compare(k.kinder[i - 1].name, name) === 0 && !doppelt.includes(`${name} (${k.name || 'ohne Klasse'})`)) doppelt.push(`${name} (${k.name || 'ohne Klasse'})`);
      }
    }
    return doppelt;
  }

  const freigegeben = () => uhr.restMs(freigabeEnde) > 0 && pin.stand().status === 'OK';
  const verlaengere = () => { freigabeEnde = uhr.endeIn(FREIGABE_MS); };

  async function ladeAlles() {
    const stand = await listen.lade(schluessel);
    if (stand === 'FEHLER') protokoll(`Gespeicherte PC-Liste lässt sich nicht öffnen (${listen.fehler()})`);
    await pin.lade(schluessel);
    const z = await zaehler.lade(schluessel, { listeVorhanden: listen.vorhanden() });
    if (z === 'FEHLT' || z === 'UNGUELTIG') protokoll('Zähler-Datei fehlt oder wurde verändert – alle Kinder gesperrt, bis die Lehrkraft entsperrt');
    if (stand === 'OK') {
      await zaehler.bereinige(listen.eintraege().map((e) => e.kennung));
      protokoll(`PC-Liste geladen (${listen.eintraege().length} Kinder)`);
    }
    baueAuswahl();
  }

  async function entferneAlles() {
    await listen.entferne('alle');
    await pin.entferne();
    await zaehler.entferne();
    freigabeEnde = 0;
    baueAuswahl();
  }

  /** Beim Programmstart: Was liegt auf diesem Computer? (Ohne Schul-Schlüssel wird nichts angefasst.) */
  async function starte(schulSchluessel) {
    schluessel = schulSchluessel || null;
    kennung = schluessel ? await schluesselKennung(schluessel) : null;
    if (schluessel) await ladeAlles();
  }

  /**
   * Ein Schul-Schlüssel wurde eingerichtet.
   * @param {string} neu
   * @param {boolean|null} gleich Ist es derselbe wie vorher? (null: vorher war keiner geladen)
   */
  async function schluesselGesetzt(neu, gleich) {
    freigabeEnde = 0;
    if (gleich === false) {
      await entferneAlles();
      protokoll('Neuer Schul-Schlüssel: PC-Listen, Lehrkraft-PIN und Zähler entfernt');
    }
    schluessel = neu;
    kennung = await schluesselKennung(neu);
    await ladeAlles();
    // Vorher war kein Schlüssel geladen (z. B. nicht lesbar): Passt das Gespeicherte nicht zum neuen
    // Schlüssel, wird es entfernt – die Lehrkraft lädt die Liste dann neu.
    if (gleich === null && (pin.stand().status === 'UNGUELTIG' || listen.fehler() === 'ANDERER_SCHLUESSEL')) {
      await entferneAlles();
      protokoll('Gespeicherte PC-Listen passten nicht zum Schul-Schlüssel und wurden entfernt');
      await ladeAlles();
    }
  }

  /** Der Schul-Schlüssel wurde von diesem Computer entfernt: Listen, PIN und Zähler gehen mit. */
  async function schluesselEntfernt() {
    // War gar kein Schlüssel geladen, bleibt alles liegen: Ohne Schlüssel lässt sich damit nichts
    // anfangen, und beim nächsten Einrichten wird geprüft, ob es zum neuen Schlüssel passt.
    if (schluessel) {
      await entferneAlles();
      protokoll('Schul-Schlüssel entfernt: PC-Listen, Lehrkraft-PIN und Zähler entfernt');
    }
    pin.vergiss();
    zaehler.vergiss();
    listen.vergiss();
    schluessel = null;
    kennung = null;
    freigabeEnde = 0;
    baueAuswahl();
  }

  // ---------- für die Kinder ----------

  /** Für den Stand des Startfensters (enthält nichts Geheimes). */
  const zustand = () => ({ liste: nachId.size > 0, kinder: nachId.size, version });

  /** Klassen, Namen (mit neutralen Kennzahlen) und die 50 Bilder in fester Reihenfolge. */
  function auswahl() {
    return {
      version,
      klassen: klassen.map((k) => ({ name: k.name, kinder: k.kinder.map((c) => ({ id: c.id, name: c.name })) })),
      bilder: BILDZEICHEN.map((b) => ({ nr: b.nr, name: b.name, datei: b.datei })),
    };
  }

  function antwortZuStand(s, gerade = false) {
    if (s.art === 'GESPERRT') return { art: 'GESPERRT', meldung: TEXTE.GESPERRT };
    if (s.art === 'WARTEN') return { art: 'WARTEN', restMs: s.restMs, meldung: wartenText(s.restMs, gerade) };
    return { art: 'FREI' };
  }

  /** Das Kind hat seinen Namen angetippt: Darf es jetzt ein Bild wählen? */
  function kind(id) {
    const e = typeof id === 'string' ? nachId.get(id) : undefined;
    if (!e) return { art: 'UNBEKANNT', meldung: TEXTE.UNBEKANNT };
    return antwortZuStand(zaehler.stand(e.kennung));
  }

  /**
   * Das Kind hat ein Bild angetippt. NUR hier wird verglichen.
   * @returns {Promise<{art:'RICHTIG', karte:string, kennung:string} | {art:string, meldung?:string, restMs?:number, danach?:string}>}
   *   Nur bei 'RICHTIG' stehen Karte und Kennung darin – das Hauptprogramm gibt sie nie an das Startfenster weiter.
   */
  async function pruefeBild(id, nr) {
    const e = typeof id === 'string' ? nachId.get(id) : undefined;
    if (!e) return { art: 'UNBEKANNT', meldung: TEXTE.UNBEKANNT };
    const vorher = zaehler.stand(e.kennung);
    if (vorher.art !== 'FREI') return antwortZuStand(vorher);
    if (!Number.isInteger(nr) || !bildzeichen(nr)) return { art: 'UNGUELTIG', meldung: 'Bitte tippe auf eines der Bilder.' };
    if (nr !== e.bild) {
      const danach = await zaehler.falsch(e.kennung);
      protokoll(`Bildzeichen falsch${danach.art === 'GESPERRT' ? ' – gesperrt, bis die Lehrkraft entsperrt' : danach.art === 'WARTEN' ? ' – Wartezeit beginnt' : ''}`);
      const folge = antwortZuStand(danach, true);
      return {
        art: 'FALSCH',
        danach: folge.art,
        ...(folge.restMs ? { restMs: folge.restMs } : {}),
        meldung: folge.art === 'FREI' ? TEXTE.FALSCH : `${TEXTE.FALSCH} ${folge.meldung}`,
      };
    }
    await zaehler.richtig(e.kennung);
    protokoll('Bildzeichen richtig');
    return { art: 'RICHTIG', karte: e.karte, kennung: e.kennung };
  }

  // ---------- für die Lehrkraft ----------

  /** Was der Lehrkraft-Bereich anzeigen soll. Ohne PIN nur das Nötigste; nie Kennungen oder Bildzeichen. */
  function lehrkraftStand() {
    const p = pin.stand();
    const basis = {
      schluessel: !!schluessel,
      pin: p.status,
      liste: listen.vorhanden(),
      einrichten: !!schluessel && p.status === 'KEINE' && !listen.vorhanden(),
      wartenMs: p.wartenMs,
      freigegeben: freigegeben(),
    };
    if (!basis.freigegeben) return basis;
    const fehler = listen.fehler();
    const gesperrt = [];
    if (!zaehler.istAllesGesperrt()) {
      for (const e of listen.eintraege()) {
        const s = zaehler.stand(e.kennung);
        if (s.art !== 'FREI') gesperrt.push({ id: idVon.get(e), name: e.name, klasse: e.klasse, art: s.art, restMs: s.restMs });
      }
    }
    return {
      ...basis,
      kinder: nachId.size,
      listen: listen.uebersicht().map((l) => ({ ...l, erstellt: datumText(l.erstellt) })),
      listenFehler: fehler ? `Die gespeicherte PC-Liste lässt sich nicht öffnen: ${listenFehlerText(fehler, { kennung })} Bitte die PC-Liste neu laden.` : '',
      allesGesperrt: zaehler.istAllesGesperrt(),
      gesperrt: gesperrt.sort((a, b) => vergleich.compare(a.klasse, b.klasse) || vergleich.compare(a.name, b.name)),
    };
  }

  /** Lehrkraft-PIN eingeben. */
  async function lehrkraftAnmelden(eingabe) {
    if (!schluessel) return { ok: false, meldung: TEXTE.SCHLUESSEL_FEHLT };
    if (pin.stand().status !== 'OK') return { ok: false, pinFehlt: true, meldung: TEXTE.PIN_FEHLT };
    const erg = await pin.pruefe(typeof eingabe === 'string' ? eingabe : '');
    if (erg.ok) {
      verlaengere();
      protokoll('Lehrkraft-Bereich geöffnet');
      return { ok: true };
    }
    protokoll('Lehrkraft-PIN falsch eingegeben');
    if (erg.grund === 'WARTEN') {
      return { ok: false, wartenMs: erg.wartenMs, meldung: `Die PIN wurde ${PIN_MAX_FEHLER}-mal falsch eingegeben. Bitte ${restText(erg.wartenMs)} warten und es dann noch einmal versuchen.` };
    }
    if (erg.grund === 'KEINE_PIN') return { ok: false, pinFehlt: true, meldung: TEXTE.PIN_FEHLT };
    return { ok: false, meldung: `Die PIN stimmt nicht. ${erg.uebrig === 1 ? 'Noch 1 Versuch' : `Noch ${erg.uebrig} Versuche`}, dann muss 5 Minuten gewartet werden.` };
  }

  function lehrkraftAbmelden() {
    freigabeEnde = 0;
    return { ok: true };
  }

  /** Prüft die Freigabe für eine Lehrkraft-Aktion und verlängert sie. */
  function pruefeFreigabe() {
    if (!schluessel) return { ok: false, meldung: TEXTE.SCHLUESSEL_FEHLT };
    if (pin.stand().status !== 'OK') return { ok: false, pinFehlt: true, meldung: TEXTE.PIN_FEHLT };
    if (!freigegeben()) return { ok: false, freigabeNoetig: true, meldung: TEXTE.FREIGABE_NOETIG };
    verlaengere();
    return null;
  }

  /**
   * PC-Liste laden. Beim allerersten Mal (noch keine PIN, keine Liste) wird dabei die PIN festgelegt.
   * @param {string} text Inhalt der .bycsliste-Datei oder eingefügter Text
   * @param {'ersetzen'|'hinzufuegen'} modus
   */
  async function listeLaden(text, modus, neuePin, neuePinWiederholung) {
    if (!schluessel) return { ok: false, meldung: TEXTE.SCHLUESSEL_FEHLT };
    const erstes = pin.stand().status === 'KEINE' && !listen.vorhanden();
    if (erstes) {
      const f = pinFehler(neuePin, neuePinWiederholung);
      if (f) return { ok: false, pinFehler: true, meldung: pinFehlerText(f) };
    } else {
      const nein = pruefeFreigabe();
      if (nein) return nein;
    }
    let liste;
    try {
      liste = await listen.oeffne(text, schluessel);
    } catch (fehler) {
      const code = fehler instanceof ListenFehler ? fehler.code : 'BESCHAEDIGT';
      protokoll(`PC-Liste abgelehnt (${code})`);
      return { ok: false, meldung: listenFehlerText(code, { text: typeof text === 'string' ? text : '', kennung }) };
    }
    if (erstes) {
      // Reihenfolge: zuerst die (leere) Zähler-Datei, dann die PIN, zuletzt die Liste.
      if (!(await zaehler.entsperreAlle()) || !(await pin.setze(neuePin))) {
        await pin.entferne();
        return { ok: false, meldung: TEXTE.SCHREIBFEHLER };
      }
    }
    const erg = await listen.uebernimm(text, liste, erstes ? 'ersetzen' : modus);
    if (!erg.ok) {
      return { ok: false, meldung: erg.grund === 'ZU_VIELE' ? `Es können höchstens ${MAX_LISTEN} PC-Listen auf einem Computer liegen. Bitte zuerst eine entfernen.` : TEXTE.SCHREIBFEHLER };
    }
    await zaehler.bereinige(listen.eintraege().map((e) => e.kennung));
    baueAuswahl();
    verlaengere();
    const klassenDerListe = new Set(liste.eintraege.map((e) => e.klasse)).size;
    const doppelt = doppelteNamen();
    const warnung = doppelt.length === 0 ? ''
      : ` Achtung: ${doppelt.length === 1 ? 'Dieser Name kommt' : 'Diese Namen kommen'} in einer Klasse mehrfach vor: ${doppelt.join(', ')}. Die Kinder sehen dann gleiche Knöpfe. Bitte die Namen im Kartengenerator unterscheidbar machen (zum Beispiel mit dem ersten Buchstaben des Nachnamens) und die PC-Liste neu laden.`;
    protokoll(`PC-Liste übernommen (${liste.eintraege.length} Kinder, ${erstes ? 'erste Einrichtung' : modus})`);
    return {
      ok: true,
      meldung: `Die PC-Liste ist geladen: ${liste.eintraege.length} ${liste.eintraege.length === 1 ? 'Kind' : 'Kinder'} in ${klassenDerListe} ${klassenDerListe === 1 ? 'Klasse' : 'Klassen'}. Auf diesem Computer stehen jetzt ${nachId.size} Kinder zur Auswahl.${erstes ? ' Die Lehrkraft-PIN ist festgelegt.' : ''}${warnung}`,
    };
  }

  /** Eine PC-Liste (Nummer aus der Übersicht) oder alle entfernen. Die PIN bleibt. */
  async function listeEntfernen(nr) {
    const nein = pruefeFreigabe();
    if (nein) return nein;
    if (nr !== 'alle' && !Number.isInteger(nr)) return { ok: false, meldung: 'Diese Liste gibt es nicht.' };
    const ok = await listen.entferne(nr);
    if (!listen.vorhanden()) await zaehler.entsperreAlle();
    else await zaehler.bereinige(listen.eintraege().map((e) => e.kennung));
    baueAuswahl();
    protokoll('PC-Liste entfernt');
    return ok ? { ok: true, meldung: listen.vorhanden() ? 'Die PC-Liste wurde entfernt.' : 'Alle PC-Listen wurden von diesem Computer entfernt. Die Lehrkraft-PIN bleibt bestehen.' } : { ok: false, meldung: TEXTE.SCHREIBFEHLER };
  }

  /** Ein Kind (neutrale Kennzahl) oder alle entsperren. */
  async function entsperren(id) {
    const nein = pruefeFreigabe();
    if (nein) return nein;
    if (id === 'alle') {
      const ok = await zaehler.entsperreAlle();
      protokoll('Alle Kinder entsperrt');
      return ok ? { ok: true, meldung: 'Alle Kinder sind entsperrt.' } : { ok: false, meldung: TEXTE.SCHREIBFEHLER };
    }
    const e = typeof id === 'string' ? nachId.get(id) : undefined;
    if (!e) return { ok: false, meldung: 'Dieses Kind gibt es in der Liste nicht mehr.' };
    const ok = await zaehler.entsperre(e.kennung);
    protokoll('Ein Kind entsperrt');
    return ok ? { ok: true, meldung: `${e.name} ist entsperrt.` } : { ok: false, meldung: TEXTE.SCHREIBFEHLER };
  }

  /** PIN ändern – mit der bisherigen PIN. */
  async function pinAendern(alt, neu, wiederholung) {
    const nein = pruefeFreigabe();
    if (nein) return nein;
    const f = pinFehler(neu, wiederholung);
    if (f) return { ok: false, meldung: pinFehlerText(f) };
    const erg = await pin.pruefe(typeof alt === 'string' ? alt : '');
    if (!erg.ok) {
      protokoll('Lehrkraft-PIN falsch eingegeben');
      if (erg.grund === 'WARTEN') {
        freigabeEnde = 0;
        return { ok: false, freigabeNoetig: true, wartenMs: erg.wartenMs, meldung: `Die PIN wurde ${PIN_MAX_FEHLER}-mal falsch eingegeben. Bitte ${restText(erg.wartenMs)} warten.` };
      }
      return { ok: false, meldung: 'Die bisherige PIN stimmt nicht.' };
    }
    if (!(await pin.setze(neu))) return { ok: false, meldung: TEXTE.SCHREIBFEHLER };
    protokoll('Lehrkraft-PIN geändert');
    return { ok: true, meldung: 'Die neue Lehrkraft-PIN gilt ab sofort.' };
  }

  /**
   * PIN vergessen: Die Lehrkraft hat sich mit dem Schul-Schlüssel ausgewiesen (prüft main.js) und
   * legt eine neue PIN fest.
   */
  async function pinNachSchluessel(neu, wiederholung) {
    if (!schluessel) return { ok: false, meldung: TEXTE.SCHLUESSEL_FEHLT };
    const f = pinFehler(neu, wiederholung);
    if (f) return { ok: false, meldung: pinFehlerText(f) };
    if (!(await pin.setze(neu))) return { ok: false, meldung: TEXTE.SCHREIBFEHLER };
    verlaengere();
    protokoll('Neue Lehrkraft-PIN mit dem Schul-Schlüssel festgelegt');
    return { ok: true, meldung: 'Die neue Lehrkraft-PIN ist festgelegt.' };
  }

  return {
    starte,
    schluesselGesetzt,
    schluesselEntfernt,
    zustand,
    auswahl,
    kind,
    pruefeBild,
    lehrkraftStand,
    lehrkraftAnmelden,
    lehrkraftAbmelden,
    listeLaden,
    listeEntfernen,
    entsperren,
    pinAendern,
    pinNachSchluessel,
    /** Nur für Prüfungen: Dateien im Datenordner. */
    dateien: () => ({ listen: listen.datei, pin: pin.datei, zaehler: zaehler.datei }),
  };
}
