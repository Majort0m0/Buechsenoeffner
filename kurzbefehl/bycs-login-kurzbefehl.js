// ByCS-Anmeldung mit QR-Karte – Skript für die Kurzbefehle-Aktion „JavaScript auf Webseite ausführen“.
//
// So arbeitet der Kurzbefehl auf dem iPad:
//   1. „Foto aufnehmen“ öffnet die Kamera (Rückkamera vorgewählt, in der Vorschau lässt sich zur
//      Frontkamera wechseln). Das Kind fotografiert seine Karte.
//   2. „Bildgröße ändern“ verkleinert das Foto (längste Kante 1600 Pixel), „Bild konvertieren“ macht
//      daraus ein JPEG ohne Metadaten (also ohne Ortsangaben).
//   3. „Base64-Codieren“ wandelt die Bilddatei in Text um. Das Ergebnis besteht nur noch aus
//      Buchstaben, Ziffern und den Zeichen + / = (eventuell mit Zeilenumbrüchen).
//   4. Dieses Skript läuft in der geöffneten Safari-Seite. Der Kurzbefehl setzt das Ergebnis aus
//      Schritt 3 unten zwischen die beiden schrägen Anführungszeichen (an die Stelle der Marke für
//      die Karte). Das Skript macht daraus wieder das Bild, sucht darauf den QR-Code (mit dem
//      eingebauten QR-Leser jsQR), entschlüsselt die Karte, trägt Kennung und Passwort ein und
//      drückt genau einmal auf „Login“.
//
// Warum der Umweg über Base64? Kurzbefehle fügt den Inhalt einer Variable wortwörtlich in dieses
// Skript ein. Base64-Text enthält keines der Zeichen, mit denen man aus den schrägen
// Anführungszeichen „ausbrechen“ könnte – was auch immer in der Bilddatei steht. Der Inhalt des
// QR-Codes selbst wird nie in den Text des Skripts eingesetzt: Das Skript liest ihn erst zur
// Laufzeit aus dem Bild und behandelt ihn nur als Daten.
//
// Das Foto lesen geht ohne Netz und unabhängig von den Regeln der Seite (Content-Security-Policy):
// Base64 -> Bytes -> Blob -> createImageBitmap -> Zeichenfläche (canvas) -> Bildpunkte -> jsQR.
// Es wird kein <img> mit einer data:- oder blob:-Adresse gebaut und nichts nachgeladen. Das Foto wird
// nirgends gespeichert und nach dem Lesen verworfen.
//
// Feste Regeln (dieselben wie in shared/login-fill.js und shared/bycs-karte.js):
//   - Gearbeitet wird nur auf https://auth.bycs.de. Auf jeder anderen Seite hört das Skript sofort
//     auf – noch bevor es das Foto, die Karte oder den Schul-Schlüssel anfasst.
//   - Eingetragen wird nur in das bekannte Anmeldeformular, und nur wenn es mit POST zum Anmeldedienst
//     führt – auch wenn die Seite eine eigene Basis-Adresse (<base>) setzt oder der Knopf ein eigenes
//     Ziel oder eine eigene Methode vorgibt. Felder und Knopf müssen zu genau diesem Formular gehören.
//   - Pro Seite wird nur einmal abgeschickt (Markierung data-bycs-karte am Formular).
//   - Zeigt die Seite schon eine Fehlermeldung, wird nichts abgeschickt (Schutz vor Kontosperre).
//   - Es wird höchstens einmal auf „Login“ gedrückt.
//   - Am Ende wird immer completion(...) aufgerufen: mit "OK" oder mit einem kurzen deutschen Satz.
//     Kennung, Passwort und Schul-Schlüssel stehen nie in dieser Meldung.
//
// Diese Datei ist die lesbare Vorlage. build-kurzbefehl.mjs setzt den Schul-Schlüssel und den
// QR-Leser (lib/qr-leser.js) ein und baut daraus den fertigen Kurzbefehl. Das fertige Skript enthält
// den Schul-Schlüssel – bitte wie einen Schlüssel behandeln und nicht weitergeben.
(function () {
  'use strict';

  // Stelle für die Karte: Zwischen den beiden schrägen Anführungszeichen steht im fertigen
  // Kurzbefehl die Variable „Base64-Codiert“ – das Foto der Karte als Base64-Text.
  var FOTO_BASE64 = `KARTE_HIER_EINSETZEN`;
  // Stelle für den Schul-Schlüssel (43 Zeichen aus dem Kartengenerator).
  var SCHLUESSEL = 'SCHUL_SCHLUESSEL_HIER_EINSETZEN';

  var OK = 'OK';
  var LOGIN_HOST = 'auth.bycs.de';
  // Größere Fotos verkleinert das Skript selbst auf diese längste Kante (so groß liefert sie auch der
  // Kurzbefehl). Noch größere Angaben lehnt es ab, statt das iPad lange rechnen zu lassen.
  var MAX_KANTE = 1600;
  var MAX_FOTO_ZEICHEN = 12 * 1024 * 1024;
  var MAX_PIXEL = 50 * 1000 * 1000;
  // Der QR-Leser findet denselben Code je nach Bildgröße mal und mal nicht (unscharfe große Codes eher
  // im verkleinerten Bild, kleine Codes eher in der vergrößerten Bildmitte). Deshalb mehrere Versuche,
  // die schnellen und treffsicheren zuerst. Aufgehört wird, sobald eine ByCS-Karte gefunden ist.
  // anteil = Ausschnitt um die Bildmitte, groesse = Vergrößerung dieses Ausschnitts.
  var VERSUCHE = [
    { anteil: 1, groesse: 0.5 },
    { anteil: 0.5, groesse: 2 },
    { anteil: 1, groesse: 0.75 },
    { anteil: 1, groesse: 0.3 },
    { anteil: 1, groesse: 1 }
  ];
  var MELDUNG = {
    FALSCHE_SEITE: 'Das ist nicht die ByCS-Anmeldeseite. Öffne die Lernplattform in Safari und starte den Kurzbefehl noch einmal. Siehst du schon Kurse? Dann ist schon jemand angemeldet. Sind es nicht deine, melde dich zuerst ab.',
    KEIN_FORMULAR: 'Auf dieser Seite fehlt das Anmeldeformular. Lade die Seite neu und versuche es noch einmal.',
    FORMULAR_FREMD: 'Das Anmeldeformular sieht anders aus als erwartet. Zur Sicherheit wurde nichts eingetragen. Bitte sag deiner Lehrkraft Bescheid.',
    FEHLER_ANGEZEIGT: 'Die Seite zeigt schon eine Fehlermeldung. Damit dein Zugang nicht gesperrt wird, wurde nichts abgeschickt. Bitte sag deiner Lehrkraft Bescheid.',
    SCHON_ABGESCHICKT: 'Die Anmeldung wurde gerade schon abgeschickt. Bitte warte einen Moment. Passiert nichts, lade die Seite neu.',
    KNOPF_GESPERRT: 'Der Login-Knopf lässt sich gerade nicht drücken. Lade die Seite neu und versuche es noch einmal.',
    KEIN_CODE: 'Auf dem Foto war kein Code zu erkennen. Halte die Karte näher an die Kamera und versuche es noch einmal.',
    FOTO_UNLESBAR: 'Das Foto konnte nicht gelesen werden. Bitte versuche es noch einmal.',
    FOTO_ZU_GROSS: 'Das Foto ist zu groß für diesen Kurzbefehl. Bitte sag deiner Lehrkraft Bescheid.',
    KEINE_KARTE: 'Das ist keine ByCS-Anmeldekarte. Bitte halte deine Anmeldekarte vor die Kamera.',
    ANDERER_SCHLUESSEL: 'Diese Karte passt nicht zu diesem iPad: Sie wurde mit einem anderen Schul-Schlüssel erstellt. Bitte sag deiner Lehrkraft Bescheid.',
    BESCHAEDIGT: 'Die Karte konnte nicht gelesen werden. Bitte fotografiere sie noch einmal. Klappt es wieder nicht, brauchst du eine neue Karte.',
    INHALT_UNGUELTIG: 'Auf der Karte stehen keine gültigen Zugangsdaten. Bitte sag deiner Lehrkraft Bescheid.',
    SCHLUESSEL_UNGUELTIG: 'In diesem Kurzbefehl fehlt der Schul-Schlüssel. Bitte sag deiner Lehrkraft Bescheid.',
    EINRICHTUNG: 'Der Kurzbefehl ist nicht richtig eingerichtet: Das Foto der Karte kommt nicht im Skript an. Bitte sag deiner Lehrkraft Bescheid.',
    KEIN_BILDLESER: 'Dieses Gerät kann das Foto auf dieser Seite nicht auswerten. Bitte sag deiner Lehrkraft Bescheid.',
    KEIN_WEBCRYPTO: 'Dieses Gerät kann die Karte auf dieser Seite nicht entschlüsseln. Bitte sag deiner Lehrkraft Bescheid.',
    UNERWARTET: 'Unerwarteter Fehler im Kurzbefehl. Bitte sag deiner Lehrkraft Bescheid.'
  };

  // Rückmeldung an den Kurzbefehl – genau einmal, egal was passiert.
  var gemeldet = false;
  function melde(text) {
    if (gemeldet) return;
    gemeldet = true;
    if (typeof completion === 'function') completion(text);
  }

  // Bei einem unerwarteten Fehler nur dessen Art nennen (z. B. "TypeError") – niemals den
  // Fehlertext selbst, denn der könnte Daten enthalten.
  function meldeUnerwartet(fehler) {
    var art = fehler && typeof fehler.name === 'string' && /^[A-Za-z]{1,30}$/.test(fehler.name) ? ' (' + fehler.name + ')' : '';
    melde(MELDUNG.UNERWARTET + art);
  }

  try {
    // 1. Zuallererst: Sind wir überhaupt auf der ByCS-Anmeldeseite? Wenn nicht, ist hier Schluss.
    if (location.protocol !== 'https:' || location.host !== LOGIN_HOST) {
      melde(MELDUNG.FALSCHE_SEITE);
      return;
    }

    var SELEKTOREN = {
      formular: '#kc-form-login',
      kennung: '#input-username',
      passwort: '#input-password',
      knopf: '#button-do-log-in',
      fehler: '[id^="input-error"], .alert-error, #kc-error-message'
    };
    var MERKER = 'data-bycs-karte';
    var PREFIX = 'BYCS1:';
    // Zusatzdaten der Verschlüsselung: die Zeichen "BYCS1"
    var AAD = new Uint8Array([66, 89, 67, 83, 49]);
    var KEY_BYTES = 32, NONCE_BYTES = 12, ID_BYTES = 2, TAG_BYTES = 16;

    // Führt eine Adresse zum ByCS-Anmeldedienst (https und richtiger Host)? Relative Adressen werden
    // so aufgelöst wie beim Abschicken: gegen die Basis-Adresse der Seite (ein <base> zählt mit).
    var zieltAufAnmeldedienst = function (adresse) {
      var ziel;
      try { ziel = new URL(adresse, document.baseURI); } catch (e) { ziel = null; }
      return !!ziel && ziel.protocol === 'https:' && ziel.host === LOGIN_HOST;
    };
    // Ziel und Methode des Formulars über die Getter des Prototyps lesen – nicht über formular.action
    // oder formular.method: Ein Feld namens "action" oder "method" würde diese sonst verdecken.
    var formularAngabe = function (formular, name) {
      return Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, name).get.call(formular);
    };

    // 2. Seite prüfen: Formular vorhanden, führt zum Anmeldedienst, keine Fehlermeldung zu sehen.
    //    Liefert { meldung } oder die gefundenen Felder.
    var pruefeSeite = function () {
      if (location.protocol !== 'https:' || location.host !== LOGIN_HOST) return { meldung: MELDUNG.FALSCHE_SEITE };
      var formular = document.querySelector(SELEKTOREN.formular);
      var kennung = document.querySelector(SELEKTOREN.kennung);
      var passwort = document.querySelector(SELEKTOREN.passwort);
      var knopf = document.querySelector(SELEKTOREN.knopf);
      if (!formular || !kennung || !passwort || !knopf) return { meldung: MELDUNG.KEIN_FORMULAR };
      if (!(formular instanceof HTMLFormElement) || !(kennung instanceof HTMLInputElement) || !(passwort instanceof HTMLInputElement)) {
        return { meldung: MELDUNG.KEIN_FORMULAR };
      }
      // Felder und Knopf müssen wirklich zu diesem Formular gehören.
      if (kennung.form !== formular || passwort.form !== formular || knopf.form !== formular) return { meldung: MELDUNG.FORMULAR_FREMD };
      // Das Formular muss zum Anmeldedienst führen. Auch der Knopf darf kein anderes Ziel vorgeben.
      if (!zieltAufAnmeldedienst(formularAngabe(formular, 'action'))) return { meldung: MELDUNG.FORMULAR_FREMD };
      if (knopf.hasAttribute('formaction') && !zieltAufAnmeldedienst(knopf.getAttribute('formaction'))) return { meldung: MELDUNG.FORMULAR_FREMD };
      // Abgeschickt wird nur mit POST – bei GET stünde das Passwort in der Adresse. Auch hier darf der
      // Knopf nichts anderes vorgeben. (Der Browser vergleicht die Angabe ohne Rücksicht auf Groß- und
      // Kleinschreibung, aber ohne Leerzeichen zu entfernen – " post " gilt bei ihm als GET.)
      if (formularAngabe(formular, 'method') !== 'post') return { meldung: MELDUNG.FORMULAR_FREMD };
      if (knopf.hasAttribute('formmethod') && String(knopf.getAttribute('formmethod')).toLowerCase() !== 'post') return { meldung: MELDUNG.FORMULAR_FREMD };
      var fehler = Array.prototype.slice.call(document.querySelectorAll(SELEKTOREN.fehler))
        .map(function (e) { return (e.innerText || e.textContent || '').trim(); })
        .filter(Boolean)[0];
      if (fehler) return { meldung: MELDUNG.FEHLER_ANGEZEIGT };
      // Wurde auf dieser Seite schon einmal abgeschickt? Dann kein zweites Mal.
      if (formular.hasAttribute(MERKER)) return { meldung: MELDUNG.SCHON_ABGESCHICKT };
      if (knopf.disabled) return { meldung: MELDUNG.KNOPF_GESPERRT };
      return { formular: formular, kennung: kennung, passwort: passwort, knopf: knopf };
    };

    var base64ZuBytes = function (b64) {
      var bin = atob(b64);
      var out = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    };

    // base64url (die Zeichen - und _ statt + und /, ohne =) – genau wie in shared/bycs-karte.js
    var base64UrlZuBytes = function (text) {
      if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('kein base64url');
      return base64ZuBytes(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
    };

    // Der QR-Leser (jsQR, Apache-Lizenz 2.0). Beim Bau steht an dieser Stelle die Bibliothek aus
    // lib/qr-leser.js – eine Funktion (Bildpunkte, Breite, Höhe, Einstellungen) -> gefundener Code oder null.
    var leseQrCode = QR_LESER_HIER_EINSETZEN;

    // Sieht der Inhalt eines QR-Codes nach einer ByCS-Karte aus? Beim Vorspann ist Groß- und
    // Kleinschreibung egal (falls ein Gerät "BYCS1:" wie den Anfang einer Internetadresse behandelt).
    var istKarte = function (text) {
      return text.trim().slice(0, PREFIX.length).toUpperCase() === PREFIX;
    };

    // 3. Das vom Kurzbefehl eingesetzte Foto (Base64) lesen und darauf den QR-Code suchen.
    //    Liefert { text } (Inhalt des QR-Codes) oder { meldung }.
    var leseFoto = async function () {
      var roh = String(FOTO_BASE64);
      FOTO_BASE64 = null; // das Foto nicht länger als nötig aufheben
      roh = roh.replace(/\s+/g, '');
      if (roh === '') return { meldung: MELDUNG.FOTO_UNLESBAR };
      if (roh.length > MAX_FOTO_ZEICHEN) return { meldung: MELDUNG.FOTO_ZU_GROSS };
      // Kein Base64? Dann fehlt im Kurzbefehl die Variable oder der Schritt „Base64-Codieren“.
      if (!/^[A-Za-z0-9+\/]+={0,2}$/.test(roh)) return { meldung: MELDUNG.EINRICHTUNG };
      var bytes;
      try { bytes = base64ZuBytes(roh); } catch (e) { return { meldung: MELDUNG.EINRICHTUNG }; }
      roh = null;
      if (typeof createImageBitmap !== 'function' || typeof Blob !== 'function') return { meldung: MELDUNG.KEIN_BILDLESER };

      // Das Bild entschlüsseln – ohne <img> und ohne Adresse, also unabhängig von den Regeln der Seite.
      var bild = null;
      try { bild = await createImageBitmap(new Blob([bytes])); } catch (e) { bild = null; }
      bytes = null;
      if (!bild || !(bild.width > 0) || !(bild.height > 0)) return { meldung: MELDUNG.FOTO_UNLESBAR };
      var leinwand = null;
      try {
        if (bild.width * bild.height > MAX_PIXEL) return { meldung: MELDUNG.FOTO_ZU_GROSS };
        // Eine Zeichenfläche, die nie in die Seite eingefügt wird.
        leinwand = document.createElement('canvas');
        var malen = leinwand.getContext('2d');
        if (!malen || typeof malen.getImageData !== 'function') return { meldung: MELDUNG.KEIN_BILDLESER };
        var faktor = Math.min(1, MAX_KANTE / Math.max(bild.width, bild.height));
        var fremderCode = '';
        for (var i = 0; i < VERSUCHE.length; i++) {
          // Ausschnitt um die Bildmitte, vergrößert oder verkleinert auf die Zeichenfläche
          var ausBreite = bild.width * VERSUCHE[i].anteil;
          var ausHoehe = bild.height * VERSUCHE[i].anteil;
          var breite = Math.max(1, Math.round(ausBreite * faktor * VERSUCHE[i].groesse));
          var hoehe = Math.max(1, Math.round(ausHoehe * faktor * VERSUCHE[i].groesse));
          leinwand.width = breite;
          leinwand.height = hoehe;
          malen.imageSmoothingEnabled = true;
          malen.imageSmoothingQuality = 'high';
          malen.drawImage(bild, (bild.width - ausBreite) / 2, (bild.height - ausHoehe) / 2, ausBreite, ausHoehe, 0, 0, breite, hoehe);
          // Gedruckte Karten sind dunkel auf hell – ein Versuch mit vertauschten Farben ist nicht nötig.
          // Gespiegelte Codes (Frontkamera) probiert jsQR von selbst.
          var code = leseQrCode(malen.getImageData(0, 0, breite, hoehe).data, breite, hoehe, { inversionAttempts: 'dontInvert' });
          var inhalt = code && typeof code.data === 'string' ? code.data : '';
          if (istKarte(inhalt)) return { text: inhalt };
          // Ein anderer Code (zum Beispiel ein Plakat im Hintergrund) beendet die Suche nicht. Codes ohne
          // Inhalt zählen gar nicht: jsQR „findet“ sie manchmal in leeren Flächen.
          if (fremderCode === '') fremderCode = inhalt;
        }
        return fremderCode === '' ? { meldung: MELDUNG.KEIN_CODE } : { text: fremderCode };
      } finally {
        if (leinwand) { leinwand.width = 0; leinwand.height = 0; }
        if (typeof bild.close === 'function') bild.close();
      }
    };

    // 4. Karte entschlüsseln – Format "BYCS1" wie in shared/bycs-karte.js. Liefert { u, p } oder { meldung }.
    var entschluesseln = async function (inhalt) {
      var text = String(inhalt).trim();
      if (!istKarte(text)) return { meldung: MELDUNG.KEINE_KARTE };

      var roh;
      try { roh = base64UrlZuBytes(String(SCHLUESSEL).trim()); } catch (e) { roh = null; }
      if (!roh || roh.length !== KEY_BYTES) return { meldung: MELDUNG.SCHLUESSEL_UNGUELTIG };

      var bytes;
      try { bytes = base64UrlZuBytes(text.slice(PREFIX.length)); } catch (e) { bytes = null; }
      if (!bytes || bytes.length < ID_BYTES + NONCE_BYTES + TAG_BYTES + 1) return { meldung: MELDUNG.BESCHAEDIGT };

      var subtle = window.crypto && window.crypto.subtle;
      if (!subtle) return { meldung: MELDUNG.KEIN_WEBCRYPTO };

      // Die ersten zwei Bytes sagen, mit welchem Schul-Schlüssel die Karte erstellt wurde.
      var id = new Uint8Array(await subtle.digest('SHA-256', roh)).slice(0, ID_BYTES);
      if (bytes[0] !== id[0] || bytes[1] !== id[1]) return { meldung: MELDUNG.ANDERER_SCHLUESSEL };

      var nonce = bytes.slice(ID_BYTES, ID_BYTES + NONCE_BYTES);
      var chiffrat = bytes.slice(ID_BYTES + NONCE_BYTES);
      var klar;
      try {
        var aes = await subtle.importKey('raw', roh, { name: 'AES-GCM' }, false, ['decrypt']);
        klar = await subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: AAD }, aes, chiffrat);
      } catch (e) {
        return { meldung: MELDUNG.BESCHAEDIGT };
      }

      var daten;
      try { daten = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(klar)); } catch (e) { daten = null; }
      if (!daten || typeof daten.u !== 'string' || typeof daten.p !== 'string' || !daten.u || !daten.p) {
        return { meldung: MELDUNG.INHALT_UNGUELTIG };
      }
      return { u: daten.u, p: daten.p };
    };

    // Wert so eintragen, wie es auch eine Eingabe über die Tastatur täte.
    var setze = function (feld, wert) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(feld, wert);
      feld.dispatchEvent(new Event('input', { bubbles: true }));
      feld.dispatchEvent(new Event('change', { bubbles: true }));
    };

    var ablauf = async function () {
      var seite = pruefeSeite();
      if (seite.meldung) return seite.meldung;

      var foto = await leseFoto();
      if (foto.meldung) return foto.meldung;
      var karte = await entschluesseln(foto.text);
      if (karte.meldung) return karte.meldung;

      // 5. Unmittelbar vor dem Eintragen noch einmal prüfen, dann eintragen und genau einmal drücken.
      seite = pruefeSeite();
      if (seite.meldung) return seite.meldung;
      seite.formular.setAttribute(MERKER, 'abgeschickt');
      setze(seite.kennung, karte.u);
      setze(seite.passwort, karte.p);
      seite.knopf.click();
      return OK;
    };

    ablauf().then(melde, meldeUnerwartet);
  } catch (fehler) {
    meldeUnerwartet(fehler);
  }
})();
