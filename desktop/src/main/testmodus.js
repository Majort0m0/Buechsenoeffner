// Prüfbetrieb für die automatischen Tests.
//
// Diese Datei wird nur geladen, wenn das Programm NICHT fertig gebaut ist und die Umgebungsvariable
// BYCS_TESTMODUS=1 gesetzt ist. Ins fertige Programm wird sie gar nicht erst eingepackt.
//
// Im Prüfbetrieb gilt:
//   - Es gibt KEIN Internet: Jede https-/http-Anfrage wird hier im Programm beantwortet (mit dem
//     Nachbau der ByCS-Anmeldeseite aus test/fixtures). Zusätzlich lassen sich keine Rechnernamen
//     mehr auflösen – selbst eine Anfrage, die an dieser Stelle vorbeikäme, erreicht keinen Server.
//   - Kein Fenster wird sichtbar, im Dock erscheint nichts.
//   - Der Datenordner ist ein eigener Ordner (BYCS_TEST_USERDATA), nie der echte.
//   - Der Schlüsselbund des Benutzers wird nicht angefasst (Nachbau-Schlüsselbund von Chromium).
//   - Die Kamera ist eine Datei (BYCS_TEST_KAMERA_DATEI) oder ein künstliches Testbild
//     (BYCS_TEST_KAMERA_ANZAHL=2: zwei künstliche Kameras zur Auswahl). BYCS_TEST_KAMERA_ANZAHL=0
//     spielt einen Computer OHNE Kamera (es gibt dann gar kein Kamera-Gerät – auch nicht das echte).
//   - Bildzeichen-Anmeldung: Die Wartezeiten lassen sich verkürzen (BYCS_TEST_KIND_WARTEN_MS,
//     BYCS_TEST_PIN_SPERRE_MS). Jede Antwort an das Startfenster wird aufgezeichnet (T.antworten),
//     damit die Tests prüfen können, dass nie eine Kennung, Karte oder ein richtiges Bildzeichen darin steht.
//   - "Im Browser öffnen" öffnet nichts, sondern wird nur aufgezeichnet.
//
// Einzige Ausnahme vom ersten Punkt: die EINE echte Probe-Anmeldung von Hand (test/live-anmeldung.mjs).
// Nur dieses Skript setzt BYCS_TEST_ECHTES_NETZ; dann bleibt das Internet erreichbar, alles andere
// (unsichtbare Fenster, eigener Datenordner, unberührter Schlüsselbund) gilt weiter. Die
// automatischen Tests können diese Ausnahme nicht einschalten (siehe test/hilfe.mjs).

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HIER = path.dirname(fileURLToPath(import.meta.url));
const NACHBAU = readFileSync(path.resolve(HIER, '..', '..', '..', 'test', 'fixtures', 'anmeldeseite.html'), 'utf8');

export const ANMELDE_URL = 'https://auth.bycs.de/realms/bycs/protocol/openid-connect/auth?client_id=test&response_type=code';
export const ZIEL_NACH_ANMELDUNG = 'https://lernplattform.bycs.de/my/courses.php';
const aktionsUrl = (nr) => `https://auth.bycs.de/realms/bycs/login-actions/authenticate?session_code=PRUEF${nr}&execution=E1&tab_id=T1`;

const FEHLER_HTML = '<span id="input-error" aria-live="polite">Ungültige Kennung oder ungültiges Passwort.</span>';

