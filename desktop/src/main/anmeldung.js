// Das ByCS-Fenster: Nach dem Scannen einer Karte wird die Zielseite in einer frischen, NICHT
// gespeicherten Sitzung geöffnet, die Anmeldeseite GENAU EINMAL ausgefüllt und beim Abmelden
// alles wieder weggeräumt.
//
// Feste Regeln dieses Moduls:
//   1. Pro Scan (also pro ByCS-Fenster) gibt es höchstens EINEN Ausfüll-Versuch – egal, wie er
//      ausgeht. Kein Wiederholen (sonst droht eine Kontosperre). Dass dieselbe Karte nicht gleich
//      wieder angenommen wird, regelt das Hauptprogramm (kartengedaechtnis.js).
//   2. Ausgefüllt wird nur, wenn die fertig geladene Seite auf auth.bycs.de liegt. Das Ausfüll-Skript
//      (shared/login-fill.js) prüft das in der Seite zusätzlich selbst.
//   3. Die Zugangsdaten liegen nur im Arbeitsspeicher und werden mit dem Ausfüllen verworfen.
//   4. Das Fenster bekommt kein Vorab-Skript (preload) und keinen Zugriff auf Node oder das Programm.
//   5. Im Fenster bleibt man auf https-Seiten von *.bycs.de. Alles andere öffnet der normale Browser.
//   6. Ins Protokoll kommen nur feste Stichworte – nie Zugangsdaten, Adressen oder Seitentexte.

import { randomBytes } from 'node:crypto';

import { anmeldeSkript, SELEKTOREN } from './gemeinsam.js';
import { darfExternGeoeffnetWerden, istAnmeldeSeite, istByCSAdresse, navigationsEntscheidung, webinhaltDarf } from './regeln.js';

/** So lange warten die Karten-Daten höchstens auf die Anmeldeseite, danach werden sie verworfen. */
export const WARTEZEIT_ANMELDESEITE_MS = 120_000;
/** Kommt nach dem Abschicken so lange keine eindeutige Antwort, steht ein Hinweis im Startfenster. */
export const ANTWORTFRIST_MS = 45_000;
/** Beschriftung des Knopfs im Startfenster, wenn die Anmeldung NICHT geklappt hat (siehe start.js). */
const KNOPF_SCHLIESSEN = '„ByCS-Fenster schließen“';

/** Eigene, abgeschirmte Skript-Umgebung für das reine Nachlesen (die Seite kann dort nichts verändern). */
const LESE_WELT = 1207;
const ERR_ABORTED = -3;

/**
 * Liest nur nach, was die Anmeldeseite gerade zeigt – füllt nichts aus und klickt nichts an.
 * Ergebnis: { formular: gibt es das Anmeldeformular?, fehler: angezeigte Fehlermeldung (gekürzt) }
 */
const LAGE_SKRIPT = `(() => {
  const sel = ${JSON.stringify(SELEKTOREN)};
  let fehler = '';
  try {
    fehler = Array.from(document.querySelectorAll(sel.fehler))
      .map((e) => (e.innerText || e.textContent || '').trim()).filter(Boolean)[0] || '';
  } catch (e) { fehler = ''; }
  return { formular: !!document.querySelector(sel.formular), fehler: String(fehler).slice(0, 200) };
})()`;

