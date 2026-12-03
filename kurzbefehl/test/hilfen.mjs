// Gemeinsame Hilfen für die Tests des Kurzbefehls.
//
// Kein Test berührt den echten ByCS-Server: Die Anmeldeseite wird als Nachbau lokal eingespielt
// (unter der Adresse https://auth.bycs.de/...), jede andere Netzwerkanfrage wird abgebrochen.
// Es werden nur erfundene Zugangsdaten und Wegwerf-Schlüssel verwendet.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { fertigesSkript, ladeVorlage, setzeKarteEin, MARKE_SCHLUESSEL } from '../lib/skript.mjs';

export const FIXTURE = readFileSync(fileURLToPath(new URL('../../test/fixtures/anmeldeseite.html', import.meta.url)), 'utf8');
export const LOGIN_URL = 'https://auth.bycs.de/realms/bycs/protocol/openid-connect/auth?client_id=test';
export const ACTION_OK = 'https://auth.bycs.de/realms/bycs/login-actions/authenticate?session_code=TEST';

/**
 * Mit diesen Kopfzeilen liefert der echte ByCS-Anmeldedienst seine Anmeldeseite aus (einmal gemessen,
 * nicht in diesen Tests). Der Nachbau bekommt dieselben, damit das Skript im Test unter denselben
 * Sicherheitsregeln des Browsers läuft wie auf der echten Seite.
 */
export const KOPFZEILEN_DER_ANMELDESEITE = Object.freeze({
  'Content-Security-Policy': "frame-src 'self'; frame-ancestors 'self' *.mebis.bayern.de *.bycs-int.de *.bycs.bayern.de *.bycs.de; object-src 'none';",
  'X-Frame-Options': 'SAMEORIGIN',
});

export const pause = (ms) => new Promise((weiter) => setTimeout(weiter, ms));

/** Wartet, bis die Bedingung stimmt (oder die Zeit um ist). Liefert, ob sie am Ende stimmte. */
export async function warteBis(bedingung, zeitMs = 5000) {
  const ende = Date.now() + zeitMs;
  while (Date.now() < ende) {
    if (bedingung()) return true;
    await pause(20);
  }
  return bedingung();
}

/**
 * Base64 so, wie es die Kurzbefehle-Aktion „Base64-Codieren“ liefert: der Text als UTF-8, dann Base64.
 * @param {'None'|'Every 64 Characters'|'Every 76 Characters'} umbruch Einstellung „Zeilenumbrüche“ der Aktion
 */
export function base64WieKurzbefehle(text, umbruch = 'None') {
  const b64 = Buffer.from(String(text), 'utf8').toString('base64');
  const breite = umbruch === 'Every 64 Characters' ? 64 : umbruch === 'Every 76 Characters' ? 76 : 0;
  if (!breite) return b64;
  return (b64.match(new RegExp(`.{1,${breite}}`, 'g')) ?? []).join('\r\n');
}

/**
 * Das Skript, wie es am Ende in der Safari-Seite ankommt: Der Kurzbefehl hat den gescannten Text
 * Base64-codiert und wortwörtlich an die Stelle der Karte gesetzt.
 */
export function skriptNachScan(skript, gescannt, umbruch = 'None') {
  return setzeKarteEin(skript, base64WieKurzbefehle(gescannt, umbruch));
}

/** Die lesbare Vorlage mit eingesetztem Schlüssel (ohne die Aufbereitung des Baus) – zum Vergleich. */
export function vorlageMitSchluessel(schluessel) {
  return ladeVorlage().replace(MARKE_SCHLUESSEL, () => schluessel);
}

/** Liest die Tabelle der Meldungen (Name -> Text) aus der Vorlage, damit die Tests keine Texte doppelt führen. */
export function leseMeldungen(vorlage = ladeVorlage()) {
  const treffer = /var MELDUNG = \{([\s\S]*?)\n  \};/.exec(vorlage);
  if (!treffer) throw new Error('Die Tabelle MELDUNG wurde in der Vorlage nicht gefunden.');
  return new Function(`return {${treffer[1]}};`)();
}

export { fertigesSkript };

/**
 * Öffnet eine Seite, in der NUR der Nachbau erreichbar ist, und zeichnet alles auf, was passiert.
 * `fuehreAus(skript)` startet ein Skript genau so, wie es die Kurzbefehle-App in Safari tut:
 * als Rumpf einer Funktion mit dem einen Parameter `completion` (siehe ANLEITUNG.md, Quellen).
 * Wie dort gehen beim Aufruf von completion(...) außer dem Ergebnis auch Adresse, Titel, HTML-Text
 * und markierter Text der Seite an die Kurzbefehle-App – die Tests prüfen, dass darin keine
 * Zugangsdaten stehen.
 */
