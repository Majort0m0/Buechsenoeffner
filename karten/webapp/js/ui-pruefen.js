// Bereich "Karte prüfen": Karte mit der Kamera (oder aus einem Foto) lesen und mit dem Schul-Schlüssel öffnen.
// Angezeigt wird die Kennung; das Passwort bleibt verdeckt und erscheint nur, solange der Knopf gedrückt wird.

import { $, zeigeMeldung } from './hilfen.js';
import { zustand, beiAenderung } from './zustand.js';
import { entschluesseln, istKartenText, fromBase64Url, KartenFehler, PREFIX } from './bycs-karte.js';
import { erstelleKameraLeser, leseBilddatei, kameraMeldung, ladeJsQR } from './scanner.js';

const PUNKTE = '•'.repeat(10);
const LESER_FEHLT = 'Der QR-Leser konnte nicht geladen werden. Bitte prüfen Sie die Verbindung zum Webserver und laden Sie die Seite neu.';

/** Inhalt der zuletzt gelesenen Karte – nur im Arbeitsspeicher, wird beim nächsten Schritt verworfen. */
let gelesen = null;
let leser = null;
let verbergeZeit = null;
/** Zählt mit: Kommt während des Entschlüsselns schon die nächste Karte (oder wird verworfen), zählt nur der neueste Stand. */
let auswertung = 0;

const status = (text, art = '') => zeigeMeldung($('#pruefen-status'), text, art);

