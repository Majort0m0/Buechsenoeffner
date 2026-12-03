// Gedächtnis für abgelehnte Karten – NUR im Arbeitsspeicher.
//
// Warum: Pro Scan wird höchstens einmal abgeschickt. Liegt eine Karte mit falschem Passwort aber
// weiter vor der Kamera (oder zeigt ein Kind sie einfach noch einmal), würde jeder neue Scan wieder
// eine Anmeldung abschicken – lauter Fehlversuche, die ein ByCS-Konto sperren können.
//
// Deshalb merkt sich das Programm Karten, die ByCS abgelehnt hat, und nimmt sie nicht noch einmal
// an, bis das Programm beendet wird. (Dass die gerade abgemeldete Karte nicht sofort wieder gelesen
// wird, regelt das Startfenster – siehe start.js.)
//
// Gemerkt wird kein Kartentext und kein Passwort, sondern nur ein Fingerabdruck: HMAC-SHA-256 über
// Kennung und Passwort mit einem Zufallsschlüssel, der bei jedem Programmstart neu entsteht und nie
// gespeichert wird. Aus dem Fingerabdruck lässt sich das Passwort weder zurückrechnen noch durch
// Ausprobieren finden. Dieselben Zugangsdaten auf einer neu gedruckten Karte ergeben denselben
// Fingerabdruck; eine Karte mit geändertem Passwort einen anderen. Nichts davon wird je auf die
// Festplatte geschrieben oder ausgegeben.

import { createHmac, randomBytes } from 'node:crypto';

const HOECHSTENS = 1000;

export function erstelleKartenGedaechtnis() {
  const geheim = randomBytes(32);
  const abgelehnt = new Set();

  return {
    /** Fingerabdruck der Zugangsdaten einer Karte (nur für diese Programmsitzung gültig). */
    merkmal(daten) {
      return createHmac('sha256', geheim).update(JSON.stringify([String(daten?.u ?? ''), String(daten?.p ?? '')])).digest('base64url');
    },
    /** Hat ByCS eine Karte mit diesem Fingerabdruck in dieser Programmsitzung schon abgelehnt? */
    istAbgelehnt(merkmal) {
      return abgelehnt.has(merkmal);
    },
    /** ByCS hat die Anmeldung mit diesen Zugangsdaten abgelehnt. */
    merkeAbgelehnt(merkmal) {
      if (!merkmal) return;
      if (abgelehnt.size >= HOECHSTENS) abgelehnt.delete(abgelehnt.values().next().value);
      abgelehnt.add(merkmal);
    },
    /** Nur für Prüfungen: wie viele abgelehnte Karten gemerkt sind. */
    anzahlAbgelehnt: () => abgelehnt.size,
  };
}
