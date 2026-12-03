// Eine Anmeldekarte (85 × 55 mm) und der Druckbogen (A4, 2 × 5 Karten) als Seitenelemente.
//
// Auf der Karte steht – je nach Einstellung – der QR-Code (für Geräte mit Kamera), das geheime Bildzeichen (für Computer
// ohne Kamera: Name antippen, dann das Bild) oder beides.
//
// Wichtig: Das Passwort steht NIE im Klartext in diesen Elementen – nur verschlüsselt im QR-Code.

import { verschluesseln } from './bycs-karte.js';
import { bildzeichen } from './bildzeichen.js';
import { qrSvg } from './qr.js';
import { el } from './hilfen.js';

export const KARTEN_JE_REIHE = 2;
export const REIHEN_JE_SEITE = 5;
export const KARTEN_JE_SEITE = KARTEN_JE_REIHE * REIHEN_JE_SEITE;
export const HINWEISZEILE = 'QR-Code ruhig vor die Kamera halten';
export const HINWEISZEILE_BILD = 'Am Computer: Namen antippen, dann dein Bild';
export const HINWEISZEILE_BEIDES = 'QR-Code zeigen – oder Name und Bild antippen';
export const BILD_TEXT = 'Dein geheimes Bild:';

/** Was steht auf der Karte? QR-Code, Bildzeichen oder beides. */
export const INHALTE = Object.freeze(['qr', 'bild', 'beides']);
export const brauchtBild = (inhalt) => inhalt === 'bild' || inhalt === 'beides';
export const brauchtQr = (inhalt) => inhalt !== 'bild';

/**
 * Das Bild eines Bildzeichens. Es wird immer als <img> eingebunden – nie als Teil der Seite oder als eigenes Dokument –,
 * damit die Grafik ein reines Bild bleibt (ohne Programmtext, ohne nachgeladene Inhalte).
 * @param {number} nr 1–50
 * @param {{alt?:string, klasse?:string}} [opt]
 */
export function bildElement(nr, { alt = '', klasse = 'bildzeichen' } = {}) {
  const b = bildzeichen(nr);
  if (!b) return null;
  return el('img', { src: `bildzeichen/${b.datei}`, alt, class: klasse, draggable: 'false' });
}

/**
 * Warten, bis alle Bilder in einem Bereich geladen sind (sonst könnte ein leerer Rahmen gedruckt werden).
 * @returns {Promise<boolean>} true = alle Bilder sind da; false = mindestens eines ließ sich nicht laden
 */
export async function bilderGeladen(bereich) {
  const bilder = Array.from(bereich.querySelectorAll('img'));
  await Promise.all(bilder.map((b) => (typeof b.decode === 'function' ? b.decode() : Promise.resolve()).catch(() => {})));
  return bilder.every((b) => b.complete && b.naturalWidth > 0);
}

// Verschlüsselter QR-Text je Karte. Er bleibt gleich, solange sich Schlüssel und Zugangsdaten nicht ändern –
// so sieht der QR-Code nicht bei jedem Umschalten einer Druck-Einstellung anders aus.
const qrSpeicher = new WeakMap();

export async function qrTextFuer(karte, schluessel) {
  // Werte VOR dem Verschlüsseln festhalten: Während des Wartens kann weitergetippt werden. Der gemerkte
  // QR-Text muss immer genau zu den Zugangsdaten gehören, mit denen er berechnet wurde.
  const kennung = karte.kennung;
  const passwort = karte.passwort;
  const alt = qrSpeicher.get(karte);
  if (alt && alt.schluessel === schluessel && alt.kennung === kennung && alt.passwort === passwort) return alt.text;
  const text = await verschluesseln({ u: kennung, p: passwort }, schluessel);
  qrSpeicher.set(karte, { schluessel, kennung, passwort, text });
  return text;
}

function klassenText(klasse) {
  // "5a" -> "Klasse 5a"; längere Angaben ("Lerngruppe Blau") bleiben, wie sie sind
  return Array.from(klasse).length <= 4 ? `Klasse ${klasse}` : klasse;
}

