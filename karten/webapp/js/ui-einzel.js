// Bereich "Einzelne Karte": vier Felder, auf Wunsch ein Bildzeichen, und eine Vorschau, die beim Tippen mitläuft.

import { $, $$, el, entprellt, verbindeAnzeigeSchalter, zeigeMeldung } from './hilfen.js';
import { zustand, melde, beiAenderung, einzelPruefung, kartenInhalt } from './zustand.js';
import { MELDUNG } from './pruefung.js';
import { karteElement, qrTextFuer, bildElement, bilderGeladen, brauchtBild, brauchtQr } from './karte.js';
import { BILDZEICHEN, bildzeichen, verteileBildzeichen } from './bildzeichen.js';

const FELDER = ['name', 'klasse', 'kennung', 'passwort'];
const KARTENBREITE_PX = 85 * 96 / 25.4; // 85 mm in Bildschirm-Pixeln
/** Zählt jede Änderung. Ein Zeichen-Lauf, der mit einem älteren Stand begonnen hat, verwirft sein Ergebnis. */
let stand = 0;
let geheZuBereich = () => {};

function platzhalter(text, knopfText, ziel) {
  return el('div', { class: 'platzhalter' },
    el('p', { text }),
    knopfText && el('button', { type: 'button', class: 'knopf', text: knopfText, onclick: () => geheZuBereich(ziel) }),
  );
}

/** Die Vorschau stimmt nicht mehr – bis neu gezeichnet ist, gilt sie als "nicht bereit". */
function veraltet() {
  stand++;
  $('#einzel-vorschau').dataset.bereit = 'nein';
  $('#einzel-drucken').disabled = true;
}

/**
 * Auf schmalen Bildschirmen (Telefon, geteilte Ansicht am iPad) die Vorschau so verkleinern, dass die ganze
 * Karte zu sehen ist. Im Druck hat die Karte unabhängig davon immer ihre volle Größe.
 */
function passeVorschauAn() {
  const ziel = $('#einzel-vorschau');
  const platz = ziel.clientWidth - 20; // 10 Pixel Innenabstand links und rechts
  if (platz <= 0) return; // gerade nicht sichtbar
  ziel.style.setProperty('--karten-zoom', Math.min(1, platz / KARTENBREITE_PX).toFixed(4));
}

/**
 * Meldung unter der Vorschau: warum keine Karte entsteht – oder worauf man achten sollte.
 * Die Texte nennen nie die Zugangsdaten selbst.
 */
function zeigeHinweis({ fehler, hinweise }, unvollstaendig) {
  const feld = $('#einzel-hinweis');
  if (unvollstaendig) zeigeMeldung(feld, ''); // dazu sagt schon der Platzhalter in der Vorschau, was fehlt
  else if (fehler.length) zeigeMeldung(feld, `${fehler.join('. ')}. Mit diesen Zugangsdaten lässt sich keine Karte erstellen.`, 'fehler');
  else if (hinweise.length) zeigeMeldung(feld, hinweise.map((h) => `Hinweis: ${h}.`).join(' '), 'warnung');
  else zeigeMeldung(feld, '');
}

async function zeichne() {
  const meinStand = stand;
  const ziel = $('#einzel-vorschau');
  const pruefung = einzelPruefung();
  const unvollstaendig = pruefung.fehler.includes(MELDUNG.kennungFehlt) || pruefung.fehler.includes(MELDUNG.passwortFehlt);
  const art = kartenInhalt('einzel');
  const ohneBild = brauchtBild(art) && zustand.einzel.bild == null;
  const ergibtKarte = pruefung.fehler.length === 0 && !ohneBild;

  let inhalt;
  if (!zustand.schluessel) {
    inhalt = platzhalter('Für die Vorschau wird der Schul-Schlüssel gebraucht.', 'Zum Schul-Schlüssel', 'schluessel');
  } else if (unvollstaendig) {
    inhalt = platzhalter('Sobald Kennung und Passwort eingetragen sind, erscheint hier die Karte.');
  } else if (pruefung.fehler.length) {
    inhalt = platzhalter('Für diese Zugangsdaten gibt es keine Karte – der Grund steht unten.');
  } else if (ohneBild) {
    inhalt = platzhalter('Beim Drucken ist eine Karte mit Bildzeichen eingestellt. Bitte wählen Sie links ein Bildzeichen – oder stellen Sie beim Drucken „QR-Code“ ein.', 'Zum Drucken', 'drucken');
  } else {
    let qrText = null;
    let karte = null;
    try {
      if (brauchtQr(art)) qrText = await qrTextFuer(zustand.einzel, zustand.schluessel);
      karte = karteElement(zustand.einzel, qrText, { schluesselKennung: zustand.schluesselKennung, kennungZeigen: zustand.optionen.kennungZeigen, inhalt: art });
    } catch {
      karte = null;
    }
    // Bildzeichen: erst zeigen, wenn das Bild geladen ist (sonst gilt die Vorschau als nicht fertig)
    if (karte && !(await bilderGeladen(karte))) karte = null;
    if (meinStand !== stand) return; // inzwischen wurde weitergetippt – der nächste Lauf zeichnet den neuen Stand
    inhalt = karte ?? platzhalter(brauchtBild(art)
      ? 'Die Karte konnte nicht erstellt werden. Bitte prüfen Sie den Schul-Schlüssel – und laden Sie die Seite neu, falls das Bild fehlt.'
      : 'Die Karte konnte nicht erstellt werden. Bitte prüfen Sie den Schul-Schlüssel.');
  }
  if (meinStand !== stand) return;
  ziel.replaceChildren(inhalt);
  zeigeHinweis(pruefung, unvollstaendig);
  $('#einzel-drucken').disabled = !(zustand.schluessel && ergibtKarte);
  ziel.dataset.bereit = 'ja';
}

