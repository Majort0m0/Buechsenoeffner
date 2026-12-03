// Die 50 geheimen Bildzeichen für die Anmeldung an Computern ohne Kamera.
//
// Jedes Kind bekommt eines davon zugeteilt. Es steht auf seiner Karte (neben dem QR-Code) und muss am
// Computer nach dem Antippen des eigenen Namens angetippt werden.
//
// Auswahl: gut unterscheidbare Formen – auch im Schwarz-Weiß-Druck –, deutlich verschiedene Namen,
// nichts, was gern als Schimpfwort dient (Schwein, Kuh, Esel, Affe …), keine Personen, Flaggen,
// Waffen oder Symbole mit Bedeutungsballast.
//
// Bilder: Twemoji (CC-BY 4.0), als SVG im Ordner shared/bildzeichen/ – dieselben Dateien auf der Karte
// und am Bildschirm, damit das Bild überall gleich aussieht (System-Emojis sehen auf Mac, Windows
// und iPad verschieden aus). Lizenzangaben: shared/bildzeichen/LIZENZ.txt.
//
// WICHTIG: Nummern und Reihenfolge nie ändern. Die Nummer steht in Klassenlisten und PC-Listen;
// die Reihenfolge ist die feste Anordnung im Auswahlraster (5 Reihen à 10, nach Gruppen).
//
// Läuft im Browser, in Electron und in Node (zufällige Verteilung über WebCrypto).

const eintrag = (nr, name, codepunkt, gruppe) => Object.freeze({
  nr,
  name,
  zeichen: String.fromCodePoint(Number.parseInt(codepunkt, 16)),
  datei: `${codepunkt}.svg`,
  gruppe,
});

export const BILDZEICHEN = Object.freeze([
  eintrag(1, 'Elefant', '1f418', 'Tiere'),
  eintrag(2, 'Giraffe', '1f992', 'Tiere'),
  eintrag(3, 'Löwe', '1f981', 'Tiere'),
  eintrag(4, 'Panda', '1f43c', 'Tiere'),
  eintrag(5, 'Hase', '1f407', 'Tiere'),
  eintrag(6, 'Frosch', '1f438', 'Tiere'),
  eintrag(7, 'Igel', '1f994', 'Tiere'),
  eintrag(8, 'Pinguin', '1f427', 'Tiere'),
  eintrag(9, 'Eule', '1f989', 'Tiere'),
  eintrag(10, 'Ente', '1f986', 'Tiere'),
  eintrag(11, 'Fisch', '1f41f', 'Tiere'),
  eintrag(12, 'Zebra', '1f993', 'Tiere'),
  eintrag(13, 'Krake', '1f419', 'Tiere'),
  eintrag(14, 'Einhorn', '1f984', 'Tiere'),
  eintrag(15, 'Schildkröte', '1f422', 'Tiere'),
  eintrag(16, 'Dinosaurier', '1f995', 'Tiere'),
  eintrag(17, 'Biene', '1f41d', 'Tiere'),
  eintrag(18, 'Schmetterling', '1f98b', 'Tiere'),
  eintrag(19, 'Marienkäfer', '1f41e', 'Tiere'),
  eintrag(20, 'Schnecke', '1f40c', 'Tiere'),
  eintrag(21, 'Apfel', '1f34e', 'Essen'),
  eintrag(22, 'Melone', '1f349', 'Essen'),
  eintrag(23, 'Erdbeere', '1f353', 'Essen'),
  eintrag(24, 'Trauben', '1f347', 'Essen'),
  eintrag(25, 'Karotte', '1f955', 'Essen'),
  eintrag(26, 'Ananas', '1f34d', 'Essen'),
  eintrag(27, 'Brezel', '1f968', 'Essen'),
  eintrag(28, 'Eis', '1f366', 'Essen'),
  eintrag(29, 'Käse', '1f9c0', 'Essen'),
  eintrag(30, 'Brokkoli', '1f966', 'Essen'),
  eintrag(31, 'Sonne', '2600', 'Natur'),
  eintrag(32, 'Stern', '2b50', 'Natur'),
  eintrag(33, 'Wolke', '2601', 'Natur'),
  eintrag(34, 'Blitz', '26a1', 'Natur'),
  eintrag(35, 'Regenbogen', '1f308', 'Natur'),
  eintrag(36, 'Schneeflocke', '2744', 'Natur'),
  eintrag(37, 'Feuer', '1f525', 'Natur'),
  eintrag(38, 'Kaktus', '1f335', 'Natur'),
  eintrag(39, 'Pilz', '1f344', 'Natur'),
  eintrag(40, 'Kleeblatt', '1f340', 'Natur'),
  eintrag(41, 'Fußball', '26bd', 'Dinge'),
  eintrag(42, 'Regenschirm', '2602', 'Dinge'),
  eintrag(43, 'Geschenk', '1f381', 'Dinge'),
  eintrag(44, 'Gitarre', '1f3b8', 'Dinge'),
  eintrag(45, 'Trommel', '1f941', 'Dinge'),
  eintrag(46, 'Rakete', '1f680', 'Dinge'),
  eintrag(47, 'Fahrrad', '1f6b2', 'Dinge'),
  eintrag(48, 'Auto', '1f697', 'Dinge'),
  eintrag(49, 'Anker', '2693', 'Dinge'),
  eintrag(50, 'Haus', '1f3e0', 'Dinge'),
]);

