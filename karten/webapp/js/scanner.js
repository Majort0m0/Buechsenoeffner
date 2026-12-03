// QR-Codes lesen – mit der Kamera oder aus einem Foto.
// Die Bilder werden nur hier in der Seite ausgewertet; nichts wird gespeichert oder gesendet.
// Gelesen wird mit der mitgelieferten Bibliothek jsQR (Ordner vendor/). Sie ist groß und wird deshalb nicht
// mit der Seite geladen, sondern kurz danach im Hintergrund (und spätestens, wenn sie gebraucht wird).

let jsqrLadung = null;

function leserFehlt() {
  const e = new Error('QR-Leser fehlt');
  e.name = 'LeserFehlt';
  return e;
}

/** jsQR nachladen (eigene Datei, kein fremder Server). Scheitert das, kann es später noch einmal versucht werden. */
export function ladeJsQR() {
  if (typeof globalThis.jsQR === 'function') return Promise.resolve(globalThis.jsQR);
  if (!jsqrLadung) {
    jsqrLadung = new Promise((fertig, gescheitert) => {
      const skript = document.createElement('script');
      const misslungen = () => { jsqrLadung = null; skript.remove(); gescheitert(leserFehlt()); };
      skript.src = new URL('../vendor/jsQR.js', import.meta.url).href;
      skript.onload = () => (typeof globalThis.jsQR === 'function' ? fertig(globalThis.jsQR) : misslungen());
      skript.onerror = misslungen;
      document.head.append(skript);
    });
  }
  return jsqrLadung;
}

const flaeche = typeof document !== 'undefined' ? document.createElement('canvas') : null;
let stift = null;

/**
 * In einem Bild (Videobild, Foto) nach einem QR-Code suchen.
 * Ausgewertet werden höchstens `maxKante` Pixel je Kante – entweder das ganze Bild, dafür verkleinert, oder
 * (nurMitte) nur ein Quadrat aus der Bildmitte, dafür unverkleinert: Dort liegt der Sucher-Rahmen, und in
 * voller Auflösung wird auch eine Karte gelesen, die etwas weiter von der Kamera entfernt gehalten wird.
 * @returns {string|null} Inhalt des QR-Codes oder null
 */
function suche(jsQR, bild, breite, hoehe, maxKante, nurMitte = false) {
  if (!breite || !hoehe) return null;
  let qx = 0;
  let qy = 0;
  let qb = breite;
  let qh = hoehe;
  if (nurMitte) {
    qb = Math.min(breite, hoehe, maxKante);
    qh = qb;
    qx = Math.floor((breite - qb) / 2);
    qy = Math.floor((hoehe - qh) / 2);
  }
  const faktor = Math.min(1, maxKante / Math.max(qb, qh));
  const b = Math.max(1, Math.round(qb * faktor));
  const h = Math.max(1, Math.round(qh * faktor));
  // Die Arbeitsfläche wächst nur – so wird sie beim Wechsel zwischen ganzem Bild und Bildmitte nicht ständig neu angelegt.
  if (flaeche.width < b) flaeche.width = b;
  if (flaeche.height < h) flaeche.height = h;
  if (!stift) stift = flaeche.getContext('2d', { willReadFrequently: true });
  stift.drawImage(bild, qx, qy, qb, qh, 0, 0, b, h);
  const daten = stift.getImageData(0, 0, b, h);
  const treffer = jsQR(daten.data, b, h, { inversionAttempts: 'dontInvert' });
  return treffer && typeof treffer.data === 'string' && treffer.data !== '' ? treffer.data : null;
}

/** Arbeitsfläche leeren, damit kein Kamerabild im Speicher liegen bleibt. */
function raeumeAuf() {
  if (!flaeche) return;
  flaeche.width = 1;
  flaeche.height = 1;
}

/**
 * QR-Code in einer Bilddatei suchen (z. B. Foto einer Karte).
 * @param {Blob} datei
 * @returns {Promise<string|null>}
 */
export async function leseBilddatei(datei) {
  const jsQR = await ladeJsQR();
  let bild;
  let breite;
  let hoehe;
  let adresse = null;
  if (typeof createImageBitmap === 'function') {
    bild = await createImageBitmap(datei);
    breite = bild.width;
    hoehe = bild.height;
  } else {
    adresse = URL.createObjectURL(datei);
    bild = new Image();
    await new Promise((ok, nein) => { bild.onload = ok; bild.onerror = () => nein(new Error('kein Bild')); bild.src = adresse; });
    breite = bild.naturalWidth;
    hoehe = bild.naturalHeight;
  }
  try {
    // mehrere Größen probieren: Auf einem großen Foto kann der Code klein sein – und umgekehrt.
    for (const kante of [1200, 2000, 700, 3000]) {
      const text = suche(jsQR, bild, breite, hoehe, kante);
      if (text !== null) return text;
      if (Math.max(breite, hoehe) <= kante && kante >= 1200) break; // größer wird es nicht mehr
    }
    return null;
  } finally {
    if (adresse) URL.revokeObjectURL(adresse);
    if (bild && typeof bild.close === 'function') bild.close();
    raeumeAuf();
  }
}