const TEXTE = Object.freeze({
  LAEDT: 'Die ByCS-Anmeldeseite wird geöffnet …',
  ABGESCHICKT: 'Die Anmeldung wurde abgeschickt. Einen Moment bitte …',
  ANGEMELDET: 'Die Anmeldung hat geklappt. Das ByCS-Fenster ist geöffnet.',
  ZWISCHENSCHRITT: 'ByCS möchte vor dem Weiterarbeiten noch etwas wissen (zum Beispiel ein neues Passwort oder eine Bestätigung). Bitte im ByCS-Fenster weitermachen.',
  WIEDER_ANMELDESEITE: 'Im ByCS-Fenster wird wieder die Anmeldeseite angezeigt. Für eine neue Anmeldung bitte „Abmelden / Nächste Karte“ wählen und die Karte noch einmal scannen.',
  KEIN_ZWEITER_VERSUCH: 'Es wird kein zweiter Versuch gestartet, damit das Konto nicht gesperrt wird.',
  ZEIT_ABGELAUFEN: `Die ByCS-Anmeldeseite ist nicht rechtzeitig erschienen. Die Daten der Karte wurden deshalb verworfen. Bitte ${KNOPF_SCHLIESSEN} wählen und die Karte danach noch einmal scannen.`,
  NICHT_GELADEN: `Die ByCS-Seite konnte nicht geladen werden. Gibt es gerade eine Internetverbindung? Bitte ${KNOPF_SCHLIESSEN} wählen und es danach noch einmal versuchen.`,
  KEINE_ANTWORT: 'Nach dem Abschicken der Anmeldung kam keine Antwort von ByCS. Bitte die Internetverbindung prüfen. Das Programm schickt die Anmeldung nicht noch einmal ab.',
  ANTWORT_DAUERT: 'ByCS hat auf die Anmeldung noch nicht geantwortet. Bitte im ByCS-Fenster nachsehen. Das Programm schickt die Anmeldung nicht noch einmal ab.',
  ABGESTUERZT: `Das ByCS-Fenster hat sich unerwartet beendet. Bitte ${KNOPF_SCHLIESSEN} wählen und die Karte danach noch einmal scannen.`,
  SCHON_ABGESCHICKT: 'Auf dieser Anmeldeseite war die Anmeldung schon abgeschickt worden. Das Programm schickt sie deshalb nicht noch einmal ab. Bitte im ByCS-Fenster nachsehen, ob die Anmeldung geklappt hat.',
  FREMDE_SEITE: 'Das ByCS-Fenster wurde geschlossen, weil dort eine Seite außerhalb von ByCS geöffnet wurde.',
  ABGEMELDET: 'Abgemeldet. Die Daten der letzten Anmeldung wurden von diesem Computer gelöscht.',
  FENSTER_ZU: 'Das ByCS-Fenster wurde geschlossen. Die Daten der letzten Anmeldung wurden gelöscht.',
});

/** Verständliche Begründung, wenn das Ausfüll-Skript nicht abgeschickt hat. */
function grundText(status, seitenMeldung) {
  switch (status) {
    case 'FEHLER_ANGEZEIGT':
      return `Die Anmeldeseite zeigte bereits eine Fehlermeldung${seitenMeldung ? `: „${seitenMeldung}“` : ''}. Deshalb wurde nichts abgeschickt.`;
    case 'KEIN_FORMULAR':
      return 'Auf der ByCS-Anmeldeseite wurde kein Anmeldeformular gefunden. Es wurde nichts eingetragen. Du kannst dich im ByCS-Fenster von Hand anmelden.';
    case 'FALSCHE_SEITE':
      return 'Die geöffnete Seite ist nicht die echte ByCS-Anmeldeseite. Es wurde nichts eingetragen.';
    default:
      return 'Das Ausfüllen der Anmeldeseite hat nicht funktioniert. Es wurde nichts abgeschickt. Du kannst dich im ByCS-Fenster von Hand anmelden.';
  }
}

/** Nach dem Abschicken erschien eine Fehlerseite des Anmeldedienstes (ohne Anmeldeformular). */
function fehlerseiteText(seitenMeldung) {
  const grund = seitenMeldung
    ? `Nach dem Abschicken zeigte ByCS eine Fehlermeldung: „${seitenMeldung}“.`
    : 'Nach dem Abschicken zeigte ByCS eine Fehlerseite.';
  return `${grund} Das Programm schickt die Anmeldung nicht noch einmal ab. Bitte ${KNOPF_SCHLIESSEN} wählen und die Karte danach noch einmal scannen. Erscheint die Meldung wieder, bitte die Lehrkraft fragen.`;
}

/**
 * Kennungen der frei erfundenen Konten aus der Beispiel-Klassenliste des Kartengenerators
 * (karten/webapp/js/csv.js, BEISPIEL_ZEILEN – ein Test hält beide Listen gleich). Mit ihnen kann sich niemand
 * anmelden; wer damit ausprobiert, soll das klar gesagt bekommen statt „Bitte die Lehrkraft fragen“.
 */
