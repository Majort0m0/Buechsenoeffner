// Gemeinsame Ausfüll-Logik für die ByCS-Anmeldeseite (auth.bycs.de).
//
// `anmeldeSkript(u, p)` liefert JavaScript-Quelltext, der IN der Anmeldeseite ausgeführt wird
// (Electron: webContents.executeJavaScript, Tests: page.evaluate). Der iPad-Kurzbefehl enthält
// dieselbe Logik als eigene Kopie – ein Test vergleicht das Verhalten beider.
//
// Regeln, die hier fest eingebaut sind:
//   1. Ausgefüllt wird NUR auf dem Host auth.bycs.de (über https) und nur, wenn das bekannte
//      Formular vorhanden ist. Auf jeder anderen Seite passiert nichts.
//   2. Abgeschickt wird nur, wenn Kennungsfeld, Passwortfeld und Knopf zu genau diesem Formular
//      gehören, das Ziel (auch ein eigenes Ziel des Knopfs, auch bei <base>) https://auth.bycs.de ist
//      und die Methode POST ist (bei GET stünde das Passwort in der Adresse).
//   3. Pro Seite wird höchstens EINMAL abgeschickt (Markierung am Formular). Zeigt die Seite bereits
//      eine Fehlermeldung (z. B. falsches Passwort), wird NICHT erneut abgeschickt – sonst droht eine
//      Kontosperre.
//   4. Das Ergebnis ist ein kleines Objekt { ok, status, meldung } ohne Zugangsdaten.
//      status: ABGESCHICKT | FALSCHE_SEITE | KEIN_FORMULAR | SCHON_ABGESCHICKT | FEHLER_ANGEZEIGT | SKRIPTFEHLER

export const LOGIN_HOST = 'auth.bycs.de';
export const SELEKTOREN = Object.freeze({
  formular: '#kc-form-login',
  kennung: '#input-username',
  passwort: '#input-password',
  knopf: '#button-do-log-in',
  fehler: '[id^="input-error"], .alert-error, #kc-error-message',
});

/**
 * Diese Funktion wird als Text in die Seite übertragen – sie darf nichts von außen verwenden.
 * @returns {{ok:boolean, status:string, meldung:string}}
 */
export function fuelleAnmeldung(u, p, erlaubterHost, sel) {
  const ergebnis = (ok, status, meldung) => ({ ok, status, meldung });
  try {
    if (location.protocol !== 'https:' || location.host !== erlaubterHost) {
      return ergebnis(false, 'FALSCHE_SEITE', 'Das ist nicht die ByCS-Anmeldeseite.');
    }
    const formular = document.querySelector(sel.formular);
    const kennung = document.querySelector(sel.kennung);
    const passwort = document.querySelector(sel.passwort);
    const knopf = document.querySelector(sel.knopf);
    if (!(formular instanceof HTMLFormElement) || !(kennung instanceof HTMLInputElement)
        || !(passwort instanceof HTMLInputElement) || !knopf) {
      return ergebnis(false, 'KEIN_FORMULAR', 'Auf dieser Seite gibt es kein Anmeldeformular.');
    }
    // Felder und Knopf müssen zu genau diesem Formular gehören – sonst könnte das Passwort mit
    // einem anderen Formular woandershin gehen.
    if (kennung.form !== formular || passwort.form !== formular || knopf.form !== formular) {
      return ergebnis(false, 'KEIN_FORMULAR', 'Das Anmeldeformular ist nicht vollständig.');
    }
    if (formular.hasAttribute('data-bycs-karte')) {
      return ergebnis(false, 'SCHON_ABGESCHICKT', 'Die Anmeldung wurde auf dieser Seite schon einmal abgeschickt.');
    }
    // Wohin und wie wird abgeschickt? Ziel und Methode über die Getter des Prototyps lesen: Ein Feld
    // namens "action" oder "method" würde die gleichnamigen Eigenschaften des Formulars sonst verdecken.
    // Relative Adressen werden wie beim Abschicken gegen die Basis-Adresse der Seite (<base>) aufgelöst.
    const lies = (name) => Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, name).get.call(formular);
    const sicher = (adresse) => {
      try { const z = new URL(adresse, document.baseURI); return z.protocol === 'https:' && z.host === erlaubterHost; }
      catch { return false; }
    };
    const zielOk = sicher(lies('action'))
      && (!knopf.hasAttribute('formaction') || sicher(knopf.getAttribute('formaction')));
    const methodeOk = lies('method') === 'post'
      && (!knopf.hasAttribute('formmethod') || String(knopf.getAttribute('formmethod')).trim().toLowerCase() === 'post');
    if (!zielOk || !methodeOk) {
      return ergebnis(false, 'FALSCHE_SEITE', 'Das Anmeldeformular führt nicht zum ByCS-Anmeldedienst.');
    }
    const fehler = Array.from(document.querySelectorAll(sel.fehler))
      .map((e) => (e.innerText || e.textContent || '').trim()).filter(Boolean)[0];
    if (fehler) {
      return ergebnis(false, 'FEHLER_ANGEZEIGT', fehler.slice(0, 200));
    }
    const setze = (feld, wert) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(feld, wert);
      feld.dispatchEvent(new Event('input', { bubbles: true }));
      feld.dispatchEvent(new Event('change', { bubbles: true }));
    };
    formular.setAttribute('data-bycs-karte', 'abgeschickt');
    setze(kennung, u);
    setze(passwort, p);
    knopf.click();
    return ergebnis(true, 'ABGESCHICKT', 'Anmeldung wurde abgeschickt.');
  } catch (e) {
    return ergebnis(false, 'SKRIPTFEHLER', String((e && e.message) || e).slice(0, 200));
  }
}

/** JavaScript-Quelltext, der die Anmeldung in der aktuellen Seite ausfüllt und abschickt. */
export function anmeldeSkript(u, p) {
  return `(${fuelleAnmeldung.toString()})(${JSON.stringify(String(u))}, ${JSON.stringify(String(p))}, ${JSON.stringify(LOGIN_HOST)}, ${JSON.stringify(SELEKTOREN)})`;
}
