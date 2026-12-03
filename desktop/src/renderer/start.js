// Oberfläche des Startfensters: Schul-Schlüssel einrichten, Karte scannen, mit Bildzeichen anmelden,
// Lehrkraft-Bereich, abmelden.
//
// Diese Seite kennt weder Zugangsdaten noch den gespeicherten Schul-Schlüssel. Sie liest mit der
// Kamera nur den (verschlüsselten) Text der Karte und reicht ihn an das Hauptprogramm weiter. Bei der
// Anmeldung mit Bildzeichen kennt sie nur Klassen, Namen und neutrale Kennzahlen – welches Bild das
// richtige ist, weiß nur das Hauptprogramm.

import { erstelleLeser, leseGroesse } from './qr-leser.js';

const bycs = window.bycs;
const $ = (id) => document.getElementById(id);

const SCAN_PAUSE_MS = 90;                  // Abstand zwischen zwei Leseversuchen
const SCAN_ZEITLIMIT_MS = 3 * 60 * 1000;   // danach schaltet sich die Kamera von selbst aus
const GLEICHER_CODE_MS = 4000;             // derselbe Code wird so lange nicht erneut gemeldet
const HINWEIS_MS = 5000;                   // so lange bleibt ein Hinweis stehen
const MAX_DATEI_BYTES = 64 * 1024;
const MAX_LISTE_BYTES = 4 * 1024 * 1024;   // eine PC-Liste ist höchstens wenige MB groß
const BZ_RUHE_MS = 90 * 1000;              // so lange ohne Tippen, dann beginnt die Bildzeichen-Anmeldung von vorn
const MERK_KAMERA = 'bycs-kamera';

const TEXT_HALTEN = 'Halte deine Karte mit dem QR-Code ruhig vor die Kamera.';
const TEXT_GERADE_ABGEMELDET = 'Mit dieser Karte wurde gerade abgemeldet. Bitte die nächste Karte vor die Kamera halten.';
/**
 * Nach diesen Ständen geht beim Klick auf „Abmelden / Nächste Karte“ die Kamera gleich wieder an.
 * Nach einer Ablehnung oder einem Fehler NICHT – dann heißt der Knopf „ByCS-Fenster schließen“, und
 * die nächste Karte wird erst nach einem Klick auf „Karte scannen“ gelesen.
 */
const NAECHSTE_KARTE_NACH = new Set(['ANGEMELDET', 'ZWISCHENSCHRITT', 'WIEDER_ANMELDESEITE']);
const KNOPF_NAECHSTE = 'Abmelden / Nächste Karte';
const KNOPF_SCHLIESSEN = 'ByCS-Fenster schließen';
const UNTERZEILE_NAECHSTE = 'Schließt das ByCS-Fenster und löscht alle Daten dieser Anmeldung von diesem Computer. Danach ist die Kamera bereit für die nächste Karte.';
const UNTERZEILE_SCHLIESSEN = 'Schließt das ByCS-Fenster und löscht alle Daten dieser Anmeldung von diesem Computer. Die Kamera bleibt aus.';
const KNOPF_NAECHSTES_KIND = 'Abmelden / Nächstes Kind';
const UNTERZEILE_NAECHSTES_KIND = 'Schließt das ByCS-Fenster und löscht alle Daten dieser Anmeldung von diesem Computer. Danach kann sich das nächste Kind anmelden.';
const UNTERZEILE_SCHLIESSEN_BZ = 'Schließt das ByCS-Fenster und löscht alle Daten dieser Anmeldung von diesem Computer.';
/** Erklärung für das erste Einrichten – steht so in index.html. */
const TEXT_EINRICHTEN = $('schluessel-erklaerung').textContent;

const video = $('kamerabild');
const flaeche = document.createElement('canvas');
const stift = flaeche.getContext('2d', { willReadFrequently: true });
const lies = typeof window.jsQR === 'function' ? erstelleLeser(window.jsQR) : null;

/** Stand aus dem Hauptprogramm (Schlüssel eingerichtet? ByCS-Fenster offen? …) */
let stand = null;
/** Die Lehrkraft möchte den Schlüssel ändern. */
let schluesselWirdGeaendert = false;
/** Die Lehrkraft hat sich mit dem bisherigen Schlüssel ausgewiesen (das Hauptprogramm prüft das selbst noch einmal). */
let aenderungBestaetigt = false;
/** Der laufende Scan oder null. */
let scan = null;
/** Text der Karte, mit der das zuletzt geöffnete ByCS-Fenster angemeldet wurde (er ist verschlüsselt). */
let letzteKarte = '';
let entfernenBestaetigen = null;
/** Kamera an diesem Computer: 'da' | 'keine' | 'gesperrt' | 'unbekannt' */
let kamera = 'unbekannt';
/** Woher die laufende (bzw. letzte) Anmeldung kam: 'karte' oder 'bildzeichen'. */
let herkunft = 'karte';
/** Anmeldung mit Bildzeichen: null = nicht aktiv, sonst { schritt: 'klasse'|'name'|'bild', klasse, kind, wartet, ruheTimer, sperreTimer } */
let bz = null;
/** Klassen, Namen (mit neutralen Kennzahlen) und die 50 Bilder – vom Hauptprogramm. */
let bzAuswahl = null;
/** Lehrkraft-Bereich: null = geschlossen, sonst { modus: 'pin'|'einrichten'|'vergessen'|'bereich'|'laden', ladeModus, stand } */
let lk = null;

function setzeMeldung(element, text, art = 'info') {
  element.textContent = text || '';
  if (text && art !== 'info') element.dataset.art = art;
  else delete element.dataset.art;
}

function ansicht() {
  if (!stand) return 'laden';
  if (stand.anmeldung.offen) return 'angemeldet';
  if (!stand.schluessel.vorhanden || schluesselWirdGeaendert) return 'schluessel';
  if (lk) return 'lehrkraft';
  if (scan) return 'scannen';
  if (bz && listeDa()) return 'bildzeichen';
  return 'bereit';
}

/** Ist auf diesem Computer eine PC-Liste für die Bildzeichen-Anmeldung geladen? */
const listeDa = () => !!(stand && stand.bildzeichen && stand.bildzeichen.liste);