export const BEISPIEL_KENNUNGEN = Object.freeze(['mia.musterfrau', 'ben.beispiel', 'juergen.muessig', 'cagla.oezdemir', 'lena.vonderheide', 'tom.tester']);
export const istBeispielKonto = (kennung) => BEISPIEL_KENNUNGEN.includes(String(kennung ?? '').trim().toLowerCase());

/**
 * @param {string} seitenMeldung Fehlermeldung der Anmeldeseite (falls erkannt)
 * @param {{ herkunft?: 'karte'|'bildzeichen', beispielKonto?: boolean }} [opt]
 */
function abgelehntText(seitenMeldung, { herkunft = 'karte', beispielKonto = false } = {}) {
  if (beispielKonto) {
    return `ByCS hat die Anmeldung nicht angenommen${seitenMeldung ? `: „${seitenMeldung}“` : '.'} Das ist ein frei erfundenes Konto aus der `
      + 'Beispiel-Liste des Kartengenerators – damit kann sich niemand anmelden. Für einen echten Test bitte ein echtes Konto '
      + 'in die Liste eintragen.';
  }
  const wo = herkunft === 'bildzeichen' ? 'in der PC-Liste' : 'auf der Karte';
  const grund = seitenMeldung
    ? `ByCS hat die Anmeldung nicht angenommen: „${seitenMeldung}“`
    : `ByCS hat die Anmeldung nicht angenommen. Vermutlich stimmen Kennung oder Passwort ${wo} nicht (mehr).`;
  return `${grund} ${TEXTE.KEIN_ZWEITER_VERSUCH} Bitte die Lehrkraft fragen.`;
}

