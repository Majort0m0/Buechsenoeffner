// Bereich "Klassenliste": CSV-Datei wählen, hineinziehen oder einfügen; Spalten zuordnen; Zeilen prüfen.
// Passwörter aus der Liste werden nie in die Seite geschrieben – die Tabelle zeigt nur "vorhanden" oder "fehlt",
// die Spaltenübersicht nur "verdeckt".

import { $, el, ladeHerunter, zeigeMeldung } from './hilfen.js';
import { zustand, melde, beiAenderung, druckbareListe, kartenInhalt } from './zustand.js';
import {
  leseListe, baueKarten, beschreibeSpalten, pruefeZuordnung, beispielDatei, hinweiseZurListe, ListenFehler,
  teileBildzeichenZu, listeMitBildzeichen, dateinameMitBildzeichen, kinderFuerPcListe, pcListenDateiname,
  ROLLEN, ROLLEN_NAME, TRENNZEICHEN_NAME, MAX_BYTES,
} from './csv.js';
import { bildElement } from './karte.js';
import { bildzeichen } from './bildzeichen.js';
import { erstelleListe, ListenFehler as PcListenFehler } from './bycs-liste.js';

/**
 * Die gerade geladene Liste samt Zuordnung (nur im Arbeitsspeicher).
 * gemerkt: zugeteilte Bildzeichen je Zeile (bleiben beim Umstellen der Zuordnung erhalten);
 * gespeichert: Stand der Zuteilung, als die Liste zuletzt mit Bildzeichen gespeichert wurde;
 * bildGenutzt: Die Lehrkraft hat eine Bildzeichen-Funktion benutzt (Liste oder PC-Liste gespeichert).
 */
let quelle = null;

const fehler = (text) => zeigeMeldung($('#liste-fehler'), text, 'fehler');

const NUR_BILD = 'In der Zwischenablage ist nur ein Bild der Tabelle angekommen, aber kein Text. Bitte speichern Sie die Tabelle '
  + 'als „CSV UTF-8“ und wählen Sie die Datei oben mit „Datei auswählen …“ aus.';

function lesefehlerText(e) {
  return e instanceof ListenFehler ? e.message : 'Die Liste konnte nicht gelesen werden. Bitte prüfen Sie, ob es eine CSV-Datei ist.';
}

/** Zählt mit, wie oft eine Liste fertig verarbeitet wurde (ob mit Erfolg oder Fehlermeldung) – nur eine Zahl, kein Inhalt. */
function meldeFertig() {
  const bereich = $('#tab-liste');
  bereich.dataset.stand = String(Number(bereich.dataset.stand ?? 0) + 1);
}

/**
 * Eine neue Liste ließ sich nicht laden. Eine vorher geladene Liste bleibt dann NICHT stehen: Sonst könnte man
 * nach der Fehlermeldung zum Drucken gehen und bekäme die Karten der vorigen – also einer falschen – Klasse.
 */
function scheitere(meldung) {
  const hatteListe = quelle !== null;
  if (hatteListe) entferne();
  fehler(hatteListe ? `${meldung} Die vorher geladene Liste wurde entfernt, damit nicht aus Versehen eine falsche Klasse gedruckt wird.` : meldung);
  meldeFertig();
}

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

