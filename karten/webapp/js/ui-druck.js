// Bereich "Drucken": Druckbogen aufbauen (A4, 2 × 5 Karten), Einstellungen, Vorschau, Druck starten.

import { $, entprellt, zeigeMeldung } from './hilfen.js';
import { zustand, melde, beiAenderung, druckbareListe, einzelErgibtKarte, kartenInhalt, listenKartenFuer } from './zustand.js';
import { baueBogen, bilderGeladen, brauchtBild, KARTEN_JE_SEITE, INHALTE } from './karte.js';
import { istBeispielKennung, BEISPIEL_TEXT } from './csv.js';

const BLATTBREITE_PX = 210 * 96 / 25.4; // 210 mm in Bildschirm-Pixeln
/** Zählt jede Änderung. Ein Aufbau, der mit einem älteren Stand begonnen hat, verwirft sein Ergebnis. */
let stand = 0;
/** Was zeigt der Bogen gerade? 'liste' | 'einzel' | null */
let gezeichneteQuelle = null;

/** Ergibt die einzelne Karte mit diesem Inhalt eine Karte? (Für Bildzeichen-Karten muss ein Bildzeichen gewählt sein.) */
const einzelDaFuer = (inhalt) => einzelErgibtKarte() && (!brauchtBild(inhalt) || zustand.einzel.bild != null);

/** Welche Quelle wird tatsächlich gedruckt? Ist die gewählte leer, die andere aber nicht, wird die andere genommen. */
function wirksameQuelle() {
  const listeDa = listenKartenFuer(kartenInhalt('liste')).length > 0;
  const einzelDa = einzelDaFuer(kartenInhalt('einzel'));
  if (zustand.druckQuelle === 'einzel') return einzelDa ? 'einzel' : listeDa ? 'liste' : null;
  return listeDa ? 'liste' : einzelDa ? 'einzel' : null;
}

/** Die Quelle, nach der sich die Auswahl "Was steht auf der Karte?" richtet (auch wenn gerade nichts druckbar ist). */
const anzeigeQuelle = () => wirksameQuelle() ?? zustand.druckQuelle;

function kartenFuerDruck() {
  const quelle = wirksameQuelle();
  if (quelle === 'liste') return listenKartenFuer(kartenInhalt('liste'));
  if (quelle === 'einzel') return [zustand.einzel];
  return [];
}

/** Hinweise rund um die Bildzeichen: Karten ohne Bildzeichen, noch nicht gespeicherte Zuteilung. */
function zeichneBildHinweis() {
  const quelle = anzeigeQuelle();
  const inhalt = kartenInhalt(quelle);
  const teile = [];
  if (brauchtBild(inhalt) && quelle === 'liste') {
    const ohne = druckbareListe().length - listenKartenFuer(inhalt).length;
    if (ohne) {
      teile.push(`${ohne} ${ohne === 1 ? 'Kind hat' : 'Kinder haben'} kein gültiges Bildzeichen – ${ohne === 1 ? 'seine Karte wird' : 'ihre Karten werden'} `
        + 'mit dieser Einstellung nicht gedruckt. Die Hinweise dazu stehen in der Klassenliste.');
    }
    const neu = zustand.bildzeichenUngespeichert;
    if (neu) {
      teile.push(`${neu} ${neu === 1 ? 'Kind hat sein Bildzeichen' : 'Kinder haben ihr Bildzeichen'} eben erst bekommen. Bitte speichern Sie im Bereich „Klassenliste“ `
        + 'die Klassenliste mit Bildzeichen – sonst zeigen spätere Nachdrucke und PC-Listen andere Bilder.');
    }
  }
  if (brauchtBild(inhalt) && quelle === 'einzel' && zustand.einzel.bild == null && einzelErgibtKarte()) {
    teile.push('Für die einzelne Karte ist kein Bildzeichen gewählt. Wählen Sie im Bereich „Einzelne Karte“ eines – oder stellen Sie oben „QR-Code“ ein.');
  }
  zeigeMeldung($('#druck-bild-hinweis'), teile.join(' '), 'warnung');
}

