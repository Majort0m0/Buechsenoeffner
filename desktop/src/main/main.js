// ByCS Karten-Login – Hauptprogramm (läuft unsichtbar im Hintergrund und steuert die Fenster).
//
// Aufbau in Kürze:
//   Startfenster  – die eigene Oberfläche mit Kamera und "Karte scannen" (und, wenn eine PC-Liste
//                   geladen ist, "Mit Bildzeichen anmelden"). Sie sieht nur den verschlüsselten Text
//                   der Karte bzw. Klassen und Namen – nie Zugangsdaten, nie Kennungen, nie das
//                   richtige Bildzeichen und nie den gespeicherten Schlüssel.
//   Hauptprogramm – kennt den Schul-Schlüssel, entschlüsselt die Karte, prüft das Bildzeichen
//                   (bildzeichen-anmeldung.js) und öffnet das ByCS-Fenster.
//   ByCS-Fenster  – zeigt die echte ByCS-Seite in einer frischen, nicht gespeicherten Sitzung.
//
// Nichts in dieser Datei schreibt Zugangsdaten, Karteninhalte oder den Schlüssel in ein Protokoll.

import { app, BrowserWindow, Menu, ipcMain, protocol, safeStorage, screen, session, shell, systemPreferences } from 'electron';
import { timingSafeEqual } from 'node:crypto';
import path from 'node:path';

import { startschutzText, unzulaessigeStartoptionen } from './startschutz.js';
import { entschluesseln, fromBase64Url, istKartenText, KartenFehler, kennungsform, PREFIX, schluesselKennung } from './gemeinsam.js';

import { erstelleAnmeldung, sperreBerechtigungen } from './anmeldung.js';
import { erstelleBildzeichenAnmeldung } from './bildzeichen-anmeldung.js';
import { erstelleEinstellungen } from './einstellungen.js';
import { erstelleKartenGedaechtnis } from './kartengedaechtnis.js';
import { erstelleMenue } from './menue.js';
import { bedieneStartSchema, meldeStartSchemaAn } from './oberflaeche.js';
import { START_URL, START_URSPRUNG, STANDARD_ZIEL, ZIELE, startfensterDarf } from './regeln.js';
import { erstelleSchluesselSpeicher } from './schluessel-speicher.js';
import { findeSchluessel, schluesselFehlerText } from './schluessel-text.js';
import { erstelleUhr } from './uhr.js';

const NAME = 'ByCS Karten-Login';
const MAX_KARTENTEXT = 4096;
const MAX_SCHLUESSELTEXT = 70_000;
/** So lange gilt die Bestätigung mit dem bisherigen Schul-Schlüssel für das Ändern oder Entfernen. */
const FREIGABE_MS = 10 * 60 * 1000;

// Allererster Schritt im fertigen Programm: Mit Schaltern, die ein Mitlesen oder Umleiten erlauben
// würden (z. B. ein Debugger-Anschluss), startet es gar nicht erst (siehe startschutz.js).
if (app.isPackaged) {
  const verboten = unzulaessigeStartoptionen({
    argumente: process.argv.slice(1),
    hatSchalter: (name) => app.commandLine.hasSwitch(name),
    umgebung: process.env,
    windows: process.platform === 'win32',
  });
  if (verboten.length > 0) {
    try { process.stderr.write(`${startschutzText(verboten)}\n`); } catch { /* ohne Ausgabe eben still */ }
    process.exit(78);
    await new Promise(() => {}); // hier geht es nicht weiter
  }
}

