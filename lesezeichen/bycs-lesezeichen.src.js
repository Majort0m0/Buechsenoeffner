// ByCS-Anmeldung mit QR-Karte als Lesezeichen ("Bookmarklet") – PROTOTYP zur Machbarkeitsstudie.
// Die Einschätzung, ob man das einer Schule anbieten sollte, steht in BEWERTUNG.md.
//
// Das hier ist der lesbare Quelltext. Daraus baut `erzeuge-lesezeichen.mjs` eine einzige lange
// Zeile, die als Adresse eines Lesezeichens gespeichert wird. Klickt man das Lesezeichen an,
// während die ByCS-Anmeldeseite offen ist, läuft dieses Programm IN der Anmeldeseite:
//
//   1. Prüfen: Ist das wirklich die Anmeldeseite, ist das Formular da, zeigt sie keinen Fehler?
//   2. Fenster mit Kamerabild einblenden (die Kamera wird für die Adresse auth.bycs.de erfragt).
//   3. QR-Karte lesen – mit dem eingebauten Leser des Browsers, wo es einen gibt, sonst mit dem
//      mitgelieferten Leser (Bibliothek "qr", steckt komplett im Lesezeichen).
//   4. Karte mit dem Schul-Schlüssel entschlüsseln (gleiches Format wie überall: shared/bycs-karte.js).
//   5. Kamera aus, Formular ausfüllen und GENAU EINMAL abschicken (shared/login-fill.js).
//
// Drei Dinge, die man wissen muss:
//   - Der Schul-Schlüssel steht im Klartext im Lesezeichen (siehe __SCHUL_SCHLUESSEL__ unten).
//   - Der Erzeuger setzt VOR dieses Programm eine Wächter-Zeile: Auf jeder anderen Seite als
//     https://auth.bycs.de erscheint nur ein Hinweis, und es wird nichts von diesem Programm
//     ausgeführt (siehe `waechterZeile` in erzeuge-lesezeichen.mjs).
//   - Das ganze Lesezeichen läuft im "strengen Modus". Ohne ihn konnte eine fremde Seite über ihre
//     eigene alert-Funktion den Quelltext samt Schlüssel herauslesen (nachgewiesen, siehe Tests).
//   Auf der echten Anmeldeseite gilt dagegen: Jedes Skript, das auth.bycs.de selbst lädt, sieht alles,
//   was dieses Programm tut – auch den Schlüssel. Das lässt sich bei einem Lesezeichen nicht verhindern.
//
// Es wird nichts nachgeladen und nichts verschickt – außer dem einen Absenden des Formulars
// an den ByCS-Anmeldedienst. Zugangsdaten und Schlüssel werden nie protokolliert.

import { entschluesseln, istKartenText, KartenFehler } from '../shared/bycs-karte.js';
import { fuelleAnmeldung, LOGIN_HOST, SELEKTOREN } from '../shared/login-fill.js';
import decodeQR from 'qr/decode.js';

// Diese drei Platzhalter ersetzt der Erzeuger beim Bauen.
/* global __SCHUL_SCHLUESSEL__, __SCHLUESSEL_KENNUNG__, __WARTEZEIT_MS__ */
const SCHLUESSEL = __SCHUL_SCHLUESSEL__; // der Schul-Schlüssel (43 Zeichen) – im Lesezeichen lesbar!
const KENNUNG = __SCHLUESSEL_KENNUNG__; // 4 Zeichen zum Vergleichen, verrät den Schlüssel nicht
const WARTEZEIT_MS = __WARTEZEIT_MS__; // so lange bleibt die Kamera höchstens an

const TAKT_MS = 120; // Abstand zwischen zwei Leseversuchen (etwa 8 pro Sekunde)
const MAX_KANTE = 1280; // größere Kamerabilder werden zum Lesen verkleinert
const MERKER = Symbol.for('bycs-lesezeichen'); // merkt sich pro Seite: läuft schon / schon abgeschickt