/** Stehen auf dem Bogen Konten aus der Beispiel-Datei? Die sind erfunden – mit diesen Karten kann man sich nicht anmelden. */
function zeichneBeispielHinweis() {
  const anzahl = kartenFuerDruck().filter((k) => istBeispielKennung(k.kennung)).length;
  const text = anzahl ? `Achtung: ${anzahl === 1 ? '1 Karte gehört' : `${anzahl} Karten gehören`} zu einem Konto aus der Beispiel-Datei. ${BEISPIEL_TEXT}` : '';
  zeigeMeldung($('#druck-beispiel-hinweis'), text, 'warnung');
}

function zeichneAuswahl() {
  const anzahl = listenKartenFuer(kartenInhalt('liste')).length;
  const einzelDa = einzelDaFuer(kartenInhalt('einzel'));
  const quelle = wirksameQuelle();

  const listeKnopf = $('#druck-quelle-liste');
  const einzelKnopf = $('#druck-quelle-einzel');
  listeKnopf.disabled = anzahl === 0;
  einzelKnopf.disabled = !einzelDa;
  listeKnopf.checked = quelle === 'liste';
  einzelKnopf.checked = quelle === 'einzel';

  $('#druck-quelle-liste-text').textContent = anzahl
    ? `Klassenliste – ${anzahl} ${anzahl === 1 ? 'Karte' : 'Karten'}${zustand.listenName ? ` (${zustand.listenName})` : ''}`
    : 'Klassenliste – noch keine Liste geladen';
  const name = zustand.einzel.name.trim() || zustand.einzel.kennung.trim();
  const eingetragen = zustand.einzel.kennung.trim() !== '' && zustand.einzel.passwort !== '';
  $('#druck-quelle-einzel-text').textContent = einzelDa ? `Einzelne Karte – ${name}`
    : einzelErgibtKarte() ? 'Einzelne Karte – kein Bildzeichen gewählt'
      : eingetragen ? 'Einzelne Karte – Kennung und Passwort sind zu lang' : 'Einzelne Karte – noch nichts eingetragen';

  const inhalt = kartenInhalt(anzeigeQuelle());
  for (const wert of INHALTE) $(`#druck-inhalt-${wert}`).checked = wert === inhalt;
  zeichneBildHinweis();
  zeichneBeispielHinweis();
}

/**
 * Der Bogen stimmt nicht mehr mit den Eingaben überein. Bis er neu aufgebaut ist, lässt sich nicht drucken –
 * so kann nie ein veralteter QR-Code auf dem Papier landen.
 */
function veraltet() {
  stand++;
  $('#druckbereich').dataset.bereit = 'nein';
  $('#druck-starten').disabled = true;
}

