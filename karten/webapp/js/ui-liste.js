// Bereich "Klassenliste": CSV-Datei wählen, hineinziehen oder einfügen – oder die Liste selbst eintragen; Spalten zuordnen;
// die Liste in einer einfachen Tabelle bearbeiten (jede Änderung wird sofort geprüft); als CSV speichern; PC-Liste.
//
// Grundlage ist immer die Tabelle der Datei selbst (quelle.zeilen, nur im Arbeitsspeicher dieser Seite): Die Tabelle auf der
// Seite zeigt deren Zellen und schreibt jede Änderung genau dorthin zurück. So bleiben beim Speichern alle Spalten der Datei
// erhalten – auch solche, die diese Seite nicht kennt –, ebenso Reihenfolge, Trennzeichen und die Zuordnung der Spalten.
// Passwörter stehen nur in den (verdeckten) Eingabefeldern der Tabelle, nie als Text in der Seite; die Spaltenübersicht
// zeigt nur "verdeckt". Nichts davon wird im Browser abgelegt.

import { $, $$, el, ladeHerunter, zeigeMeldung, verdecke } from './hilfen.js';
import { zustand, melde, beiAenderung, druckbareListe, kartenInhalt } from './zustand.js';
import {
  leseListe, baueKarten, beschreibeSpalten, pruefeZuordnung, beispielDatei, hinweiseZurListe, ListenFehler,
  teileBildzeichenZu, listeMitBildzeichen, dateinameMitBildzeichen, kinderFuerPcListe, pcListenDateiname,
  neueListe, teileName, istBeispielKennung, dateinameListe, listeAlsCsv, SPALTEN_TITEL, BEISPIEL_TEXT,
  ROLLEN, ROLLEN_NAME, TRENNZEICHEN_NAME, MAX_BYTES,
} from './csv.js';
import { bildElement } from './karte.js';
import { BILDZEICHEN, bildzeichen, findeBildzeichen } from './bildzeichen.js';
import { erstelleListe, ListenFehler as PcListenFehler } from './bycs-liste.js';

/**
 * Die Liste, die gerade bearbeitet wird (nur im Arbeitsspeicher) – oder null.
 *  zeilen, kopfIndex, zuordnung, trennzeichen: die Tabelle wie in der Datei, samt den Änderungen aus der Seite
 *  vonHand: in der Seite angefangen (nicht aus einer Datei oder der Zwischenablage)
 *  leerGeladen: Zeilen, die schon beim Laden leer waren – die Tabelle auf der Seite zeigt sie nicht, die Datei behält sie
 *  angelegteSpalten: Spalten, die die Seite selbst angelegt hat (bei einer selbst eingetragenen Liste: alle)
 *  gemerkt: zugeteilte Bildzeichen je Zeile (bleiben beim Umstellen der Zuordnung und beim Bearbeiten erhalten)
 *  gespeichert: Stand der Zuteilung, als die Liste zuletzt mit Bildzeichen gespeichert wurde
 *  bildGenutzt: Die Lehrkraft hat eine Bildzeichen-Funktion benutzt (Liste mit Bildzeichen oder PC-Liste gespeichert)
 *  geaendert: in der Seite geändert und seitdem nicht gespeichert
 * gemerkt und gespeichert hängen an der Zeile selbst, nicht an ihrer Nummer: Wird eine Zeile gelöscht, rücken die Nummern nach.
 */
let quelle = null;

const fehler = (text) => zeigeMeldung($('#liste-fehler'), text, 'fehler');

const NUR_BILD = 'In der Zwischenablage ist nur ein Bild der Tabelle angekommen, aber kein Text. Bitte speichern Sie die Tabelle '
  + 'als „CSV UTF-8“ und wählen Sie die Datei oben mit „Datei auswählen …“ aus.';

const FELD_TITEL = { vorname: 'Vorname', nachname: 'Nachname', name: 'Name', klasse: 'Klasse', kennung: 'Kennung', passwort: 'Passwort' };

const istLeereZeile = (zeile) => zeile.every((f) => String(f ?? '').trim() === '');
const mehrzahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

/** Zeilennummern als Text: "Zeile 5" bzw. "Zeilen 5, 9 und 12" (bei sehr vielen gekürzt) */
function zeilenText(nummern) {
  if (nummern.length === 1) return `Zeile ${nummern[0]}`;
  if (nummern.length > 12) return `Zeilen ${nummern.slice(0, 10).join(', ')} und ${nummern.length - 10} weiteren`;
  return `Zeilen ${nummern.slice(0, -1).join(', ')} und ${nummern[nummern.length - 1]}`;
}

function lesefehlerText(e) {
  return e instanceof ListenFehler ? e.message : 'Die Liste konnte nicht gelesen werden. Bitte prüfen Sie, ob es eine CSV-Datei ist.';
}

/** Zählt mit, wie oft eine Liste fertig verarbeitet wurde (ob mit Erfolg oder Fehlermeldung) – nur eine Zahl, kein Inhalt. */
function meldeFertig() {
  const bereich = $('#tab-liste');
  bereich.dataset.stand = String(Number(bereich.dataset.stand ?? 0) + 1);
}

/**
 * Darf die bearbeitete Liste ersetzt oder entfernt werden? Ungespeicherte Änderungen gehen nur nach einer Rückfrage verloren.
 * @param {string} frage zum Beispiel "Liste trotzdem entfernen?"
 */
function darfVerwerfen(frage) {
  if (!quelle?.geaendert) return true;
  return window.confirm(`Sie haben die Liste geändert und noch nicht als CSV gespeichert. Diese Änderungen gehen dabei verloren.\n\n${frage}`);
}

/**
 * Eine neue Liste ließ sich nicht laden. Eine vorher geladene Liste bleibt dann NICHT stehen: Sonst könnte man
 * nach der Fehlermeldung zum Drucken gehen und bekäme die Karten der vorigen – also einer falschen – Klasse.
 * (Ungespeicherte Änderungen hat die Lehrkraft vorher ausdrücklich verworfen, siehe darfVerwerfen.)
 */
function scheitere(meldung) {
  const hatteListe = quelle !== null;
  if (hatteListe) entferne();
  fehler(hatteListe ? `${meldung} Die vorher geladene Liste wurde entfernt, damit nicht aus Versehen eine falsche Klasse gedruckt wird.` : meldung);
  meldeFertig();
}

/** Eine Datei laden. (Ob eine geänderte Liste ersetzt werden darf, fragen die Aufrufer vorher – siehe darfVerwerfen.) */
async function ladeDatei(datei) {
  try {
    if (datei.size > MAX_BYTES) throw new ListenFehler('ZU_GROSS', 'Die Datei ist ungewöhnlich groß (mehr als 5 MB). Eine Klassenliste ist viel kleiner – bitte prüfen Sie, ob es die richtige Datei ist.');
    const bytes = new Uint8Array(await datei.arrayBuffer());
    uebernimm(leseListe(bytes), datei.name, { ausDatei: true });
    meldeFertig();
  } catch (e) {
    scheitere(lesefehlerText(e));
  }
}

function ladeText(text) {
  try {
    uebernimm(leseListe(String(text)), 'eingefügte Tabelle');
    meldeFertig();
  } catch (e) {
    scheitere(lesefehlerText(e));
  }
}

function ersteDatenzeile(zeilen) {
  const i = zeilen.findIndex((z) => z.some((f) => f.trim() !== ''));
  return i === -1 ? 0 : i;
}

/**
 * Eine Liste übernehmen (aus einer Datei, der Zwischenablage oder neu angefangen).
 * @param {{inhaltZuruecksetzen?:boolean}} opt inhaltZuruecksetzen: Was auf die Karten kommt, stellt sich wieder von selbst ein
 */
