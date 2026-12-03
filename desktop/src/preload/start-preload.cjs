// Vorab-Skript NUR für das eigene Startfenster (das ByCS-Fenster bekommt keines).
//
// Es stellt der Oberfläche genau die wenigen Funktionen unten bereit – mehr nicht. Die Oberfläche
// hat keinen Zugriff auf Node, auf Dateien oder auf Electron selbst. Über diese Brücke fließen nie
// Zugangsdaten und nie der gespeicherte Schul-Schlüssel zur Oberfläche – und bei der
// Bildzeichen-Anmeldung nie Kennungen, Karten oder das richtige Bildzeichen eines Kindes (nur
// Klassen, Namen und neutrale Kennzahlen; ob ein Bild stimmt, entscheidet das Hauptprogramm).

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const text = (wert, max) => String(wert ?? '').slice(0, max);
/** Ein QR-Text, der länger ist als jede Karte, wird gar nicht erst weitergegeben. */
const kartenText = (wert) => (typeof wert === 'string' && wert.length <= 4096 ? wert : '');
/** Eine PC-Liste ist höchstens wenige MB groß. */
const listenText = (wert) => (typeof wert === 'string' && wert.length <= 4 * 1024 * 1024 ? wert : '');
const zahl = (wert) => (Number.isInteger(wert) ? wert : -1);

contextBridge.exposeInMainWorld('bycs', Object.freeze({
  /** Aktueller Stand (Schlüssel eingerichtet? Ziel? ByCS-Fenster offen?). */
  zustand: () => ipcRenderer.invoke('bycs:zustand'),
  /** Wird bei jeder Änderung des Standes aufgerufen. */
  beiZustand: (funktion) => {
    if (typeof funktion !== 'function') return;
    ipcRenderer.on('bycs:zustand', (_ereignis, stand) => funktion(stand));
  },
  /** Text eines gelesenen QR-Codes melden (der Text der Karte ist verschlüsselt). */
  karteGelesen: (gelesen) => ipcRenderer.invoke('bycs:karte', kartenText(gelesen)),
  /** ByCS-Fenster schließen und die Daten der Sitzung löschen. */
  abmelden: () => ipcRenderer.invoke('bycs:abmelden'),
  /** Schul-Schlüssel einrichten (eingefügter Text oder Inhalt der Schlüssel-Datei). */
  schluesselSetzen: (inhalt, woher) => ipcRenderer.invoke('bycs:schluessel-setzen', text(inhalt, 70000), woher === 'datei' ? 'datei' : 'text'),
  /** Vor dem Ändern oder Entfernen: den bisherigen Schul-Schlüssel bestätigen (Datei oder eingefügt). */
  schluesselBestaetigen: (inhalt, woher) => ipcRenderer.invoke('bycs:schluessel-bestaetigen', text(inhalt, 70000), woher === 'datei' ? 'datei' : 'text'),
  /** Schul-Schlüssel von diesem Computer entfernen (nur nach der Bestätigung). */
  schluesselLoeschen: () => ipcRenderer.invoke('bycs:schluessel-loeschen'),
  /** Ändern beendet oder abgebrochen: Die Bestätigung verfällt sofort. */
  schluesselAenderungBeenden: () => ipcRenderer.invoke('bycs:schluessel-aenderung-beenden'),
  /** Welche ByCS-Seite wird nach dem Scannen geöffnet? */
  zielSetzen: (id) => ipcRenderer.invoke('bycs:ziel-setzen', text(id, 40)),
  /** Darf das Programm die Kamera benutzen? (fragt auf dem Mac einmalig nach) */
  kameraErlaubnis: () => ipcRenderer.invoke('bycs:kamera-erlaubnis'),
  /** Ist die Kamera vom System gesperrt? ('gesperrt' | 'offen') – fragt nicht nach. */
  kameraStand: () => ipcRenderer.invoke('bycs:kamera-stand'),
  /** Das Startfenster für die Bildzeichen so groß wie den Bildschirm machen. */
  fensterGross: () => ipcRenderer.invoke('bycs:fenster-gross'),

  // ---- Bildzeichen-Anmeldung (für die Kinder) ----
  /** Klassen, Namen (mit neutralen Kennzahlen) und die 50 Bilder. */
  bildzeichenAuswahl: () => ipcRenderer.invoke('bycs:bz-auswahl'),
  /** Ein Kind hat seinen Namen angetippt: darf es ein Bild wählen (oder muss es warten)? */
  bildzeichenKind: (id) => ipcRenderer.invoke('bycs:bz-kind', text(id, 40)),
  /** Ein Kind hat ein Bild angetippt (Nummer 1–50). */
  bildzeichenWaehlen: (id, nr) => ipcRenderer.invoke('bycs:bz-bild', text(id, 40), zahl(nr)),

  // ---- Lehrkraft-Bereich (alles außer dem Anmelden verlangt vorher die Lehrkraft-PIN) ----
  lehrkraftStand: () => ipcRenderer.invoke('bycs:lk-stand'),
  lehrkraftAnmelden: (pin) => ipcRenderer.invoke('bycs:lk-anmelden', text(pin, 100)),
  lehrkraftAbmelden: () => ipcRenderer.invoke('bycs:lk-abmelden'),
  /** PC-Liste laden ('ersetzen' oder 'hinzufuegen'); beim ersten Mal mit neuer PIN (zweimal). */
  listeLaden: (inhalt, modus, pin, wiederholung) => ipcRenderer.invoke('bycs:lk-liste-laden', listenText(inhalt), modus === 'hinzufuegen' ? 'hinzufuegen' : 'ersetzen', text(pin, 100), text(wiederholung, 100)),
  listeEntfernen: (nr) => ipcRenderer.invoke('bycs:lk-liste-entfernen', nr === 'alle' ? 'alle' : zahl(nr)),
  entsperren: (id) => ipcRenderer.invoke('bycs:lk-entsperren', id === 'alle' ? 'alle' : text(id, 40)),
  pinAendern: (alt, neu, wiederholung) => ipcRenderer.invoke('bycs:lk-pin-aendern', text(alt, 100), text(neu, 100), text(wiederholung, 100)),
  /** PIN vergessen: mit dem Schul-Schlüssel (Datei oder eingefügt) eine neue PIN festlegen. */
  pinVergessen: (schluessel, woher, neu, wiederholung) => ipcRenderer.invoke('bycs:lk-pin-vergessen', text(schluessel, 70000), woher === 'datei' ? 'datei' : 'text', text(neu, 100), text(wiederholung, 100)),
  /** Das Menü "Lehrkraft-Bereich …" wurde gewählt. */
  beiLehrkraftWunsch: (funktion) => {
    if (typeof funktion !== 'function') return;
    ipcRenderer.on('bycs:lehrkraft-oeffnen', () => funktion());
  },
}));