/** Verständliche Meldung zu einem Kamera-Fehler. */
export function kameraMeldung(fehler) {
  switch (fehler && fehler.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Die Kamera ist für diese Seite nicht freigegeben. Bitte erlauben Sie den Kamerazugriff (Symbol in der Adresszeile oder in den Einstellungen des Browsers) und versuchen Sie es noch einmal.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'An diesem Gerät wurde keine Kamera gefunden. Sie können stattdessen ein Foto der Karte auswählen.';
    case 'NotReadableError':
    case 'AbortError':
      return 'Die Kamera lässt sich gerade nicht benutzen – vielleicht verwendet sie ein anderes Programm. Bitte schließen Sie es und versuchen Sie es noch einmal.';
    default:
      return 'Die Kamera konnte nicht gestartet werden. Sie können stattdessen ein Foto der Karte auswählen.';
  }
}

/** So lange wird nach weiter() die eben geprüfte Karte übergangen – sie ist meist noch einen Moment im Bild. */
const SCHONFRIST_MS = 1500;

/**
 * Kamera-Leser für ein <video>-Element. Er liest fortlaufend: Jede NEUE Karte im Bild wird gemeldet,
 * dieselbe Karte nicht immer wieder. So kann man einen ganzen Stapel Karten nacheinander davorhalten.
 * @param {HTMLVideoElement} video
 * @param {(text:string)=>void} aufCode wird aufgerufen, sobald ein anderer QR-Code als zuletzt erkannt wurde
 */
export function erstelleKameraLeser(video, aufCode) {
  let strom = null;
  let zeit = null;
  let jsQR = null;
  let geraete = [];
  let geraetIndex = -1;
  /** zuletzt gemeldeter Inhalt – wird nicht noch einmal gemeldet, solange nichts anderes gelesen wurde */
  let zuletzt = null;
  /** Inhalt, der nach weiter() kurz übergangen wird */
  let uebergangen = null;
  let uebergangenBis = 0;

  /** Zählt die Auswertungen: abwechselnd wird die Bildmitte unverkleinert und das ganze Bild verkleinert angesehen. */
  let runde = 0;

  function takt() {
    zeit = null;
    if (!strom) return;
    if (video.readyState >= 2 && video.videoWidth) {
      let text = null;
      try { text = suche(jsQR, video, video.videoWidth, video.videoHeight, 960, runde++ % 2 === 0); } catch { text = null; }
      const nochSchonfrist = text === uebergangen && Date.now() < uebergangenBis;
      if (text !== null && text !== zuletzt && !nochSchonfrist) {
        zuletzt = text;
        aufCode(text);
      }
    }
    zeit = setTimeout(takt, 120);
  }

  /**
   * Zählt jeden Start und jeden Stopp. Das Einschalten der Kamera dauert (der Browser fragt erst um Erlaubnis).
   * Wird in dieser Zeit gestoppt oder neu gestartet, ist der ältere Start "überholt": Er schaltet die Kamera,
   * die er gerade bekommen hat, sofort wieder aus. So bleibt nie eine Kamera unbemerkt eingeschaltet.
   */
  let anlauf = 0;

  function stopp() {
    anlauf++;
    if (zeit) { clearTimeout(zeit); zeit = null; }
    if (strom) {
      for (const spur of strom.getTracks()) spur.stop();
      strom = null;
    }
    try { video.pause(); } catch { /* egal */ }
    video.srcObject = null;
    raeumeAuf();
  }

  /**
   * Kamera einschalten und mit dem Lesen beginnen.
   * @returns {Promise<boolean>} true = die Kamera läuft; false = dieser Start wurde inzwischen überholt (gestoppt oder neu gestartet)
   */
  async function start(geraeteId) {
    stopp();
    const meiner = ++anlauf;
    const ueberholt = () => meiner !== anlauf;
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      const e = new Error('keine Kamera-Schnittstelle');
      e.name = 'NichtVerfuegbar';
      throw e;
    }
    try {
      jsQR = await ladeJsQR();
      if (ueberholt()) return false;
      const wunsch = geraeteId
        ? { deviceId: { exact: geraeteId } }
        : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } };
      const neuerStrom = await navigator.mediaDevices.getUserMedia({ audio: false, video: wunsch });
      if (ueberholt()) {
        for (const spur of neuerStrom.getTracks()) spur.stop();
        return false;
      }
      strom = neuerStrom;
      video.srcObject = strom;
      await video.play();
      if (ueberholt()) return false;
    } catch (e) {
      if (ueberholt()) return false; // der Fehler gehört zu einem Start, den es nicht mehr gibt
      throw e;
    }
    zuletzt = null;
    uebergangen = null;

    try {
      const alle = await navigator.mediaDevices.enumerateDevices();
      if (ueberholt()) return false;
      geraete = alle.filter((g) => g.kind === 'videoinput' && g.deviceId);
      const aktiv = strom.getVideoTracks()[0]?.getSettings?.().deviceId;
      geraetIndex = geraete.findIndex((g) => g.deviceId === aktiv);
    } catch {
      if (ueberholt()) return false;
      geraete = [];
    }
    takt();
    return true;
  }

  return {
    start,
    stopp,
    /** Ergebnis wurde weggeräumt: Die eben geprüfte Karte kurz übergehen, danach darf auch sie wieder gelesen werden. */
    weiter() {
      uebergangen = zuletzt;
      uebergangenBis = Date.now() + SCHONFRIST_MS;
      zuletzt = null;
    },
    laeuft: () => strom !== null,
    mehrereKameras: () => geraete.length > 1,
    /** zur nächsten Kamera wechseln (z. B. Rückseite/Vorderseite am iPad) */
    wechsle() {
      if (geraete.length < 2) return Promise.resolve(strom !== null);
      const naechste = geraete[(geraetIndex + 1) % geraete.length];
      return start(naechste.deviceId);
    },
  };
}