const TEXTE = Object.freeze({
  FREMDER_CODE: 'Das ist keine ByCS-Anmeldekarte. Bitte die Karte mit dem ByCS-Code vor die Kamera halten.',
  BELEGT: 'Es ist noch ein ByCS-Fenster geöffnet. Bitte zuerst „Abmelden / Nächste Karte“ wählen.',
  SCHLUESSEL_FEHLT: 'Der Schul-Schlüssel fehlt noch. Bitte zuerst den Schul-Schlüssel einrichten.',
  KARTE_OK: 'Karte erkannt. Das ByCS-Fenster wird geöffnet …',
  NUR_SITZUNG: 'Dieser Computer kann den Schul-Schlüssel nicht sicher speichern. Er gilt deshalb nur, bis das Programm beendet wird, und muss beim nächsten Start neu eingegeben werden.',
  SCHREIBFEHLER: 'Der Schul-Schlüssel konnte nicht gespeichert werden (kein Schreibzugriff). Er gilt deshalb nur, bis das Programm beendet wird.',
  UNLESBAR: 'Der gespeicherte Schul-Schlüssel konnte nicht gelesen werden. Bitte richten Sie den Schul-Schlüssel neu ein.',
  SPEICHER_FEHLT: 'Der sichere Speicher dieses Computers steht gerade nicht zur Verfügung. Bitte geben Sie den Schul-Schlüssel für diese Sitzung neu ein.',
  KARTE_ABGELEHNT: 'Diese Karte hat ByCS eben abgelehnt. Damit das Konto nicht gesperrt wird, nimmt das Programm sie nicht noch einmal an. Bitte die Lehrkraft fragen.',
  FREIGABE_NOETIG: 'Zum Ändern oder Entfernen bitte zuerst den bisherigen Schul-Schlüssel laden oder einfügen.',
  BILD_OK: 'Richtig! Das ByCS-Fenster wird geöffnet …',
  BILD_ABGELEHNT: 'ByCS hat die Anmeldung mit deinen Zugangsdaten eben abgelehnt. Damit dein Konto nicht gesperrt wird, versucht es das Programm nicht noch einmal. Bitte die Lehrkraft fragen.',
  LISTE_FEHLERHAFT: 'Deine Anmeldedaten in der PC-Liste sind fehlerhaft. Bitte die Lehrkraft fragen.',
  BELEGT_BILD: 'Es ist noch ein ByCS-Fenster geöffnet. Bitte zuerst „Abmelden“ wählen.',
  BILDZEICHEN_ENTFERNT: 'Weil sich der Schul-Schlüssel geändert hat, wurden die PC-Listen, die Lehrkraft-PIN und die Zähler der Bildzeichen-Anmeldung von diesem Computer entfernt. Bitte die PC-Liste neu laden (Lehrkraft-Bereich).',
});

// Die eigene Oberfläche bekommt eine eigene, sichere Adresse. Das muss vor dem Start geschehen.
meldeStartSchemaAn(protocol);
// Jeder Fenster-Inhalt läuft abgeschottet ("Sandbox") – auch falls ein Fenster das nicht eigens verlangt.
app.enableSandbox();

/** Alles, was im Prüfbetrieb ersetzt wird (dort gibt es z. B. keine sichtbaren Fenster und kein Internet). */
const umgebung = {
  testmodus: false,
  selbsttest: false,
  fensterZeigen: true,
  oeffneExtern: (url) => shell.openExternal(url),
  kameraErlaubnis: systemKameraErlaubnis,
  kameraStand: systemKameraStand,
  sichererSpeicher: safeStorage,
  /** Wartezeiten der Bildzeichen-Anmeldung (nur im Prüfbetrieb verkürzt). */
  bildzeichenZeiten: {},
  /** Nur im Prüfbetrieb: sieht jede Antwort an das Startfenster (um zu prüfen, dass nichts Geheimes darin steht). */
  beobachteAntwort: null,
  wartezeitMs: undefined,
  antwortFristMs: undefined,
  verbinde: null,
  /** Holt das Startfenster nach vorn, damit eine Meldung dort auch gesehen wird. */
  startfensterNachVorn: () => {
    if (!startFenster || startFenster.isDestroyed()) return;
    if (startFenster.isMinimized()) startFenster.restore();
    startFenster.show();
    startFenster.focus();
  },
};

// Zwei besondere Betriebsarten – beide ohne sichtbare Fenster:
//   - Selbsttest (Aufruf mit "--selbsttest", auch im fertig gebauten Programm): prüft, ob alle Teile
//     vorhanden sind und das Startfenster wirklich lädt. Dabei wird nichts aus dem Internet geladen,
//     der Schlüsselbund nicht berührt und der echte Datenordner nicht angefasst.
//   - Prüfbetrieb für die automatischen Tests: Den gibt es nur, solange das Programm NICHT fertig
//     gebaut ist; im fertigen Programm fehlt die Datei testmodus.js ganz.
if (process.argv.includes('--selbsttest')) {
  const { bereiteSelbsttestVor } = await import('./selbsttest.js');
  bereiteSelbsttestVor({ app, umgebung });
} else if (!app.isPackaged && process.env.BYCS_TESTMODUS === '1') {
  const { richteTestmodusEin } = await import('./testmodus.js');
  await richteTestmodusEin({ app, umgebung });
}

// ByCS-Seiten sollen einen ganz normalen Browser sehen (ohne Programmnamen in der Kennung).
app.userAgentFallback = app.userAgentFallback
  .replace(/(\(KHTML, like Gecko\)) .*?(Chrome\/)/, '$1 $2')
  .replace(/ Electron\/\S+/, '');