const html = (inhalt, kopf = {}) => new Response(inhalt, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', ...kopf } });
const umleitung = (ziel) => new Response(null, { status: 302, headers: { location: ziel } });
const seite = (titel, rumpf = '') => html(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${titel}</title></head><body><h1 id="titel">${titel}</h1>${rumpf}</body></html>`);
const anmeldeseite = (aktion, fehler = '', { schonMarkiert = false } = {}) => html(NACHBAU.replace('__ACTION__', aktion).replace('<!--FEHLER-->', fehler)
  .replace('id="kc-form-login"', schonMarkiert ? 'id="kc-form-login" data-bycs-karte="abgeschickt"' : 'id="kc-form-login"'));
const FEHLERSEITE = '<div id="kc-error-message"><p class="instruction">Die Sitzung ist abgelaufen. Bitte melden Sie sich erneut an.</p></div>';
const pausiere = (ms) => new Promise((fertig) => { setTimeout(fertig, ms); });

const KURS_SEITE = `
  <p id="angekommen">Nachbau der Lernplattform</p>
  <a id="link-bycs" href="https://mebis.bycs.de/seite">andere ByCS-Seite</a>
  <a id="link-fremd" href="https://example.org/fremd">fremde Seite</a>
  <a id="link-http" href="http://lernplattform.bycs.de/unverschluesselt">ohne https</a>
  <a id="link-umleitung" href="/weiter-fremd">Umleitung nach draußen</a>
  <a id="link-fremd-neu" href="https://example.org/neues-fenster" target="_blank">fremde Seite, neues Fenster</a>
  <a id="link-bycs-neu" href="https://drive.bycs.de/neues-fenster" target="_blank">ByCS-Seite, neues Fenster</a>
  <script>
    document.cookie = 'NachbauSitzung=' + Date.now() + '; path=/; Secure';
    try { localStorage.setItem('nachbau', 'angemeldet'); } catch (e) {}
  </script>`;

/**
 * @param {{ app: import('electron').App, umgebung: object }} abh
 */
export async function richteTestmodusEin({ app, umgebung }) {
  const datenOrdner = process.env.BYCS_TEST_USERDATA;
  if (!datenOrdner || !path.isAbsolute(datenOrdner)) {
    console.error('[Prüfbetrieb] BYCS_TEST_USERDATA fehlt – Abbruch, damit der echte Datenordner unberührt bleibt.');
    app.exit(64);
    await new Promise(() => {});
  }
  app.setPath('userData', datenOrdner);
  app.dock?.hide();

  const echtesNetz = process.env.BYCS_TEST_ECHTES_NETZ === 'einmal-live';
  app.commandLine.appendSwitch('use-mock-keychain');
  if (!echtesNetz) app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ^NOTFOUND');
  // Künstliche Kamera(s) statt echter Geräte; BYCS_TEST_KAMERA_ANZAHL=2 ergibt zwei zur Auswahl,
  // BYCS_TEST_KAMERA_ANZAHL=0 gar keine (Computer ohne Kamera).
  const kameras = process.env.BYCS_TEST_KAMERA_ANZAHL === '0' ? 0 : Math.min(Number(process.env.BYCS_TEST_KAMERA_ANZAHL) || 1, 4);
  if (kameras !== 1) app.commandLine.appendSwitch('use-fake-device-for-media-stream', `device-count=${kameras}`);
  else app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  if (process.env.BYCS_TEST_KAMERA_DATEI) {
    app.commandLine.appendSwitch('use-file-for-fake-video-capture', process.env.BYCS_TEST_KAMERA_DATEI);
  }

  /** Alles, was die Tests abfragen. Liegt nur im Arbeitsspeicher, wird nie ausgegeben. */
  const T = {
    /** Jede Anfrage, die eine Seite gestellt hat: { sitzung, methode, url, body? } */
    anfragen: [],
    /** Adressen, die an den normalen Browser gegangen wären. */
    extern: [],
    /** Anlässe, zu denen das Startfenster nach vorn geholt worden wäre. */
    nachVorn: [],
    /** Jede Antwort des Hauptprogramms an das Startfenster: { kanal, antwort } (als JSON-Kopie). */
    antworten: [],
    /** Angelegte Sitzungen: { nr, gespeichert, speicherPfad } */
    sitzungen: [],
    sitzungsObjekte: [],
    /**
     * Wie sich der Nachbau verhält:
     *   start:        'UMLEITUNG' (wie echt: Lernplattform leitet zur Anmeldeseite) | 'FORMULAR' (Lernplattform
     *                 zeigt selbst ein Anmeldeformular) | 'FREMD' (Umleitung zu einem fremden Rechner) |
     *                 'ANDERER_BYCS_RECHNER' (Formular auf einem anderen ByCS-Rechner) | 'KEIN_FORMULAR' | 'NETZFEHLER' |
     *                 'SCHON_MARKIERT' (das Formular trägt schon die Markierung "abgeschickt" der Ausfüll-Regeln)
     *   fehlerVorher: Anmeldeseite zeigt schon beim ersten Öffnen eine Fehlermeldung
     *   nachAbsenden: 'ERFOLG' | 'FALSCH' (Anmeldeseite erscheint erneut mit Fehlermeldung) | 'ZWISCHENSCHRITT' |
     *                 'FEHLERSEITE' (Fehlerseite des Anmeldedienstes ohne Formular) | 'LANGSAM' (Erfolg erst nach verzoegerungMs)
     *   verzoegerungMs: Wartezeit für 'LANGSAM'
     */
    szenario: { start: 'UMLEITUNG', fehlerVorher: false, nachAbsenden: 'ERFOLG' },
    teile: null,
    /** true nur bei der einen echten Probe-Anmeldung von Hand – dann wird nichts abgefangen. */
    echtesNetz,
  };
  globalThis.__bycsTest = T;

  async function antworte(request, sitzung) {
    const url = new URL(request.url);
    const eintrag = { sitzung, methode: request.method, url: request.url };
    T.anfragen.push(eintrag);
    const s = T.szenario;

    if (url.protocol !== 'https:') return new Response('nur https', { status: 404 });

    if (request.method === 'POST') {
      try { eintrag.body = await request.text(); } catch { eintrag.body = null; }
      if (url.host !== 'auth.bycs.de') return seite('Formular an falschem Ort angekommen');
      if (s.nachAbsenden === 'FALSCH') return anmeldeseite(aktionsUrl(sitzung), FEHLER_HTML);
      if (s.nachAbsenden === 'ZWISCHENSCHRITT') return seite('Passwort aktualisieren', '<form id="kc-passwd-update-form"><input id="password-new" type="password"></form>');
      if (s.nachAbsenden === 'FEHLERSEITE') return seite('Fehler', FEHLERSEITE);
      if (s.nachAbsenden === 'LANGSAM') await pausiere(Math.min(Number(s.verzoegerungMs) || 0, 20_000));
      return umleitung(ZIEL_NACH_ANMELDUNG);
    }

    if ((url.host === 'lernplattform.bycs.de' || url.host === 'portal.bycs.de') && url.pathname === '/') {
      switch (s.start) {
        case 'FORMULAR': return anmeldeseite(aktionsUrl(sitzung));
        case 'SCHON_MARKIERT': return umleitung(`${ANMELDE_URL}&markiert=1`);
        case 'FREMD': return umleitung('https://auth.bycs.de.example.org/realms/bycs/anmeldung');
        case 'ANDERER_BYCS_RECHNER': return umleitung('https://auth-test.bycs.de/realms/bycs/anmeldung');
        case 'NETZFEHLER': return Response.error();
        default: return umleitung(ANMELDE_URL);
      }
    }
    if (url.host === 'auth.bycs.de') {
      if (s.start === 'KEIN_FORMULAR') return seite('Anmeldedienst ohne Formular');
      return anmeldeseite(aktionsUrl(sitzung), s.fehlerVorher ? FEHLER_HTML : '', { schonMarkiert: s.start === 'SCHON_MARKIERT' });
    }
    if (url.host === 'auth-test.bycs.de' || url.host === 'auth.bycs.de.example.org') {
      return anmeldeseite(`https://${url.host}/abschicken`);
    }
    if (url.host === 'lernplattform.bycs.de' && url.pathname === '/my/courses.php') return seite('Meine Kurse', KURS_SEITE);
    if (url.host === 'lernplattform.bycs.de' && url.pathname === '/weiter-fremd') return umleitung('https://example.org/umgeleitet');
    return seite(`Nachbau ${url.host}${url.pathname}`);
  }

  app.on('session-created', (ses) => {
    const nr = T.sitzungen.length;
    T.sitzungen.push({ nr, gespeichert: ses.isPersistent(), speicherPfad: ses.getStoragePath() });
    T.sitzungsObjekte.push(ses);
    if (echtesNetz) return;
    ses.protocol.handle('https', (request) => antworte(request, nr));
    ses.protocol.handle('http', (request) => {
      T.anfragen.push({ sitzung: nr, methode: request.method, url: request.url });
      return new Response('nur https', { status: 404 });
    });
  });

  umgebung.testmodus = true;
  umgebung.fensterZeigen = false;
  umgebung.oeffneExtern = async (url) => { T.extern.push(String(url)); };
  umgebung.startfensterNachVorn = (anlass) => { T.nachVorn.push(String(anlass)); };
  umgebung.kameraErlaubnis = async () => (process.env.BYCS_TEST_KAMERA_GESPERRT === '1' ? 'denied' : 'granted');
  umgebung.kameraStand = async () => (process.env.BYCS_TEST_KAMERA_GESPERRT === '1' ? 'gesperrt' : 'offen');
  umgebung.beobachteAntwort = (kanal, antwort) => {
    let kopie;
    try { kopie = JSON.parse(JSON.stringify(antwort ?? null)); } catch { kopie = '(nicht lesbar)'; }
    T.antworten.push({ kanal: String(kanal), antwort: kopie });
  };
  const zeiten = {};
  if (Number(process.env.BYCS_TEST_KIND_WARTEN_MS) > 0) zeiten.kindWartenMs = Number(process.env.BYCS_TEST_KIND_WARTEN_MS);
  if (Number(process.env.BYCS_TEST_PIN_SPERRE_MS) > 0) zeiten.pinSperreMs = Number(process.env.BYCS_TEST_PIN_SPERRE_MS);
  umgebung.bildzeichenZeiten = zeiten;
  umgebung.verbinde = (teile) => { T.teile = teile; };
  if (Number(process.env.BYCS_TEST_WARTEZEIT_MS) > 0) umgebung.wartezeitMs = Number(process.env.BYCS_TEST_WARTEZEIT_MS);
  if (Number(process.env.BYCS_TEST_ANTWORTFRIST_MS) > 0) umgebung.antwortFristMs = Number(process.env.BYCS_TEST_ANTWORTFRIST_MS);
  if (process.env.BYCS_TEST_OHNE_TRESOR === '1') {
    // So verhält sich ein Computer ohne sicheren Speicher.
    umgebung.sichererSpeicher = {
      isAsyncEncryptionAvailable: async () => false,
      isEncryptionAvailable: () => false,
    };
  }
}