/** Bis zu dieser Länge passt die Kennung in normaler Größe sicher in eine Zeile der Karte … */
export const KENNUNG_EINE_ZEILE = 21;
/** … und bis zu dieser Länge in etwas kleinerer Schrift. Längere Kennungen brauchen zwei oder mehr Zeilen. */
export const KENNUNG_EINE_ZEILE_KLEIN = 25;
const TRENNER = '.-_@';

/**
 * Die lesbare Kennung für die Karte. Passt sie nicht in eine Zeile, soll sie nach einem Punkt, Strich
 * oder @ umbrechen ("vorname." / "nachname") statt mitten im Wort – so lässt sie sich leichter abtippen.
 */
function kennungElement(kennung) {
  const laenge = Array.from(kennung).length;
  const eng = laenge > KENNUNG_EINE_ZEILE && laenge <= KENNUNG_EINE_ZEILE_KLEIN;
  const wert = el('span', { class: eng ? 'karte-wert eng' : 'karte-wert' });
  let teil = '';
  for (const zeichen of kennung) {
    teil += zeichen;
    if (TRENNER.includes(zeichen)) {
      wert.append(teil, document.createElement('wbr')); // <wbr> = hier darf die Zeile umbrechen
      teil = '';
    }
  }
  if (teil) wert.append(teil);
  return wert;
}

/** "Dein geheimes Bild: Elefant" */
function bildnameElement(b) {
  return el('p', { class: 'karte-bildname' }, el('span', { class: 'karte-bild-marke', text: BILD_TEXT }), ' ', el('strong', { text: b.name }));
}

/**
 * Eine Karte bauen.
 * @param {{name:string, klasse:string, kennung:string, bild?:number|null}} daten sichtbare Angaben
 * @param {string|null} qrText verschlüsselter Karteninhalt (bei inhalt 'bild' nicht nötig)
 * @param {{schluesselKennung:string, kennungZeigen:boolean, inhalt?:'qr'|'bild'|'beides'}} opt
 */