function zeichne() {
  const jetzt = ansicht();
  document.body.dataset.ansicht = jetzt;
  for (const name of ['laden', 'schluessel', 'bereit', 'scannen', 'angemeldet', 'bildzeichen', 'lehrkraft']) {
    $(`ansicht-${name}`).hidden = name !== jetzt;
  }
  if (jetzt !== 'bildzeichen') delete document.body.dataset.bzSchritt;
  if (!stand) return;

  // Bereit: "Karte scannen" und – mit PC-Liste – "Mit Bildzeichen anmelden"
  $('teil-bildzeichen').hidden = !listeDa();
  $('teil-scannen').hidden = listeDa() && kamera === 'keine';
  $('hinweis-keine-kamera').hidden = !(listeDa() && kamera === 'keine');
  $('bildzeichen-stand').textContent = listeDa()
    ? `Anmeldung mit Bildzeichen: ${stand.bildzeichen.kinder} ${stand.bildzeichen.kinder === 1 ? 'Kind' : 'Kinder'} auf diesem Computer`
    : 'Anmeldung mit Bildzeichen: keine PC-Liste geladen';

  // Fußzeile: nur in der Ansicht "bereit"
  $('fuss').hidden = jetzt !== 'bereit';
  $('schluessel-kennung').textContent = stand.schluessel.kennung ? `Kennung ${stand.schluessel.kennung}` : '–';
  $('schluessel-ablage').textContent = stand.schluessel.vorhanden
    ? (stand.schluessel.dauerhaft ? '(auf diesem Computer gespeichert)' : '(nur bis zum Beenden des Programms)')
    : '';
  const hinweis = $('schluessel-hinweis');
  hinweis.textContent = stand.schluessel.hinweis || '';
  hinweis.hidden = !stand.schluessel.hinweis;
  $('version').textContent = `ByCS Karten-Login ${stand.version} – ein Schulprojekt, kein offizielles Angebot von ByCS.`;

  const wahl = $('ziel-wahl');
  if (wahl.options.length !== stand.ziele.length) {
    wahl.replaceChildren(...stand.ziele.map((z) => new Option(z.name, z.id)));
  }
  wahl.value = stand.ziel;

  // Schlüssel-Ansicht: einrichten (noch kein Schlüssel), bestätigen (erst den bisherigen zeigen) oder ändern
  const hatSchluessel = stand.schluessel.vorhanden;
  const modus = schluesselModus();
  document.body.dataset.schluesselModus = modus;
  $('schluessel-titel').textContent = hatSchluessel ? 'Schul-Schlüssel ändern' : 'Schul-Schlüssel einrichten';
  $('schluessel-erklaerung').textContent = modus === 'bestaetigen'
    ? `Auf diesem Computer ist der Schul-Schlüssel mit der Kennung ${stand.schluessel.kennung} eingerichtet. Zum Ändern oder Entfernen laden Sie bitte zuerst GENAU DIESEN Schlüssel (Ihre Schlüssel-Datei) oder fügen ihn ein. So kann ihn niemand ohne die Schlüssel-Datei ändern.`
    : modus === 'aendern'
      ? `Bestätigt. Laden Sie jetzt den NEUEN Schul-Schlüssel oder fügen Sie ihn ein – zum Beispiel, wenn Ihre Schule einen neuen Schul-Schlüssel erzeugt hat. Bisher eingerichtet: Kennung ${stand.schluessel.kennung}.`
      : TEXT_EINRICHTEN;
  $('knopf-schluessel-ok').textContent = modus === 'bestaetigen' ? 'Bisherigen Schlüssel bestätigen' : 'Schlüssel übernehmen';
  $('knopf-schluessel-abbrechen').hidden = !hatSchluessel;
  $('knopf-schluessel-entfernen').hidden = modus !== 'aendern';
  if (jetzt === 'schluessel' && !hatSchluessel && stand.schluessel.hinweis && !$('meldung-schluessel').textContent) {
    setzeMeldung($('meldung-schluessel'), stand.schluessel.hinweis, 'hinweis');
  }

  // ByCS-Fenster offen
  if (jetzt === 'angemeldet') {
    setzeMeldung($('meldung-anmeldung'), stand.anmeldung.meldung, stand.anmeldung.art);
    const weiter = NAECHSTE_KARTE_NACH.has(stand.anmeldung.phase);
    const mitBild = herkunft === 'bildzeichen';
    $('knopf-abmelden').textContent = weiter ? (mitBild ? KNOPF_NAECHSTES_KIND : KNOPF_NAECHSTE) : KNOPF_SCHLIESSEN;
    $('abmelden-unterzeile').textContent = weiter
      ? (mitBild ? UNTERZEILE_NAECHSTES_KIND : UNTERZEILE_NAECHSTE)
      : (mitBild ? UNTERZEILE_SCHLIESSEN_BZ : UNTERZEILE_SCHLIESSEN);
  }
  if (jetzt === 'bildzeichen') zeichneBildzeichen();
  if (jetzt === 'lehrkraft') zeichneLehrkraft();
}

/** 'einrichten' | 'bestaetigen' | 'aendern' */
function schluesselModus() {
  if (!stand || !stand.schluessel.vorhanden) return 'einrichten';
  return aenderungBestaetigt ? 'aendern' : 'bestaetigen';
}

/** Ändern beendet (übernommen, entfernt oder abgebrochen): Die Bestätigung verfällt. */
function beendeAenderung() {
  schluesselWirdGeaendert = false;
  aenderungBestaetigt = false;
  void bycs.schluesselAenderungBeenden().catch(() => {});
}

// ---------- Schul-Schlüssel ----------

async function uebernimmSchluessel(inhalt, woher) {
  const meldung = $('meldung-schluessel');
  setzeMeldung(meldung, 'Einen Moment …');
  const bestaetigen = schluesselModus() === 'bestaetigen';
  let ergebnis;
  try {
    ergebnis = bestaetigen ? await bycs.schluesselBestaetigen(inhalt, woher) : await bycs.schluesselSetzen(inhalt, woher);
  } catch {
    ergebnis = { ok: false, meldung: 'Der Schlüssel konnte nicht übernommen werden. Bitte noch einmal versuchen.' };
  }
  $('eingabe-schluessel').value = '';
  if (!ergebnis.ok) {
    if (ergebnis.freigabeNoetig) aenderungBestaetigt = false; // Bestätigung abgelaufen: noch einmal von vorn
    setzeMeldung(meldung, ergebnis.meldung, 'fehler');
    zeichne();
    return;
  }
  if (bestaetigen) {
    aenderungBestaetigt = true;
    setzeMeldung(meldung, 'Der bisherige Schul-Schlüssel ist bestätigt.', 'ok');
    zeichne();
    return;
  }
  setzeMeldung(meldung, '');
  schluesselWirdGeaendert = false;
  aenderungBestaetigt = false;
  setzeMeldung($('meldung-bereit'), ergebnis.meldung, ergebnis.dauerhaft ? 'ok' : 'hinweis');
  zeichne();
}

async function liesSchluesselDatei(datei) {
  if (!datei) return;
  if (datei.size > MAX_DATEI_BYTES) {
    setzeMeldung($('meldung-schluessel'), 'Diese Datei ist zu groß – das ist keine Schlüssel-Datei.', 'fehler');
    return;
  }
  let inhalt = '';
  try {
    inhalt = await datei.text();
  } catch {
    setzeMeldung($('meldung-schluessel'), 'Die Datei konnte nicht gelesen werden.', 'fehler');
    return;
  }
  await uebernimmSchluessel(inhalt, 'datei');
}