function uebernimm(ergebnis, name, { ausDatei = false } = {}) {
  fehler('');
  quelle = {
    name,
    ausDatei,
    kodierung: ergebnis.kodierung,
    trennzeichen: ergebnis.trennzeichen,
    zeilen: ergebnis.zeilen,
    kopfErkannt: ergebnis.kopfIndex,
    kopfIndex: ergebnis.kopfIndex,
    zuordnung: { ...ergebnis.zuordnung },
    gruende: ergebnis.gruende,
    gemerkt: new Map(),
    gespeichert: new Map(),
    bildGenutzt: false,
    bildErgebnis: null,
  };
  // Was auf die Karten kommt, stellt sich bei jeder neuen Liste wieder von selbst ein (siehe kartenInhalt).
  zustand.optionen.inhalt = null;
  zeigeMeldung($('#liste-csv-status'), '');
  zeigeMeldung($('#liste-pc-status'), '');
  $('#liste-pc-bezeichnung').value = '';
  $('#liste-zuordnung').open = !ergebnis.sicher;
  $('#liste-kopfzeile').checked = quelle.kopfIndex >= 0;
  zeigeGruende();
  zeichneZuordnung();
  baue();
  $('#liste-ergebnis').hidden = false;
  $('#liste-einfuegen-kasten').open = false;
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

function baue() {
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
  // Bildzeichen: aus der Liste übernehmen oder zuteilen (ein schon zugeteiltes bleibt dabei erhalten)
  quelle.bildErgebnis = teileBildzeichenZu(zustand.liste, { gemerkt: quelle.gemerkt });
  $('#liste-pc-status').dataset.art = ''; // eine ältere Meldung zur PC-Liste passt nicht mehr
  zustand.listeMitBildzeichen = quelle.zuordnung.bild >= 0 && zustand.liste.some((k) => k.bildAngabe && k.bild);
  zaehleUngespeicherte();
  zustand.listenName = quelle.name;
  if (druckbareListe().length) zustand.druckQuelle = 'liste';
  zeigeHinweise();
  zeichneTabelle();
  melde('liste');
}

/** Wie viele Kinder (ohne Fehler) haben ein neu zugeteiltes Bildzeichen, das noch nicht mit der Liste gespeichert wurde? */
function zaehleUngespeicherte() {
  zustand.bildzeichenUngespeichert = druckbareListe().filter((k) => k.bildNeu && quelle.gespeichert.get(k.zeile) !== k.bild).length;
}

/**
 * Sind Bildzeichen für diese Liste ein Thema? (Spalte in der Liste, Bildzeichen-Karten eingestellt oder eine Bildzeichen-Funktion
 * benutzt.) Nur dann zeigt die Tabelle die Spalte "Bildzeichen" und die Hinweise dazu – wer nur QR-Karten druckt, sieht nichts davon.
 */
const bildAktiv = () => quelle !== null && (quelle.zuordnung.bild >= 0 || kartenInhalt('liste') !== 'qr' || quelle.bildGenutzt);

function bildZelle(k) {
  const b = bildzeichen(k.bild);
  if (b) {
    return el('td', { class: 'bild-zelle' }, bildElement(b.nr, { klasse: 'bildzeichen klein-bild' }), ' ', b.name,
      k.bildNeu ? el('span', { class: 'klein', text: ' (neu)' }) : null);
  }
  if (k.bildAngabe) return el('td', { class: 'leer', text: 'unbekannt' });
  return el('td', { text: '–' });
}

function zeichneTabelle() {
  const karten = zustand.liste;
  const mitBild = bildAktiv();
  const hinweiseVon = (k) => (mitBild ? [...k.hinweise, ...k.bildHinweise] : k.hinweise);
  const gut = druckbareListe().length;
  const schlecht = karten.length - gut;
  const mitHinweis = karten.filter((k) => k.fehler.length === 0 && hinweiseVon(k).length > 0).length;

  $('#liste-info').textContent = [
    `Quelle: ${quelle.name}`,
    `Zeichensatz: ${quelle.kodierung}`,
    `Trennzeichen: ${TRENNZEICHEN_NAME[quelle.trennzeichen]}`,
    `${karten.length} ${karten.length === 1 ? 'Zeile' : 'Zeilen'} mit Daten`,
  ].join(' · ');

  const zusammenfassung = $('#liste-zusammenfassung');
  if (!karten.length) {
    zeigeMeldung(zusammenfassung, 'Noch keine Karten: Bitte ordnen Sie oben die Spalten zu.', 'warnung');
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

  $('#liste-spalte-bild').hidden = !mitBild;
  $('#liste-tabelle tbody').replaceChildren(...karten.map((k) => {
    const hinweise = hinweiseVon(k);
    const pruefung = el('td', {});
    if (!k.fehler.length && !hinweise.length) pruefung.append(el('span', { class: 'gut', text: 'in Ordnung' }));
    for (const f of k.fehler) pruefung.append(el('div', { class: 'schlecht', text: `Fehler: ${f}` }));
    for (const h of hinweise) pruefung.append(el('div', { class: 'achtung', text: `Hinweis: ${h}` }));
    return el('tr', { class: k.fehler.length ? 'mit-fehler' : hinweise.length ? 'mit-hinweis' : '' },
      el('td', { class: 'zahl', text: String(k.zeile) }),
      el('td', { text: k.name || '–' }),
      el('td', { text: k.klasse || '–' }),
      mitBild ? bildZelle(k) : null,
      k.kennung ? el('td', { class: 'fest', text: k.kennung }) : el('td', { class: 'leer', text: 'fehlt' }),
      k.passwort ? el('td', { text: 'vorhanden' }) : el('td', { class: 'leer', text: 'fehlt' }),
      pruefung,
    );
  }));
  zeichneBildKasten();
}

// ---------------------------------------------------------------------------------------------
// Bildzeichen: Stand, Klassenliste mit Bildzeichen speichern, PC-Liste
// ---------------------------------------------------------------------------------------------

const mehrzahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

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
      zeigeMeldung(pcStatus, [`Die PC-Liste enthält ${mehrzahl(kinder.length, 'Kind', 'Kinder')}.`, ausgelassenText(ausgelassen)].filter(Boolean).join(' '), ausgelassen.length ? 'warnung' : '');
    }
  }
}