let startFenster = null;
/** Der Schul-Schlüssel – nur hier im Arbeitsspeicher des Hauptprogramms. */
let schluessel = null;
let schluesselStand = { vorhanden: false, kennung: null, dauerhaft: false, hinweis: '' };
let ziel = STANDARD_ZIEL;
let karteInArbeit = false;
let speicher = null;
let einstellungen = null;
let anmeldung = null;
let letzterAnmeldeStand = { offen: false, art: 'info' };
/** Fingerabdrücke von Karten, die ByCS abgelehnt hat – nur im Arbeitsspeicher (kartengedaechtnis.js). */
let gedaechtnis = null;
/** Fingerabdruck der Karte, deren ByCS-Fenster gerade offen ist. */
let offeneKarte = null;
/** Bildzeichen-Anmeldung: PC-Listen, Lehrkraft-PIN, Zähler der Fehlversuche (bildzeichen-anmeldung.js). */
let bildzeichen = null;
/** Bis wann die Lehrkraft den Schul-Schlüssel ändern oder entfernen darf (nach Bestätigung mit dem bisherigen). */
let freigabeBis = 0;

/** Protokoll auf der Konsole: nur feste Stichworte, niemals Inhalte. */
function protokoll(stichwort) {
  if (umgebung.selbsttest) return; // der Selbsttest gibt nur sein eigenes Ergebnis aus
  console.log(`[${NAME}] ${stichwort}`);
}

/** Fragt (auf dem Mac) nach, ob das Programm die Kamera benutzen darf. */
async function systemKameraErlaubnis() {
  try {
    if (process.platform === 'darwin') {
      const stand = systemPreferences.getMediaAccessStatus('camera');
      if (stand === 'granted') return 'granted';
      if (stand === 'not-determined') return (await systemPreferences.askForMediaAccess('camera')) ? 'granted' : 'denied';
      return 'denied';
    }
    if (process.platform === 'win32') {
      return systemPreferences.getMediaAccessStatus('camera') === 'denied' ? 'denied' : 'granted';
    }
  } catch {
    /* ohne Auskunft entscheidet der Versuch, die Kamera zu öffnen */
  }
  return 'granted';
}

/**
 * Ist die Kamera vom Betriebssystem gesperrt? Fragt NICHT nach (kein Fenster des Systems) –
 * dient nur der Entscheidung, ob das Programm gleich mit den Bildzeichen startet.
 */
async function systemKameraStand() {
  try {
    if (process.platform === 'darwin' || process.platform === 'win32') {
      const stand = systemPreferences.getMediaAccessStatus('camera');
      if (stand === 'denied' || stand === 'restricted') return 'gesperrt';
    }
  } catch {
    /* ohne Auskunft entscheidet das Startfenster nach der Liste der Geräte */
  }
  return 'offen';
}

function istStartfenster(webContents) {
  return !!webContents && !!startFenster && !startFenster.isDestroyed() && webContents === startFenster.webContents;
}

/** Stand für die Oberfläche. Enthält weder den Schlüssel noch Zugangsdaten. */
function zustand() {
  return {
    version: app.getVersion(),
    plattform: process.platform,
    schluessel: { ...schluesselStand },
    ziel,
    ziele: Object.entries(ZIELE).map(([id, z]) => ({ id, name: z.name })),
    anmeldung: anmeldung ? anmeldung.zustand() : { offen: false, phase: 'KEINE', art: 'info', meldung: '' },
    bildzeichen: bildzeichen ? bildzeichen.zustand() : { liste: false, kinder: 0, version: 0 },
  };
}

function melde() {
  if (!startFenster || startFenster.isDestroyed()) return;
  const stand = zustand();
  umgebung.beobachteAntwort?.('bycs:zustand (gesendet)', stand);
  startFenster.webContents.send('bycs:zustand', stand);
}

/**
 * Die Anmeldung hat sich geändert. Wurde abgemeldet oder ist etwas schiefgegangen, kommt das
 * Startfenster nach vorn – dort stehen die Begründung und der Knopf „Abmelden / Nächste Karte“.
 */
function beiAnmeldungsAenderung() {
  const jetzt = anmeldung.zustand();
  const geschlossen = letzterAnmeldeStand.offen && !jetzt.offen;
  // ByCS hat die Karte abgelehnt: Sie wird bis zum Programmende nicht noch einmal angenommen.
  if (jetzt.offen && jetzt.phase === 'ABGELEHNT' && offeneKarte) gedaechtnis.merkeAbgelehnt(offeneKarte);
  if (!jetzt.offen) offeneKarte = null;
  const neuerFehler = jetzt.offen && jetzt.art === 'fehler' && letzterAnmeldeStand.art !== 'fehler';
  letzterAnmeldeStand = { offen: jetzt.offen, art: jetzt.offen ? jetzt.art : 'info' };
  melde();
  if (geschlossen || neuerFehler) umgebung.startfensterNachVorn(geschlossen ? 'GESCHLOSSEN' : 'FEHLER');
}