function uebernimm(ergebnis, name, { ausDatei = false, vonHand = false, inhaltZuruecksetzen = true } = {}) {
  fehler('');
  quelle = {
    name,
    ausDatei,
    vonHand,
    kodierung: ergebnis.kodierung,
    trennzeichen: ergebnis.trennzeichen,
    zeilen: ergebnis.zeilen,
    kopfErkannt: ergebnis.kopfIndex,
    kopfIndex: ergebnis.kopfIndex,
    zuordnung: { ...ergebnis.zuordnung },
    gruende: ergebnis.gruende,
    leerGeladen: new WeakSet(ergebnis.zeilen.filter(istLeereZeile)),
    angelegteSpalten: new Set(vonHand ? ergebnis.zeilen[0].keys() : []),
    gemerkt: new WeakMap(),
    gespeichert: new WeakMap(),
    bildGenutzt: false,
    bildErgebnis: null,
    pcListeErstellt: false,
    geaendert: false,
  };
  if (inhaltZuruecksetzen) zustand.optionen.inhalt = null;
  zeigeMeldung($('#liste-csv-status'), '');
  zeigeMeldung($('#liste-pc-status'), '');
  $('#liste-pc-bezeichnung').value = '';
  $('#liste-zuordnung').open = !ergebnis.sicher;
  $('#liste-bild').open = false; // geht wieder auf, sobald Bildzeichen für diese Liste ein Thema sind
  $('#liste-kopfzeile').checked = quelle.kopfIndex >= 0;
  leereEditor();
  zeigeGruende();
  zeichneZuordnung();
  baue();
  $('#liste-ergebnis').hidden = false;
  $('#liste-einfuegen-kasten').open = false;
}

/** Eine leere Liste anfangen (Vorname, Nachname, Klasse, Kennung, Passwort, Bildzeichen – Trennzeichen Semikolon). */
function starteNeueListe({ inhaltZuruecksetzen = true } = {}) {
  uebernimm({ ...neueListe(), kodierung: '', sicher: true, gruende: [] }, 'selbst eingetragen', { vonHand: true, inhaltZuruecksetzen });
}

function zeigeGruende() {
  const kasten = $('#liste-gruende');
  if (!quelle.gruende.length) { kasten.hidden = true; kasten.replaceChildren(); return; }
  kasten.hidden = false;
  kasten.replaceChildren(
    el('p', {}, el('strong', { text: 'Bitte prüfen Sie die Liste und die Zuordnung der Spalten:' })),
    el('ul', {}, quelle.gruende.map((g) => el('li', { text: g }))),
  );
}

function rolleVonSpalte(index) {
  return ROLLEN.find((r) => quelle.zuordnung[r] === index) ?? '';
}

/** Hat die Seite die Zeile mit den Überschriften selbst gefunden (und nicht die Lehrkraft per Haken bestimmt)? */
const kopfErkannt = () => quelle.kopfIndex >= 0 && quelle.kopfIndex === quelle.kopfErkannt;

function zeigeHinweise() {
  const kasten = $('#liste-hinweise');
  const hinweise = hinweiseZurListe({ ...quelle, kopfErkannt: kopfErkannt() });
  kasten.hidden = hinweise.length === 0;
  kasten.replaceChildren(...hinweise.map((h) => el('p', { text: h })));
}

function zeichneZuordnung() {
  const spalten = beschreibeSpalten(quelle.zeilen, quelle.kopfIndex, quelle.zuordnung, { kopfErkannt: kopfErkannt() });
  const rumpf = $('#liste-spalten tbody');
  rumpf.replaceChildren(...spalten.map((spalte) => {
    const auswahl = el('select', { 'aria-label': `Bedeutung von Spalte ${spalte.index + 1}`, 'data-spalte': String(spalte.index) },
      el('option', { value: '', text: '– nicht verwenden –' }),
      ROLLEN.map((r) => el('option', { value: r, text: ROLLEN_NAME[r] })),
    );
    auswahl.value = rolleVonSpalte(spalte.index);
    auswahl.addEventListener('change', () => {
      // jede Bedeutung nur einmal; jede Spalte hat höchstens eine Bedeutung
      for (const r of ROLLEN) if (quelle.zuordnung[r] === spalte.index) quelle.zuordnung[r] = -1;
      if (auswahl.value) quelle.zuordnung[auswahl.value] = spalte.index;
      zeichneZuordnung();
      baue();
    });
    return el('tr', {},
      el('td', { class: 'zahl', text: String(spalte.index + 1) }),
      el('td', { text: spalte.titel || '–' }),
      el('td', { class: 'fest', text: spalte.beispiel || '–' }),
      el('td', {}, auswahl),
    );
  }));
}

/**
 * Karten aus der Tabelle bauen, prüfen und alles neu zeigen.
 * @param {{zumDruck?:boolean}} [opt] zumDruck: beim Drucken die Klassenliste vorwählen (beim Tippen in der Tabelle nicht)
 */
function baue({ zumDruck = true } = {}) {
  const meldungen = pruefeZuordnung(quelle.zuordnung);
  const zuordnungFehler = $('#liste-zuordnung-fehler');
  if (meldungen.length) {
    zeigeMeldung(zuordnungFehler, meldungen.join(' '), 'fehler');
    $('#liste-zuordnung').open = true;
    zustand.liste = [];
  } else {
    zeigeMeldung(zuordnungFehler, '');
    zustand.liste = baueKarten(quelle.zeilen, quelle.kopfIndex, quelle.zuordnung);
  }
  teileBilderZu();
  $('#liste-pc-status').dataset.art = ''; // eine ältere Meldung zur PC-Liste passt nicht mehr
  zustand.listeMitBildzeichen = quelle.zuordnung.bild >= 0 && zustand.liste.some((k) => k.bildAngabe && k.bild);
  zaehleUngespeicherte();
  zustand.listenName = quelle.name;
  if (zumDruck && druckbareListe().length) zustand.druckQuelle = 'liste';
  zeigeHinweise();
  zeichneTabelle();
  melde('liste');
}

/** Zeile der Datei zu einer Karte (k.zeile ist die Zeilennummer wie in der Tabellenkalkulation). */
const rohVon = (k) => quelle.zeilen[k.zeile - 1];

/** Bildzeichen aus der Liste übernehmen oder zuteilen – ein schon zugeteiltes bleibt bei seiner Zeile. */
function teileBilderZu() {
  const nachNummer = new Map();
  for (const k of zustand.liste) {
    const frueher = quelle.gemerkt.get(rohVon(k));
    if (frueher) nachNummer.set(k.zeile, frueher);
  }
  quelle.bildErgebnis = teileBildzeichenZu(zustand.liste, { gemerkt: nachNummer });
  for (const k of zustand.liste) if (k.bildNeu) quelle.gemerkt.set(rohVon(k), k.bild);
}

/** Wie viele Kinder (ohne Fehler) haben ein neu zugeteiltes Bildzeichen, das noch nicht mit der Liste gespeichert wurde? */
function zaehleUngespeicherte() {
  zustand.bildzeichenUngespeichert = druckbareListe().filter((k) => k.bildNeu && quelle.gespeichert.get(rohVon(k)) !== k.bild).length;
}

/**
 * Sind Bildzeichen für diese Liste ein Thema? (Spalte in der geladenen Datei, ein Bildzeichen eingetragen, Bildzeichen-Karten
 * eingestellt, eine Bildzeichen-Funktion benutzt oder den Kasten „Bildzeichen“ aufgeklappt.) Nur dann zeigt die Tabelle die
 * zugeteilten Bilder und die Hinweise dazu – wer nur QR-Karten druckt, wird damit nicht behelligt.
 */