const T = {
  titel: 'Mit Karte anmelden',
  kameraStartet: 'Kamera wird gestartet … Falls der Browser fragt: die Kamera für auth.bycs.de erlauben.',
  halten: 'Karte ruhig vor die Kamera halten.',
  erfolg: 'Karte erkannt – die Anmeldung läuft …',
  abbrechen: 'Abbrechen',
  schliessen: 'Schließen',
  fuss: 'Schul-Schlüssel ',
  unlesbar: 'Die Karte konnte nicht gelesen werden.',
  zeitablauf: 'Es wurde keine Karte erkannt. Für einen neuen Versuch noch einmal auf das Lesezeichen klicken.',
  schonAbgeschickt: 'Die Anmeldung wurde auf dieser Seite bereits abgeschickt. Bitte einen Moment warten – oder die Seite neu laden.',
  keinFormular: 'Auf dieser Seite gibt es kein Anmeldeformular.',
  falschesZiel: 'Das Anmeldeformular führt nicht zum ByCS-Anmeldedienst. Es wird nichts ausgefüllt.',
  fehlerAngezeigt: (text) => `Die Anmeldeseite zeigt eine Fehlermeldung: „${text}“ Deshalb wird jetzt nicht automatisch angemeldet, sonst könnte das Konto gesperrt werden. Bitte die Lehrkraft fragen.`,
  kameraVerboten: 'Die Kamera ist für diese Seite nicht freigegeben. Bitte neben der Adresszeile die Kamera für auth.bycs.de erlauben und noch einmal auf das Lesezeichen klicken.',
  kameraFehlt: 'An diesem Gerät wurde keine Kamera gefunden.',
  kameraBelegt: 'Die Kamera wird gerade von einem anderen Programm verwendet.',
  kameraGehtNicht: 'Die Kamera konnte nicht gestartet werden.',
  unerwartet: 'Es ist ein unerwarteter Fehler aufgetreten. Bitte die Seite neu laden und es noch einmal versuchen.',
};

const STIL = `
:host{all:initial}
dialog{position:fixed;inset:0;margin:auto;z-index:2147483647;box-sizing:border-box;width:min(92vw,460px);height:fit-content;padding:20px;border:0;border-radius:12px;background:#fff;color:#111;font:16px/1.4 system-ui,sans-serif;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.45)}
dialog::backdrop{background:rgba(0,0,0,.6)}
h1{margin:0 0 12px;font-size:20px}
video{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px;background:#000;transform:scaleX(-1)}
.status{min-height:2.8em;margin:12px 0;font-weight:600}
button{padding:8px 20px;border:1px solid #666;border-radius:8px;background:#eee;color:#111;font:inherit;cursor:pointer}
.fuss{margin:12px 0 0;font-size:12px;color:#555}
`;

const el = (art, klasse, text) => {
  const e = document.createElement(art);
  if (klasse) e.className = klasse;
  if (text) e.textContent = text;
  return e;
};

/**
 * Dieselben Prüfungen wie in fuelleAnmeldung() (shared/login-fill.js), aber ohne etwas auszufüllen.
 * So wird die Kamera gar nicht erst geöffnet, wenn sowieso nicht angemeldet werden darf.
 * Das ist nur eine Vorab-Prüfung: Entscheidend bleibt fuelleAnmeldung(), die nach dem Scannen alles
 * noch einmal prüft (die Seite könnte sich in der Zwischenzeit verändert haben).
 * (Die Regeln sind hier nachgebaut, weil shared/login-fill.js keine "nur prüfen"-Funktion anbietet.)
 * @returns {string|null} Meldung für den Bildschirm – oder null, wenn alles passt
 */
function hindernis() {
  const formular = document.querySelector(SELEKTOREN.formular);
  const kennung = document.querySelector(SELEKTOREN.kennung);
  const passwort = document.querySelector(SELEKTOREN.passwort);
  const knopf = document.querySelector(SELEKTOREN.knopf);
  if (!(formular instanceof HTMLFormElement) || !(kennung instanceof HTMLInputElement)
      || !(passwort instanceof HTMLInputElement) || !knopf
      || kennung.form !== formular || passwort.form !== formular || knopf.form !== formular) {
    return T.keinFormular;
  }
  if (formular.hasAttribute('data-bycs-karte')) return T.schonAbgeschickt;
  // Ziel und Methode über die Getter des Prototyps lesen (ein Feld namens "action" könnte sie verdecken),
  // relative Adressen gegen die Basis-Adresse der Seite auflösen – genau wie beim echten Abschicken.
  const lies = (name) => Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, name).get.call(formular);
  const sicher = (adresse) => {
    try { const z = new URL(adresse, document.baseURI); return z.protocol === 'https:' && z.host === LOGIN_HOST; }
    catch { return false; }
  };
  const zielOk = sicher(lies('action'))
    && (!knopf.hasAttribute('formaction') || sicher(knopf.getAttribute('formaction')));
  const methodeOk = lies('method') === 'post'
    && (!knopf.hasAttribute('formmethod') || String(knopf.getAttribute('formmethod')).trim().toLowerCase() === 'post');
  if (!zielOk || !methodeOk) return T.falschesZiel;
  const fehler = Array.from(document.querySelectorAll(SELEKTOREN.fehler))
    .map((e) => (e.innerText || e.textContent || '').trim()).filter(Boolean)[0];
  return fehler ? T.fehlerAngezeigt(fehler.slice(0, 200)) : null;
}