// ---------- Bildzeichen wählen ----------

/** Gewähltes Bildzeichen anzeigen (Bild und Name) und im Raster markieren. */
function zeigeBildwahl() {
  const b = bildzeichen(zustand.einzel.bild);
  const anzeige = $('#einzel-bild-anzeige');
  if (b) anzeige.replaceChildren(bildElement(b.nr, { klasse: 'bildzeichen klein-bild' }), el('strong', { text: b.name }));
  else anzeige.replaceChildren('keines gewählt');
  $('#einzel-bild-keines').hidden = !b;
  for (const feld of $$('#einzel-bild-raster button')) feld.setAttribute('aria-pressed', String(Number(feld.dataset.nr) === b?.nr));
}

function waehleBild(nr) {
  zustand.einzel.bild = bildzeichen(nr)?.nr ?? null;
  zeigeBildwahl();
  melde('einzel');
}

/** Das Raster der 50 Bilder erst bauen, wenn es gebraucht wird – so lädt die Seite die Bilder nicht schon beim Start. */
function baueRaster() {
  const raster = $('#einzel-bild-raster');
  if (raster.childElementCount) return;
  raster.replaceChildren(...BILDZEICHEN.map((b) => el('button', {
    type: 'button', class: 'bildwahl-feld', 'data-nr': String(b.nr), title: b.name, 'aria-label': b.name, 'aria-pressed': 'false',
    onclick: () => waehleBild(b.nr),
  }, bildElement(b.nr))));
  zeigeBildwahl();
}

export function init({ geheZu }) {
  geheZuBereich = geheZu;
  const plane = entprellt(zeichne, 120);
  const felder = Object.fromEntries(FELDER.map((name) => [name, $(`#einzel-${name}`)]));

  for (const name of FELDER) {
    felder[name].addEventListener('input', () => {
      zustand.einzel[name] = felder[name].value;
      melde('einzel');
    });
  }

  const schalter = verbindeAnzeigeSchalter($('#einzel-passwort-zeigen'), felder.passwort);

  $('#einzel-leeren').addEventListener('click', () => {
    for (const name of FELDER) { felder[name].value = ''; zustand.einzel[name] = ''; }
    zustand.einzel.bild = null;
    zeigeBildwahl();
    schalter.verbergen();
    melde('einzel');
    felder.name.focus();
  });

  const wahl = $('#einzel-bild-wahl');
  wahl.addEventListener('toggle', () => { if (wahl.open) baueRaster(); });
  $('#einzel-bild-zufall').addEventListener('click', () => waehleBild(verteileBildzeichen(1)[0]));
  $('#einzel-bild-keines').addEventListener('click', () => waehleBild(null));

  $('#einzel-drucken').addEventListener('click', () => {
    zustand.druckQuelle = 'einzel';
    melde('druck');
    geheZu('drucken');
  });

  beiAenderung((thema) => {
    // 'liste': Eine neue Klassenliste stellt auch ein, was auf die Karten kommt (QR-Code, Bildzeichen oder beides).
    if (thema !== 'einzel' && thema !== 'schluessel' && thema !== 'druck' && thema !== 'liste') return;
    veraltet();
    plane();
  });

  if (typeof ResizeObserver === 'function') new ResizeObserver(passeVorschauAn).observe($('#einzel-vorschau'));
  window.addEventListener('resize', passeVorschauAn);
  document.addEventListener('reiterwechsel', passeVorschauAn);

  zeichne();
}