function bildAktiv() {
  if (quelle === null) return false;
  const spalteAusDatei = quelle.zuordnung.bild >= 0 && !quelle.angelegteSpalten.has(quelle.zuordnung.bild);
  return spalteAusDatei || zustand.liste.some((k) => k.bildAngabe) || kartenInhalt('liste') !== 'qr' || quelle.bildGenutzt || $('#liste-bild').open;
}

/** Die Konten aus der Beispiel-Datei sind erfunden: deutlich sagen, dass man sich damit nicht anmelden kann. */
function zeigeBeispielWarnung() {
  const kasten = $('#liste-beispiel-warnung');
  const nummern = zustand.liste.filter((k) => istBeispielKennung(k.kennung)).map((k) => k.zeile);
  if (!nummern.length) { kasten.hidden = true; kasten.replaceChildren(); return; }
  const wo = nummern.length === zustand.liste.length ? 'Diese Liste enthält nur Konten aus der Beispiel-Datei.'
    : `In ${zeilenText(nummern)} ${nummern.length === 1 ? 'steht ein Konto' : 'stehen Konten'} aus der Beispiel-Datei.`;
  kasten.hidden = false;
  kasten.replaceChildren(el('p', {}, el('strong', { text: `Achtung: ${wo}` }), ` ${BEISPIEL_TEXT}`));
}

function zeichneTabelle() {
  const karten = zustand.liste;
  const gueltig = pruefeZuordnung(quelle.zuordnung).length === 0;
  const mitBild = bildAktiv();
  const hinweiseVon = (k) => (mitBild ? [...k.hinweise, ...k.bildHinweise] : k.hinweise);
  const gut = druckbareListe().length;
  const schlecht = karten.length - gut;
  const mitHinweis = karten.filter((k) => k.fehler.length === 0 && hinweiseVon(k).length > 0).length;

  $('#liste-info').textContent = [
    `Quelle: ${quelle.name}`,
    ...(quelle.vonHand ? [] : [`Zeichensatz: ${quelle.kodierung}`, `Trennzeichen: ${TRENNZEICHEN_NAME[quelle.trennzeichen]}`]),
    `${karten.length} ${karten.length === 1 ? 'Zeile' : 'Zeilen'} mit Daten`,
  ].join(' · ');

  const zusammenfassung = $('#liste-zusammenfassung');
  if (!gueltig) {
    zeigeMeldung(zusammenfassung, 'Noch keine Karten: Bitte ordnen Sie oben die Spalten zu.', 'warnung');
  } else if (!karten.length) {
    zeigeMeldung(zusammenfassung, 'Noch keine Karten: Tragen Sie unten in der Tabelle für jedes Kind mindestens Kennung und Passwort ein.', 'warnung');
  } else if (!gut) {
    zeigeMeldung(zusammenfassung, 'Keine Zeile ergibt eine Karte. Bitte prüfen Sie die Zuordnung der Spalten und die Tabelle unten.', 'fehler');
  } else {
    const teile = [schlecht
      ? `${gut} ${gut === 1 ? 'Karte kann' : 'Karten können'} gedruckt werden. ${schlecht} ${schlecht === 1 ? 'Zeile hat' : 'Zeilen haben'} Fehler und ${schlecht === 1 ? 'wird' : 'werden'} ausgelassen.`
      : `Alles in Ordnung: ${gut} ${gut === 1 ? 'Karte kann' : 'Karten können'} gedruckt werden.`];
    if (mitHinweis) teile.push(`Bei ${mitHinweis} ${mitHinweis === 1 ? 'Zeile' : 'Zeilen'} gibt es einen Hinweis.`);
    zeigeMeldung(zusammenfassung, teile.join(' '), schlecht ? 'warnung' : 'ok');
  }
  $('#liste-weiter').disabled = gut === 0;
  $('#liste-csv-speichern').disabled = !gueltig;
  $('#liste-bild-csv-speichern').disabled = !gueltig || !karten.length;
  $('#liste-ungespeichert').hidden = !quelle.geaendert;
  $('#liste-neu').textContent = 'Neue leere Liste anfangen';
  zeigeBeispielWarnung();
  zeichneEditor(gueltig, mitBild, hinweiseVon);
  zeichneBildKasten();
}

// ---------------------------------------------------------------------------------------------
// Die Tabelle zum Bearbeiten
// ---------------------------------------------------------------------------------------------

/** Je Zeile der Datei ihre Elemente in der Tabelle (damit beim Tippen nichts neu gebaut wird und kein Feld den Cursor verliert). */
let zeileElemente = new WeakMap();
/** Welche Eingabefelder haben die Zeilen gerade? Ändert sich das, werden alle Zeilen neu gebaut. */
let spaltenStand = '';
/** Passwörter in der Tabelle lesbar? (Schalter "Passwörter zeigen") */
let passwoerterOffen = false;
/** Zuletzt gelöschte Zeile – für "Rückgängig" */
let rueckgaengig = null;

/** Die Eingabefelder jeder Zeile. Der Name wie in der Datei: Vor- und Nachname getrennt – oder ein ganzer Name in einer Spalte. */
function editorFelder() {
  const namen = ['vorname', 'nachname', 'name'].filter((r) => quelle.zuordnung[r] >= 0);
  return [...(namen.length ? namen : ['vorname', 'nachname']), 'klasse', 'kennung', 'passwort'];
}

/** Zeilen, die die Tabelle zeigt: alle nach der Zeile mit den Überschriften – außer denen, die schon in der Datei leer waren. */
function editorZeilen() {
  const ergebnis = [];
  for (let i = quelle.kopfIndex + 1; i < quelle.zeilen.length; i++) {
    if (!quelle.leerGeladen.has(quelle.zeilen[i])) ergebnis.push(quelle.zeilen[i]);
  }
  return ergebnis;
}

/** Inhalt einer Zelle, so wie er in der Datei steht (leer, wenn die Liste diese Spalte nicht hat). */
function zellwert(roh, rolle) {
  const i = quelle.zuordnung[rolle] ?? -1;
  return i >= 0 ? String(roh[i] ?? '') : '';
}

/** Eine Spalte am rechten Rand anlegen (mit Überschrift, wenn die Liste Überschriften hat). @returns {number} ihre Nummer (ab 0) */
function legeSpalteAn(rolle) {
  const index = quelle.zeilen.reduce((max, z) => Math.max(max, z.length), 0);
  if (quelle.kopfIndex >= 0) {
    const kopf = quelle.zeilen[quelle.kopfIndex];
    while (kopf.length < index) kopf.push('');
    kopf[index] = SPALTEN_TITEL[rolle];
  }
  // Die Zeilen der Kinder bekommen die neue Spalte auch (leer) – so hat jede Zeile der gespeicherten Datei gleich viele Felder.
  for (let i = quelle.kopfIndex + 1; i < quelle.zeilen.length; i++) {
    const zeile = quelle.zeilen[i];
    if (!istLeereZeile(zeile)) while (zeile.length <= index) zeile.push('');
  }
  quelle.zuordnung[rolle] = index;
  quelle.angelegteSpalten.add(index);
  zeichneZuordnung();
  return index;
}

/** Eine Zelle setzen. Hat die Liste die Spalte noch nicht, wird sie angelegt – aber nicht für einen leeren Wert. */
function setzeWert(roh, rolle, wert) {
  let i = quelle.zuordnung[rolle] ?? -1;
  if (i < 0) {
    if (wert === '') return;
    i = legeSpalteAn(rolle);
  }
  while (roh.length <= i) roh.push('');
  roh[i] = wert;
}

/** Eine leere Zeile am Ende der Datei anlegen (so breit wie die Liste). */
function neueZeile() {
  const breite = quelle.zeilen.reduce((max, z) => Math.max(max, z.length), 0);
  const roh = new Array(breite).fill('');
  quelle.zeilen.push(roh);
  return roh;
}