/** Kennung des Schlüssels, mit dem eine Karte erstellt wurde (steht unverschlüsselt vorn auf der Karte). */
function kartenKennung(text) {
  try {
    const bytes = fromBase64Url(text.trim().slice(PREFIX.length));
    if (bytes.length < 2) return '';
    return Array.from(bytes.slice(0, 2), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  } catch {
    return '';
  }
}

function kartenFehlerText(code, text) {
  switch (code) {
    case 'KEIN_BYCS_CODE':
      return TEXTE.FREMDER_CODE;
    case 'ANDERER_SCHLUESSEL': {
      const karte = kartenKennung(text);
      const zusatz = karte && schluesselStand.kennung ? ` (Karte: Kennung ${karte}, dieser Computer: Kennung ${schluesselStand.kennung})` : '';
      return `Diese Karte wurde mit einem anderen Schul-Schlüssel erstellt${zusatz}. Bitte die Lehrkraft fragen.`;
    }
    case 'BESCHAEDIGT':
      return 'Die Karte konnte nicht richtig gelesen werden. Bitte noch einmal ruhig vor die Kamera halten. Klappt es wieder nicht, muss die Karte neu gedruckt werden.';
    case 'INHALT_UNGUELTIG':
      return 'Auf dieser Karte stehen keine gültigen Zugangsdaten. Die Karte muss neu erstellt werden.';
    case 'SCHLUESSEL_UNGUELTIG':
      return 'Der Schul-Schlüssel auf diesem Computer ist ungültig. Bitte den Schul-Schlüssel neu einrichten.';
    default:
      return 'Die Karte konnte nicht gelesen werden. Bitte noch einmal versuchen.';
  }
}

/** Die Oberfläche meldet den Text eines gelesenen QR-Codes. */
async function karteGelesen(text) {
  if (typeof text !== 'string' || text.length === 0 || text.length > MAX_KARTENTEXT || !istKartenText(text)) {
    return { art: 'FREMD', meldung: TEXTE.FREMDER_CODE };
  }
  if (karteInArbeit || anmeldung.istOffen()) return { art: 'BELEGT', meldung: TEXTE.BELEGT };
  if (!schluessel) return { art: 'FEHLER', meldung: TEXTE.SCHLUESSEL_FEHLT };

  karteInArbeit = true;
  try {
    return await oeffneMitKarte(text);
  } finally {
    karteInArbeit = false;
  }
}

/**
 * Der eine Weg zum ByCS-Fenster – für gescannte Karten und für Karten aus der PC-Liste (nach dem
 * richtigen Bildzeichen). Dieselben Regeln: eine von ByCS abgelehnte Karte wird bis zum Programmende
 * nicht noch einmal abgeschickt, und es ist immer nur ein ByCS-Fenster offen.
 * @param {string} text Kartentext (BYCS1)
 * @param {{ kennung: string } | null} ausListe Karte aus der PC-Liste: Kennung des Eintrags (muss zur Karte passen)
 */
async function oeffneMitKarte(text, ausListe = null) {
  let daten;
  try {
    daten = await entschluesseln(text, schluessel);
  } catch (fehler) {
    const code = fehler instanceof KartenFehler ? fehler.code : 'UNBEKANNT';
    protokoll(`Karte abgelehnt (${code})`);
    if (ausListe) return { art: 'FEHLER', meldung: TEXTE.LISTE_FEHLERHAFT };
    return { art: code === 'KEIN_BYCS_CODE' ? 'FREMD' : 'FEHLER', meldung: kartenFehlerText(code, text) };
  }
  try {
    if (ausListe && kennungsform(daten.u) !== kennungsform(ausListe.kennung)) {
      protokoll('Karte aus der PC-Liste passt nicht zum Eintrag');
      return { art: 'FEHLER', meldung: TEXTE.LISTE_FEHLERHAFT };
    }
    const merkmal = gedaechtnis.merkmal(daten);
    if (gedaechtnis.istAbgelehnt(merkmal)) {
      protokoll('Karte nicht angenommen (vorhin von ByCS abgelehnt)');
      return ausListe ? { art: 'ABGELEHNT', meldung: TEXTE.BILD_ABGELEHNT } : { art: 'GESPERRT', meldung: TEXTE.KARTE_ABGELEHNT };
    }
    offeneKarte = merkmal;
    anmeldung.starte(daten, ZIELE[ziel], { herkunft: ausListe ? 'bildzeichen' : 'karte' });
  } catch {
    offeneKarte = null;
    protokoll('ByCS-Fenster konnte nicht geöffnet werden');
    return { art: 'FEHLER', meldung: 'Das ByCS-Fenster konnte nicht geöffnet werden. Bitte noch einmal versuchen.' };
  } finally {
    daten.u = '';
    daten.p = '';
    daten = null;
  }
  protokoll(ausListe ? 'Bildzeichen-Anmeldung angenommen' : 'Karte angenommen');
  return { art: 'KARTE', meldung: ausListe ? TEXTE.BILD_OK : TEXTE.KARTE_OK };
}

/**
 * Ein Kind hat im Startfenster ein Bildzeichen angetippt. Ob es stimmt, entscheidet allein das
 * Hauptprogramm; die Karte aus der Liste verlässt das Hauptprogramm nie.
 */
async function bildGewaehlt(id, nr) {
  if (typeof id !== 'string' || id.length === 0 || id.length > 40) return { art: 'UNBEKANNT', meldung: 'Bitte tippe noch einmal auf deinen Namen.' };
  if (karteInArbeit || anmeldung.istOffen()) return { art: 'BELEGT', meldung: TEXTE.BELEGT_BILD };
  if (!schluessel) return { art: 'FEHLER', meldung: TEXTE.SCHLUESSEL_FEHLT };
  karteInArbeit = true;
  try {
    const erg = await bildzeichen.pruefeBild(id, Number.isInteger(nr) ? nr : NaN);
    if (erg.art !== 'RICHTIG') return erg;
    return await oeffneMitKarte(erg.karte, { kennung: erg.kennung });
  } finally {
    karteInArbeit = false;
  }
}

/** "PIN vergessen": Die Lehrkraft weist sich mit dem eingerichteten Schul-Schlüssel aus und legt eine neue PIN fest. */
async function pinVergessen(text, woher, neu, wiederholung) {
  const quelle = woher === 'datei' ? 'datei' : 'text';
  if (!schluessel) return { ok: false, meldung: TEXTE.SCHLUESSEL_FEHLT };
  const fund = findeSchluessel(typeof text === 'string' ? text.slice(0, MAX_SCHLUESSELTEXT) : '');
  if (fund.fehler) return { ok: false, meldung: schluesselFehlerText(fund.fehler, quelle) };
  if (!gleicherSchluessel(fund.schluessel, schluessel)) {
    protokoll('PIN vergessen: Schul-Schlüssel passt nicht');
    return { ok: false, meldung: `Das ist nicht der Schul-Schlüssel, der auf diesem Computer eingerichtet ist (Kennung ${schluesselStand.kennung}). Bitte genau diesen Schlüssel laden oder einfügen.` };
  }
  return bildzeichen.pinNachSchluessel(neu, wiederholung);
}

/** Für die Bildzeichen braucht das Startfenster Platz: Es wird so groß wie der Bildschirm. */
function vergroessereStartfenster() {
  if (!startFenster || startFenster.isDestroyed()) return { ok: false };
  if (startFenster.isMaximized() || startFenster.isFullScreen()) return { ok: true };
  if (umgebung.fensterZeigen) {
    startFenster.maximize();
  } else {
    // unsichtbar (Prüfbetrieb): maximize() würde das Fenster zeigen – also nur die Größe setzen
    startFenster.setBounds(screen.getDisplayMatching(startFenster.getBounds()).workArea);
  }
  return { ok: true };
}

/** Menü "Lehrkraft-Bereich …": Startfenster nach vorn, dort öffnet sich die PIN-Abfrage. */
function zeigeLehrkraftBereich() {
  if (!startFenster || startFenster.isDestroyed()) return;
  umgebung.startfensterNachVorn('LEHRKRAFT');
  startFenster.webContents.send('bycs:lehrkraft-oeffnen');
}

/** Darf der eingerichtete Schlüssel gerade geändert oder entfernt werden? (ohne Schlüssel: immer) */
function aenderungFreigegeben() {
  return !schluessel || Date.now() < freigabeBis;
}

/** Gleicher Schlüssel? Vergleich in fester Zeit. */
function gleicherSchluessel(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Die Lehrkraft weist sich vor dem Ändern oder Entfernen mit dem BISHERIGEN Schul-Schlüssel aus
 * (Datei oder eingefügt). So kann niemand ohne die Schlüssel-Datei den Computer "abklemmen".
 */
async function bestaetigeSchluessel(text, woher) {
  const quelle = woher === 'datei' ? 'datei' : 'text';
  if (!schluessel) return { ok: true };
  const fund = findeSchluessel(typeof text === 'string' ? text.slice(0, MAX_SCHLUESSELTEXT) : '');
  if (fund.fehler) return { ok: false, meldung: schluesselFehlerText(fund.fehler, quelle) };
  if (!gleicherSchluessel(fund.schluessel, schluessel)) {
    freigabeBis = 0;
    protokoll('Bestätigung mit dem bisherigen Schul-Schlüssel fehlgeschlagen');
    return {
      ok: false,
      meldung: `Das ist nicht der Schul-Schlüssel, der auf diesem Computer eingerichtet ist (Kennung ${schluesselStand.kennung}). Bitte genau diesen Schlüssel laden oder einfügen.`,
    };
  }
  freigabeBis = Date.now() + FREIGABE_MS;
  protokoll('Bisheriger Schul-Schlüssel bestätigt');
  return { ok: true };
}

function beendeAenderung() {
  freigabeBis = 0;
  return { ok: true };
}

async function setzeSchluessel(text, woher) {
  const quelle = woher === 'datei' ? 'datei' : 'text';
  if (!aenderungFreigegeben()) return { ok: false, freigabeNoetig: true, meldung: TEXTE.FREIGABE_NOETIG };
  const fund = findeSchluessel(typeof text === 'string' ? text.slice(0, MAX_SCHLUESSELTEXT) : '');
  if (fund.fehler) return { ok: false, meldung: schluesselFehlerText(fund.fehler, quelle) };

  const kennung = await schluesselKennung(fund.schluessel);
  const ablage = await speicher.speichere(fund.schluessel);
  // Der neue Schlüssel ersetzt den alten in jedem Fall – auch dann, wenn er nicht gespeichert werden konnte.
  if (!ablage.gespeichert) await speicher.loesche();
  const vorher = schluessel;
  const gleich = vorher ? gleicherSchluessel(vorher, fund.schluessel) : null;
  const hatteBildzeichen = bildzeichen.zustand().liste || bildzeichen.lehrkraftStand().pin !== 'KEINE';
  schluessel = fund.schluessel;
  freigabeBis = 0;
  // Ein anderer Schul-Schlüssel: PC-Listen, Lehrkraft-PIN und Zähler gehören zum alten und werden entfernt.
  await bildzeichen.schluesselGesetzt(schluessel, gleich);
  const zusatz = gleich === false && hatteBildzeichen ? ` ${TEXTE.BILDZEICHEN_ENTFERNT}` : '';
  schluesselStand = {
    vorhanden: true,
    kennung,
    dauerhaft: ablage.gespeichert,
    hinweis: ablage.gespeichert ? '' : (ablage.grund === 'SCHREIBFEHLER' ? TEXTE.SCHREIBFEHLER : TEXTE.NUR_SITZUNG),
  };
  protokoll(`Schul-Schlüssel eingerichtet (Kennung ${kennung}, ${ablage.gespeichert ? 'gespeichert' : 'nur für diese Sitzung'})`);
  melde();
  return {
    ok: true,
    kennung,
    dauerhaft: ablage.gespeichert,
    meldung: (ablage.gespeichert
      ? `Der Schul-Schlüssel (Kennung ${kennung}) ist eingerichtet und auf diesem Computer verschlüsselt gespeichert.`
      : `Der Schul-Schlüssel (Kennung ${kennung}) ist eingerichtet. ${schluesselStand.hinweis}`) + zusatz,
  };
}

async function loescheSchluessel() {
  if (!aenderungFreigegeben()) return { ok: false, freigabeNoetig: true, meldung: TEXTE.FREIGABE_NOETIG };
  schluessel = null;
  freigabeBis = 0;
  const entfernt = await speicher.loesche();
  // PC-Listen, Lehrkraft-PIN und Zähler gehören zum Schlüssel und gehen mit.
  await bildzeichen.schluesselEntfernt();
  schluesselStand = { vorhanden: false, kennung: null, dauerhaft: false, hinweis: '' };
  protokoll('Schul-Schlüssel von diesem Computer entfernt');
  melde();
  return { ok: entfernt };
}

async function ladeSchluesselBeimStart() {
  const erg = await speicher.lade();
  if (erg.status === 'OK') {
    schluessel = erg.schluessel;
    schluesselStand = { vorhanden: true, kennung: erg.kennung, dauerhaft: true, hinweis: '' };
    protokoll(`Schul-Schlüssel geladen (Kennung ${erg.kennung})`);
  } else if (erg.status === 'UNLESBAR') {
    schluesselStand = { vorhanden: false, kennung: null, dauerhaft: false, hinweis: TEXTE.UNLESBAR };
    protokoll('Gespeicherter Schul-Schlüssel ist nicht lesbar');
  } else if (erg.status === 'NICHT_VERFUEGBAR') {
    schluesselStand = { vorhanden: false, kennung: null, dauerhaft: false, hinweis: TEXTE.SPEICHER_FEHLT };
    protokoll('Sicherer Speicher nicht verfügbar');
  }
}

async function setzeZiel(id) {
  if (typeof id !== 'string' || !Object.hasOwn(ZIELE, id)) return { ok: false };
  ziel = id;
  await einstellungen.speichere({ ziel });
  melde();
  return { ok: true };
}

async function abmelden() {
  await anmeldung.beende('ABMELDEN');
  return { ok: true };
}

/** Nachrichten werden nur vom Hauptrahmen des eigenen Startfensters angenommen. */
function behandle(kanal, funktion) {
  ipcMain.handle(kanal, async (event, ...argumente) => {
    const rahmen = event.senderFrame;
    const erlaubt = istStartfenster(event.sender) && !!rahmen && rahmen === event.sender.mainFrame
      && typeof rahmen.url === 'string' && rahmen.url.startsWith(`${START_URSPRUNG}/`);
    if (!erlaubt) throw new Error('Nicht erlaubt.');
    const ergebnis = await funktion(...argumente);
    umgebung.beobachteAntwort?.(kanal, ergebnis);
    return ergebnis;
  });
}

/** Zahl, wie sie vom Startfenster kommen darf – sonst NaN. */
const ganzeZahl = (wert) => (Number.isInteger(wert) ? wert : NaN);
const zeichenkette = (wert, max) => (typeof wert === 'string' && wert.length <= max ? wert : '');

function richteNachrichtenEin() {
  behandle('bycs:zustand', () => zustand());
  behandle('bycs:karte', (text) => karteGelesen(text));
  behandle('bycs:abmelden', () => abmelden());
  behandle('bycs:schluessel-bestaetigen', (text, woher) => bestaetigeSchluessel(text, woher));
  behandle('bycs:schluessel-setzen', (text, woher) => setzeSchluessel(text, woher));
  behandle('bycs:schluessel-loeschen', () => loescheSchluessel());
  behandle('bycs:schluessel-aenderung-beenden', () => beendeAenderung());
  behandle('bycs:ziel-setzen', (id) => setzeZiel(id));
  behandle('bycs:kamera-erlaubnis', async () => {
    const stand = await umgebung.kameraErlaubnis();
    return stand === 'granted' ? 'granted' : 'denied';
  });
  behandle('bycs:kamera-stand', async () => ((await umgebung.kameraStand()) === 'gesperrt' ? 'gesperrt' : 'offen'));
  behandle('bycs:fenster-gross', () => vergroessereStartfenster());

  // Bildzeichen-Anmeldung für die Kinder: nur Klassen, Namen, neutrale Kennzahlen – geprüft wird hier.
  behandle('bycs:bz-auswahl', () => bildzeichen.auswahl());
  behandle('bycs:bz-kind', (id) => bildzeichen.kind(zeichenkette(id, 40)));
  behandle('bycs:bz-bild', (id, nr) => bildGewaehlt(zeichenkette(id, 40), ganzeZahl(nr)));

  // Lehrkraft-Bereich: alles außer dem Anmelden mit der PIN verlangt die vorherige PIN-Eingabe.
  behandle('bycs:lk-stand', () => bildzeichen.lehrkraftStand());
  behandle('bycs:lk-anmelden', (pin) => bildzeichen.lehrkraftAnmelden(zeichenkette(pin, 100)));
  behandle('bycs:lk-abmelden', () => bildzeichen.lehrkraftAbmelden());
  // Nach einer Änderung der Listen erfährt das Startfenster den neuen Stand (Knopf "Mit Bildzeichen anmelden").
  const undMelde = async (arbeit) => { try { return await arbeit; } finally { melde(); } };
  behandle('bycs:lk-liste-laden', (text, modus, pin, wiederholung) => undMelde(bildzeichen.listeLaden(
    zeichenkette(text, 4 * 1024 * 1024), modus === 'hinzufuegen' ? 'hinzufuegen' : 'ersetzen', zeichenkette(pin, 100), zeichenkette(wiederholung, 100),
  )));
  behandle('bycs:lk-liste-entfernen', (nr) => undMelde(bildzeichen.listeEntfernen(nr === 'alle' ? 'alle' : ganzeZahl(nr))));
  behandle('bycs:lk-entsperren', (id) => bildzeichen.entsperren(id === 'alle' ? 'alle' : zeichenkette(id, 40)));
  behandle('bycs:lk-pin-aendern', (alt, neu, wiederholung) => bildzeichen.pinAendern(zeichenkette(alt, 100), zeichenkette(neu, 100), zeichenkette(wiederholung, 100)));
  behandle('bycs:lk-pin-vergessen', (text, woher, neu, wiederholung) => pinVergessen(text, woher, zeichenkette(neu, 100), zeichenkette(wiederholung, 100)));
}

/** Die Kamera bekommt nur das eigene Startfenster – und auch nur das Bild, kein Mikrofon. */
function richteStartBerechtigungenEin(ses) {
  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    callback(istStartfenster(webContents) && startfensterDarf({
      permission,
      mediaTypes: Array.isArray(details?.mediaTypes) ? details.mediaTypes : [],
      url: details?.requestingUrl,
      istHauptrahmen: details?.isMainFrame,
    }));
  });
  ses.setPermissionCheckHandler((webContents, permission, ursprung, details) => (
    istStartfenster(webContents) && startfensterDarf({
      permission,
      mediaType: details?.mediaType,
      url: details?.requestingUrl ?? ursprung,
      istHauptrahmen: details?.isMainFrame,
    })
  ));
  ses.setDevicePermissionHandler(() => false);
}