/** Baut das Fenster über der Seite. Eigener, abgeschotteter Bereich (Shadow DOM), nur Text – kein HTML aus fremder Quelle. */
function oeffneFenster(beimAbbrechen) {
  const wirt = el('div');
  wirt.id = 'bycs-lesezeichen';
  const wurzel = wirt.attachShadow({ mode: 'open' });
  const stil = el('style');
  stil.textContent = STIL;
  const dialog = el('dialog');
  dialog.setAttribute('aria-label', T.titel);
  const video = el('video');
  video.muted = true;
  video.playsInline = true;
  const status = el('p', 'status');
  status.setAttribute('aria-live', 'polite');
  const knopf = el('button', '', T.abbrechen);
  knopf.type = 'button';
  dialog.append(el('h1', '', T.titel), video, status, knopf, el('p', 'fuss', T.fuss + KENNUNG));
  wurzel.append(stil, dialog);
  knopf.addEventListener('click', beimAbbrechen);
  dialog.addEventListener('cancel', beimAbbrechen); // Esc-Taste
  (document.body || document.documentElement).append(wirt);
  // "Modal": Solange gelesen wird, kann niemand nebenbei das Formular bedienen.
  dialog.showModal();
  return {
    video,
    melde(text) { status.textContent = text; },
    /** Kamerabild ausblenden; das Fenster zeigt nur noch eine Meldung und "Schließen". */
    nurMeldung(text) {
      video.remove();
      status.textContent = text;
      knopf.textContent = T.schliessen;
      if (dialog.open) dialog.close(); // gibt die Seite wieder frei …
      dialog.show(); // … und zeigt die Meldung weiter an
    },
    entferne() { wirt.remove(); },
  };
}

function kameraMeldung(fehler) {
  const name = fehler && fehler.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return T.kameraVerboten;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return T.kameraFehlt;
  if (name === 'NotReadableError' || name === 'AbortError') return T.kameraBelegt;
  return T.kameraGehtNicht;
}

/** Eingebauter QR-Leser des Browsers – den gibt es nur in manchen Browsern (siehe BEWERTUNG.md). */
async function eingebauterLeser() {
  try {
    if (!('BarcodeDetector' in window)) return null;
    if (!(await window.BarcodeDetector.getSupportedFormats()).includes('qr_code')) return null;
    return new window.BarcodeDetector({ formats: ['qr_code'] });
  } catch {
    return null;
  }
}