/** Eine Zeile aus der Datei nehmen – die gemerkte Zeile mit den Überschriften rückt dabei mit. */
function entferneZeile(index) {
  quelle.zeilen.splice(index, 1);
  if (quelle.kopfErkannt > index) quelle.kopfErkannt--;
}

function fuegeZeileEin(index, roh) {
  quelle.zeilen.splice(index, 0, roh);
  if (quelle.kopfErkannt >= index) quelle.kopfErkannt++;
}

function leereEditor() {
  $('#liste-tabelle tbody').replaceChildren();
  $('#liste-tabelle thead tr').replaceChildren();
  zeileElemente = new WeakMap();
  spaltenStand = '';
  rueckgaengig = null;
  zeigeEditorStatus('');
  setzePasswoerterOffen(false);
  schliesseBildwahl();
}

function zeigeEditorStatus(text, mitRueckgaengig = false) {
  $('#liste-editor-status-text').textContent = text;
  $('#liste-rueckgaengig').hidden = !mitRueckgaengig;
  $('#liste-editor-status').hidden = !text;
}

function setzePasswoerterOffen(offen) {
  passwoerterOffen = offen;
  const knopf = $('#liste-passwoerter-zeigen');
  knopf.setAttribute('aria-pressed', String(offen));
  knopf.textContent = offen ? 'Passwörter verbergen' : 'Passwörter zeigen';
  for (const feld of $$('#liste-tabelle input[data-feld="passwort"]')) verdecke(feld, !offen);
}

function baueZeile(roh, felder) {
  const nummer = el('td', { class: 'zahl' });
  const eingaben = {};
  const zellen = felder.map((rolle) => {
    const geheim = rolle === 'kennung' || rolle === 'passwort';
    const feld = el('input', {
      type: 'text', 'data-feld': rolle, autocomplete: 'off', spellcheck: 'false',
      autocapitalize: geheim ? 'off' : null, autocorrect: geheim ? 'off' : null,
    });
    if (rolle === 'passwort') verdecke(feld, !passwoerterOffen);
    feld.addEventListener('input', () => aendere(roh, rolle, feld.value));
    feld.addEventListener('keydown', (e) => tasteInZelle(e, roh, rolle));
    eingaben[rolle] = feld;
    return el('td', {}, feld);
  });
  const bildKnopf = el('button', { type: 'button', class: 'bildknopf' });
  bildKnopf.addEventListener('click', () => oeffneBildwahl(roh));
  const pruefung = el('td', { class: 'pruefung' });
  const loeschen = el('button', { type: 'button', class: 'knopf klein-knopf leise', text: 'Löschen' });
  loeschen.addEventListener('click', () => loescheZeile(roh));
  const tr = el('tr', {}, nummer, ...zellen, el('td', { class: 'bild-zelle' }, bildKnopf), pruefung, el('td', {}, loeschen));
  return { tr, nummer, eingaben, bildKnopf, pruefung, loeschen, stand: {} };
}

/** Was steht im Feld "Bildzeichen" einer Zeile? */
function bildAnzeige(roh, k, mitBild) {
  let b = null;
  let neu = false;
  let unbekannt = false;
  if (k) {
    b = bildzeichen(k.bild);
    neu = k.bildNeu;
    unbekannt = Boolean(k.bildAngabe) && !b;
  } else {
    const angabe = zellwert(roh, 'bild').trim();
    b = angabe ? findeBildzeichen(angabe) : null;
    unbekannt = Boolean(angabe) && !b;
  }
  // Zugeteilt, aber Bildzeichen sind (noch) kein Thema: nur "automatisch" – das Bild erscheint, sobald es gebraucht wird
  if (neu && !mitBild) { b = null; neu = false; }
  return { b, neu, unbekannt };
}

function aktualisiereZeile(z, roh, nummer, k, mitBild, hinweiseVon) {
  if (z.stand.nummer !== nummer) {
    z.stand.nummer = nummer;
    z.nummer.textContent = String(nummer);
    for (const [rolle, feld] of Object.entries(z.eingaben)) feld.setAttribute('aria-label', `${FELD_TITEL[rolle]}, Zeile ${nummer}`);
    z.loeschen.setAttribute('aria-label', `Zeile ${nummer} löschen`);
  }
  for (const [rolle, feld] of Object.entries(z.eingaben)) {
    const soll = zellwert(roh, rolle);
    if (feld.value !== soll) feld.value = soll; // als Eigenschaft, nie als Attribut: So steht das Passwort nicht im Quelltext der Seite
  }

  const { b, neu, unbekannt } = bildAnzeige(roh, k, mitBild);
  const bildStand = `${b?.nr ?? ''}|${neu}|${unbekannt}|${nummer}`;
  if (z.stand.bild !== bildStand) {
    z.stand.bild = bildStand;
    const knopf = z.bildKnopf;
    knopf.classList.toggle('automatisch', !b && !unbekannt);
    knopf.classList.toggle('unbekannt', unbekannt);
    // Ein unbekannter Eintrag wird nie gezeigt (es könnte versehentlich ein Passwort sein) – nur "unbekannt".
    if (b) knopf.replaceChildren(bildElement(b.nr, { klasse: 'bildzeichen klein-bild' }), el('span', {}, b.name, neu ? el('span', { class: 'klein', text: ' (neu)' }) : null));
    else knopf.replaceChildren(unbekannt ? 'unbekannt' : 'automatisch');
    const was = b ? `${b.name}${neu ? ', neu zugeteilt' : ''}` : unbekannt ? 'unbekannt' : 'automatisch';
    knopf.setAttribute('aria-label', `Bildzeichen, Zeile ${nummer}: ${was}. Ändern`);
  }

  const hinweise = k ? hinweiseVon(k) : [];
  const art = !k ? 'leere-zeile' : k.fehler.length ? 'mit-fehler' : hinweise.length ? 'mit-hinweis' : '';
  // Steht der Name auf der Karte anders als in der Tabelle (z. B. "Muster, Max" -> "Max Muster"), sagt die Prüfung es dazu.
  const eingetragen = Object.keys(z.eingaben).filter((r) => r === 'vorname' || r === 'nachname' || r === 'name')
    .map((r) => zellwert(roh, r)).join(' ').replace(/\s+/g, ' ').trim();
  const aufKarte = k && k.name && k.name !== eingetragen ? k.name : '';
  const pruefStand = JSON.stringify([art, k?.fehler ?? [], hinweise, aufKarte]);
  if (z.stand.pruefung !== pruefStand) {
    z.stand.pruefung = pruefStand;
    z.tr.className = art;
    const teile = [];
    if (!k) teile.push(el('span', { class: 'klein', text: 'leere Zeile – wird übergangen' }));
    else if (!k.fehler.length && !hinweise.length) teile.push(el('span', { class: 'gut', text: 'in Ordnung' }));
    for (const f of k?.fehler ?? []) teile.push(el('div', { class: 'schlecht', text: `Fehler: ${f}` }));
    for (const h of hinweise) teile.push(el('div', { class: 'achtung', text: `Hinweis: ${h}` }));
    if (aufKarte) teile.push(el('div', { class: 'klein auf-karte' }, 'Auf der Karte: ', el('span', { text: aufKarte })));
    z.pruefung.replaceChildren(...teile);
  }
}