export async function oeffneSeite(browser, url = LOGIN_URL, { action = ACTION_OK, fehler = '', html = null } = {}) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const gesendet = [];        // abgeschickte Formulare
  const fremdeAnfragen = [];  // alles, was die Seite sonst noch laden wollte (wird abgebrochen)
  const dialoge = [];         // alert/confirm/prompt
  const konsole = [];         // Ausgaben in der Browser-Konsole
  const meldungen = [];       // Aufrufe von completion(...), als JSON-Text wie bei Kurzbefehle

  page.on('dialog', (dialog) => { dialoge.push({ art: dialog.type(), text: dialog.message() }); dialog.dismiss().catch(() => {}); });
  page.on('console', (nachricht) => konsole.push(nachricht.text()));
  await page.exposeFunction('__bycsTestMeldung', (json) => { meldungen.push(json); });

  await context.route('**/*', async (route) => {
    const anfrage = route.request();
    if (anfrage.method() === 'POST') {
      gesendet.push({ url: anfrage.url(), body: anfrage.postData() ?? '' });
      // Erst antworten, wenn die Rückmeldung des Skripts angekommen ist – sonst könnte der
      // Seitenwechsel sie im Test verschlucken.
      await warteBis(() => meldungen.length > 0, 3000);
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<title>angenommen</title>ok' }).catch(() => {});
    }
    if (anfrage.url() === url) {
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        headers: { ...KOPFZEILEN_DER_ANMELDESEITE },
        body: html ?? FIXTURE.replace('__ACTION__', action).replace('<!--FEHLER-->', fehler),
      });
    }
    if (!anfrage.url().endsWith('/favicon.ico')) fremdeAnfragen.push(anfrage.url());
    return route.abort();
  });
  const antwort = await page.goto(url);
  /** Kopfzeilen, mit denen die Seite beim Browser angekommen ist (Namen klein geschrieben). */
  const kopfzeilen = antwort ? antwort.headers() : {};

  /** Führt das Skript aus und liefert die neuen Rückmeldungen (als Texte) und eine eventuelle Ausnahme. */
  const fuehreAus = async (skript, { warteMs = 5000, nachlaufMs = 300 } = {}) => {
    const vorher = meldungen.length;
    await page.evaluate((quelle) => {
      try {
        const benutzerSkript = new Function('completion', quelle);
        benutzerSkript(function (ergebnis) {
          // Das nimmt die Kurzbefehle-App in diesem Augenblick von der Seite mit (wie in ihrer Datei ActionExtension.js).
          const seite = {
            URL: document.URL,
            title: document.title,
            document: document.documentElement ? document.documentElement.outerHTML : '',
            selectionText: String(document.getSelection() ?? ''),
          };
          window.__bycsTestMeldung(JSON.stringify({ ergebnis: JSON.stringify(ergebnis) ?? null, seite }));
        });
      } catch (e) {
        window.__bycsTestMeldung(JSON.stringify({ ausnahme: String(e) }));
      }
    }, skript);
    await warteBis(() => meldungen.length > vorher, warteMs);
    await pause(nachlaufMs); // käme noch ein zweiter Aufruf oder ein zweites Formular, wäre es jetzt da
    const neu = meldungen.slice(vorher).map((json) => JSON.parse(json));
    return {
      aufrufe: neu.length,
      // completion(x) reicht x als JSON weiter; ein Text kommt also als Text wieder heraus
      texte: neu.filter((m) => 'ergebnis' in m).map((m) => (m.ergebnis === null ? undefined : JSON.parse(m.ergebnis))),
      ausnahmen: neu.filter((m) => 'ausnahme' in m).map((m) => m.ausnahme),
      // was die Kurzbefehle-App zusammen mit dem Ergebnis von der Seite mitbekommt
      seiten: neu.filter((m) => 'seite' in m).map((m) => m.seite),
    };
  };

  return {
    context, page, gesendet, fremdeAnfragen, dialoge, konsole, meldungen, kopfzeilen, fuehreAus,
    schliesse: async () => { await context.close(); },
  };
}

/** Sucht einen zweiten gültigen Schlüssel, dessen Kurz-Kennung von der des ersten abweicht bzw. ihr gleicht. */
export async function schluesselMitKennung(neuerSchluessel, schluesselKennung, { gleichWie = null, andersAls = null } = {}) {
  for (let versuch = 0; versuch < 2_000_000; versuch++) {
    const k = neuerSchluessel();
    const kennung = await schluesselKennung(k);
    if (gleichWie !== null && kennung === gleichWie.kennung && k !== gleichWie.schluessel) return k;
    if (andersAls !== null && kennung !== andersAls) return k;
  }
  throw new Error('Kein passender Test-Schlüssel gefunden.');
}