function richteSchluesselAnsichtEin() {
  const dateiWahl = $('eingabe-schluessel-datei');
  $('knopf-schluessel-datei').addEventListener('click', () => dateiWahl.click());
  dateiWahl.addEventListener('change', async () => {
    const datei = dateiWahl.files && dateiWahl.files[0];
    dateiWahl.value = '';
    await liesSchluesselDatei(datei);
  });

  const eingabe = $('eingabe-schluessel');
  const absenden = () => uebernimmSchluessel(eingabe.value, 'text');
  $('knopf-schluessel-ok').addEventListener('click', absenden);
  eingabe.addEventListener('keydown', (ereignis) => { if (ereignis.key === 'Enter') absenden(); });

  const zeigen = $('knopf-schluessel-zeigen');
  zeigen.addEventListener('click', () => {
    const sichtbar = eingabe.type === 'password';
    eingabe.type = sichtbar ? 'text' : 'password';
    zeigen.textContent = sichtbar ? 'Verbergen' : 'Anzeigen';
    zeigen.setAttribute('aria-pressed', String(sichtbar));
  });

  $('knopf-schluessel-aendern').addEventListener('click', () => {
    schluesselWirdGeaendert = true;
    aenderungBestaetigt = false;
    setzeMeldung($('meldung-schluessel'), '');
    zeichne();
  });
  $('knopf-schluessel-abbrechen').addEventListener('click', () => {
    beendeAenderung();
    eingabe.value = '';
    setzeMeldung($('meldung-schluessel'), '');
    zeichne();
  });

  // Entfernen braucht zwei Klicks kurz nacheinander – so passiert es nicht aus Versehen.
  const entfernen = $('knopf-schluessel-entfernen');
  const entfernenText = entfernen.textContent;
  entfernen.addEventListener('click', async () => {
    if (!entfernenBestaetigen) {
      entfernen.textContent = 'Wirklich entfernen? Zum Bestätigen noch einmal klicken';
      entfernenBestaetigen = setTimeout(() => { entfernenBestaetigen = null; entfernen.textContent = entfernenText; }, 6000);
      return;
    }
    clearTimeout(entfernenBestaetigen);
    entfernenBestaetigen = null;
    entfernen.textContent = entfernenText;
    let ergebnis;
    try { ergebnis = await bycs.schluesselLoeschen(); } catch { ergebnis = { ok: false }; }
    if (ergebnis && ergebnis.freigabeNoetig) {
      aenderungBestaetigt = false;
      setzeMeldung($('meldung-schluessel'), ergebnis.meldung, 'fehler');
      zeichne();
      return;
    }
    schluesselWirdGeaendert = false;
    aenderungBestaetigt = false;
    setzeMeldung($('meldung-schluessel'), 'Der Schul-Schlüssel wurde von diesem Computer entfernt.', 'hinweis');
    zeichne();
  });

  // Schlüssel-Datei (oder im Lehrkraft-Bereich die PC-Liste) ins Fenster ziehen
  document.addEventListener('dragover', (ereignis) => ereignis.preventDefault());
  document.addEventListener('drop', async (ereignis) => {
    ereignis.preventDefault();
    const datei = ereignis.dataTransfer && ereignis.dataTransfer.files && ereignis.dataTransfer.files[0];
    if (ansicht() === 'schluessel') await liesSchluesselDatei(datei);
    else if (ansicht() === 'lehrkraft' && lk && (lk.modus === 'einrichten' || lk.modus === 'laden')) await liesListenDatei(datei);
    else if (ansicht() === 'lehrkraft' && lk && lk.modus === 'vergessen') await liesSchluesselFuerPin(datei);
  });
}

// ---------- Kamera und Scannen ----------

function gemerkteKamera() {
  try { return localStorage.getItem(MERK_KAMERA) || ''; } catch { return ''; }
}
function merkeKamera(id) {
  try {
    if (id) localStorage.setItem(MERK_KAMERA, id);
    else localStorage.removeItem(MERK_KAMERA);
  } catch { /* dann wird die Auswahl eben nicht gemerkt */ }
}

function kameraFehlerText(fehler) {
  switch (fehler && fehler.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return stand && stand.plattform === 'darwin'
        ? 'Das Programm darf die Kamera nicht benutzen. Bitte am Mac unter „Systemeinstellungen → Datenschutz & Sicherheit → Kamera“ den Zugriff für dieses Programm einschalten und das Programm neu starten.'
        : 'Das Programm darf die Kamera nicht benutzen. Bitte in den Windows-Einstellungen unter „Datenschutz und Sicherheit → Kamera“ den Zugriff für Apps erlauben und das Programm neu starten.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Es wurde keine Kamera gefunden. Bitte eine Kamera anschließen und es noch einmal versuchen.';
    case 'NotReadableError':
    case 'AbortError':
      return 'Die Kamera lässt sich nicht einschalten. Vielleicht wird sie gerade von einem anderen Programm benutzt.';
    case 'KeinLeser':
      return 'Der QR-Leser konnte nicht geladen werden. Bitte das Programm neu installieren.';
    default:
      return 'Die Kamera konnte nicht eingeschaltet werden. Bitte noch einmal versuchen.';
  }
}