function zeichneEditor(gueltig, mitBild, hinweiseVon) {
  const rumpf = $('#liste-tabelle tbody');
  $('#liste-editor').hidden = !gueltig;
  if (!gueltig) {
    // Solange die Spalten nicht zugeordnet sind, gibt es nichts zu bearbeiten (Kennung und Passwort fehlen noch).
    rumpf.replaceChildren();
    zeileElemente = new WeakMap();
    spaltenStand = '';
    return;
  }
  const felder = editorFelder();
  if (felder.join(',') !== spaltenStand) {
    spaltenStand = felder.join(',');
    zeileElemente = new WeakMap();
    rumpf.replaceChildren();
    $('#liste-tabelle thead tr').replaceChildren(
      el('th', { scope: 'col', text: 'Zeile' }),
      ...felder.map((rolle) => el('th', { scope: 'col', text: FELD_TITEL[rolle] })),
      el('th', { scope: 'col', text: 'Bildzeichen' }),
      el('th', { scope: 'col', text: 'Prüfung' }),
      el('th', { scope: 'col', 'aria-label': 'Löschen' }),
    );
  }
  const nummerVon = new Map(quelle.zeilen.map((z, i) => [z, i + 1]));
  const karteVon = new Map(zustand.liste.map((k) => [k.zeile, k]));
  const soll = editorZeilen().map((roh) => {
    let z = zeileElemente.get(roh);
    if (!z) {
      z = baueZeile(roh, felder);
      zeileElemente.set(roh, z);
    }
    const nummer = nummerVon.get(roh);
    aktualisiereZeile(z, roh, nummer, karteVon.get(nummer), mitBild, hinweiseVon);
    return z.tr;
  });
  // Nur hinzufügen und entfernen, was sich geändert hat: Eine Zeile, die bleibt, wird nicht bewegt –
  // sonst verlöre das Feld, in dem gerade geschrieben wird, den Cursor.
  const bleibt = new Set(soll);
  for (const tr of Array.from(rumpf.children)) if (!bleibt.has(tr)) tr.remove();
  let naechste = rumpf.firstElementChild;
  for (const tr of soll) {
    if (tr === naechste) { naechste = naechste.nextElementSibling; continue; }
    rumpf.insertBefore(tr, naechste);
  }
}

/** Eine Zelle wurde geändert: in die Tabelle der Datei schreiben und sofort neu prüfen. */
function aendere(roh, rolle, wert) {
  setzeWert(roh, rolle, wert);
  quelle.geaendert = true;
  baue({ zumDruck: false });
}

function fokussiere(roh, rolle) {
  const feld = zeileElemente.get(roh)?.eingaben[rolle];
  if (!feld) return;
  feld.focus();
  feld.select();
}

/** Eingabetaste: nächste Zeile (gleiche Spalte); in der letzten Zeile eine neue anfangen. Umschalt + Eingabetaste: Zeile darüber. */
function tasteInZelle(e, roh, rolle) {
  if (e.key !== 'Enter' || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  const zeilen = editorZeilen();
  const i = zeilen.indexOf(roh);
  if (e.shiftKey) {
    if (i > 0) fokussiere(zeilen[i - 1], rolle);
    return;
  }
  if (i >= 0 && i < zeilen.length - 1) { fokussiere(zeilen[i + 1], rolle); return; }
  if (istLeereZeile(roh)) return; // die letzte Zeile ist noch leer – erst sie ausfüllen
  neueLeereZeile();
}

/** Eine leere Zeile ans Ende der Tabelle und den Cursor in ihr erstes Feld. (Das allein ist noch keine Änderung der Liste.) */
function neueLeereZeile() {
  const roh = neueZeile();
  baue({ zumDruck: false });
  fokussiere(roh, editorFelder()[0]);
}

function loescheZeile(roh) {
  const vorher = editorZeilen();
  const position = vorher.indexOf(roh);
  const index = quelle.zeilen.indexOf(roh);
  if (index < 0) return;
  const leer = istLeereZeile(roh);
  rueckgaengig = leer ? null : { roh, index };
  entferneZeile(index);
  if (!leer) quelle.geaendert = true;
  baue({ zumDruck: false });
  zeigeEditorStatus(leer ? '' : `Zeile ${index + 1} wurde gelöscht.`, !leer);
  // Der Cursor bleibt in der Nähe: beim Löschen-Knopf der Zeile, die nachgerückt ist (sonst der vorigen)
  const rest = editorZeilen();
  const ziel = rest[position] ?? rest[position - 1];
  (ziel ? zeileElemente.get(ziel).loeschen : $('#liste-zeile-neu')).focus();
}

function machRueckgaengig() {
  if (!rueckgaengig || !quelle) return;
  const { roh, index } = rueckgaengig;
  rueckgaengig = null;
  fuegeZeileEin(Math.min(index, quelle.zeilen.length), roh);
  quelle.geaendert = true;
  baue({ zumDruck: false });
  zeigeEditorStatus(`Zeile ${quelle.zeilen.indexOf(roh) + 1} ist wieder da.`);
  zeileElemente.get(roh)?.loeschen.focus();
}

/** Leere Zeilen, die in der Seite angefangen (oder geleert) wurden, kommen nicht in die gespeicherte Datei. */
function entferneLeereZeilen() {
  let entfernt = false;
  for (let i = quelle.zeilen.length - 1; i > quelle.kopfIndex; i--) {
    const roh = quelle.zeilen[i];
    if (istLeereZeile(roh) && !quelle.leerGeladen.has(roh)) {
      entferneZeile(i);
      entfernt = true;
    }
  }
  if (entfernt) {
    rueckgaengig = null;
    baue({ zumDruck: false });
  }
}

// ---------- Bildzeichen einer Zeile wählen ----------

/** Für welche Zeile wird gerade ein Bildzeichen gewählt? */
let bildwahlZeile = null;

/** Die 50 Bilder erst bauen, wenn sie gebraucht werden – so lädt die Seite die Bilder nicht schon beim Start. */
function baueBildwahlRaster() {
  const raster = $('#bildwahl-raster');
  if (raster.childElementCount) return;
  raster.replaceChildren(...BILDZEICHEN.map((b) => el('button', {
    type: 'button', class: 'bildwahl-feld', 'data-nr': String(b.nr), title: b.name, 'aria-label': b.name, 'aria-pressed': 'false',
    onclick: () => schliesseBildwahl(b.nr),
  }, bildElement(b.nr))));
}

function oeffneBildwahl(roh) {
  if (!quelle) return;
  baueBildwahlRaster();
  bildwahlZeile = roh;
  const nummer = quelle.zeilen.indexOf(roh) + 1;
  $('#bildwahl-titel').textContent = `Bildzeichen für Zeile ${nummer}`;
  // markiert ist das Bild, das die Zeile gerade zeigt (eingetragen oder zugeteilt)
  const k = zustand.liste.find((karte) => karte.zeile === nummer);
  const angezeigt = bildAnzeige(roh, k, bildAktiv()).b?.nr ?? null;
  const knoepfe = $$('#bildwahl-raster button');
  for (const knopf of knoepfe) knopf.setAttribute('aria-pressed', String(Number(knopf.dataset.nr) === angezeigt));
  $('#bildwahl').hidden = false;
  (knoepfe.find((knopf) => knopf.getAttribute('aria-pressed') === 'true') ?? knoepfe[0]).focus();
}

/**
 * Auswahl schließen.
 * @param {number|null} [nr] Nummer = dieses Bild eintragen; null = Feld leeren (wird zugeteilt); weggelassen = nichts ändern
 */
function schliesseBildwahl(nr) {
  const ebene = $('#bildwahl');
  const roh = bildwahlZeile;
  bildwahlZeile = null;
  if (ebene.hidden) return;
  ebene.hidden = true;
  if (!roh || !quelle || !quelle.zeilen.includes(roh)) return;
  if (nr !== undefined) {
    const bisher = findeBildzeichen(zellwert(roh, 'bild').trim())?.nr ?? null;
    const leer = zellwert(roh, 'bild').trim() === '';
    if (nr === null ? !leer : bisher !== nr) {
      setzeWert(roh, 'bild', nr === null ? '' : bildzeichen(nr).name);
      quelle.geaendert = true;
      baue({ zumDruck: false });
    }
  }
  zeileElemente.get(roh)?.bildKnopf.focus();
}

/** Tastatur in der Auswahl: Pfeiltasten wandern durch das Raster, Esc schließt, Tab bleibt in der Auswahl. */
function tasteInBildwahl(e) {
  if (e.key === 'Escape') { e.preventDefault(); schliesseBildwahl(); return; }
  const knoepfe = $$('#bildwahl-raster button');
  const alle = [...knoepfe, $('#bildwahl-automatisch'), $('#bildwahl-abbrechen')];
  if (e.key === 'Tab') {
    const i = alle.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); alle[alle.length - 1].focus(); }
    else if (!e.shiftKey && i === alle.length - 1) { e.preventDefault(); alle[0].focus(); }
    return;
  }
  const i = knoepfe.indexOf(document.activeElement);
  if (i < 0) return;
  const jeReihe = Math.max(1, knoepfe.filter((k) => k.offsetTop === knoepfe[0].offsetTop).length);
  const ziel = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + jeReihe, ArrowUp: i - jeReihe, Home: 0, End: knoepfe.length - 1 }[e.key];
  if (ziel === undefined) return;
  e.preventDefault();
  if (ziel >= 0 && ziel < knoepfe.length) knoepfe[ziel].focus();
}