async function starte() {
  const vorher = window[MERKER];
  if (vorher) {
    if (vorher.zustand === 'laeuft') return; // Fenster ist schon offen: zweiter Klick tut nichts
    vorher.schliesse();
    if (vorher.zustand === 'abgeschickt') {
      // Auf dieser Seite wurde schon abgeschickt: nie ein zweites Mal, nur ein Hinweis.
      const hinweis = oeffneFenster(() => hinweis.entferne());
      vorher.schliesse = () => hinweis.entferne();
      hinweis.nurMeldung(T.schonAbgeschickt);
      return;
    }
  }

  let aktiv = true; // false, sobald abgebrochen, fertig oder abgeschickt
  let kamera = null;
  let takt = 0;
  let frist = 0;
  let zuletztAbgelehnt = null; // derselbe unpassende Code wird nicht bei jedem Bild neu geprüft

  const haltAn = () => {
    aktiv = false;
    clearTimeout(takt);
    clearTimeout(frist);
    if (kamera) kamera.getTracks().forEach((spur) => spur.stop());
    kamera = null;
    fenster.video.srcObject = null;
  };
  const merker = {
    zustand: 'laeuft',
    schliesse() {
      haltAn();
      fenster.entferne();
      if (window[MERKER] === merker && merker.zustand !== 'abgeschickt') delete window[MERKER];
    },
  };
  const fenster = oeffneFenster(() => merker.schliesse());
  window[MERKER] = merker;
  /** Kamera aus, Meldung stehen lassen. */
  const endeMit = (text) => {
    haltAn();
    if (merker.zustand === 'laeuft') merker.zustand = 'fertig';
    fenster.nurMeldung(text);
  };

  try {
    const grund = hindernis();
    if (grund) return endeMit(grund);

    fenster.melde(T.kameraStartet);
    let strom;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('keine Kamera-Schnittstelle');
      strom = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } });
    } catch (fehler) {
      if (aktiv) endeMit(kameraMeldung(fehler));
      return;
    }
    if (!aktiv) { // während der Kamera-Frage abgebrochen
      strom.getTracks().forEach((spur) => spur.stop());
      return;
    }
    kamera = strom;
    fenster.video.srcObject = strom;
    await fenster.video.play().catch(() => {});
    if (!aktiv) return;
    fenster.melde(T.halten);
    frist = setTimeout(() => endeMit(T.zeitablauf), WARTEZEIT_MS);

    let eingebaut = await eingebauterLeser();
    const bild = el('canvas');
    const stift = bild.getContext('2d', { willReadFrequently: true });

    /** Liest einen QR-Text aus dem aktuellen Kamerabild – oder null. */
    const lies = async () => {
      const v = fenster.video;
      if (v.readyState < 2 || !v.videoWidth) return null;
      const faktor = Math.min(1, MAX_KANTE / Math.max(v.videoWidth, v.videoHeight));
      const breite = Math.round(v.videoWidth * faktor);
      const hoehe = Math.round(v.videoHeight * faktor);
      if (bild.width !== breite || bild.height !== hoehe) { bild.width = breite; bild.height = hoehe; }
      stift.drawImage(v, 0, 0, breite, hoehe);
      if (eingebaut) {
        try {
          const funde = (await eingebaut.detect(bild)).map((f) => f.rawValue);
          if (funde.length) return funde.find(istKartenText) || funde[0];
        } catch {
          eingebaut = null; // ab jetzt nur noch der mitgelieferte Leser
        }
      }
      try { return decodeQR(stift.getImageData(0, 0, breite, hoehe)); } catch { return null; } // "nichts gefunden" ist der Normalfall
    };

    /** Karte entschlüsseln und – nur bei Erfolg – genau einmal anmelden. */
    const verarbeite = async (text) => {
      if (text === zuletztAbgelehnt) return;
      let daten;
      try {
        daten = await entschluesseln(text, SCHLUESSEL);
      } catch (fehler) {
        zuletztAbgelehnt = text;
        if (aktiv) fenster.melde(fehler instanceof KartenFehler ? fehler.message : T.unlesbar);
        return;
      }
      if (!aktiv) return; // inzwischen abgebrochen: nichts ausfüllen
      haltAn(); // Kamera aus, bevor irgendetwas ausgefüllt wird
      merker.zustand = 'abgeschickt'; // ab hier auf dieser Seite nie wieder abschicken
      fenster.nurMeldung(T.erfolg); // gibt das Formular wieder frei
      // Hier wird alles noch einmal geprüft (die Seite kann sich seit dem Öffnen der Kamera verändert haben).
      const ergebnis = fuelleAnmeldung(daten.u, daten.p, LOGIN_HOST, SELEKTOREN);
      daten = null;
      if (!ergebnis.ok) {
        // Nichts abgeschickt (z. B. zeigt die Seite inzwischen einen Fehler) – außer bei einem
        // Skriptfehler, da ist es unklar; dann bleibt es sicherheitshalber bei "abgeschickt".
        if (ergebnis.status !== 'SKRIPTFEHLER') merker.zustand = 'fertig';
        fenster.melde({
          FALSCHE_SEITE: T.falschesZiel,
          KEIN_FORMULAR: T.keinFormular,
          SCHON_ABGESCHICKT: T.schonAbgeschickt,
          FEHLER_ANGEZEIGT: T.fehlerAngezeigt(ergebnis.meldung),
        }[ergebnis.status] || T.unerwartet);
      }
    };

    const schritt = async () => {
      if (!aktiv) return;
      try {
        const text = await lies();
        if (text != null && aktiv) await verarbeite(text);
      } catch {
        if (aktiv) endeMit(T.unerwartet);
      }
      if (aktiv) takt = setTimeout(schritt, TAKT_MS);
    };
    schritt();
  } catch {
    endeMit(T.unerwartet);
  }
}

starte();