/** Schlüssel-Kennung, die auf der Karte steht (die ersten zwei Bytes – nicht geheim). */
function kennungDerKarte(text) {
  try {
    const bytes = fromBase64Url(text.trim().slice(PREFIX.length));
    if (bytes.length < 2) return null;
    return Array.from(bytes.slice(0, 2), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  } catch {
    return null;
  }
}

function verbergePasswort() {
  clearTimeout(verbergeZeit);
  $('#pruefen-passwort').textContent = gelesen ? PUNKTE : '';
  $('#pruefen-halten').classList.remove('aktiv');
}

function zeigePasswort() {
  if (!gelesen) return;
  $('#pruefen-passwort').textContent = gelesen.p;
  $('#pruefen-halten').classList.add('aktiv');
  clearTimeout(verbergeZeit);
  verbergeZeit = setTimeout(verbergePasswort, 15_000); // Sicherheitsnetz, falls das Loslassen nicht ankommt
}

function verwerfe() {
  auswertung++; // eine noch laufende Auswertung darf nichts mehr anzeigen
  gelesen = null;
  verbergePasswort();
  $('#pruefen-kennung').textContent = '';
  $('#pruefen-schluessel').textContent = '';
  $('#pruefen-daten').hidden = true;
  const kasten = $('#pruefen-ergebnis');
  kasten.hidden = true;
  kasten.classList.remove('gut', 'schlecht');
  kasten.dataset.ergebnis = '';
}

function zeigeUrteil(gut, code, text) {
  const kasten = $('#pruefen-ergebnis');
  kasten.hidden = false;
  kasten.classList.toggle('gut', gut);
  kasten.classList.toggle('schlecht', !gut);
  kasten.dataset.ergebnis = code;
  $('#pruefen-urteil').textContent = text;
  $('#pruefen-weiter').hidden = !(leser && leser.laeuft());
}

/** Gelesenen QR-Text beurteilen und das Ergebnis zeigen. */
async function werteAus(text) {
  verwerfe();
  const meine = auswertung;
  if (!istKartenText(text)) {
    zeigeUrteil(false, 'KEIN_BYCS_CODE', 'Das ist ein QR-Code, aber keine Anmeldekarte.');
    return;
  }
  const aufKarte = kennungDerKarte(text);
  if (!zustand.schluessel) {
    zeigeUrteil(false, 'KEIN_SCHLUESSEL', `Das ist eine Anmeldekarte${aufKarte ? ` (Schlüssel-Kennung ${aufKarte})` : ''}. Um sie zu prüfen, laden Sie bitte zuerst den Schul-Schlüssel.`);
    return;
  }
  try {
    const daten = await entschluesseln(text, zustand.schluessel);
    if (meine !== auswertung) return;
    gelesen = daten;
    $('#pruefen-kennung').textContent = daten.u;
    $('#pruefen-schluessel').textContent = `${zustand.schluesselKennung} – passt zum geladenen Schul-Schlüssel`;
    $('#pruefen-daten').hidden = false;
    verbergePasswort();
    zeigeUrteil(true, 'OK', 'Die Karte ist in Ordnung und gut lesbar.');
  } catch (e) {
    if (meine !== auswertung) return;
    const code = e instanceof KartenFehler ? e.code : 'FEHLER';
    const meldungen = {
      ANDERER_SCHLUESSEL: `Diese Karte gehört zu einem anderen Schul-Schlüssel${aufKarte ? ` (auf der Karte: ${aufKarte}, geladen: ${zustand.schluesselKennung})` : ''}. Mit dem geladenen Schlüssel lässt sie sich nicht öffnen.`,
      BESCHAEDIGT: 'Die Karte wurde nicht vollständig gelesen oder ist beschädigt. Bitte noch einmal ruhig vor die Kamera halten.',
      INHALT_UNGUELTIG: 'Die Karte ließ sich öffnen, enthält aber keine gültigen Zugangsdaten. Bitte erstellen Sie die Karte neu.',
      SCHLUESSEL_UNGUELTIG: 'Der geladene Schul-Schlüssel ist ungültig. Bitte laden Sie ihn neu.',
    };
    zeigeUrteil(false, code, meldungen[code] ?? 'Die Karte konnte nicht geprüft werden.');
  }
}

function zeigeKameraZustand() {
  const an = Boolean(leser && leser.laeuft());
  $('#pruefen-start').hidden = an;
  $('#pruefen-stopp').hidden = !an;
  $('#pruefen-buehne').hidden = !an;
  $('#pruefen-wechseln').hidden = !(an && leser.mehrereKameras());
  document.documentElement.dataset.kamera = an ? 'an' : 'aus';
}

function stoppeKamera() {
  if (leser) leser.stopp();
  zeigeKameraZustand();
}

async function starteKamera(wechsel = false) {
  verwerfe();
  status('Kamera wird gestartet …');
  document.documentElement.dataset.kamera = 'startet';
  let laeuft;
  try {
    laeuft = wechsel ? await leser.wechsle() : await leser.start();
  } catch (e) {
    leser.stopp();
    status(e && e.name === 'LeserFehlt' ? LESER_FEHLT
      : e && e.name === 'NichtVerfuegbar' ? 'In diesem Browser lässt sich die Kamera hier nicht verwenden. Sie können stattdessen ein Foto der Karte auswählen.'
        : kameraMeldung(e), 'warnung');
    zeigeKameraZustand();
    return;
  }
  // false heißt: Dieser Start wurde inzwischen überholt (gestoppt oder neu gestartet) – dann bestimmt der neuere Vorgang die Anzeige.
  if (!laeuft) return;
  status('Halten Sie die Karte so vor die Kamera, dass der QR-Code im hellen Rahmen liegt.');
  zeigeKameraZustand();
}

export function init() {
  leser = erstelleKameraLeser($('#pruefen-video'), async (text) => {
    await werteAus(text);
    if (leser.laeuft()) status('Sie können gleich die nächste Karte vor die Kamera halten.');
  });

  $('#pruefen-start').addEventListener('click', () => starteKamera());
  $('#pruefen-stopp').addEventListener('click', () => { stoppeKamera(); status(''); });
  $('#pruefen-wechseln').addEventListener('click', () => starteKamera(true));
  $('#pruefen-weiter').addEventListener('click', () => {
    verwerfe();
    if (leser.laeuft()) {
      leser.weiter();
      status('Halten Sie die nächste Karte vor die Kamera.');
    }
  });

  $('#pruefen-bild').addEventListener('change', async (e) => {
    const datei = e.target.files?.[0];
    e.target.value = '';
    if (!datei) return;
    verwerfe();
    status('Das Foto wird ausgewertet …');
    let text = null;
    try {
      text = await leseBilddatei(datei);
    } catch (fehler) {
      if (fehler && fehler.name === 'LeserFehlt') { status(LESER_FEHLT, 'warnung'); return; }
      text = null;
    }
    if (text === null) {
      status('In diesem Bild wurde kein QR-Code gefunden. Bitte ein schärferes Foto wählen, auf dem die Karte groß und gerade zu sehen ist.', 'warnung');
      return;
    }
    status('');
    await werteAus(text);
  });

  // Passwort nur zeigen, solange der Knopf gedrückt ist (Maus, Finger oder Leertaste)
  const halten = $('#pruefen-halten');
  halten.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { halten.setPointerCapture(e.pointerId); } catch { /* nicht nötig */ }
    zeigePasswort();
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) halten.addEventListener(name, verbergePasswort);
  halten.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); zeigePasswort(); }
  });
  halten.addEventListener('keyup', verbergePasswort);
  halten.addEventListener('contextmenu', (e) => e.preventDefault());

  // Kamera und gelesene Daten nicht "im Hintergrund" weiterlaufen lassen
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    const warAn = document.documentElement.dataset.kamera !== 'aus';
    verbergePasswort();
    stoppeKamera();
    if (warAn) status('Die Kamera wurde ausgeschaltet, solange die Seite nicht zu sehen war. Mit „Kamera starten“ geht es weiter.');
  });
  document.addEventListener('reiterwechsel', (e) => {
    if (e.detail !== 'pruefen') { stoppeKamera(); verwerfe(); status(''); }
  });
  window.addEventListener('pagehide', () => { stoppeKamera(); verwerfe(); });
  beiAenderung((thema) => { if (thema === 'schluessel') verwerfe(); });

  // Den QR-Leser kurz nach dem Start im Hintergrund holen: Danach lassen sich Karten auch dann prüfen,
  // wenn die Verbindung zum Webserver zwischendurch abreißt. (Misslingt es, wird es bei Bedarf erneut versucht.)
  setTimeout(() => { ladeJsQR().catch(() => {}); }, 1500);

  zeigeKameraZustand();
}