// ---------------------------------------------------------------------------------------------
// Einzelne Karten sammeln
// ---------------------------------------------------------------------------------------------

/**
 * Die Angaben einer einzelnen Karte als neue Zeile an die Liste anhängen. Gibt es noch keine Liste, wird eine angefangen
 * (wie mit „Liste selbst eintragen“). Der Name kommt so in die Liste, wie sie ihn führt (Vor- und Nachname oder ganz).
 * @param {{name:string, klasse:string, kennung:string, passwort:string, bild:number|null}} daten
 * @returns {{ok:true, zeile:number, anzahl:number, doppeltIn:number|null} | {ok:false, meldung:string}}
 */
export function fuegeKarteHinzu(daten) {
  if (quelle && pruefeZuordnung(quelle.zuordnung).length) {
    return { ok: false, meldung: 'Die geladene Klassenliste ist noch nicht fertig: Bitte ordnen Sie dort zuerst die Spalten zu.' };
  }
  if (!quelle) starteNeueListe({ inhaltZuruecksetzen: false });
  // Steht am Ende der Tabelle eine leere, eben angefangene Zeile, kommt die Karte dort hinein.
  const letzte = editorZeilen().at(-1);
  const roh = letzte && istLeereZeile(letzte) && !quelle.leerGeladen.has(letzte) ? letzte : neueZeile();
  const z = quelle.zuordnung;
  const name = String(daten.name ?? '').replace(/\s+/g, ' ').trim();
  const teile = teileName(name);
  if (z.vorname >= 0 && z.nachname >= 0) { setzeWert(roh, 'vorname', teile.vorname); setzeWert(roh, 'nachname', teile.nachname); }
  else if (z.vorname >= 0) setzeWert(roh, 'vorname', name);
  else if (z.nachname >= 0) setzeWert(roh, 'nachname', name);
  else if (z.name >= 0) setzeWert(roh, 'name', name);
  else { setzeWert(roh, 'vorname', teile.vorname); setzeWert(roh, 'nachname', teile.nachname); }
  setzeWert(roh, 'klasse', String(daten.klasse ?? '').replace(/\s+/g, ' ').trim());
  setzeWert(roh, 'kennung', String(daten.kennung ?? '').trim());
  setzeWert(roh, 'passwort', String(daten.passwort ?? ''));
  const b = bildzeichen(daten.bild);
  if (b) setzeWert(roh, 'bild', b.name);
  quelle.geaendert = true;
  baue();
  meldeFertig();
  const nummer = quelle.zeilen.indexOf(roh) + 1;
  const karte = zustand.liste.find((k) => k.zeile === nummer);
  const andere = karte && zustand.liste.find((k) => k !== karte && k.kennung && k.kennung.toLowerCase() === karte.kennung.toLowerCase());
  return { ok: true, zeile: nummer, anzahl: zustand.liste.length, doppeltIn: andere ? andere.zeile : null };
}

// ---------------------------------------------------------------------------------------------
// Bildzeichen: Stand, Klassenliste mit Bildzeichen speichern, PC-Liste
// ---------------------------------------------------------------------------------------------

/** Die Spalte "Klasse" fehlt: Dann kann die Lehrkraft für die PC-Liste eine Bezeichnung für alle eintragen. */
const ohneKlassenSpalte = () => quelle.zuordnung.klasse === -1;
const hatNamensSpalte = () => ['name', 'vorname', 'nachname'].some((r) => quelle.zuordnung[r] >= 0);

/** Welche Kinder kämen jetzt in die PC-Liste? */
function pcListenAuswahl() {
  return kinderFuerPcListe(zustand.liste, { bezeichnung: ohneKlassenSpalte() ? $('#liste-pc-bezeichnung').value : null });
}

function ausgelassenText(ausgelassen) {
  if (!ausgelassen.length) return '';
  const gezeigt = ausgelassen.slice(0, 12).map((a) => `Zeile ${a.zeile} (${a.grund})`).join(', ');
  return `Nicht dabei: ${gezeigt}${ausgelassen.length > 12 ? ` und ${ausgelassen.length - 12} weitere` : ''}.`;
}

/** Hinweis, wenn Konten aus der Beispiel-Datei in die PC-Liste kämen (leer, wenn nicht). */
function beispielPcText(kinder) {
  const anzahl = kinder.filter((k) => istBeispielKennung(k.kennung)).length;
  if (!anzahl) return '';
  return `Achtung: ${anzahl === kinder.length ? 'Alle Konten' : `${anzahl} ${anzahl === 1 ? 'Konto' : 'Konten'}`} in dieser PC-Liste ${anzahl === 1 ? 'stammt' : 'stammen'} aus der Beispiel-Datei. ${BEISPIEL_TEXT}`;
}

/** Warum lässt sich die PC-Liste gerade nicht speichern? (null = sie lässt sich speichern) */
function pcListenHindernis() {
  if (!druckbareListe().length) return 'Für die PC-Liste braucht es Zeilen ohne Fehler (siehe Tabelle).';
  if (!hatNamensSpalte()) {
    return 'Für die PC-Liste braucht die Klassenliste eine Spalte mit dem Namen: Am Computer tippt jedes Kind zuerst auf seinen Namen. '
      + 'Bitte ordnen Sie unter „Spalten zuordnen“ die Spalte mit dem Namen zu – oder ergänzen Sie die Namen in Ihrer Tabelle und laden Sie sie neu.';
  }
  if (!pcListenAuswahl().kinder.length) return 'Kein Kind hat sowohl einen Namen als auch ein gültiges Bildzeichen – siehe Hinweise in der Tabelle.';
  if (!zustand.schluessel) return 'Für die PC-Liste wird der Schul-Schlüssel gebraucht – sie wird damit verschlüsselt.';
  return null;
}