function erstelleStartfenster() {
  const fenster = new BrowserWindow({
    width: 780,
    height: 860,
    minWidth: 560,
    minHeight: 620,
    show: false,
    title: NAME,
    backgroundColor: '#f3f5fa',
    webPreferences: {
      preload: path.join(app.getAppPath(), 'src', 'preload', 'start-preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      navigateOnDragDrop: false,
      spellcheck: false,
      devTools: !app.isPackaged,
      // Unsichtbare Fenster (Prüfbetrieb, Selbsttest) sollen trotzdem zügig weiterarbeiten.
      backgroundThrottling: !(umgebung.testmodus || umgebung.selbsttest),
    },
  });
  const wc = fenster.webContents;
  // Das Startfenster zeigt immer nur die eigene Oberfläche.
  wc.on('will-navigate', (event) => event.preventDefault());
  wc.on('will-redirect', (event) => event.preventDefault());
  wc.on('will-attach-webview', (event) => event.preventDefault());
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));

  if (umgebung.fensterZeigen) fenster.once('ready-to-show', () => fenster.show());
  fenster.on('closed', () => {
    startFenster = null;
    // Ohne Startfenster gibt es kein "Abmelden" mehr – deshalb wird alles beendet.
    void anmeldung.beende('BEENDEN').finally(() => app.quit());
  });
  fenster.loadURL(START_URL).catch(() => protokoll('Oberfläche konnte nicht geladen werden'));
  return fenster;
}

