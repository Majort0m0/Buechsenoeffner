// Bereich "Schul-Schlüssel": erzeugen, laden, anzeigen, kopieren, herunterladen, im Browser merken.

import { $, kopiere, ladeHerunter, zeigeMeldung, verdecke } from './hilfen.js';
import { zustand, beiAenderung } from './zustand.js';
import {
  erzeugeSchluessel, setzeSchluessel, entferneSchluessel, findeSchluessel, speichereImBrowser, darfImBrowserSpeichern,
  istImBrowserGespeichert, markiereGesichert, istDateiDesGeladenenSchluessels, schluesselDateiname, schluesselDateiInhalt,
  gehtBeimSchliessenVerloren,
} from './schluessel.js';

const PUNKTE = '•'.repeat(43);
const UNGUELTIG = 'Das ist kein gültiger Schul-Schlüssel. Er besteht aus genau 43 Zeichen (Buchstaben, Ziffern, Bindestrich und Unterstrich).';
let sichtbar = false;

const status = (text, art = '') => zeigeMeldung($('#schluessel-status'), text, art);
const fehler = (text) => zeigeMeldung($('#schluessel-fehler'), text, 'fehler');

function schluesselDatei() {
  return new File([schluesselDateiInhalt()], schluesselDateiname(), { type: 'text/plain' });
}

function kannTeilen() {
  try {
    return typeof navigator.canShare === 'function' && typeof navigator.share === 'function'
      && navigator.canShare({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] });
  } catch { return false; }
}

function zeige() {
  const da = Boolean(zustand.schluessel);
  if (!da) sichtbar = false;
  $('#schluessel-leer').hidden = da;
  $('#schluessel-da').hidden = !da;
  if (da) schliesseNeuFrage();
  $('#schluessel-kennung').textContent = zustand.schluesselKennung ?? '';
  $('#schluessel-ungesichert').hidden = !zustand.schluesselUngesichert;
  $('#schluessel-bestaetigen').hidden = !zustand.schluesselUngesichert;
  $('#schluessel-merken').checked = da && istImBrowserGespeichert();
  $('#schluessel-anzeige').textContent = da && sichtbar ? zustand.schluessel : PUNKTE;
  const zeigen = $('#schluessel-zeigen');
  zeigen.textContent = sichtbar ? 'Verbergen' : 'Anzeigen';
  zeigen.setAttribute('aria-pressed', String(sichtbar));
  $('#schluessel-teilen').hidden = !(da && kannTeilen());

  const chip = $('#schluessel-chip');
  chip.textContent = da ? `Schul-Schlüssel ${zustand.schluesselKennung} geladen` : 'Kein Schul-Schlüssel geladen';
  chip.classList.toggle('da', da);
  chip.classList.toggle('fehlt', !da);

  // nur die ungefährliche Kennung – praktisch für Stylesheet und Tests
  document.documentElement.dataset.schluessel = zustand.schluesselKennung ?? '';
}

async function uebernimm(text) {
  const schluessel = findeSchluessel(text);
  if (!schluessel || !(await setzeSchluessel(schluessel))) {
    fehler(UNGUELTIG);
    return false;
  }
  fehler('');
  $('#schluessel-eingabe').value = '';
  status(`Schlüssel geladen (Kennung ${zustand.schluesselKennung}).`, 'ok');
  return true;
}

/** Rückfrage "Wirklich einen neuen Schul-Schlüssel erzeugen?" zeigen oder schließen. */
function schliesseNeuFrage() {
  $('#schluessel-neu-frage').hidden = true;
  $('#schluessel-neu').setAttribute('aria-expanded', 'false');
}

/** Satz für Meldungen: Solange der Schlüssel als ungesichert gilt, muss die Lehrkraft die Sicherung noch bestätigen. */
const nochBestaetigen = () => (zustand.schluesselUngesichert ? ' Bestätigen Sie es danach hier unten.' : '');

/** Nach dem Start: Ein im Browser gespeicherter Schlüssel wurde geladen – deutlich sagen, welcher. */
export function meldeAusBrowserGeladen() {
  status(`Der Schul-Schlüssel ${zustand.schluesselKennung} wurde aus dem Speicher dieses Browsers geladen. Bitte prüfen Sie, `
    + 'ob das die Schlüssel-Kennung Ihrer Schule ist. Wenn nicht: „Schlüssel von dieser Seite entfernen“ und die Schlüssel-Datei laden.');
}