function zeichneBildKasten() {
  const kasten = $('#liste-bild');
  if (bildAktiv()) kasten.open = true;

  const e = quelle.bildErgebnis;
  const teile = [];
  let art = 'ok';
  if (e && e.neu) {
    if (zustand.bildzeichenUngespeichert) {
      teile.push(`${mehrzahl(e.neu, 'Kind hatte', 'Kinder hatten')} noch kein Bildzeichen und ${e.neu === 1 ? 'hat' : 'haben'} eben eines bekommen `
        + '(in jeder Klasse verschiedene, solange die 50 reichen). Bitte speichern Sie die Klassenliste mit Bildzeichen – sonst bekommen die Kinder beim nächsten Laden andere Bilder.');
      art = 'warnung';
    } else {
      teile.push(`Die neu zugeteilten Bildzeichen (${e.neu}) wurden mit der Klassenliste gespeichert.`);
    }
  }
  if (e && e.unbekannt) {
    teile.push(`Bei ${mehrzahl(e.unbekannt, 'Kind', 'Kindern')} steht in der Liste ein Bildzeichen, das es nicht gibt – siehe Hinweise in der Tabelle.`);
    art = 'warnung';
  }
  if (e && e.doppelt) {
    teile.push(`${mehrzahl(e.doppelt, 'Kind hat', 'Kinder haben')} ein Bildzeichen, das in derselben Klasse noch jemand hat – siehe Hinweise in der Tabelle. Erlaubt, aber besser vermeiden.`);
    art = 'warnung';
  }
  if (e) teile.push(...e.hinweise);
  if (e && !teile.length && druckbareListe().length) teile.push('Jedes Kind hat ein Bildzeichen aus der Liste.');
  const stand = $('#liste-bild-stand');
  stand.replaceChildren(...teile.map((t) => el('p', { text: t })));
  stand.hidden = teile.length === 0;
  stand.classList.remove('ok', 'warnung');
  stand.classList.add(art);

  $('#liste-pc-bezeichnung-feld').hidden = !ohneKlassenSpalte();
  const hindernis = pcListenHindernis();
  $('#liste-pc-speichern').disabled = hindernis !== null;
  const pcStatus = $('#liste-pc-status');
  if (pcStatus.dataset.art !== 'erledigt') {
    if (hindernis) zeigeMeldung(pcStatus, hindernis, 'warnung');
    else {
      const { kinder, ausgelassen } = pcListenAuswahl();
      const beispiel = beispielPcText(kinder);
      zeigeMeldung(pcStatus, [`Die PC-Liste enthält ${mehrzahl(kinder.length, 'Kind', 'Kinder')}.`, ausgelassenText(ausgelassen), beispiel].filter(Boolean).join(' '),
        ausgelassen.length || beispiel ? 'warnung' : '');
    }
  }
}

/**
 * Die Liste als CSV-Datei speichern – mit allen Änderungen aus der Tabelle. Sind Bildzeichen ein Thema, kommen die zugeteilten
 * Bilder mit hinein (damit Nachdrucke und PC-Listen später dieselben zeigen); sonst bleibt die Tabelle, wie sie ist.
 */
function speichereListe() {
  if (!quelle || pruefeZuordnung(quelle.zuordnung).length) return;
  entferneLeereZeilen();
  const mitBild = bildAktiv();
  const original = quelle.ausDatei ? quelle.name : null;
  const name = mitBild ? dateinameMitBildzeichen(original) : dateinameListe(original);
  // Eingefügt statt aus einer Datei geladen: Dann trennt die Zwischenablage mit Tabulatoren – gespeichert wird aber eine
  // CSV-Datei, und die öffnet Excel bei uns nur mit Semikolon richtig.
  const trennzeichen = !quelle.ausDatei && quelle.trennzeichen === '\t' ? ';' : quelle.trennzeichen;
  const inhalt = mitBild ? listeMitBildzeichen({ ...quelle, trennzeichen }, zustand.liste) : listeAlsCsv({ zeilen: quelle.zeilen, trennzeichen });
  ladeHerunter(name, new Blob([inhalt], { type: 'text/csv;charset=utf-8' }));
  if (mitBild) {
    quelle.gespeichert = new WeakMap(zustand.liste.filter((k) => k.bildNeu).map((k) => [rohVon(k), k.bild]));
    quelle.bildGenutzt = true;
  }
  quelle.geaendert = false;
  zaehleUngespeicherte();
  zeigeMeldung($('#liste-csv-status'), `Der Download von „${name}“ wurde gestartet. Ob die Datei angekommen ist, kann diese Seite nicht feststellen – `
    + 'bitte sehen Sie im Download-Ordner nach. Laden Sie künftig diese Datei statt der bisherigen Liste. '
    + 'Die Datei enthält alle Passwörter – bewahren Sie sie sicher auf.', 'ok');
  zeichneTabelle();
  melde('liste');
}

async function speicherePcListe() {
  const knopf = $('#liste-pc-speichern');
  const status = $('#liste-pc-status');
  if (pcListenHindernis()) return;
  const { kinder, ausgelassen } = pcListenAuswahl();
  const schluessel = zustand.schluessel;
  const kennung = zustand.schluesselKennung;
  knopf.disabled = true;
  try {
    const text = await erstelleListe(kinder, schluessel);
    // Dateityp "Daten" statt "Text": sonst hängen manche Browser (Safari) noch ".txt" an den Namen.
    const name = pcListenDateiname(kinder, kennung);
    ladeHerunter(name, new Blob([text], { type: 'application/octet-stream' }));
    quelle.bildGenutzt = true;
    quelle.pcListeErstellt = true;
    const teile = [`Der Download von „${name}“ mit ${mehrzahl(kinder.length, 'Kind', 'Kindern')} wurde gestartet. Ob die Datei angekommen ist, kann diese Seite nicht feststellen.`];
    if (ausgelassen.length) teile.push(ausgelassenText(ausgelassen));
    if (kartenInhalt('liste') === 'qr') teile.push('Drucken Sie für diese Kinder Karten mit Bildzeichen (beim Drucken „Bildzeichen“ oder „beides“ wählen).');
    if (zustand.bildzeichenUngespeichert) teile.push('Bitte speichern Sie auch die Klassenliste mit Bildzeichen (oben), damit spätere Nachdrucke dieselben Bilder zeigen.');
    const beispiel = beispielPcText(kinder);
    if (beispiel) teile.push(beispiel);
    zeigeMeldung(status, teile.join(' '), beispiel ? 'warnung' : 'ok');
    status.dataset.art = 'erledigt';
  } catch (e) {
    // Die Meldungen der PC-Liste nennen nie Namen, Kennungen oder Passwörter (nur die Nummer des Eintrags).
    zeigeMeldung(status, e instanceof PcListenFehler ? `Die PC-Liste konnte nicht erstellt werden: ${e.message}` : 'Die PC-Liste konnte nicht erstellt werden.', 'fehler');
    status.dataset.art = 'erledigt';
  }
  zeichneTabelle();
  melde('liste');
}

function entferne() {
  leereEditor();
  quelle = null;
  zustand.liste = [];
  zustand.listenName = '';
  zustand.listeMitBildzeichen = false;
  zustand.bildzeichenUngespeichert = 0;
  for (const id of ['#liste-csv-status', '#liste-pc-status', '#liste-bild-stand']) zeigeMeldung($(id), '');
  $('#liste-pc-status').dataset.art = '';
  $('#liste-pc-bezeichnung').value = '';
  $('#liste-ergebnis').hidden = true;
  $('#liste-spalten tbody').replaceChildren();
  $('#liste-hinweise').replaceChildren();
  $('#liste-beispiel-warnung').replaceChildren();
  $('#liste-ungespeichert').hidden = true;
  $('#liste-neu').textContent = 'Liste selbst eintragen';
  fehler('');
  melde('liste');
}