export const ANZAHL_BILDZEICHEN = BILDZEICHEN.length;

/** Vergleichsform eines Namens: klein, Umlaute ausgeschrieben, ß → ss, ohne Leer- und Bindestriche. */
export function vergleichsform(text) {
  return String(text ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[\s\-_.]/g, '');
}

/** Bildzeichen zu einer Nummer 1–50, sonst null. */
export function bildzeichen(nr) {
  const n = typeof nr === 'number' ? nr : (/^\s*\d{1,3}\s*$/.test(String(nr ?? '')) ? Number(String(nr).trim()) : NaN);
  return Number.isInteger(n) && n >= 1 && n <= ANZAHL_BILDZEICHEN ? BILDZEICHEN[n - 1] : null;
}

/**
 * Bildzeichen aus einer Angabe in einer Tabelle: Nummer („12“), Name („Zebra“, „Loewe“, „Fussball“),
 * das Emoji selbst (mit oder ohne Variantenzeichen) oder der Dateiname („1f993“). Sonst null.
 */
export function findeBildzeichen(angabe) {
  const text = String(angabe ?? '').trim();
  if (!text) return null;
  const perNummer = bildzeichen(text);
  if (perNummer) return perNummer;
  const ohneVariante = text.replace(/️/g, '');
  const vergleich = vergleichsform(text);
  const klein = text.toLowerCase();
  return BILDZEICHEN.find((b) => b.zeichen === ohneVariante
    || vergleichsform(b.name) === vergleich
    || b.datei === klein || b.datei === `${klein}.svg`) ?? null;
}

/** Gleichverteilte Zufallszahl 0 … grenze-1 aus WebCrypto (ohne Verzerrung durch Modulo). */
function zufallBis(grenze, zufall) {
  const puffer = new Uint32Array(1);
  const obergrenze = Math.floor(0x100000000 / grenze) * grenze;
  for (;;) {
    zufall(puffer);
    if (puffer[0] < obergrenze) return puffer[0] % grenze;
  }
}

const webcrypto = (puffer) => globalThis.crypto.getRandomValues(puffer);

/**
 * Teilt `anzahl` Kindern zufällig Bildzeichen-Nummern zu.
 * Innerhalb eines Aufrufs (z. B. einer Klasse) gibt es keine Doppelten, solange es reicht: Erst
 * werden alle noch freien Zeichen in zufälliger Reihenfolge vergeben, erst danach wiederholen sie sich.
 * @param {number} anzahl
 * @param {{ belegt?: number[], zufall?: (puffer: Uint32Array) => void }} [optionen]
 *        belegt: Nummern, die in dieser Klasse schon vergeben sind (zum Beispiel aus der CSV-Datei)
 * @returns {number[]}
 */
export function verteileBildzeichen(anzahl, { belegt = [], zufall = webcrypto } = {}) {
  if (!Number.isInteger(anzahl) || anzahl < 0) throw new RangeError('anzahl muss eine ganze Zahl ab 0 sein');
  const schonDa = new Set(belegt.filter((n) => bildzeichen(n)).map(Number));
  const mische = (liste) => {
    const a = [...liste];
    for (let i = a.length - 1; i > 0; i--) {
      const j = zufallBis(i + 1, zufall);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const alle = BILDZEICHEN.map((b) => b.nr);
  let vorrat = mische(alle.filter((n) => !schonDa.has(n)));
  const ergebnis = [];
  while (ergebnis.length < anzahl) {
    if (vorrat.length === 0) vorrat = mische(alle);
    ergebnis.push(vorrat.shift());
  }
  return ergebnis;
}