async function zeichne() {
  const meinStand = stand;
  const bereich = $('#druckbereich');
  zeichneAuswahl();

  const quelle = wirksameQuelle();
  const karten = kartenFuerDruck();
  let fragment = document.createDocumentFragment();
  let gezeichnet = 0;
  let meldung = ['', ''];

  if (!zustand.schluessel) {
    meldung = ['Zum Drucken wird der Schul-Schlüssel gebraucht. Bitte legen Sie ihn zuerst im Bereich „Schul-Schlüssel“ an oder laden Sie ihn.', 'warnung'];
  } else if (!karten.length) {
    meldung = ['Es gibt noch nichts zu drucken. Tragen Sie eine einzelne Karte ein oder laden Sie eine Klassenliste.', ''];
  } else {
    try {
      fragment = await baueBogen(karten, {
        schluessel: zustand.schluessel,
        schluesselKennung: zustand.schluesselKennung,
        kennungZeigen: zustand.optionen.kennungZeigen,
        kontrollmass: zustand.optionen.kontrollmass,
        inhalt: kartenInhalt(quelle),
      });
      gezeichnet = karten.length;
    } catch {
      fragment = document.createDocumentFragment();
      meldung = ['Der Druckbogen konnte nicht erstellt werden. Bitte prüfen Sie den Schul-Schlüssel.', 'fehler'];
    }
    // Bildzeichen: erst drucken lassen, wenn alle Bilder geladen sind – sonst kämen leere Rahmen aufs Papier.
    if (gezeichnet && !(await bilderGeladen(fragment))) {
      fragment = document.createDocumentFragment();
      gezeichnet = 0;
      meldung = ['Die Bilder der Bildzeichen konnten nicht geladen werden. Bitte laden Sie die Seite neu. Hilft das nicht, wurde der Ordner '
        + '„webapp“ vermutlich nicht vollständig kopiert.', 'fehler'];
    }
  }
  if (meinStand !== stand) return; // inzwischen hat sich etwas geändert – der nächste Lauf baut den neuen Stand

  const seiten = Math.ceil(gezeichnet / KARTEN_JE_SEITE);
  zeigeMeldung($('#druck-hinweis'), ...meldung);
  bereich.replaceChildren(fragment);
  gezeichneteQuelle = gezeichnet ? quelle : null;
  bereich.classList.toggle('mit-schnittlinien', zustand.optionen.schnittlinien);
  bereich.dataset.karten = String(gezeichnet);
  bereich.dataset.seiten = String(seiten);

  $('#druck-starten').disabled = gezeichnet === 0;
  $('#druck-umfang').textContent = gezeichnet
    ? `${gezeichnet} ${gezeichnet === 1 ? 'Karte' : 'Karten'} auf ${seiten} ${seiten === 1 ? 'Blatt' : 'Blättern'} (A4) – im Druckfenster ${seiten === 1 ? 'muss 1 Seite' : `müssen ${seiten} Seiten`} stehen`
    : '';
  $('#druck-ungesichert').hidden = !(zustand.schluesselUngesichert && gezeichnet > 0);
  bereich.dataset.bereit = 'ja';
}

/** Vorschau so verkleinern, dass ein A4-Blatt in die Fensterbreite passt. */
function passeVorschauAn() {
  const rahmen = $('#druckrahmen');
  const breite = rahmen.clientWidth - 24;
  if (breite <= 0) return; // gerade nicht sichtbar
  const faktor = Math.min(1, breite / BLATTBREITE_PX);
  $('#druckbereich').style.setProperty('--vorschau-zoom', faktor.toFixed(4));
}

export function init() {
  const plane = entprellt(zeichne, 80);

  for (const [id, name] of [['druck-schnittlinien', 'schnittlinien'], ['druck-kennung', 'kennungZeigen'], ['druck-kontrollmass', 'kontrollmass']]) {
    const feld = $(`#${id}`);
    feld.checked = zustand.optionen[name];
    feld.addEventListener('change', () => {
      zustand.optionen[name] = feld.checked;
      melde('druck');
    });
  }

  for (const id of ['druck-quelle-liste', 'druck-quelle-einzel']) {
    $(`#${id}`).addEventListener('change', (e) => {
      if (!e.target.checked) return;
      zustand.druckQuelle = e.target.value;
      melde('druck');
    });
  }

  // Was steht auf der Karte? Die Wahl der Lehrkraft gilt, bis eine neue Klassenliste geladen wird.
  for (const wert of INHALTE) {
    $(`#druck-inhalt-${wert}`).addEventListener('change', (e) => {
      if (!e.target.checked) return;
      zustand.optionen.inhalt = wert;
      melde('druck');
    });
  }

  $('#druck-starten').addEventListener('click', () => {
    if ($('#druckbereich').dataset.bereit !== 'ja') return; // der Bogen wird gerade neu aufgebaut
    window.print();
  });

  beiAenderung((thema) => {
    // Tippen in der einzelnen Karte soll einen großen Listen-Bogen nicht ständig neu aufbauen.
    if (thema === 'einzel' && wirksameQuelle() === 'liste' && gezeichneteQuelle === 'liste' && $('#druckbereich').dataset.bereit === 'ja') { zeichneAuswahl(); return; }
    veraltet();
    plane();
  });

  if (typeof ResizeObserver === 'function') new ResizeObserver(passeVorschauAn).observe($('#druckrahmen'));
  window.addEventListener('resize', passeVorschauAn);
  document.addEventListener('reiterwechsel', passeVorschauAn);

  zeichne();
}