export function init({ geheZu }) {
  const ablage = $('#liste-ablage');
  const dateiFeld = $('#liste-datei');
  const textFeld = $('#liste-text');

  dateiFeld.addEventListener('change', async () => {
    const datei = dateiFeld.files?.[0];
    dateiFeld.value = ''; // dieselbe Datei kann danach noch einmal gewählt werden
    if (!datei) return;
    if (!darfVerwerfen('Trotzdem die neue Liste laden?')) { meldeFertig(); return; }
    await ladeDatei(datei);
  });

  // Hineinziehen
  const istDateiZug = (e) => Array.from(e.dataTransfer?.types ?? []).some((t) => t === 'Files' || t === 'text/plain');
  for (const name of ['dragenter', 'dragover']) {
    ablage.addEventListener(name, (e) => {
      if (!istDateiZug(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      ablage.classList.add('ziel');
    });
  }
  ablage.addEventListener('dragleave', (e) => { if (!ablage.contains(e.relatedTarget)) ablage.classList.remove('ziel'); });
  ablage.addEventListener('drop', async (e) => {
    e.preventDefault();
    ablage.classList.remove('ziel');
    const datei = e.dataTransfer?.files?.[0];
    const text = datei ? '' : e.dataTransfer?.getData('text/plain');
    if (!datei && !text) return;
    if (!darfVerwerfen('Trotzdem die neue Liste laden?')) { meldeFertig(); return; }
    if (datei) await ladeDatei(datei);
    else ladeText(text);
  });
  // Eine neben die Ablagefläche fallen gelassene Datei soll der Browser nicht öffnen (das würde die Seite verlassen).
  for (const name of ['dragover', 'drop']) {
    window.addEventListener(name, (e) => { if (!ablage.contains(e.target)) e.preventDefault(); });
  }

  // Einfügen (Strg+V / ⌘V) – im Textfeld oder auf der Ablagefläche.
  // Tabellenkalkulationen (Excel, LibreOffice …) legen beim Kopieren von Zellen neben dem Text oft auch ein BILD der
  // Zellen in die Zwischenablage, und Browser reichen es als Datei weiter. Deshalb gilt: eine kopierte Tabellen-Datei
  // (z. B. aus dem Finder) vor dem Text, der Text vor einem Bild – und ein Bild allein ist keine Liste.
  const istBild = (datei) => String(datei.type ?? '').toLowerCase().startsWith('image/');
  const beimEinfuegen = async (e) => {
    const ablageDaten = e.clipboardData;
    if (!ablageDaten) return;
    const dateien = Array.from(ablageDaten.files ?? []);
    const tabellenDatei = dateien.find((datei) => !istBild(datei));
    const text = ablageDaten.getData('text/plain') ?? '';
    if (!tabellenDatei && !text && !dateien.length) return;
    // Eine bearbeitete, noch nicht gespeicherte Liste wird nur nach Rückfrage ersetzt.
    if (!darfVerwerfen('Trotzdem die eingefügte Liste übernehmen?')) { e.preventDefault(); meldeFertig(); return; }
    if (tabellenDatei) { e.preventDefault(); await ladeDatei(tabellenDatei); return; }
    if (text) { e.preventDefault(); ladeText(text); return; } // der Text landet nicht sichtbar im Feld
    // Nur ein Bild und – für die Seite – kein Text. Manche Browser geben den Text dann nur beim gewöhnlichen
    // Einfügen in das Textfeld heraus: das Einfügen geschehen lassen und gleich danach nachsehen, was angekommen ist.
    if (e.currentTarget === textFeld) {
      const vorher = textFeld.value;
      setTimeout(() => {
        const jetzt = textFeld.value;
        if (jetzt !== vorher && jetzt.trim() !== '') {
          textFeld.value = '';
          ladeText(jetzt);
        } else {
          scheitere(NUR_BILD);
        }
      }, 0);
      return;
    }
    e.preventDefault();
    scheitere(NUR_BILD);
  };
  textFeld.addEventListener('paste', beimEinfuegen);
  ablage.addEventListener('paste', beimEinfuegen);

  $('#liste-text-uebernehmen').addEventListener('click', () => {
    const text = textFeld.value;
    if (text.trim() === '') { textFeld.value = ''; fehler('Das Feld ist leer. Bitte fügen Sie zuerst die kopierte Tabelle ein.'); return; }
    if (!darfVerwerfen('Trotzdem die eingefügte Liste übernehmen?')) return;
    textFeld.value = '';
    ladeText(text);
  });

  $('#liste-neu').addEventListener('click', () => {
    if (!darfVerwerfen('Trotzdem eine neue, leere Liste anfangen?')) return;
    starteNeueListe();
    meldeFertig();
    neueLeereZeile();
  });

  $('#liste-kopfzeile').addEventListener('change', (e) => {
    if (!quelle) return;
    const erste = ersteDatenzeile(quelle.zeilen);
    quelle.kopfIndex = e.target.checked ? (quelle.kopfErkannt >= 0 ? quelle.kopfErkannt : erste) : erste - 1;
    rueckgaengig = null;
    zeigeEditorStatus('');
    zeichneZuordnung();
    baue();
  });

  $('#liste-beispiel').addEventListener('click', () => {
    ladeHerunter('beispiel-klassenliste.csv', new Blob([beispielDatei()], { type: 'text/csv' }));
  });

  $('#liste-weiter').addEventListener('click', () => {
    zustand.druckQuelle = 'liste';
    melde('druck');
    geheZu('drucken');
  });
  $('#liste-entfernen').addEventListener('click', () => {
    if (darfVerwerfen('Liste trotzdem entfernen?')) entferne();
  });

  // Tabelle bearbeiten
  $('#liste-zeile-neu').addEventListener('click', () => { if (quelle) neueLeereZeile(); });
  $('#liste-rueckgaengig').addEventListener('click', machRueckgaengig);
  $('#liste-passwoerter-zeigen').addEventListener('click', () => setzePasswoerterOffen(!passwoerterOffen));
  // Passwörter nicht offen stehen lassen: Sie verdecken sich wieder, sobald der Bereich oder die Seite verlassen wird.
  document.addEventListener('reiterwechsel', (e) => { if (e.detail !== 'liste') { setzePasswoerterOffen(false); schliesseBildwahl(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) setzePasswoerterOffen(false); });

  const bildwahl = $('#bildwahl');
  bildwahl.addEventListener('keydown', tasteInBildwahl);
  bildwahl.addEventListener('click', (e) => { if (e.target === bildwahl) schliesseBildwahl(); });
  $('#bildwahl-automatisch').addEventListener('click', () => schliesseBildwahl(null));
  $('#bildwahl-abbrechen').addEventListener('click', () => schliesseBildwahl());

  $('#liste-csv-speichern').addEventListener('click', speichereListe);
  $('#liste-bild-csv-speichern').addEventListener('click', speichereListe);
  // Warnen, bevor Änderungen verloren gehen: geänderte, nicht gespeicherte Liste – oder neu zugeteilte Bildzeichen, die schon
  // auf Karten oder in einer PC-Liste stehen könnten. (Wer eine geladene Liste nur als QR-Karten druckt, wird nicht behelligt.)
  window.addEventListener('beforeunload', (e) => {
    if (!quelle) return;
    const bilderOffen = zustand.bildzeichenUngespeichert > 0 && (kartenInhalt('liste') !== 'qr' || quelle.pcListeErstellt);
    if (!quelle.geaendert && !bilderOffen) return;
    e.preventDefault();
    e.returnValue = '';
  });
  $('#liste-pc-speichern').addEventListener('click', speicherePcListe);
  $('#liste-pc-bezeichnung').addEventListener('input', () => {
    if (!quelle) return;
    $('#liste-pc-status').dataset.art = '';
    zeichneBildKasten();
  });
  // Aufgeklappt heißt: Bildzeichen sind ein Thema – die Tabelle zeigt dann die zugeteilten Bilder.
  $('#liste-bild').addEventListener('toggle', () => { if (quelle) zeichneTabelle(); });
  // Ob die Tabelle die Bildzeichen zeigt, hängt auch von der Einstellung beim Drucken ab; die PC-Liste braucht den Schlüssel.
  beiAenderung((thema) => {
    if (quelle && (thema === 'druck' || thema === 'schluessel')) zeichneTabelle();
  });
}