async function oeffneKamera(geraet) {
  const wunsch = (id) => ({
    audio: false,
    video: { ...(id ? { deviceId: { exact: id } } : {}), width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  if (geraet) {
    try {
      return await navigator.mediaDevices.getUserMedia(wunsch(geraet));
    } catch (fehler) {
      if (fehler.name !== 'OverconstrainedError' && fehler.name !== 'NotFoundError') throw fehler;
      merkeKamera(''); // die gemerkte Kamera gibt es nicht mehr
    }
  }
  return navigator.mediaDevices.getUserMedia(wunsch(''));
}

function schliesseStrom(strom) {
  if (!strom) return;
  for (const spur of strom.getTracks()) spur.stop();
}

async function zeigeKameraAuswahl(lauf) {
  const zeile = $('kamera-zeile');
  const wahl = $('kamera-wahl');
  let kameras = [];
  try {
    kameras = (await navigator.mediaDevices.enumerateDevices()).filter((g) => g.kind === 'videoinput');
  } catch {
    kameras = [];
  }
  if (!lauf.aktiv) return;
  wahl.replaceChildren(...kameras.map((g, i) => new Option(g.label || `Kamera ${i + 1}`, g.deviceId)));
  const aktiv = lauf.strom && lauf.strom.getVideoTracks()[0] && lauf.strom.getVideoTracks()[0].getSettings().deviceId;
  if (aktiv) wahl.value = aktiv;
  zeile.hidden = kameras.length < 2;
}

async function wechsleKamera(id) {
  const lauf = scan;
  if (!lauf || !lauf.aktiv || !id) return;
  merkeKamera(id);
  schliesseStrom(lauf.strom);
  lauf.strom = null;
  try {
    const strom = await oeffneKamera(id);
    if (!lauf.aktiv) { schliesseStrom(strom); return; }
    lauf.strom = strom;
    video.srcObject = strom;
    await video.play().catch(() => {});
  } catch (fehler) {
    beendeScan();
    setzeMeldung($('meldung-bereit'), kameraFehlerText(fehler), 'fehler');
  }
}

function beendeScan() {
  const lauf = scan;
  if (!lauf) return;
  lauf.aktiv = false;
  clearTimeout(lauf.timer);
  clearTimeout(lauf.hinweisTimer);
  schliesseStrom(lauf.strom);
  lauf.strom = null;
  lauf.letzterText = '';
  video.srcObject = null;
  scan = null;
  zeichne();
}

async function behandleFund(lauf, text) {
  const jetzt = Date.now();
  if (text === lauf.letzterText && jetzt - lauf.letzterZeitpunkt < GLEICHER_CODE_MS) return;
  lauf.letzterText = text;
  lauf.letzterZeitpunkt = jetzt;
  // Nach „Abmelden / Nächste Karte“ wird die eben abgemeldete Karte in diesem Scan nicht wieder
  // angenommen – sonst wäre das Kind, das sie noch hochhält oder liegen lässt, sofort wieder angemeldet.
  if (lauf.ignoriere && text === lauf.ignoriere) {
    setzeMeldung($('meldung-scannen'), TEXT_GERADE_ABGEMELDET, 'hinweis');
    clearTimeout(lauf.hinweisTimer);
    lauf.hinweisTimer = setTimeout(() => { if (lauf.aktiv) setzeMeldung($('meldung-scannen'), TEXT_HALTEN); }, HINWEIS_MS);
    return;
  }
  lauf.wartet = true;
  let antwort;
  try {
    antwort = await bycs.karteGelesen(text);
  } catch {
    antwort = { art: 'FEHLER', meldung: 'Die Karte konnte nicht verarbeitet werden. Bitte noch einmal versuchen.' };
  }
  lauf.wartet = false;
  // Merken, bevor geprüft wird, ob der Scan noch läuft: Das Öffnen des ByCS-Fensters beendet ihn oft schon vorher.
  if (antwort && antwort.art === 'KARTE') {
    letzteKarte = text;
    herkunft = 'karte';
  }
  if (!lauf.aktiv) return;
  if (antwort && antwort.art === 'KARTE') {
    beendeScan(); // das Hauptprogramm öffnet jetzt das ByCS-Fenster
    return;
  }
  lauf.beginn = Date.now();
  setzeMeldung($('meldung-scannen'), (antwort && antwort.meldung) || '', antwort && antwort.art === 'FREMD' ? 'hinweis' : 'fehler');
  clearTimeout(lauf.hinweisTimer);
  lauf.hinweisTimer = setTimeout(() => { if (lauf.aktiv) setzeMeldung($('meldung-scannen'), TEXT_HALTEN); }, HINWEIS_MS);
}

function takt(lauf) {
  if (!lauf.aktiv) return;
  let dauer = 0;
  if (!lauf.wartet && video.readyState >= 2 && video.videoWidth > 0) {
    const { breite, hoehe } = leseGroesse(video.videoWidth, video.videoHeight);
    if (flaeche.width !== breite) flaeche.width = breite;
    if (flaeche.height !== hoehe) flaeche.height = hoehe;
    const beginn = performance.now();
    stift.drawImage(video, 0, 0, breite, hoehe);
    const bild = stift.getImageData(0, 0, breite, hoehe);
    const text = lies(bild.data, breite, hoehe);
    dauer = performance.now() - beginn;
    if (text) void behandleFund(lauf, text);
  }
  if (Date.now() - lauf.beginn > SCAN_ZEITLIMIT_MS) {
    beendeScan();
    setzeMeldung($('meldung-bereit'), 'Die Kamera wurde ausgeschaltet, weil längere Zeit keine Karte gezeigt wurde. Zum Scannen wieder auf „Karte scannen“ klicken.');
    return;
  }
  lauf.timer = setTimeout(() => takt(lauf), Math.max(SCAN_PAUSE_MS, dauer));
}

/** @param {{ ignoriere?: string }} [opt] ignoriere: Kartentext, der in diesem Scan nicht angenommen wird */
async function starteScan({ ignoriere = '' } = {}) {
  if (scan || !stand || !stand.schluessel.vorhanden || stand.anmeldung.offen) return;
  const lauf = { aktiv: true, strom: null, timer: null, hinweisTimer: null, beginn: Date.now(), wartet: false, letzterText: '', letzterZeitpunkt: 0, ignoriere };
  scan = lauf;
  setzeMeldung($('meldung-bereit'), '');
  setzeMeldung($('meldung-scannen'), 'Die Kamera wird eingeschaltet …');
  zeichne();
  try {
    if (!lies) throw Object.assign(new Error('kein Leser'), { name: 'KeinLeser' });
    if ((await bycs.kameraErlaubnis()) !== 'granted') throw Object.assign(new Error('gesperrt'), { name: 'NotAllowedError' });
    if (!lauf.aktiv) return;
    const strom = await oeffneKamera(gemerkteKamera());
    if (!lauf.aktiv) { schliesseStrom(strom); return; }
    lauf.strom = strom;
    video.srcObject = strom;
    await video.play().catch(() => {});
    await zeigeKameraAuswahl(lauf);
    if (!lauf.aktiv) return;
    lauf.beginn = Date.now();
    setzeMeldung($('meldung-scannen'), TEXT_HALTEN);
    takt(lauf);
  } catch (fehler) {
    if (scan === lauf) beendeScan();
    setzeMeldung($('meldung-bereit'), kameraFehlerText(fehler), 'fehler');
  }
}

// ---------- Kamera vorhanden? ----------

/**
 * Gibt es an diesem Computer eine nutzbare Kamera? Schaltet die Kamera dafür NICHT ein und fragt
 * nicht nach – es wird nur die Liste der Geräte angesehen.
 * @returns {Promise<'da'|'keine'|'gesperrt'|'unbekannt'>}
 */
async function pruefeKamera() {
  try {
    if ((await bycs.kameraStand()) === 'gesperrt') return 'gesperrt';
    const geraete = await navigator.mediaDevices.enumerateDevices();
    return geraete.some((g) => g.kind === 'videoinput') ? 'da' : 'keine';
  } catch {
    return 'unbekannt';
  }
}

// ---------- Anmeldung mit Bildzeichen (für die Kinder) ----------

/** "noch 4 Minuten" – wie im Hauptprogramm (uhr.js) */
function restText(ms) {
  const sekunden = Math.max(1, Math.ceil(ms / 1000));
  if (sekunden === 1) return 'noch 1 Sekunde';
  if (sekunden < 60) return `noch ${sekunden} Sekunden`;
  const minuten = Math.ceil(sekunden / 60);
  return minuten === 1 ? 'noch 1 Minute' : `noch ${minuten} Minuten`;
}

const klassenText = (name) => (!name ? 'Ohne Klasse' : name);
const mitKlasse = (name) => (/^klasse\b/i.test(name) ? name : `Klasse ${name}`);

async function ladeAuswahl() {
  try {
    bzAuswahl = await bycs.bildzeichenAuswahl();
  } catch {
    bzAuswahl = null;
  }
  if (!bzAuswahl || !Array.isArray(bzAuswahl.klassen) || !Array.isArray(bzAuswahl.bilder)) bzAuswahl = { version: -1, klassen: [], bilder: [] };
}

/** Erster Schritt: Klasse wählen – nur wenn die Liste mehr als eine Klasse hat. */
function zurStartauswahl() {
  if (!bz) return;
  const nurEine = bzAuswahl && bzAuswahl.klassen.length === 1;
  bz.schritt = nurEine ? 'name' : 'klasse';
  bz.klasse = nurEine ? bzAuswahl.klassen[0].name : null;
  bz.kind = null;
}

function zurNamensliste() {
  if (!bz) return;
  bz.kind = null;
  bz.schritt = bz.klasse === null ? 'klasse' : 'name';
}

function stoppeSperreAnzeige() {
  if (bz && bz.sperreTimer) {
    clearInterval(bz.sperreTimer);
    bz.sperreTimer = null;
  }
}

/** Nach einer Weile ohne Tippen beginnt alles von vorn – damit das nächste Kind nicht beim Bild des vorigen landet. */
function merkeTippen() {
  if (!bz) return;
  clearTimeout(bz.ruheTimer);
  bz.ruheTimer = setTimeout(() => {
    if (!bz || bz.wartet || ansicht() !== 'bildzeichen') return;
    stoppeSperreAnzeige();
    zurStartauswahl();
    setzeMeldung($('meldung-bildzeichen'), '');
    zeichne();
  }, BZ_RUHE_MS);
}

async function oeffneBildzeichen() {
  if (!listeDa() || stand.anmeldung.offen) return;
  if (scan) beendeScan();
  await ladeAuswahl();
  bz = { schritt: 'klasse', klasse: null, kind: null, wartet: false, ruheTimer: null, sperreTimer: null };
  zurStartauswahl();
  setzeMeldung($('meldung-bildzeichen'), '');
  setzeMeldung($('meldung-bereit'), '');
  void bycs.fensterGross().catch(() => {});
  zeichne();
}

function beendeBildzeichen() {
  if (!bz) return;
  stoppeSperreAnzeige();
  clearTimeout(bz.ruheTimer);
  bz = null;
  setzeMeldung($('meldung-bildzeichen'), '');
  zeichne();
}

/** Knöpfe nur neu bauen, wenn sich wirklich etwas geändert hat. */
function baueKnoepfe(behaelter, schluessel, eintraege) {
  if (behaelter.dataset.stand === schluessel) return;
  behaelter.dataset.stand = schluessel;
  behaelter.replaceChildren(...eintraege.map(({ text, wert }) => {
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'knopf';
    knopf.textContent = text;
    knopf.dataset.wert = wert;
    return knopf;
  }));
}

/** Das Raster mit allen 50 Bildern in der festen Reihenfolge (5 Reihen à 10). */
function baueRaster() {
  const raster = $('bz-raster');
  const schluessel = String(bzAuswahl.version);
  if (raster.dataset.stand === schluessel) return;
  raster.dataset.stand = schluessel;
  raster.replaceChildren(...bzAuswahl.bilder
    .filter((b) => Number.isInteger(b.nr) && /^[0-9a-f]+\.svg$/.test(b.datei))
    .map((b) => {
      const knopf = document.createElement('button');
      knopf.type = 'button';
      knopf.className = 'bz-bild';
      knopf.dataset.nr = String(b.nr);
      knopf.setAttribute('aria-label', b.name);
      const bild = document.createElement('img');
      bild.src = `bildzeichen/${b.datei}`;
      bild.alt = '';
      bild.draggable = false;
      const name = document.createElement('span');
      name.textContent = b.name;
      knopf.append(bild, name);
      return knopf;
    }));
}

function zeichneBildzeichen() {
  if (!bz || !bzAuswahl) return;
  document.body.dataset.bzSchritt = bz.schritt;
  $('bz-klassen').hidden = bz.schritt !== 'klasse';
  $('bz-namen').hidden = bz.schritt !== 'name';
  $('bz-raster').hidden = bz.schritt !== 'bild';
  const titel = $('bz-titel');
  if (bz.schritt === 'klasse') {
    titel.textContent = 'Tippe auf deine Klasse.';
    baueKnoepfe($('bz-klassen'), `${bzAuswahl.version}`, bzAuswahl.klassen.map((k) => ({ text: klassenText(k.name), wert: k.name })));
  } else if (bz.schritt === 'name') {
    const klasse = bzAuswahl.klassen.find((k) => k.name === bz.klasse);
    titel.textContent = bzAuswahl.klassen.length > 1 ? `${mitKlasse(klassenText(bz.klasse))}: Tippe auf deinen Namen.` : 'Tippe auf deinen Namen.';
    baueKnoepfe($('bz-namen'), `${bzAuswahl.version}|${bz.klasse}`, (klasse ? klasse.kinder : []).map((c) => ({ text: c.name, wert: c.id })));
  } else {
    titel.textContent = `${bz.kind.name}, tippe auf dein Bild.`;
    baueRaster();
  }
}

function waehleKlasse(name) {
  if (!bz || bz.schritt !== 'klasse' || !bzAuswahl.klassen.some((k) => k.name === name)) return;
  merkeTippen();
  stoppeSperreAnzeige();
  bz.klasse = name;
  bz.schritt = 'name';
  setzeMeldung($('meldung-bildzeichen'), '');
  zeichne();
}

/** Wartezeit oder Sperre anzeigen – die Restzeit zählt sichtbar herunter. */
function zeigeSperre(name, antwort) {
  stoppeSperreAnzeige();
  const meldung = $('meldung-bildzeichen');
  const text = `${name}: ${antwort.meldung || ''}`;
  const warten = antwort.art === 'WARTEN' || (antwort.art === 'FALSCH' && antwort.danach === 'WARTEN');
  setzeMeldung(meldung, text, warten ? 'hinweis' : 'fehler');
  if (!warten || !(antwort.restMs > 0) || !bz) return;
  const bis = Date.now() + antwort.restMs;
  bz.sperreTimer = setInterval(() => {
    const rest = bis - Date.now();
    if (rest <= 0) {
      stoppeSperreAnzeige();
      setzeMeldung(meldung, `${name}: Du kannst es jetzt noch einmal versuchen.`);
      return;
    }
    setzeMeldung(meldung, text.replace(/noch \d+ (?:Minuten|Minute|Sekunden|Sekunde)/, restText(rest)), 'hinweis');
  }, 1000);
}

async function waehleKind(id) {
  if (!bz || bz.wartet || bz.schritt !== 'name') return;
  const klasse = bzAuswahl.klassen.find((k) => k.name === bz.klasse);
  const kind = klasse && klasse.kinder.find((c) => c.id === id);
  if (!kind) return;
  merkeTippen();
  bz.wartet = true;
  let antwort;
  try {
    antwort = await bycs.bildzeichenKind(kind.id);
  } catch {
    antwort = { art: 'FEHLER', meldung: 'Das hat nicht geklappt. Bitte noch einmal tippen.' };
  }
  if (!bz) return;
  bz.wartet = false;
  const meldung = $('meldung-bildzeichen');
  if (antwort && antwort.art === 'FREI') {
    stoppeSperreAnzeige();
    bz.kind = kind;
    bz.schritt = 'bild';
    setzeMeldung(meldung, '');
  } else if (antwort && antwort.art === 'UNBEKANNT') {
    await ladeAuswahl();
    zurStartauswahl();
    setzeMeldung(meldung, antwort.meldung, 'hinweis');
  } else if (antwort && (antwort.art === 'WARTEN' || antwort.art === 'GESPERRT')) {
    zeigeSperre(kind.name, antwort);
  } else {
    setzeMeldung(meldung, (antwort && antwort.meldung) || 'Das hat nicht geklappt. Bitte noch einmal tippen.', 'fehler');
  }
  zeichne();
}

async function waehleBild(nr) {
  if (!bz || bz.schritt !== 'bild' || !bz.kind || bz.wartet) return;
  merkeTippen();
  bz.wartet = true;
  const raster = $('bz-raster');
  raster.setAttribute('aria-busy', 'true');
  let antwort;
  try {
    antwort = await bycs.bildzeichenWaehlen(bz.kind.id, nr);
  } catch {
    antwort = { art: 'FEHLER', meldung: 'Das hat nicht geklappt. Bitte noch einmal tippen.' };
  }
  raster.removeAttribute('aria-busy');
  if (!bz) return;
  bz.wartet = false;
  const name = bz.kind ? bz.kind.name : '';
  const meldung = $('meldung-bildzeichen');
  switch (antwort && antwort.art) {
    case 'KARTE':
      // Richtig: Das Hauptprogramm öffnet jetzt das ByCS-Fenster. Danach geht es hier von vorn los.
      herkunft = 'bildzeichen';
      stoppeSperreAnzeige();
      zurStartauswahl();
      setzeMeldung(meldung, '');
      break;
    case 'FALSCH':
      if (antwort.danach === 'FREI') {
        setzeMeldung(meldung, antwort.meldung, 'fehler');
      } else {
        zurNamensliste();
        zeigeSperre(name, antwort);
      }
      break;
    case 'WARTEN':
    case 'GESPERRT':
    case 'ABGELEHNT':
      zurNamensliste();
      zeigeSperre(name, antwort);
      break;
    case 'UNBEKANNT':
      await ladeAuswahl();
      zurStartauswahl();
      setzeMeldung(meldung, antwort.meldung, 'hinweis');
      break;
    default:
      setzeMeldung(meldung, (antwort && antwort.meldung) || 'Das hat nicht geklappt. Bitte noch einmal tippen.', 'fehler');
  }
  zeichne();
}

function richteBildzeichenEin() {
  $('knopf-bildzeichen').addEventListener('click', () => { void oeffneBildzeichen(); });
  $('bz-klassen').addEventListener('click', (ereignis) => {
    const knopf = ereignis.target.closest('button');
    if (knopf) waehleKlasse(knopf.dataset.wert);
  });
  $('bz-namen').addEventListener('click', (ereignis) => {
    const knopf = ereignis.target.closest('button');
    if (knopf) void waehleKind(knopf.dataset.wert);
  });
  $('bz-raster').addEventListener('click', (ereignis) => {
    const knopf = ereignis.target.closest('button');
    if (knopf) void waehleBild(Number(knopf.dataset.nr));
  });
  $('knopf-bz-zurueck').addEventListener('click', () => {
    if (!bz || bz.wartet) return;
    merkeTippen();
    stoppeSperreAnzeige();
    setzeMeldung($('meldung-bildzeichen'), '');
    if (bz.schritt === 'bild') {
      bz.kind = null;
      bz.schritt = 'name';
    } else if (bz.schritt === 'name' && bzAuswahl.klassen.length > 1) {
      bz.klasse = null;
      bz.schritt = 'klasse';
    } else {
      beendeBildzeichen();
      return;
    }
    zeichne();
  });
}

// ---------- Lehrkraft-Bereich ----------

const LK_FELDER = ['eingabe-lk-pin', 'eingabe-lk-neu', 'eingabe-lk-neu2', 'eingabe-lk-schluessel', 'eingabe-lk-liste', 'eingabe-lk-alt', 'eingabe-lk-aendern', 'eingabe-lk-aendern2'];
const leereLehrkraftFelder = () => { for (const id of LK_FELDER) $(id).value = ''; };

function grundModus(s) {
  if (!s) return 'pin';
  if (s.freigegeben) return 'bereich';
  if (s.einrichten) return 'einrichten';
  if (s.pin === 'OK') return 'pin';
  return 'vergessen';
}

/** Neuen Stand holen. `modus`: so weitermachen; sonst nur zurück auf Anfang, wenn die Freigabe weg ist. */
async function aktualisiereLehrkraft(modus) {
  let s;
  try { s = await bycs.lehrkraftStand(); } catch { s = null; }
  if (!lk) return;
  lk.stand = s;
  if (modus) lk.modus = modus === 'grund' ? grundModus(s) : modus;
  if (s && !s.freigegeben && (lk.modus === 'bereich' || lk.modus === 'laden')) lk.modus = grundModus(s);
  if (s && s.freigegeben && (lk.modus === 'pin' || lk.modus === 'einrichten')) lk.modus = 'bereich';
  zeichne();
}

async function oeffneLehrkraft() {
  if (!stand || !stand.schluessel.vorhanden || stand.anmeldung.offen || schluesselWirdGeaendert) return;
  if (scan) beendeScan();
  lk = { modus: 'pin', ladeModus: 'ersetzen', stand: null };
  leereLehrkraftFelder();
  setzeMeldung($('meldung-lehrkraft'), '');
  await aktualisiereLehrkraft('grund');
  if (lk && lk.modus === 'pin') $('eingabe-lk-pin').focus();
}

function schliesseLehrkraft() {
  void bycs.lehrkraftAbmelden().catch(() => {});
  lk = null;
  leereLehrkraftFelder();
  setzeMeldung($('meldung-lehrkraft'), '');
  if (bz && !listeDa()) beendeBildzeichen();
  if (bz) {
    // Nach dem Lehrkraft-Bereich beginnt die Auswahl von vorn.
    stoppeSperreAnzeige();
    zurStartauswahl();
    setzeMeldung($('meldung-bildzeichen'), '');
  }
  zeichne();
  // Computer ohne Kamera: gleich weiter mit den Bildzeichen
  if (!bz && listeDa() && kamera === 'keine') void oeffneBildzeichen();
}

function zeichneLehrkraft() {
  const m = lk.modus;
  const s = lk.stand || {};
  document.body.dataset.lkModus = m;
  $('lk-teil-pin').hidden = m !== 'pin';
  $('lk-teil-neue-pin').hidden = !(m === 'einrichten' || m === 'vergessen');
  $('lk-teil-schluessel').hidden = m !== 'vergessen';
  $('lk-teil-laden').hidden = !(m === 'einrichten' || m === 'laden');
  $('lk-teil-bereich').hidden = m !== 'bereich';
  $('knopf-lk-laden-abbrechen').hidden = m !== 'laden';
  $('lk-neue-pin-titel').textContent = m === 'vergessen' ? 'Neue Lehrkraft-PIN' : 'Schritt 1: Lehrkraft-PIN festlegen';
  $('lk-laden-titel').textContent = m === 'einrichten' ? 'Schritt 2: PC-Liste laden'
    : (lk.ladeModus === 'hinzufuegen' ? 'Weitere PC-Liste hinzufügen (zum Beispiel für eine weitere Klasse)' : 'PC-Liste laden – sie ersetzt die bisherigen');
  const kennung = stand && stand.schluessel.kennung ? ` (Kennung ${stand.schluessel.kennung})` : '';
  const erklaerung = {
    pin: 'Hier laden Sie die PC-Liste für die Anmeldung mit Bildzeichen, entsperren Kinder und ändern die PIN. Bitte die Lehrkraft-PIN eingeben.',
    einrichten: 'Erste Einrichtung der Anmeldung mit Bildzeichen (für Computer ohne Kamera): Legen Sie eine Lehrkraft-PIN fest und laden Sie dann die PC-Liste aus dem Kartengenerator.',
    vergessen: s.pin === 'OK'
      ? `PIN vergessen? Mit dem Schul-Schlüssel dieses Computers${kennung} legen Sie eine neue PIN fest.`
      : `Auf diesem Computer gibt es keine gültige Lehrkraft-PIN (die Datei fehlt oder wurde verändert). Mit dem Schul-Schlüssel dieses Computers${kennung} legen Sie eine neue PIN fest.`,
    bereich: '',
    laden: '',
  }[m] || '';
  $('lk-erklaerung').textContent = erklaerung;
  $('lk-erklaerung').hidden = !erklaerung;
  if (m === 'bereich') zeichneLehrkraftBereich(s);
}

/** Ein Knopf, der erst beim zweiten Klick (innerhalb von 6 Sekunden) wirkt. */
function zweiKlickKnopf(text, frage, aktion) {
  const knopf = document.createElement('button');
  knopf.type = 'button';
  knopf.className = 'knopf klein warnung';
  knopf.textContent = text;
  let timer = null;
  knopf.addEventListener('click', () => {
    if (!timer) {
      knopf.textContent = frage;
      timer = setTimeout(() => { timer = null; knopf.textContent = text; }, 6000);
      return;
    }
    clearTimeout(timer);
    timer = null;
    void aktion();
  });
  return knopf;
}

function zeichneLehrkraftBereich(s) {
  const listen = Array.isArray(s.listen) ? s.listen : [];
  $('lk-listen-stand').textContent = s.listenFehler
    || (listen.length === 0 ? 'Noch keine PC-Liste geladen.' : `Zur Auswahl stehen ${s.kinder} ${s.kinder === 1 ? 'Kind' : 'Kinder'}.`);
  $('lk-listen').replaceChildren(...listen.map((l) => {
    const zeile = document.createElement('li');
    const text = document.createElement('span');
    const klassen = l.klassen.map((k) => k || 'ohne Klasse').join(', ');
    text.textContent = `Liste${l.erstellt ? ` vom ${l.erstellt}` : ''}: ${l.anzahl} ${l.anzahl === 1 ? 'Kind' : 'Kinder'} (${l.klassen.length === 1 ? 'Klasse' : 'Klassen'} ${klassen})`;
    zeile.append(text, zweiKlickKnopf('Entfernen', 'Wirklich entfernen?', () => lehrkraftAktion(() => bycs.listeEntfernen(l.nr))));
    return zeile;
  }));
  const gesperrt = Array.isArray(s.gesperrt) ? s.gesperrt : [];
  $('lk-gesperrt-stand').textContent = s.allesGesperrt
    ? 'Die Datei mit den Fehlversuchen fehlte oder wurde verändert. Deshalb sind zurzeit ALLE Kinder gesperrt. „Alle entsperren“ hebt das auf.'
    : (gesperrt.length === 0 ? 'Zurzeit ist kein Kind gesperrt.' : '');
  $('lk-gesperrt').replaceChildren(...gesperrt.map((g) => {
    const zeile = document.createElement('li');
    const text = document.createElement('span');
    text.textContent = `${g.name}${g.klasse ? ` (${g.klasse})` : ''} – ${g.art === 'GESPERRT' ? 'gesperrt, bis Sie entsperren' : `muss ${restText(g.restMs)} warten`}`;
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'knopf klein';
    knopf.textContent = 'Entsperren';
    knopf.addEventListener('click', () => { void lehrkraftAktion(() => bycs.entsperren(g.id)); });
    zeile.append(text, knopf);
    return zeile;
  }));
  $('knopf-lk-alle-entsperren').hidden = !(s.allesGesperrt || gesperrt.length > 0);
}

/** Eine Lehrkraft-Aktion ausführen, Ergebnis melden, Stand neu holen. */
async function lehrkraftAktion(aufruf, { danach } = {}) {
  const meldung = $('meldung-lehrkraft');
  setzeMeldung(meldung, 'Einen Moment …');
  let erg;
  try { erg = await aufruf(); } catch { erg = { ok: false, meldung: 'Das hat nicht geklappt. Bitte noch einmal versuchen.' }; }
  if (!lk) return erg;
  if (!erg || !erg.ok) {
    setzeMeldung(meldung, (erg && erg.meldung) || 'Das hat nicht geklappt.', 'fehler');
    await aktualisiereLehrkraft(erg && erg.pinFehlt ? 'vergessen' : (erg && erg.freigabeNoetig ? 'grund' : undefined));
    return erg;
  }
  setzeMeldung(meldung, erg.meldung || '', 'ok');
  await aktualisiereLehrkraft(danach);
  return erg;
}

async function lehrkraftPinEingeben() {
  const eingabe = $('eingabe-lk-pin');
  const pin = eingabe.value;
  eingabe.value = '';
  const erg = await lehrkraftAktion(() => bycs.lehrkraftAnmelden(pin), { danach: 'bereich' });
  if (erg && erg.ok) setzeMeldung($('meldung-lehrkraft'), '');
}

async function ladeListe(inhalt) {
  if (!lk) return;
  const einrichten = lk.modus === 'einrichten';
  const pin = $('eingabe-lk-neu').value;
  const wiederholung = $('eingabe-lk-neu2').value;
  if (einrichten && (!pin || !wiederholung)) {
    setzeMeldung($('meldung-lehrkraft'), 'Bitte zuerst die Lehrkraft-PIN festlegen (Schritt 1: zweimal dieselbe PIN eingeben).', 'fehler');
    return;
  }
  $('eingabe-lk-liste').value = '';
  const erg = await lehrkraftAktion(() => bycs.listeLaden(inhalt, lk.ladeModus, einrichten ? pin : '', einrichten ? wiederholung : ''), { danach: 'bereich' });
  if (erg && (erg.ok || erg.pinFehler)) {
    $('eingabe-lk-neu').value = '';
    $('eingabe-lk-neu2').value = '';
  }
}

async function liesTextDatei(datei, max) {
  if (!datei) return null;
  if (datei.size > max) {
    setzeMeldung($('meldung-lehrkraft'), 'Diese Datei ist zu groß.', 'fehler');
    return null;
  }
  try {
    return await datei.text();
  } catch {
    setzeMeldung($('meldung-lehrkraft'), 'Die Datei konnte nicht gelesen werden.', 'fehler');
    return null;
  }
}

async function liesListenDatei(datei) {
  const inhalt = await liesTextDatei(datei, MAX_LISTE_BYTES);
  if (inhalt !== null) await ladeListe(inhalt);
}

async function pinMitSchluessel(inhalt, woher) {
  const neu = $('eingabe-lk-neu').value;
  const wiederholung = $('eingabe-lk-neu2').value;
  if (!neu || !wiederholung) {
    setzeMeldung($('meldung-lehrkraft'), 'Bitte zuerst die neue PIN zweimal eingeben.', 'fehler');
    return;
  }
  $('eingabe-lk-schluessel').value = '';
  const erg = await lehrkraftAktion(() => bycs.pinVergessen(inhalt, woher, neu, wiederholung), { danach: 'bereich' });
  if (erg && erg.ok) {
    $('eingabe-lk-neu').value = '';
    $('eingabe-lk-neu2').value = '';
  }
}

async function liesSchluesselFuerPin(datei) {
  const inhalt = await liesTextDatei(datei, MAX_DATEI_BYTES);
  if (inhalt !== null) await pinMitSchluessel(inhalt, 'datei');
}

function richteLehrkraftEin() {
  $('knopf-lehrkraft').addEventListener('click', () => { void oeffneLehrkraft(); });
  bycs.beiLehrkraftWunsch(() => { if (!lk) void oeffneLehrkraft(); });
  $('knopf-lk-fertig').addEventListener('click', () => schliesseLehrkraft());

  $('knopf-lk-pin').addEventListener('click', () => { void lehrkraftPinEingeben(); });
  $('eingabe-lk-pin').addEventListener('keydown', (ereignis) => { if (ereignis.key === 'Enter') void lehrkraftPinEingeben(); });
  $('knopf-lk-vergessen').addEventListener('click', () => {
    if (!lk) return;
    lk.modus = 'vergessen';
    setzeMeldung($('meldung-lehrkraft'), '');
    zeichne();
  });

  // PIN vergessen: Schul-Schlüssel als Datei oder eingefügt
  const schluesselDatei = $('eingabe-lk-schluessel-datei');
  $('knopf-lk-schluessel-datei').addEventListener('click', () => schluesselDatei.click());
  schluesselDatei.addEventListener('change', async () => {
    const datei = schluesselDatei.files && schluesselDatei.files[0];
    schluesselDatei.value = '';
    await liesSchluesselFuerPin(datei);
  });
  $('knopf-lk-schluessel-ok').addEventListener('click', () => { void pinMitSchluessel($('eingabe-lk-schluessel').value, 'text'); });

  // PC-Liste laden: Datei (.bycsliste oder .txt) oder eingefügter Text
  const listenDatei = $('eingabe-lk-liste-datei');
  $('knopf-lk-liste-datei').addEventListener('click', () => listenDatei.click());
  listenDatei.addEventListener('change', async () => {
    const datei = listenDatei.files && listenDatei.files[0];
    listenDatei.value = '';
    await liesListenDatei(datei);
  });
  $('knopf-lk-liste-ok').addEventListener('click', () => { void ladeListe($('eingabe-lk-liste').value); });
  $('knopf-lk-laden-abbrechen').addEventListener('click', () => {
    if (!lk) return;
    $('eingabe-lk-liste').value = '';
    setzeMeldung($('meldung-lehrkraft'), '');
    lk.modus = 'bereich';
    zeichne();
  });
  for (const [id, modus] of [['knopf-lk-ersetzen', 'ersetzen'], ['knopf-lk-hinzufuegen', 'hinzufuegen']]) {
    $(id).addEventListener('click', () => {
      if (!lk) return;
      lk.ladeModus = modus;
      lk.modus = 'laden';
      setzeMeldung($('meldung-lehrkraft'), '');
      zeichne();
    });
  }

  $('knopf-lk-alle-entsperren').addEventListener('click', () => { void lehrkraftAktion(() => bycs.entsperren('alle')); });
  $('knopf-lk-pin-aendern').addEventListener('click', async () => {
    const werte = ['eingabe-lk-alt', 'eingabe-lk-aendern', 'eingabe-lk-aendern2'].map((id) => $(id).value);
    for (const id of ['eingabe-lk-alt', 'eingabe-lk-aendern', 'eingabe-lk-aendern2']) $(id).value = '';
    await lehrkraftAktion(() => bycs.pinAendern(...werte));
  });
}

// ---------- Stand aus dem Hauptprogramm ----------

function uebernimmStand(neu) {
  const warOffen = !!(stand && stand.anmeldung.offen);
  const alteVersion = stand && stand.bildzeichen ? stand.bildzeichen.version : null;
  stand = neu;
  if (stand.anmeldung.offen && scan) beendeScan();
  if (warOffen && !stand.anmeldung.offen) {
    // Das ByCS-Fenster ist zu (abgemeldet oder von Hand geschlossen). Nach einer Anmeldung mit
    // Bildzeichen geht es mit der Auswahl für das nächste Kind weiter.
    if (herkunft === 'bildzeichen' && bz) setzeMeldung($('meldung-bildzeichen'), stand.anmeldung.meldung, stand.anmeldung.art);
    else setzeMeldung($('meldung-bereit'), stand.anmeldung.meldung, stand.anmeldung.art);
  }
  if (bz && !listeDa()) {
    beendeBildzeichen();
  } else if (bz && stand.bildzeichen.version !== alteVersion) {
    // Die Liste hat sich geändert (z. B. im Lehrkraft-Bereich): Namen neu holen, von vorn beginnen.
    void ladeAuswahl().then(() => {
      if (!bz) return;
      zurStartauswahl();
      zeichne();
    });
  }
  zeichne();
}

async function start() {
  richteSchluesselAnsichtEin();
  richteBildzeichenEin();
  richteLehrkraftEin();

  $('knopf-scannen').addEventListener('click', () => { void starteScan(); }); // von Hand: jede Karte zählt
  $('knopf-scan-abbrechen').addEventListener('click', () => beendeScan());
  $('kamera-wahl').addEventListener('change', (ereignis) => { void wechsleKamera(ereignis.target.value); });
  $('ziel-wahl').addEventListener('change', (ereignis) => { void bycs.zielSetzen(ereignis.target.value); });

  const abmelden = $('knopf-abmelden');
  abmelden.addEventListener('click', async () => {
    // Nur nach einer gelungenen Anmeldung mit Karte geht die Kamera gleich wieder an. Nach einer
    // Ablehnung oder einem Fehler bleibt sie aus – sonst würde eine Karte, die noch vor der Kamera
    // liegt, sofort wieder gelesen. Nach einer Anmeldung mit Bildzeichen geht es mit der Namensauswahl weiter.
    const naechsteKarte = herkunft === 'karte' && !!stand && stand.anmeldung.offen && NAECHSTE_KARTE_NACH.has(stand.anmeldung.phase);
    abmelden.disabled = true;
    try {
      await bycs.abmelden();
    } catch {
      /* der neue Stand kommt vom Hauptprogramm */
    } finally {
      abmelden.disabled = false;
    }
    if (naechsteKarte && stand && !stand.anmeldung.offen) void starteScan({ ignoriere: letzteKarte });
  });

  bycs.beiZustand(uebernimmStand);
  try {
    const erster = await bycs.zustand();
    // Ohne Kamera und mit PC-Liste beginnt das Programm gleich mit den Bildzeichen.
    kamera = await pruefeKamera();
    stand = erster;
    if (kamera === 'keine' && listeDa() && stand.schluessel.vorhanden && !stand.anmeldung.offen) await oeffneBildzeichen();
    uebernimmStand(stand);
  } catch {
    setzeMeldung($('meldung-laden'), 'Das Programm konnte nicht starten. Bitte schließen und noch einmal öffnen.', 'fehler');
  }
}

if (bycs) {
  void start();
} else {
  setzeMeldung($('meldung-laden'), 'Das Programm konnte nicht starten. Bitte schließen und noch einmal öffnen.', 'fehler');
}