/** Text von einer Internetseite: nur eine Zeile, keine Steuerzeichen, höchstens 200 Zeichen. */
function saeubere(text) {
  return String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

/** Einstellungen, die jedes Fenster mit Internet-Inhalt bekommt. Kein preload, kein Node. */
export function sichereWebEinstellungen(ses) {
  return {
    ...(ses ? { session: ses } : {}),
    preload: undefined,
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    nodeIntegrationInWorker: false,
    webSecurity: true,
    allowRunningInsecureContent: false,
    experimentalFeatures: false,
    webviewTag: false,
    navigateOnDragDrop: false,
    spellcheck: false,
    devTools: false,
  };
}

/** Internetseiten bekommen keine Kamera, kein Mikrofon, keinen Standort, keine Geräte … */
export function sperreBerechtigungen(ses) {
  ses.setPermissionRequestHandler((_webContents, permission, callback) => callback(webinhaltDarf(permission)));
  ses.setPermissionCheckHandler((_webContents, permission) => webinhaltDarf(permission));
  ses.setDevicePermissionHandler(() => false);
}

/** Wartet höchstens `ms` auf einen Aufräum-Schritt – ein hängender Schritt darf das Abmelden nicht blockieren. */
async function mitFrist(schritt, ms = 3000) {
  let timer;
  try {
    await Promise.race([
      Promise.resolve().then(schritt),
      new Promise((fertig) => { timer = setTimeout(fertig, ms); }),
    ]);
  } catch {
    /* ein fehlgeschlagener Schritt hält die übrigen nicht auf */
  } finally {
    clearTimeout(timer);
  }
}

/** Alles löschen, was eine Sitzung angesammelt hat (Cookies, Speicher, Zwischenspeicher, Verbindungen). */
export async function loescheSitzungsdaten(ses) {
  await mitFrist(() => ses.closeAllConnections());
  await mitFrist(() => ses.clearStorageData());
  await mitFrist(() => ses.clearCache());
  await mitFrist(() => ses.clearAuthCache());
  await mitFrist(() => ses.clearHostResolverCache());
  await mitFrist(() => ses.clearCodeCaches({}));
  if (typeof ses.clearData === 'function') await mitFrist(() => ses.clearData());
}

/**
 * @param {object} abh
 * @param {typeof import('electron').BrowserWindow} abh.BrowserWindow
 * @param {typeof import('electron').session} abh.session
 * @param {{ fensterZeigen: boolean, oeffneExtern: (url: string) => unknown }} abh.umgebung
 * @param {() => void} abh.beiAenderung wird aufgerufen, wenn sich der Stand der Anmeldung ändert
 * @param {(stichwort: string) => void} [abh.protokoll] bekommt nur feste Stichworte
 * @param {number} [abh.wartezeitMs]
 * @param {number} [abh.antwortFristMs]
 */
export function erstelleAnmeldung({ BrowserWindow, session, umgebung, beiAenderung, protokoll = () => {}, wartezeitMs = WARTEZEIT_ANMELDESEITE_MS, antwortFristMs = ANTWORTFRIST_MS }) {
  /** Die laufende Anmeldung – oder null, wenn kein ByCS-Fenster offen ist. */
  let aktuell = null;
  let zaehler = 0;
  let letzteMeldung = { art: 'info', meldung: '' };
  let aufraeumen = Promise.resolve();
  const externZeiten = [];

  function setze(a, phase, art, meldung) {
    if (aktuell !== a) return;
    a.phase = phase;
    a.art = art;
    a.meldung = meldung;
    protokoll(`Anmeldung ${a.nr}: ${phase}`);
    beiAenderung();
  }

  /** Andere Internetseiten gehen an den normalen Browser – aber nicht dutzendfach hintereinander. */
  function oeffneExtern(url) {
    if (!darfExternGeoeffnetWerden(url)) return;
    const jetzt = Date.now();
    while (externZeiten.length && jetzt - externZeiten[0] > 10_000) externZeiten.shift();
    if (externZeiten.length >= 5) return;
    externZeiten.push(jetzt);
    protokoll('Seite außerhalb von ByCS an den Browser übergeben');
    try { Promise.resolve(umgebung.oeffneExtern(url)).catch(() => {}); } catch { /* nichts zu tun */ }
  }

  /** Navigationsregeln für ein Fenster dieser Anmeldung (Hauptfenster und zusätzliche ByCS-Fenster). */
  function bewache(fenster, a) {
    const wc = fenster.webContents;

    const pruefe = (event, url, istHauptrahmen) => {
      if (istHauptrahmen === false) return; // eingebettete Inhalte (z. B. Videos) innerhalb einer ByCS-Seite
      const entscheidung = navigationsEntscheidung(url);
      if (entscheidung === 'ERLAUBT') return;
      event.preventDefault();
      if (entscheidung === 'EXTERN') oeffneExtern(url);
    };
    wc.on('will-navigate', (event, url) => pruefe(event, event.url ?? url, event.isMainFrame ?? true));
    wc.on('will-redirect', (event, url, _imFenster, istHauptrahmen) => pruefe(event, event.url ?? url, event.isMainFrame ?? istHauptrahmen));

    wc.setWindowOpenHandler(({ url }) => {
      const entscheidung = navigationsEntscheidung(url);
      if (entscheidung === 'ERLAUBT' && aktuell === a) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: { width: 1100, height: 800, show: umgebung.fensterZeigen, webPreferences: sichereWebEinstellungen() },
        };
      }
      if (entscheidung === 'EXTERN') oeffneExtern(url);
      return { action: 'deny' };
    });
    wc.on('did-create-window', (kind) => {
      if (aktuell !== a) { kind.destroy(); return; }
      a.fenster.add(kind);
      kind.on('closed', () => a.fenster.delete(kind));
      bewache(kind, a);
    });
    wc.on('will-attach-webview', (event) => event.preventDefault());

    // Sicherheitsnetz: Sollte trotz allem eine fremde Seite im Fenster landen, wird es geschlossen.
    wc.on('did-navigate', (_event, url) => {
      // "about:blank" ist nur eine leere Seite ohne fremden Inhalt.
      if (navigationsEntscheidung(url) === 'ERLAUBT' || url === 'about:blank') return;
      protokoll('Fremde Seite im ByCS-Fenster – Fenster wird geschlossen');
      if (fenster === a.haupt) {
        void beende('FREMDE_SEITE');
      } else if (!fenster.isDestroyed()) {
        fenster.destroy();
      }
    });
  }

  /** Nur lesen: Was zeigt die Anmeldeseite? */
  async function liesLage(wc) {
    try {
      const roh = await wc.executeJavaScriptInIsolatedWorld(LESE_WELT, [{ code: LAGE_SKRIPT }]);
      return { formular: roh?.formular === true, fehler: saeubere(roh?.fehler) };
    } catch {
      return { formular: true, fehler: '' };
    }
  }

  /** Der eine und einzige Ausfüll-Versuch dieser Anmeldung. */
  async function fuelleAus(a) {
    a.eingefuegt = true; // sofort – damit ist ein zweiter Durchlauf ausgeschlossen
    a.eingefuegtInDokument = a.dokumentNr;
    clearTimeout(a.timer);
    a.timer = null;
    const daten = a.daten;
    a.daten = null; // ab hier kennt die Anmeldung die Zugangsdaten nicht mehr
    if (!daten) return;

    let ergebnis = null;
    try {
      ergebnis = await a.haupt.webContents.executeJavaScript(anmeldeSkript(daten.u, daten.p));
    } catch {
      ergebnis = null;
    } finally {
      daten.u = '';
      daten.p = '';
    }
    if (aktuell !== a) return;

    const ok = ergebnis?.ok === true && ergebnis?.status === 'ABGESCHICKT';
    if (ok) {
      setze(a, 'ABGESCHICKT', 'info', TEXTE.ABGESCHICKT);
      // Bleibt eine eindeutige Antwort aus, steht nach einer Weile ein Hinweis da (abgeschickt wird nichts mehr).
      a.antwortTimer = setTimeout(() => {
        if (aktuell === a && a.phase === 'ABGESCHICKT') setze(a, 'KEINE_ANTWORT', 'hinweis', TEXTE.ANTWORT_DAUERT);
      }, antwortFristMs);
      // Hat ByCS schneller geantwortet, als die Rückmeldung des Ausfüllens hier ankam, ist die
      // nächste Seite schon da. Dann wird jetzt nachgeholt, was sonst beim Seitenwechsel geschieht
      // (nur nachsehen – ausgefüllt wird nichts mehr).
      if (a.dokumentNr !== a.eingefuegtInDokument && !a.haupt.isDestroyed()) {
        pruefeAngekommen(a, a.haupt.webContents.getURL());
        if (a.fertigGeladen) await seiteFertig(a);
      }
      return;
    }
    const status = typeof ergebnis?.status === 'string' ? ergebnis.status : 'SKRIPTFEHLER';
    const seitenMeldung = status === 'FEHLER_ANGEZEIGT' ? saeubere(ergebnis?.meldung) : '';
    protokoll(`Anmeldung ${a.nr}: nicht abgeschickt (${/^[A-Z_]{1,30}$/.test(status) ? status : 'UNBEKANNT'})`);
    if (status === 'SCHON_ABGESCHICKT') {
      // Die Seite war schon abgeschickt (Markierung der gemeinsamen Ausfüll-Regeln): kein Grund zur
      // Sorge, aber auch kein zweites Abschicken.
      setze(a, 'FEHLER', 'hinweis', TEXTE.SCHON_ABGESCHICKT);
      return;
    }
    setze(a, 'FEHLER', 'fehler', `${grundText(status, seitenMeldung)} ${TEXTE.KEIN_ZWEITER_VERSUCH}`);
  }

  /** Das Hauptfenster hat eine Seite fertig geladen. */
  async function seiteFertig(a) {
    if (aktuell !== a || a.haupt.isDestroyed()) return;
    const wc = a.haupt.webContents;
    if (!istAnmeldeSeite(wc.getURL())) return;

    if (!a.eingefuegt) {
      await fuelleAus(a);
      return;
    }
    if (a.dokumentNr === a.eingefuegtInDokument) return; // dieselbe Seite, nur noch einmal "fertig" gemeldet
    if (!['ABGESCHICKT', 'KEINE_ANTWORT', 'ZWISCHENSCHRITT', 'ANGEMELDET'].includes(a.phase)) return; // Fehler bleiben stehen

    // Die Anmeldeseite ist nach dem einen Versuch erneut erschienen: nur nachlesen, nichts ausfüllen.
    const lage = await liesLage(wc);
    if (aktuell !== a) return;
    if (a.phase === 'ABGESCHICKT' || a.phase === 'KEINE_ANTWORT' || a.phase === 'ZWISCHENSCHRITT') {
      if (lage.formular) setze(a, 'ABGELEHNT', 'fehler', abgelehntText(lage.fehler, { herkunft: a.herkunft, beispielKonto: a.beispielKonto }));
      else if (a.phase === 'ZWISCHENSCHRITT') { /* ByCS fragt weiter etwas – das Kind macht im ByCS-Fenster weiter */ }
      else if (lage.fehler) setze(a, 'FEHLER', 'fehler', fehlerseiteText(lage.fehler));
      else setze(a, 'ZWISCHENSCHRITT', 'info', TEXTE.ZWISCHENSCHRITT);
    } else if (a.phase === 'ANGEMELDET' && lage.formular) {
      setze(a, 'WIEDER_ANMELDESEITE', 'info', TEXTE.WIEDER_ANMELDESEITE);
    }
  }

  /** Nach dem Abschicken von der Anmeldeseite weg zu einer anderen ByCS-Seite: angemeldet. */
  function pruefeAngekommen(a, url) {
    if (aktuell !== a) return;
    if (['ABGESCHICKT', 'KEINE_ANTWORT', 'ZWISCHENSCHRITT'].includes(a.phase) && istByCSAdresse(url) && !istAnmeldeSeite(url)) {
      setze(a, 'ANGEMELDET', 'ok', TEXTE.ANGEMELDET);
    }
  }

  function beobachteHauptfenster(a) {
    const wc = a.haupt.webContents;

    wc.on('did-navigate', (_event, url) => {
      if (aktuell !== a) return;
      a.dokumentNr += 1;
      a.fertigGeladen = false;
      pruefeAngekommen(a, url);
    });

    wc.on('did-finish-load', () => {
      if (aktuell !== a) return;
      a.fertigGeladen = true;
      seiteFertig(a).catch(() => { /* z. B. Fenster inzwischen geschlossen */ });
    });

    wc.on('did-fail-load', (_event, fehlerCode, _beschreibung, _url, istHauptrahmen) => {
      if (aktuell !== a || !istHauptrahmen || fehlerCode === ERR_ABORTED) return;
      if (a.phase === 'LAEDT') {
        verwirfDaten(a);
        setze(a, 'FEHLER', 'fehler', TEXTE.NICHT_GELADEN);
      } else if (a.phase === 'ABGESCHICKT' || a.phase === 'KEINE_ANTWORT') {
        setze(a, 'FEHLER', 'fehler', TEXTE.KEINE_ANTWORT);
      }
    });

    wc.on('render-process-gone', () => {
      if (aktuell !== a) return;
      verwirfDaten(a);
      setze(a, 'FEHLER', 'fehler', TEXTE.ABGESTUERZT);
    });
  }

  /** Zugangsdaten wegwerfen, ohne dass sie benutzt wurden. Danach wird nichts mehr ausgefüllt. */
  function verwirfDaten(a) {
    clearTimeout(a.timer);
    a.timer = null;
    clearTimeout(a.antwortTimer);
    a.antwortTimer = null;
    if (a.daten) {
      a.daten.u = '';
      a.daten.p = '';
    }
    a.daten = null;
    a.eingefuegt = true;
  }

  /**
   * Öffnet das ByCS-Fenster für eine gescannte Karte.
   * @param {{u: string, p: string}} daten Zugangsdaten (werden hier übernommen; der Aufrufer behält nichts)
   * @param {{url: string, name: string}} ziel
   * @param {{ herkunft?: 'karte'|'bildzeichen' }} [opt] woher die Zugangsdaten kommen (nur für die Meldungen)
   */
  function starte(daten, ziel, { herkunft = 'karte' } = {}) {
    if (aktuell) throw new Error('Es ist bereits ein ByCS-Fenster geöffnet.');
    if (!daten || typeof daten.u !== 'string' || typeof daten.p !== 'string' || !daten.u || !daten.p) {
      throw new Error('Zugangsdaten fehlen.');
    }
    if (!ziel || !istByCSAdresse(ziel.url)) throw new Error('Unbekanntes Ziel.');

    // Name OHNE "persist:" -> die Sitzung lebt nur im Arbeitsspeicher. Jeder Scan bekommt eine neue.
    const partition = `bycs-scan-${Date.now().toString(36)}-${randomBytes(8).toString('hex')}`;
    const ses = session.fromPartition(partition);
    sperreBerechtigungen(ses);

    const haupt = new BrowserWindow({
      width: 1200,
      height: 860,
      minWidth: 480,
      minHeight: 400,
      show: umgebung.fensterZeigen,
      title: ziel.name,
      backgroundColor: '#ffffff',
      webPreferences: sichereWebEinstellungen(ses),
    });

    const a = {
      nr: ++zaehler,
      partition,
      ses,
      haupt,
      fenster: new Set([haupt]),
      daten: { u: daten.u, p: daten.p },
      herkunft: herkunft === 'bildzeichen' ? 'bildzeichen' : 'karte',
      beispielKonto: istBeispielKonto(daten.u),
      eingefuegt: false,
      eingefuegtInDokument: -1,
      dokumentNr: 0,
      fertigGeladen: false,
      phase: 'LAEDT',
      art: 'info',
      meldung: TEXTE.LAEDT,
      timer: null,
      antwortTimer: null,
    };
    aktuell = a;
    letzteMeldung = { art: 'info', meldung: '' };

    bewache(haupt, a);
    beobachteHauptfenster(a);
    haupt.on('closed', () => {
      a.fenster.delete(haupt);
      if (aktuell === a) void beende('FENSTER_GESCHLOSSEN');
    });

    a.timer = setTimeout(() => {
      if (aktuell !== a || a.eingefuegt) return;
      verwirfDaten(a);
      setze(a, 'FEHLER', 'fehler', TEXTE.ZEIT_ABGELAUFEN);
    }, wartezeitMs);

    protokoll(`Anmeldung ${a.nr}: Fenster geöffnet`);
    beiAenderung();
    haupt.loadURL(ziel.url).catch(() => { /* Fehler meldet "did-fail-load" */ });
    return { nr: a.nr, partition };
  }

  /**
   * Schließt alle Fenster der Anmeldung und löscht die Daten der Sitzung.
   * @param {'ABMELDEN'|'FENSTER_GESCHLOSSEN'|'FREMDE_SEITE'|'BEENDEN'} grund
   * @returns {Promise<boolean>} true, wenn es etwas zu schließen gab
   */
  async function beende(grund = 'ABMELDEN') {
    const a = aktuell;
    if (!a) {
      await aufraeumen;
      return false;
    }
    aktuell = null;
    verwirfDaten(a);
    for (const fenster of [...a.fenster]) {
      try { if (!fenster.isDestroyed()) fenster.destroy(); } catch { /* schon weg */ }
    }
    a.fenster.clear();
    letzteMeldung = grund === 'FREMDE_SEITE' ? { art: 'fehler', meldung: TEXTE.FREMDE_SEITE }
      : grund === 'FENSTER_GESCHLOSSEN' ? { art: 'info', meldung: TEXTE.FENSTER_ZU }
        : { art: 'info', meldung: TEXTE.ABGEMELDET };
    protokoll(`Anmeldung ${a.nr}: beendet (${grund})`);
    beiAenderung();
    aufraeumen = aufraeumen.then(() => loescheSitzungsdaten(a.ses));
    await aufraeumen;
    return true;
  }

  /** Stand für die Oberfläche – enthält nie Zugangsdaten. */
  function zustand() {
    if (!aktuell) return { offen: false, phase: 'KEINE', art: letzteMeldung.art, meldung: letzteMeldung.meldung };
    return { offen: true, phase: aktuell.phase, art: aktuell.art, meldung: aktuell.meldung };
  }

  return {
    starte,
    beende,
    zustand,
    istOffen: () => aktuell !== null,
    /** Gehört dieses Fenster zur laufenden Anmeldung? (für "Zurück"/"Vorwärts" im Menü) */
    gehoertDazu: (fenster) => !!aktuell && aktuell.fenster.has(fenster),
    /** Nur für Prüfungen: Einblick ohne Zugangsdaten. */
    einblick: () => (aktuell ? {
      nr: aktuell.nr,
      partition: aktuell.partition,
      phase: aktuell.phase,
      eingefuegt: aktuell.eingefuegt,
      datenImSpeicher: aktuell.daten !== null,
      fenster: aktuell.fenster.size,
      herkunft: aktuell.herkunft,
    } : null),
    aktuelleSitzung: () => (aktuell ? aktuell.ses : null),
    aktuellesFenster: () => (aktuell ? aktuell.haupt : null),
  };
}