function speichereListe() {
  if (!quelle || !zustand.liste.length) return;
  const name = dateinameMitBildzeichen(quelle.ausDatei ? quelle.name : null);
  // Eingefügt statt aus einer Datei geladen: Dann trennt die Zwischenablage mit Tabulatoren – gespeichert wird aber eine
  // CSV-Datei, und die öffnet Excel bei uns nur mit Semikolon richtig.
  const trennzeichen = !quelle.ausDatei && quelle.trennzeichen === '\t' ? ';' : quelle.trennzeichen;
  ladeHerunter(name, new Blob([listeMitBildzeichen({ ...quelle, trennzeichen }, zustand.liste)], { type: 'text/csv;charset=utf-8' }));
  quelle.gespeichert = new Map(zustand.liste.filter((k) => k.bildNeu).map((k) => [k.zeile, k.bild]));
  quelle.bildGenutzt = true;
  zaehleUngespeicherte();
  zeigeMeldung($('#liste-csv-status'), `Der Download von „${name}“ wurde gestartet. Ob die Datei angekommen ist, kann diese Seite nicht feststellen – `
    + 'bitte sehen Sie im Download-Ordner nach. Laden Sie künftig diese Datei statt der bisherigen Liste.', 'ok');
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
    zeigeMeldung(status, teile.join(' '), 'ok');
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
  quelle = null;
  zustand.liste = [];
  zustand.listenName = '';
  zustand.listeMitBildzeichen = false;
  zustand.bildzeichenUngespeichert = 0;
  for (const id of ['#liste-csv-status', '#liste-pc-status', '#liste-bild-stand']) zeigeMeldung($(id), '');
  $('#liste-pc-status').dataset.art = '';
  $('#liste-pc-bezeichnung').value = '';
  $('#liste-ergebnis').hidden = true;
  $('#liste-tabelle tbody').replaceChildren();
  $('#liste-spalten tbody').replaceChildren();
  $('#liste-hinweise').replaceChildren();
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
    if (datei) await ladeDatei(datei);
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
    if (datei) { await ladeDatei(datei); return; }
    const text = e.dataTransfer?.getData('text/plain');
    if (text) ladeText(text);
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
    if (tabellenDatei) { e.preventDefault(); await ladeDatei(tabellenDatei); return; }
    if (text) { e.preventDefault(); ladeText(text); return; } // der Text landet nicht sichtbar im Feld
    if (!dateien.length) return;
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
    textFeld.value = '';
    if (text.trim() === '') { fehler('Das Feld ist leer. Bitte fügen Sie zuerst die kopierte Tabelle ein.'); return; }
    ladeText(text);
  });

  $('#liste-kopfzeile').addEventListener('change', (e) => {
    if (!quelle) return;
    const erste = ersteDatenzeile(quelle.zeilen);
    quelle.kopfIndex = e.target.checked ? (quelle.kopfErkannt >= 0 ? quelle.kopfErkannt : erste) : erste - 1;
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
  $('#liste-entfernen').addEventListener('click', entferne);

  $('#liste-csv-speichern').addEventListener('click', speichereListe);
  // Warnen, bevor neu zugeteilte Bildzeichen, die schon auf Karten oder in einer PC-Liste stehen könnten, verloren gehen.
  // (Wer nur QR-Karten druckt, wird damit nicht behelligt.)
  window.addEventListener('beforeunload', (e) => {
    if (!quelle || !zustand.bildzeichenUngespeichert) return;
    if (kartenInhalt('liste') === 'qr' && !quelle.pcListeErstellt) return;
    e.preventDefault();
    e.returnValue = '';
  });
  $('#liste-pc-speichern').addEventListener('click', speicherePcListe);
  $('#liste-pc-bezeichnung').addEventListener('input', () => {
    if (!quelle) return;
    $('#liste-pc-status').dataset.art = '';
    zeichneBildKasten();
  });
  // Ob die Tabelle die Bildzeichen zeigt, hängt auch von der Einstellung beim Drucken ab; die PC-Liste braucht den Schlüssel.
  beiAenderung((thema) => {
    if (quelle && (thema === 'druck' || thema === 'schluessel')) zeichneTabelle();
  });
}