async function starteProgramm() {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  app.on('second-instance', () => {
    if (!startFenster || startFenster.isDestroyed()) return;
    if (startFenster.isMinimized()) startFenster.restore();
    if (umgebung.fensterZeigen) startFenster.focus();
  });
  app.on('window-all-closed', () => app.quit());

  // Grundregel für JEDE Sitzung: Internetseiten bekommen keine Kamera, kein Mikrofon, keine Geräte.
  app.on('session-created', (ses) => sperreBerechtigungen(ses));
  app.on('web-contents-created', (_event, inhalt) => {
    inhalt.on('will-attach-webview', (event) => event.preventDefault());
  });
  // Verlangt ein Server ein Zertifikat dieses Computers, bekommt er keines. (Ohne diese Regel
  // würde ungefragt das erste hinterlegte Zertifikat vorgezeigt.)
  app.on('select-client-certificate', (event, _inhalt, _url, _liste, antworte) => {
    event.preventDefault();
    antworte();
  });

  await app.whenReady();

  const datenOrdner = app.getPath('userData');
  speicher = erstelleSchluesselSpeicher({ safeStorage: umgebung.sichererSpeicher, ordner: datenOrdner });
  einstellungen = erstelleEinstellungen({ ordner: datenOrdner });
  gedaechtnis = erstelleKartenGedaechtnis();
  bildzeichen = erstelleBildzeichenAnmeldung({
    ordner: datenOrdner,
    uhr: erstelleUhr(),
    zeiten: umgebung.bildzeichenZeiten,
    protokoll,
    schluesselKennung,
  });
  anmeldung = erstelleAnmeldung({
    BrowserWindow, session, umgebung, beiAenderung: beiAnmeldungsAenderung, protokoll,
    wartezeitMs: umgebung.wartezeitMs, antwortFristMs: umgebung.antwortFristMs,
  });

  ziel = (await einstellungen.lade()).ziel;
  await ladeSchluesselBeimStart();
  await bildzeichen.starte(schluessel);

  const startSitzung = session.defaultSession;
  sperreBerechtigungen(startSitzung);
  richteStartBerechtigungenEin(startSitzung);
  bedieneStartSchema(startSitzung, app.getAppPath());
  richteNachrichtenEin();

  Menu.setApplicationMenu(erstelleMenue({
    Menu,
    BrowserWindow,
    name: NAME,
    plattform: process.platform,
    abmelden: () => { void abmelden(); },
    lehrkraft: () => zeigeLehrkraftBereich(),
    istByCSFenster: (fenster) => anmeldung.gehoertDazu(fenster),
  }));

  startFenster = erstelleStartfenster();
  umgebung.verbinde?.({
    anmeldung,
    zustand,
    startFenster: () => startFenster,
    speicherDatei: speicher.datei,
    gedaechtnis: () => ({ abgelehnt: gedaechtnis.anzahlAbgelehnt() }),
    bildzeichenDateien: () => bildzeichen.dateien(),
    einstellungsDatei: einstellungen.datei,
  });
  protokoll(`gestartet (Version ${app.getVersion()})`);

  if (umgebung.selbsttest) {
    const { selbsttest } = await import('./selbsttest.js');
    app.exit(await selbsttest({ app, startFenster }));
  }
}

// Ohne "await": Electron startet erst weiter, wenn diese Datei fertig abgearbeitet ist. Alles, was
// vor dem Start geschehen muss, steht in starteProgramm() vor dem ersten Warten.
starteProgramm().catch((fehler) => {
  protokoll(`Start fehlgeschlagen (${String(fehler?.name ?? 'Fehler')})`);
  app.exit(1);
});