export function karteElement(daten, qrText, { schluesselKennung, kennungZeigen, inhalt = 'qr' }) {
  const name = String(daten.name ?? '').trim();
  const klasse = String(daten.klasse ?? '').trim();
  const kennung = String(daten.kennung ?? '').trim();
  const laenge = Array.from(name).length;
  const groesse = laenge <= 16 ? 'kurz' : laenge <= 30 ? 'mittel' : 'lang';

  if (brauchtBild(inhalt)) {
    const b = bildzeichen(daten.bild);
    if (!b) throw new Error('Für diese Karte fehlt das Bildzeichen.');
    // Neben dem Bild ist weniger Platz: sehr lange Namen etwas kleiner; unter dem QR-Code lange Kennungen kleiner
    const namensGroesse = laenge > 45 ? 'lang sehr-lang' : groesse;
    const kennungsLaenge = Array.from(kennung).length;
    const kennungsGroesse = inhalt === 'beides' && kennungsLaenge > 60 ? ' klein' : inhalt === 'beides' && kennungsLaenge > 30 ? ' mittel' : '';
    const kennungZeile = kennungZeigen && kennung && el('p', { class: `karte-kennung${kennungsGroesse}` },
      el('span', { class: 'karte-marke', text: 'Kennung' }),
      kennungElement(kennung),
    );
    const fuss = el('p', { class: 'karte-fuss' },
      el('span', { class: 'karte-hinweis', text: inhalt === 'bild' ? HINWEISZEILE_BILD : HINWEISZEILE_BEIDES }),
      el('span', { class: 'karte-schluessel', text: `Schlüssel ${schluesselKennung}` }),
    );
    if (inhalt === 'bild') {
      return el('article', { class: 'karte mit-bild nur-bild', translate: 'no' },
        el('div', { class: 'karte-bildfeld' }, bildElement(b.nr)),
        el('div', { class: 'karte-text' },
          el('p', { class: 'karte-titel', text: 'Anmeldekarte' }),
          name && el('p', { class: `karte-name ${namensGroesse}`, text: name }),
          klasse && el('p', { class: 'karte-klasse', text: klassenText(klasse) }),
          bildnameElement(b),
          kennungZeile,
        ),
        fuss,
      );
    }
    // beides: links der QR-Code (unverändert 40 mm) und darunter die Kennung, rechts Name, Klasse und Bild
    return el('article', { class: 'karte mit-bild beides', translate: 'no' },
      el('div', { class: 'karte-qr' }, qrSvg(qrText)),
      kennungZeile,
      el('div', { class: 'karte-text' },
        name && el('p', { class: `karte-name ${namensGroesse}`, text: name }),
        klasse && el('p', { class: 'karte-klasse', text: klassenText(klasse) }),
        el('div', { class: 'karte-bild' }, bildElement(b.nr)),
        bildnameElement(b),
      ),
      fuss,
    );
  }

  // translate="no": Die Übersetzungsfunktion des Browsers soll Namen und Kennungen nie an einen Übersetzungsdienst schicken.
  return el('article', { class: 'karte', translate: 'no' },
    el('div', { class: 'karte-qr' }, qrSvg(qrText)),
    el('div', { class: 'karte-text' },
      el('p', { class: 'karte-titel', text: 'Anmeldekarte' }),
      name && el('p', { class: `karte-name ${groesse}`, text: name }),
      klasse && el('p', { class: 'karte-klasse', text: klassenText(klasse) }),
      kennungZeigen && kennung && el('p', { class: 'karte-kennung' },
        el('span', { class: 'karte-marke', text: 'Kennung' }),
        kennungElement(kennung),
      ),
    ),
    el('p', { class: 'karte-fuss' },
      el('span', { class: 'karte-hinweis', text: HINWEISZEILE }),
      el('span', { class: 'karte-schluessel', text: `Schlüssel ${schluesselKennung}` }),
    ),
  );
}

/**
 * Druckbogen bauen: je Seite 10 Karten (5 Reihen mit je 2 Karten).
 * @param {{name:string, klasse:string, kennung:string, passwort:string, bild?:number|null}[]} karten
 * @param {{schluessel:string, schluesselKennung:string, kennungZeigen:boolean, kontrollmass:boolean, inhalt?:'qr'|'bild'|'beides'}} opt
 * @returns {Promise<DocumentFragment>}
 */
export async function baueBogen(karten, { schluessel, schluesselKennung, kennungZeigen, kontrollmass, inhalt = 'qr' }) {
  const fragment = document.createDocumentFragment();
  const seiten = Math.ceil(karten.length / KARTEN_JE_SEITE);
  for (let s = 0; s < seiten; s++) {
    const bogen = el('div', { class: 'bogen' });
    const aufDieserSeite = karten.slice(s * KARTEN_JE_SEITE, (s + 1) * KARTEN_JE_SEITE);
    for (let r = 0; r < aufDieserSeite.length; r += KARTEN_JE_REIHE) {
      const reihe = el('div', { class: 'reihe' });
      for (const karte of aufDieserSeite.slice(r, r + KARTEN_JE_REIHE)) {
        const qrText = brauchtQr(inhalt) ? await qrTextFuer(karte, schluessel) : null;
        reihe.append(karteElement(karte, qrText, { schluesselKennung, kennungZeigen, inhalt }));
      }
      bogen.append(reihe);
    }
    if (kontrollmass) {
      bogen.append(el('div', { class: 'kontrollmass', 'aria-hidden': 'true' },
        el('span', { text: 'Kontrollmaß: Dieser Strich ist genau 100 mm lang.' })));
    }
    fragment.append(el('section', { class: 'blatt', 'aria-label': `Seite ${s + 1} von ${seiten}` }, bogen));
  }
  return fragment;
}