// ---------- Kurzbefehl-Datei lesen und „nachspielen“ ----------

export const PLUTIL = '/usr/bin/plutil';
/** Gibt es das macOS-Werkzeug plutil? (Ohne es werden die Datei-Tests übersprungen.) */
export const hatPlutil = existsSync(PLUTIL);

/** Prüft eine Property-List mit „plutil -lint“. Liefert die Ausgabe des Werkzeugs, wirft bei Fehlern. */
export function plutilLint(datei) {
  return execFileSync(PLUTIL, ['-lint', datei], { encoding: 'utf8' });
}

/** Liest eine Kurzbefehl-Datei (Property-List) mit plutil und liefert sie als JavaScript-Objekt. */
export function liesPlist(datei) {
  return JSON.parse(execFileSync(PLUTIL, ['-convert', 'json', '-o', '-', datei], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
}

const KENNUNG = {
  URL_OEFFNEN: 'is.workflow.actions.openurl',
  MITTEILUNG: 'is.workflow.actions.notification',
  STOPP: 'is.workflow.actions.exit',
  SCANNEN: 'is.workflow.actions.scanbarcode',
  TEXT: 'is.workflow.actions.gettext',
  BASE64: 'is.workflow.actions.base64encode',
  JAVASCRIPT: 'is.workflow.actions.runjavascriptonwebpage',
  WENN: 'is.workflow.actions.conditional',
  HINWEIS: 'is.workflow.actions.alert',
  KOMMENTAR: 'is.workflow.actions.comment',
};

/** Die Safari-Seite, die der Kurzbefehl aus dem Teilen-Menü bekommt (nur ein Merkzeichen). */
const SAFARI_SEITE = Symbol('Safari-Seite');

/**
 * Spielt einen Kurzbefehl (so, wie er in der Datei steht) nach – unabhängig vom Programm, das ihn gebaut hat.
 * Variablen werden dabei WORTWÖRTLICH in Texte eingesetzt, genau wie es die Kurzbefehle-App tut.
 *
 * @param {object} kurzbefehl  Inhalt der Datei (siehe liesPlist)
 * @param {string} gescannt    was die Kamera gelesen hat
 * @param {(skript: string) => Promise<any>} fuehreJavaScriptAus  führt das Skript „in Safari“ aus und liefert, was es an completion(...) übergibt
 * @param {{umbruch?: string, ausSafari?: boolean}} [optionen] umbruch erzwingt eine andere Einstellung für die Zeilenumbrüche von Base64;
 *   ausSafari: false = ohne Safari-Seite gestartet (Home-Bildschirm, App Kurzbefehle, Siri)
 * @returns {Promise<{skript: string|null, eingesetzt: string|null, ergebnis: any, hinweise: {titel: string, text: string}[], mitteilungen: {titel: string, text: string}[], geoeffnet: string[], gescannt: number, gestoppt: boolean}>}
 */
export async function spieleKurzbefehl(kurzbefehl, gescannt, fuehreJavaScriptAus, { umbruch = null, ausSafari = true } = {}) {
  const lauf = { skript: null, eingesetzt: null, ergebnis: undefined, hinweise: [], mitteilungen: [], geoeffnet: [], gescannt: 0, gestoppt: false };
  // „Wenn es keine Eingabe gibt“: Ohne Angabe läuft der Kurzbefehl weiter, mit Angabe hört er hier auf.
  if (!ausSafari && kurzbefehl.WFWorkflowNoInputBehavior) { lauf.gestoppt = true; return lauf; }
  const werte = new Map();
  const wert = (verweis) => {
    if (verweis.Type === 'ExtensionInput') return ausSafari ? SAFARI_SEITE : undefined;
    if (verweis.Type !== 'ActionOutput') throw new Error(`Unerwartete Variable: ${verweis.Type}`);
    if (!werte.has(verweis.OutputUUID)) throw new Error(`Variable ${verweis.OutputName} ist an dieser Stelle noch nicht belegt.`);
    return werte.get(verweis.OutputUUID);
  };
  // Text mit Variablen: jede Variable wird an ihrer Stelle (ein Platzhalter-Zeichen) wortwörtlich eingesetzt.
  const rendere = (text) => {
    if (typeof text === 'string') return text;
    if (text.WFSerializationType !== 'WFTextTokenString') throw new Error(`Unerwartete Textart: ${text.WFSerializationType}`);
    let { string } = text.Value;
    const stellen = Object.entries(text.Value.attachmentsByRange ?? {}).map(([bereich, verweis]) => {
      const m = /^\{(\d+), (\d+)\}$/.exec(bereich);
      if (!m) throw new Error(`Unlesbare Stelle: ${bereich}`);
      return { ab: Number(m[1]), laenge: Number(m[2]), verweis };
    }).sort((a, b) => b.ab - a.ab);
    for (const { ab, laenge, verweis } of stellen) {
      if (string.slice(ab, ab + laenge) !== '\uFFFC') throw new Error('An der Stelle einer Variable steht kein Platzhalter-Zeichen.');
      string = string.slice(0, ab) + String(wert(verweis)) + string.slice(ab + laenge);
    }
    return string;
  };
  const einzelVariable = (feld) => {
    if (feld.WFSerializationType !== 'WFTextTokenAttachment') throw new Error(`Unerwartete Variablenart: ${feld.WFSerializationType}`);
    return feld.Value;
  };

  const aktionen = kurzbefehl.WFWorkflowActions;
  for (let i = 0; i < aktionen.length; i++) {
    const p = aktionen[i].WFWorkflowActionParameters ?? {};
    switch (aktionen[i].WFWorkflowActionIdentifier) {
      case KENNUNG.KOMMENTAR:
        break;
      case KENNUNG.URL_OEFFNEN:
        lauf.geoeffnet.push(rendere(p.WFInput));
        break;
      case KENNUNG.MITTEILUNG:
        lauf.mitteilungen.push({ titel: rendere(p.WFNotificationActionTitle ?? ''), text: rendere(p.WFNotificationActionBody ?? '') });
        break;
      case KENNUNG.STOPP:
        lauf.gestoppt = true;
        return lauf;
      case KENNUNG.SCANNEN:
        lauf.gescannt++;
        werte.set(p.UUID, String(gescannt));
        break;
      case KENNUNG.TEXT:
        werte.set(p.UUID, rendere(p.WFTextActionText));
        break;
      case KENNUNG.BASE64: {
        if ((p.WFEncodeMode ?? 'Encode') !== 'Encode') throw new Error('Die Base64-Aktion steht nicht auf „codieren“.');
        werte.set(p.UUID, base64WieKurzbefehle(wert(einzelVariable(p.WFInput)), umbruch ?? p.WFBase64LineBreakMode ?? 'Every 76 Characters'));
        break;
      }
      case KENNUNG.JAVASCRIPT: {
        if (wert(einzelVariable(p.WFInput)) !== SAFARI_SEITE) throw new Error('Das Skript bekommt nicht die Safari-Seite aus dem Teilen-Menü.');
        const stelle = Object.values(p.WFJavaScript.Value.attachmentsByRange);
        lauf.eingesetzt = stelle.length === 1 ? String(wert(stelle[0])) : null;
        lauf.skript = rendere(p.WFJavaScript);
        lauf.ergebnis = await fuehreJavaScriptAus(lauf.skript);
        werte.set(p.UUID, lauf.ergebnis);
        break;
      }
      case KENNUNG.WENN: {
        if (p.WFControlFlowMode === 2) break; // Ende von „Wenn“
        if (p.WFControlFlowMode !== 0) throw new Error('Unerwarteter Zweig in „Wenn“.');
        if (p.WFInput.Type !== 'Variable') throw new Error('„Wenn“ prüft keine Variable.');
        const roh = wert(einzelVariable(p.WFInput.Variable));
        const links = String(roh ?? '');
        let erfuellt;
        if (p.WFCondition === 5) erfuellt = links !== p.WFConditionalActionString;       // „ist nicht“
        else if (p.WFCondition === 4) erfuellt = links === p.WFConditionalActionString;  // „ist“
        else if (p.WFCondition === 101) erfuellt = links === '';                         // „hat keinen Wert“
        else throw new Error(`Unerwartete Bedingung: ${p.WFCondition}`);
        if (!erfuellt) {
          // bis zum zugehörigen „Ende von Wenn“ überspringen
          let j = i + 1;
          while (j < aktionen.length && !(aktionen[j].WFWorkflowActionIdentifier === KENNUNG.WENN && aktionen[j].WFWorkflowActionParameters.GroupingIdentifier === p.GroupingIdentifier && aktionen[j].WFWorkflowActionParameters.WFControlFlowMode === 2)) j++;
          if (j >= aktionen.length) throw new Error('Zu „Wenn“ fehlt das Ende.');
          i = j;
        }
        break;
      }
      case KENNUNG.HINWEIS:
        lauf.hinweise.push({ titel: rendere(p.WFAlertActionTitle ?? ''), text: rendere(p.WFAlertActionMessage ?? '') });
        break;
      default:
        throw new Error(`Unerwartete Aktion im Kurzbefehl: ${aktionen[i].WFWorkflowActionIdentifier}`);
    }
  }
  return lauf;
}