export function init({ geheZu }) {
  $('#schluessel-chip').addEventListener('click', () => geheZu('schluessel'));

  // Ein neuer Schlüssel nur nach Rückfrage: Hat die Schule schon einen, passen neue Karten nicht zu den eingerichteten Geräten.
  $('#schluessel-neu').addEventListener('click', () => {
    $('#schluessel-neu-frage').hidden = false;
    $('#schluessel-neu').setAttribute('aria-expanded', 'true');
    $('#schluessel-neu-nein').focus();
  });
  $('#schluessel-neu-nein').addEventListener('click', () => {
    schliesseNeuFrage();
    $('#schluessel-neu').focus();
  });
  $('#schluessel-neu-ja').addEventListener('click', async () => {
    schliesseNeuFrage();
    await erzeugeSchluessel();
    fehler('');
    status('Der neue Schul-Schlüssel ist fertig. Bitte sichern Sie ihn jetzt als Datei.', 'ok');
  });

  const eingabe = $('#schluessel-eingabe');
  verdecke(eingabe); // das Feld zeigt Punkte statt Zeichen
  $('#schluessel-uebernehmen').addEventListener('click', () => uebernimm(eingabe.value));
  eingabe.addEventListener('keydown', (e) => { if (e.key === 'Enter') uebernimm(eingabe.value); });

  $('#schluessel-datei').addEventListener('change', async (e) => {
    const datei = e.target.files?.[0];
    e.target.value = '';
    if (!datei) return;
    if (datei.size > 20_000) { fehler('Das ist keine Schlüssel-Datei (die Datei ist zu groß).'); return; }
    let text = '';
    try { text = await datei.text(); } catch { text = ''; }
    await uebernimm(text);
  });

  $('#schluessel-zeigen').addEventListener('click', () => { sichtbar = !sichtbar; zeige(); });

  // Herunterladen, Kopieren und Teilen sagen nur, was angestoßen wurde: Ob die Datei wirklich angekommen ist
  // (Download blockiert? Nachfrage am iPad weggetippt?), kann die Seite nicht wissen. Als gesichert gilt der
  // Schlüssel erst, wenn die Lehrkraft es bestätigt – am besten, indem sie die Datei zur Kontrolle wieder auswählt.
  $('#schluessel-herunterladen').addEventListener('click', () => {
    if (!zustand.schluessel) return;
    ladeHerunter(schluesselDateiname(), schluesselDateiInhalt(), 'text/plain');
    status(`Der Download der Datei „${schluesselDateiname()}“ wurde gestartet. Bitte sehen Sie nach, ob sie angekommen ist `
      + `(meist im Ordner „Downloads“), und bewahren Sie sie sicher auf.${nochBestaetigen()}`);
  });

  $('#schluessel-kopieren').addEventListener('click', async () => {
    if (!zustand.schluessel) return;
    if (await kopiere(zustand.schluessel)) {
      status(`Der Schlüssel liegt in der Zwischenablage. Fügen Sie ihn jetzt an einem sicheren Ort ein (zum Beispiel im Passwort-Speicher der Schule).${nochBestaetigen()}`);
    } else {
      status('Kopieren hat nicht geklappt. Bitte „Anzeigen“ wählen und den Schlüssel von Hand markieren und kopieren – oder die Datei herunterladen.', 'warnung');
    }
  });

  $('#schluessel-teilen').addEventListener('click', async () => {
    if (!zustand.schluessel) return;
    try {
      await navigator.share({ files: [schluesselDatei()], title: 'Schul-Schlüssel' });
      status(`Der Schlüssel wurde weitergegeben. Bitte prüfen Sie, ob er dort angekommen ist.${nochBestaetigen()}`);
    } catch { /* abgebrochen – nichts zu tun */ }
  });

  $('#schluessel-kontrolle').addEventListener('change', async (e) => {
    const datei = e.target.files?.[0];
    e.target.value = '';
    if (!datei || !zustand.schluessel) return;
    let text = '';
    if (datei.size <= 20_000) {
      try { text = await datei.text(); } catch { text = ''; }
    }
    if (istDateiDesGeladenenSchluessels(text)) {
      markiereGesichert();
      status('Die Datei enthält genau diesen Schul-Schlüssel – sie ist richtig gespeichert. Bewahren Sie sie sicher auf.', 'ok');
    } else {
      status('Diese Datei enthält nicht den geladenen Schul-Schlüssel. Bitte wählen Sie die Datei, die Sie eben heruntergeladen haben – oder laden Sie sie noch einmal herunter.', 'warnung');
    }
  });

  $('#schluessel-gesichert').addEventListener('click', () => {
    if (!zustand.schluessel) return;
    markiereGesichert();
    status('Danke. Der Schlüssel gilt jetzt als gesichert.', 'ok');
  });

  // Im Browser speichern nur auf dem eigenen Computer (127.0.0.1) – auf einem Webserver stattdessen eine kurze Erklärung.
  const darfSpeichern = darfImBrowserSpeichern();
  $('#schluessel-merken-bereich').hidden = !darfSpeichern;
  $('#schluessel-merken-web').hidden = darfSpeichern;

  $('#schluessel-merken').addEventListener('change', (e) => {
    const an = e.target.checked;
    if (!speichereImBrowser(an)) {
      e.target.checked = false;
      status('Dieser Browser erlaubt das Speichern gerade nicht (zum Beispiel im privaten Modus).', 'warnung');
      return;
    }
    status(an
      ? 'Der Schlüssel ist jetzt in diesem Browser gespeichert und wird beim nächsten Öffnen automatisch geladen.'
      : 'Der Schlüssel ist nicht mehr in diesem Browser gespeichert.', an ? 'warnung' : 'ok');
  });

  $('#schluessel-entfernen').addEventListener('click', () => {
    if (zustand.schluesselUngesichert
      && !window.confirm('Dieser Schlüssel ist noch nirgends gesichert. Wenn Sie ihn entfernen, lassen sich Karten, die damit erstellt wurden, nicht mehr verwenden.\n\nWirklich entfernen?')) return;
    entferneSchluessel();
    status('');
  });

  // Warnen, bevor ein neuer Schlüssel, den es sonst nirgends gibt, durch Schließen der Seite verloren geht.
  window.addEventListener('beforeunload', (e) => {
    if (!gehtBeimSchliessenVerloren()) return;
    e.preventDefault();
    e.returnValue = '';
  });

  beiAenderung((thema) => { if (thema === 'schluessel') zeige(); });
  zeige();
}
