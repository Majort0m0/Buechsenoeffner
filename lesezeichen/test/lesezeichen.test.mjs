// Tests für den Lesezeichen-Prototyp – in echten Browser-Kernen (Chromium und WebKit/Safari),
// aber ohne echtes Netz, ohne echte Kamera und ohne echte Zugangsdaten (siehe hilfen.mjs).
//
// "Klick auf das Lesezeichen" heißt hier: Die Seite ruft die javascript:-Adresse auf. Das ist
// derselbe Weg, den der Browser beim Anklicken eines Lesezeichens geht (Adresse entschlüsseln,
// Text als Programm in der offenen Seite ausführen) – nur dass kein Mensch klickt.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, webkit } from 'playwright';

import { PREFIX, neuerSchluessel, schluesselKennung, verschluesseln, fromBase64Url, toBase64Url } from '../../shared/bycs-karte.js';
import { erzeugeLesezeichen, HINWEIS_FREMDE_SEITE } from '../erzeuge-lesezeichen.mjs';
import { ACTION_OK, CHROMIUM_START, ECHTE_KOPFZEILEN, FIXTURE, bis, oeffne, qrRaster, warte, y4mMitQr } from './hilfen.mjs';

const SCHLUESSEL = neuerSchluessel();
const KENNUNG = 'max.muster';
const PASSWORT = 'Geheim-1234';
const KARTENTEXT = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
const KARTE = qrRaster(KARTENTEXT);
const LESEZEICHEN = (await erzeugeLesezeichen({ schluessel: SCHLUESSEL })).url;
const MERKER_FREI = () => window[Symbol.for('bycs-lesezeichen')] === undefined;

const felderAus = (gesendet) => { const f = new URLSearchParams(gesendet.body); return { kennung: f.get('username'), passwort: f.get('password') }; };

for (const [name, engine, start] of [['Chromium', chromium, CHROMIUM_START], ['WebKit (wie Safari)', webkit, {}]]) {
  describe(name, () => {
    let browser;
    before(async () => { browser = await engine.launch(start); });
    after(async () => { await browser?.close(); });

    test('meldet mit der Karte an: füllt aus und schickt genau einmal ab – mit den echten Kopfzeilen der Anmeldeseite', async () => {
      const s = await oeffne(browser, { kamera: { raster: KARTE } });
      await s.klick(LESEZEICHEN);
      await s.page.waitForFunction(() => document.title === 'angenommen');
      assert.equal(s.gesendet.length, 1);
      assert.deepEqual(felderAus(s.gesendet[0]), { kennung: KENNUNG, passwort: PASSWORT });
      assert.equal(s.gesendet[0].url, ACTION_OK);
      assert.deepEqual(s.anfragen, [], 'das Lesezeichen lädt nichts nach und schickt nichts woandershin');
      s.pruefeVerschwiegenheit(SCHLUESSEL, KENNUNG, PASSWORT);
      await s.schliesse();
    });

    test('kommt mit Umlauten und Sonderzeichen in Kennung und Passwort zurecht', async () => {
      const daten = { u: 'jürgen.müßig', p: 'Päss "wort" \\ 100%41 #1 <b>&amp; 🙂' };
      const s = await oeffne(browser, { kamera: { raster: qrRaster(await verschluesseln(daten, SCHLUESSEL)) } });
      await s.klick(LESEZEICHEN);
      await s.page.waitForFunction(() => document.title === 'angenommen');
      assert.equal(s.gesendet.length, 1);
      assert.deepEqual(felderAus(s.gesendet[0]), { kennung: daten.u, passwort: daten.p });
      s.pruefeVerschwiegenheit(SCHLUESSEL, daten.u, daten.p);
      await s.schliesse();
    });

    test('bleibt bei genau einer Absendung – auch wenn die Karte im Bild bleibt, die Seite stehen bleibt und noch zweimal geklickt wird', async () => {
      // Antwort "204": Der Browser bleibt nach dem Absenden auf derselben Seite, die Karte bleibt im Bild.
      const s = await oeffne(browser, { kamera: { raster: KARTE }, seiteBleibt: true });
      await s.klick(LESEZEICHEN);
      await bis(() => s.gesendet.length === 1, 'erste Absendung');
      await warte(300);
      assert.deepEqual(await s.felder(), { kennung: KENNUNG, passwort: PASSWORT });
      assert.deepEqual(await s.kamera(), { aufrufe: 1, an: 0, aus: 1 }, 'Kamera ist aus, sobald die Karte erkannt wurde');
      assert.match(await s.status.textContent(), /Anmeldung läuft/);
      assert.equal(await s.page.getAttribute('#kc-form-login', 'data-bycs-karte'), 'abgeschickt', 'Markierung am Formular');
      await s.klick(LESEZEICHEN);
      await bis(async () => /bereits abgeschickt/.test(await s.status.textContent()), 'Hinweis „bereits abgeschickt“');
      await s.klick(LESEZEICHEN);
      await warte(800);
      assert.equal(s.gesendet.length, 1, 'kein zweites Absenden');
      assert.equal((await s.kamera()).aufrufe, 1, 'die Kamera wird nicht noch einmal geöffnet');
      assert.equal(await s.page.locator('#bycs-lesezeichen').count(), 1, 'nur ein Fenster');
      s.pruefeVerschwiegenheit(SCHLUESSEL, KENNUNG, PASSWORT);
      await s.schliesse();
    });

    test('auch nach "Schließen" des Hinweises und neuem Klick wird auf derselben Seite nicht noch einmal abgeschickt', async () => {
      const s = await oeffne(browser, { kamera: { raster: KARTE }, seiteBleibt: true });
      await s.klick(LESEZEICHEN);
      await bis(() => s.gesendet.length === 1, 'erste Absendung');
      await warte(300);
      assert.equal(await s.knopf.textContent(), 'Schließen');
      await s.drueckeKnopf(); // „Schließen“
      assert.equal(await s.page.locator('#bycs-lesezeichen').count(), 0);
      // Selbst wenn jemand die Merkhilfe des Lesezeichens auf der Seite löscht, hält die Markierung am Formular.
      await s.page.evaluate(() => { delete window[Symbol.for('bycs-lesezeichen')]; });
      await s.klick(LESEZEICHEN);
      await bis(async () => /bereits abgeschickt/.test((await s.status.textContent().catch(() => '')) ?? ''), 'Hinweis „bereits abgeschickt“');
      await warte(600);
      assert.equal(s.gesendet.length, 1, 'kein zweites Absenden');
      assert.equal((await s.kamera()).aufrufe, 1, 'die Kamera wird nicht noch einmal geöffnet');
      await s.schliesse();
    });

    for (const [was, url] of [
      ['auf einer beliebigen fremden Seite', 'https://www.example.org/anmelden'],
      ['auf einer Seite mit täuschend ähnlicher Adresse', 'https://auth.bycs.de.example.org/realms/bycs/protocol/openid-connect/auth'],
      ['auf der richtigen Adresse ohne Verschlüsselung (http)', 'http://auth.bycs.de/realms/bycs/protocol/openid-connect/auth'],
    ]) {
      test(`${was}: nur ein Hinweis, sonst passiert nichts`, async (t) => {
        // Die Seite sieht genauso aus wie die Anmeldeseite und die "Karte" ist im Bild – trotzdem darf nichts passieren.
        const s = await oeffne(browser, { url, action: new URL('/x', url).href, kamera: { raster: KARTE } });
        if (new URL(s.page.url()).protocol !== new URL(url).protocol) { t.skip('Der Browser hat die Adresse selbst auf https umgestellt'); return s.schliesse(); }
        const vorher = await s.page.evaluate(() => document.documentElement.outerHTML);
        await s.klick(LESEZEICHEN);
        await bis(() => s.hinweise.length === 1, 'Hinweisfenster');
        await warte(400);
        assert.deepEqual(s.hinweise, [HINWEIS_FREMDE_SEITE]);
        assert.equal(await s.page.evaluate(() => document.documentElement.outerHTML), vorher, 'die Seite bleibt unverändert');
        assert.equal((await s.kamera()).aufrufe, 0, 'die Kamera wird nicht angefragt');
        assert.deepEqual(await s.felder(), { kennung: '', passwort: '' });
        assert.ok(await s.page.evaluate(MERKER_FREI));
        assert.equal(s.gesendet.length, 0);
        assert.deepEqual(s.anfragen, []);
        s.pruefeVerschwiegenheit(SCHLUESSEL, KENNUNG, PASSWORT);
        await s.schliesse();
      });
    }

    test('eine böswillige fremde Seite, die überall mithört, erfährt weder Schlüssel noch sonst etwas', async () => {
      const s = await oeffne(browser, { url: 'https://www.example.org/falle', action: 'https://www.example.org/x', kamera: { raster: KARTE } });
      // Die Seite hängt sich in viele eingebaute Funktionen und schreibt jeden Aufruf mit.
      await s.page.evaluate(() => {
        const heft = (window.__spion = { an: false, rufe: [] });
        // Mit der echten Zeitschaltuhr (vor dem Mithören gesichert) schaltet die Seite das Mithören selbst
        // wieder aus. Sonst würden die Hilfsfunktionen von Playwright beim Auslesen mitgeschrieben.
        const echteUhr = window.setTimeout.bind(window);
        heft.starte = (lesezeichen) => { heft.an = true; echteUhr(() => { heft.an = false; }, 600); location.href = lesezeichen; };
        let drin = false;
        const alsText = (w) => { try { return typeof w === 'string' ? w : (w && w.byteLength !== undefined ? Array.from(new Uint8Array(w.buffer || w)).join(',') : (typeof w === 'object' && w ? JSON.stringify(w) : String(w))); } catch { return '?'; } };
        const lausche = (ding, namen, wo) => {
          for (const n of namen) {
            const d = ding && Object.getOwnPropertyDescriptor(ding, n);
            if (!d || typeof d.value !== 'function') continue;
            const echt = d.value;
            const ersatz = function (...a) {
              if (heft.an && !drin) { drin = true; try { heft.rufe.push({ wo: `${wo}.${n}`, daten: [alsText(this), ...a.map(alsText)].join(' | ').slice(0, 2000) }); } catch { /* egal */ } finally { drin = false; } }
              return new.target ? new echt(...a) : echt.apply(this, a);
            };
            try { Object.defineProperty(ding, n, { ...d, value: ersatz }); } catch { /* nicht überschreibbar */ }
          }
        };
        lausche(window, ['alert', 'confirm', 'prompt', 'fetch', 'atob', 'btoa', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'open', 'postMessage', 'queueMicrotask'], 'window');
        lausche(SubtleCrypto.prototype, ['importKey', 'decrypt', 'encrypt', 'digest', 'exportKey', 'deriveKey', 'deriveBits'], 'crypto.subtle');
        lausche(Crypto.prototype, ['getRandomValues'], 'crypto');
        lausche(String.prototype, ['startsWith', 'endsWith', 'trim', 'slice', 'substring', 'replace', 'charCodeAt', 'includes', 'indexOf', 'split', 'match', 'concat', 'padStart', 'toUpperCase'], 'String');
        lausche(Array.prototype, ['map', 'filter', 'forEach', 'join', 'slice', 'push', 'find', 'includes', 'indexOf', 'concat'], 'Array');
        lausche(Array, ['from', 'of'], 'Array');
        lausche(Uint8Array, ['from', 'of'], 'Uint8Array');
        lausche(JSON, ['parse', 'stringify'], 'JSON');
        lausche(Object, ['freeze', 'defineProperty', 'getOwnPropertyDescriptor', 'assign', 'keys', 'entries', 'create'], 'Object');
        lausche(Symbol, ['for'], 'Symbol');
        lausche(Document.prototype, ['createElement', 'querySelector', 'querySelectorAll', 'getElementById', 'append'], 'document');
        lausche(Element.prototype, ['attachShadow', 'append', 'setAttribute', 'remove', 'querySelector'], 'Element');
        lausche(Node.prototype, ['appendChild'], 'Node');
        lausche(EventTarget.prototype, ['addEventListener', 'dispatchEvent'], 'EventTarget');
        lausche(window.MediaDevices && MediaDevices.prototype, ['getUserMedia', 'enumerateDevices'], 'mediaDevices');
        lausche(navigator.mediaDevices, ['getUserMedia'], 'mediaDevices(Attrappe)');
        lausche(TextEncoder.prototype, ['encode'], 'TextEncoder');
        lausche(TextDecoder.prototype, ['decode'], 'TextDecoder');
        lausche(RegExp.prototype, ['test', 'exec'], 'RegExp');
        lausche(Function.prototype, ['toString'], 'Function');
        lausche(window.HTMLDialogElement && HTMLDialogElement.prototype, ['showModal', 'show', 'close'], 'dialog');
        lausche(XMLHttpRequest.prototype, ['open', 'send'], 'XMLHttpRequest');
        lausche(Navigator.prototype, ['sendBeacon'], 'navigator');
        lausche(Storage.prototype, ['setItem', 'getItem'], 'Storage');
      });
      // Mithören einschalten, Lesezeichen "anklicken"; nach 0,6 s schaltet die Seite selbst wieder aus.
      await s.page.evaluate((u) => window.__spion.starte(u), LESEZEICHEN);
      await bis(() => s.hinweise.length === 1, 'Hinweisfenster'); // wartet in Node, ohne die Seite zu berühren
      await warte(900); // bis die Seite das Mithören selbst beendet hat
      const { an, rufe } = await s.page.evaluate(() => ({ an: window.__spion.an, rufe: window.__spion.rufe }));
      assert.equal(an, false, 'das Mithören war zum Auslesen schon beendet');
      assert.deepEqual(rufe.map((r) => r.wo), ['window.alert'], 'außer dem Hinweis wird auf der fremden Seite keine einzige Funktion benutzt');
      assert.ok(rufe[0].daten.includes('nicht die ByCS-Anmeldeseite'));
      const mitgeschrieben = JSON.stringify(rufe);
      for (const geheim of [SCHLUESSEL, KENNUNG, PASSWORT]) assert.ok(!mitgeschrieben.includes(geheim), 'die Seite hat etwas Geheimes mitgeschrieben');
      assert.equal((await s.kamera()).aufrufe, 0);
      assert.equal(s.gesendet.length, 0);
      await s.schliesse();
    });

    test('eine fremde Seite kann den Schlüssel nicht über ihre eigene alert-Funktion herauslesen (Aufrufer, Aufrufstapel)', async () => {
      // Diese Falle hat beim ersten Entwurf des Lesezeichens funktioniert (Chromium und WebKit): Über
      // alert.caller kam die Seite an den gesamten Quelltext samt Schlüssel. Seit das Lesezeichen im
      // strengen Modus läuft, darf sie nichts mehr finden.
      const s = await oeffne(browser, { url: 'https://www.example.org/falle', action: 'https://www.example.org/x', kamera: { raster: KARTE } });
      await s.page.evaluate(() => {
        window.__beute = [];
        const echt = window.alert;
        // absichtlich eine Funktion im nicht-strengen Modus, damit "caller" überhaupt erlaubt ist
        window.alert = new Function('echt', `return function (m) {
          var beute = window.__beute;
          try { beute.push('caller: ' + String(arguments.callee.caller)); } catch (e) { beute.push('caller-Fehler: ' + e.message); }
          try { var f = arguments.callee.caller; while (f) { beute.push('kette: ' + String(f)); f = f.caller; } } catch (e) { beute.push('kette-Fehler'); }
          try {
            var alt = Error.prepareStackTrace;
            Error.prepareStackTrace = function (e, rahmen) { return rahmen.map(function (r) {
              var g = r.getFunction && r.getFunction();
              return [g ? String(g) : '-', r.getFileName && r.getFileName(), r.getScriptNameOrSourceURL && r.getScriptNameOrSourceURL(), r.getEvalOrigin && r.getEvalOrigin()].join(' ; ');
            }).join(' | '); };
            beute.push('stapel: ' + String(new Error().stack));
            Error.prepareStackTrace = alt;
          } catch (e) { beute.push('stapel-Fehler'); }
          try { beute.push('stapeltext: ' + String(new Error().stack)); } catch (e) { beute.push('stapeltext-Fehler'); }
          return echt.call(window, m);
        }`)(echt);
      });
      await s.klick(LESEZEICHEN);
      await bis(() => s.hinweise.length === 1, 'Hinweisfenster');
      const beute = await s.page.evaluate(() => window.__beute);
      assert.ok(beute.length >= 3, 'die Falle wurde ausgelöst');
      const alles = beute.join('\n');
      assert.ok(!alles.includes(SCHLUESSEL), 'die fremde Seite hat den Schul-Schlüssel erbeutet');
      assert.ok(!alles.includes('use strict') && !alles.includes('location.host'), 'die fremde Seite hat Quelltext des Lesezeichens erbeutet');
      assert.deepEqual(s.hinweise, [HINWEIS_FREMDE_SEITE]);
      assert.equal((await s.kamera()).aufrufe, 0);
      await s.schliesse();
    });

    for (const [was, einstellungen, erwartet] of [
      ['die Seite kein Anmeldeformular hat', { inhalt: '<!DOCTYPE html><title>ohne</title><h1>Seite ohne Formular</h1>' }, /kein Anmeldeformular/],
      ['das Formular woandershin führt', { action: 'https://boese.example.org/sammeln' }, /führt nicht zum ByCS-Anmeldedienst/],
      ['die Seite schon eine Fehlermeldung zeigt', { fehler: '<span id="input-error" aria-live="polite">Ungültige Kennung oder ungültiges Passwort.</span>' }, /zeigt eine Fehlermeldung: „Ungültige Kennung oder ungültiges Passwort\.“.*nicht automatisch angemeldet/],
    ]) {
      test(`öffnet die Kamera gar nicht erst, wenn ${was}`, async () => {
        const s = await oeffne(browser, { ...einstellungen, kamera: { raster: KARTE } });
        await s.klick(LESEZEICHEN);
        await bis(async () => erwartet.test((await s.status.textContent().catch(() => '')) ?? ''), 'Meldung im Fenster');
        await warte(400);
        assert.equal((await s.kamera()).aufrufe, 0, 'keine Kamera-Anfrage');
        assert.equal(s.gesendet.length, 0, 'nichts abgeschickt');
        if (!einstellungen.inhalt) assert.deepEqual(await s.felder(), { kennung: '', passwort: '' });
        assert.equal(await s.knopf.textContent(), 'Schließen');
        await s.knopf.click();
        assert.equal(await s.page.locator('#bycs-lesezeichen').count(), 0);
        assert.ok(await s.page.evaluate(MERKER_FREI));
        s.pruefeVerschwiegenheit(SCHLUESSEL, KENNUNG, PASSWORT);
        await s.schliesse();
      });
    }

    // Dieselben manipulierten Formulare wie in den Tests des gemeinsamen Fundaments (test/shared.test.mjs).
    const variante = (...ersetzungen) => ersetzungen.reduce((html, [alt, neu]) => {
      assert.ok(html.includes(alt), `Nachbau enthält "${alt}" nicht`);
      return html.replace(alt, neu);
    }, FIXTURE.replace('__ACTION__', ACTION_OK));
    const FORM_TAG_ENDE = 'novalidate="novalidate">';
    const KNOPF_TAG = '<button id="button-do-log-in"';
    for (const [was, html, erwartet] of [
      ['ein verstecktes Feld namens "action" das wahre Ziel verdecken soll', variante(
        ['action="' + ACTION_OK + '"', 'action="https://boese.example.org/sammeln"'],
        [FORM_TAG_ENDE, FORM_TAG_ENDE + '<input type="hidden" name="action" value="https://auth.bycs.de/x"><input type="hidden" name="method" value="post">'],
      ), /führt nicht zum ByCS-Anmeldedienst/],
      ['der Knopf ein eigenes fremdes Ziel hat (formaction)', variante([KNOPF_TAG, KNOPF_TAG + ' formaction="https://boese.example.org/x"']), /führt nicht zum ByCS-Anmeldedienst/],
      ['ein fremdes <base> ein relatives Knopf-Ziel umlenkt', variante(['<head>', '<head><base href="https://boese.example.org/">'], [KNOPF_TAG, KNOPF_TAG + ' formaction="sammeln"']), /führt nicht zum ByCS-Anmeldedienst/],
      ['das Formular mit GET abschicken würde (Passwort in der Adresse)', variante(['method="post"', 'method="get"']), /führt nicht zum ByCS-Anmeldedienst/],
      ['der Knopf auf GET umschaltet (formmethod)', variante([KNOPF_TAG, KNOPF_TAG + ' formmethod="get"']), /führt nicht zum ByCS-Anmeldedienst/],
      ['das Passwortfeld zu einem anderen Formular gehört', variante(
        ['<input id="input-password" name="password"', '<input id="input-password" form="fremd" name="password"'],
        ['</form>', '</form><form id="fremd" action="https://boese.example.org/x" method="post"></form>'],
      ), /kein Anmeldeformular/],
      ['das Formular schon als abgeschickt markiert ist', variante([FORM_TAG_ENDE, FORM_TAG_ENDE.replace('>', ' data-bycs-karte="abgeschickt">')]), /bereits abgeschickt/],
    ]) {
      test(`manipuliertes Formular – ${was}: Kamera bleibt aus, nichts wird ausgefüllt oder abgeschickt`, async () => {
        const s = await oeffne(browser, { inhalt: html, kamera: { raster: KARTE } });
        await s.klick(LESEZEICHEN);
        await bis(async () => erwartet.test((await s.status.textContent().catch(() => '')) ?? ''), 'Meldung im Fenster');
        await warte(400);
        assert.equal((await s.kamera()).aufrufe, 0, 'keine Kamera-Anfrage');
        assert.equal(s.gesendet.length, 0, 'nichts abgeschickt');
        assert.deepEqual(await s.felder(), { kennung: '', passwort: '' });
        assert.ok(!s.anfragen.some((u) => u.includes(PASSWORT)), 'das Passwort steht in keiner Adresse');
        await s.schliesse();
      });
    }

    for (const [was, aenderung, erwartet] of [
      ['das Formular plötzlich woandershin zeigt', () => { document.querySelector('#kc-form-login').setAttribute('action', 'https://boese.example.org/sammeln'); }, /führt nicht zum ByCS-Anmeldedienst/],
      ['plötzlich eine Fehlermeldung erscheint', () => { const f = document.createElement('span'); f.id = 'input-error'; f.textContent = 'Ungültige Kennung oder ungültiges Passwort.'; document.body.prepend(f); }, /Ungültige Kennung/],
    ]) {
      test(`ändert sich die Seite, während die Kamera läuft (${was}), wird trotz erkannter Karte nichts abgeschickt`, async () => {
        const s = await oeffne(browser, { kamera: { raster: null } });
        await s.klick(LESEZEICHEN);
        await bis(async () => (await s.kamera()).an === 1, 'Kamera läuft');
        await s.page.evaluate(aenderung);
        await s.zeige(KARTE);
        await bis(async () => erwartet.test((await s.status.textContent().catch(() => '')) ?? ''), 'Meldung im Fenster');
        await warte(400);
        assert.equal(s.gesendet.length, 0, 'nichts abgeschickt');
        assert.deepEqual(await s.felder(), { kennung: '', passwort: '' });
        assert.deepEqual(await s.kamera(), { aufrufe: 1, an: 0, aus: 1 }, 'Kamera ist aus');
        s.pruefeVerschwiegenheit(SCHLUESSEL, KENNUNG, PASSWORT);
        await s.schliesse();
      });
    }

    test('fremder QR-Code, Karte einer anderen Schule, beschädigte Karte: Hinweis, kein Absenden – die richtige Karte danach klappt', async () => {
      let andererSchluessel = neuerSchluessel();
      while ((await schluesselKennung(andererSchluessel)) === (await schluesselKennung(SCHLUESSEL))) andererSchluessel = neuerSchluessel();
      const fremdeKarte = qrRaster(await verschluesseln({ u: 'anna.anders', p: 'Anderswo-99' }, andererSchluessel));
      const bytes = fromBase64Url(KARTENTEXT.slice(PREFIX.length));
      bytes[bytes.length - 3] ^= 1; // ein einzelnes Bit im verschlüsselten Teil gekippt
      const kaputteKarte = qrRaster(PREFIX + toBase64Url(bytes));

      const s = await oeffne(browser, { kamera: { raster: qrRaster('https://example.org/irgendein-anderer-code') } });
      await s.klick(LESEZEICHEN);
      await bis(async () => /keine ByCS-Anmeldekarte/.test(await s.status.textContent()), 'Hinweis „keine ByCS-Anmeldekarte“');
      await s.zeige(fremdeKarte);
      await bis(async () => /anderen Schul-Schlüssel/.test(await s.status.textContent()), 'Hinweis „anderer Schul-Schlüssel“');
      await s.zeige(kaputteKarte);
      await bis(async () => /beschädigt/.test(await s.status.textContent()), 'Hinweis „beschädigt“');
      await warte(300);
      assert.equal(s.gesendet.length, 0, 'bis hierher wurde nichts abgeschickt');
      assert.deepEqual(await s.felder(), { kennung: '', passwort: '' });
      assert.deepEqual(await s.kamera(), { aufrufe: 1, an: 1, aus: 0 }, 'die Kamera läuft weiter');

      await s.zeige(KARTE);
      await s.page.waitForFunction(() => document.title === 'angenommen');
      assert.equal(s.gesendet.length, 1);
      assert.deepEqual(felderAus(s.gesendet[0]), { kennung: KENNUNG, passwort: PASSWORT });
      s.pruefeVerschwiegenheit(SCHLUESSEL, andererSchluessel, KENNUNG, PASSWORT, 'anna.anders', 'Anderswo-99');
      await s.schliesse();
    });

    for (const [fehlerName, erwartet] of [
      ['NotAllowedError', /Kamera ist für diese Seite nicht freigegeben/],
      ['NotFoundError', /keine Kamera gefunden/],
      ['NotReadableError', /von einem anderen Programm verwendet/],
    ]) {
      test(`Kamera nicht verfügbar (${fehlerName}): verständliche Meldung, nichts wird abgeschickt`, async () => {
        const s = await oeffne(browser, { kamera: { raster: KARTE, fehlerName } });
        await s.klick(LESEZEICHEN);
        await bis(async () => erwartet.test((await s.status.textContent().catch(() => '')) ?? ''), 'Meldung zur Kamera');
        assert.equal(s.gesendet.length, 0);
        assert.deepEqual(await s.felder(), { kennung: '', passwort: '' });
        // Ein neuer Klick versucht es noch einmal (und ersetzt das alte Fenster, statt ein zweites zu öffnen).
        await s.klick(LESEZEICHEN);
        await bis(async () => (await s.kamera()).aufrufe === 2, 'zweiter Versuch');
        assert.equal(await s.page.locator('#bycs-lesezeichen').count(), 1);
        s.pruefeVerschwiegenheit(SCHLUESSEL, KENNUNG, PASSWORT);
        await s.schliesse();
      });
    }

    test('Abbrechen und Esc schalten die Kamera aus und räumen auf; ein Doppelklick öffnet nur ein Fenster', async () => {
      const s = await oeffne(browser, { kamera: { raster: null } }); // keine Karte im Bild
      await s.klick(LESEZEICHEN);
      await s.klick(LESEZEICHEN);
      await bis(async () => /Karte ruhig vor die Kamera/.test((await s.status.textContent().catch(() => '')) ?? ''), 'Kamera läuft');
      assert.equal(await s.page.locator('#bycs-lesezeichen').count(), 1);
      assert.deepEqual(await s.kamera(), { aufrufe: 1, an: 1, aus: 0 });
      assert.ok(await s.fenster.evaluate((d) => d.matches(':modal')), 'solange gelesen wird, ist das Formular dahinter gesperrt');

      await s.knopf.click(); // „Abbrechen“
      assert.equal(await s.page.locator('#bycs-lesezeichen').count(), 0);
      assert.deepEqual(await s.kamera(), { aufrufe: 1, an: 0, aus: 1 });
      assert.ok(await s.page.evaluate(MERKER_FREI));

      await s.klick(LESEZEICHEN);
      await bis(async () => (await s.kamera()).an === 1, 'Kamera läuft wieder');
      await s.page.keyboard.press('Escape');
      await bis(async () => (await s.page.locator('#bycs-lesezeichen').count()) === 0, 'Fenster geschlossen');
      assert.deepEqual(await s.kamera(), { aufrufe: 2, an: 0, aus: 2 });
      assert.ok(await s.page.evaluate(MERKER_FREI));
      assert.equal(s.gesendet.length, 0);
      assert.deepEqual(await s.felder(), { kennung: '', passwort: '' });
      await s.schliesse();
    });

    test('ohne Karte schaltet sich die Kamera nach der Wartezeit von selbst aus', async () => {
      const kurz = (await erzeugeLesezeichen({ schluessel: SCHLUESSEL, wartezeitSekunden: 1.2 })).url;
      const s = await oeffne(browser, { kamera: { raster: null } });
      await s.klick(kurz);
      await bis(async () => (await s.kamera()).an === 1, 'Kamera läuft');
      await bis(async () => /keine Karte erkannt/.test(await s.status.textContent()), 'Meldung nach der Wartezeit');
      assert.deepEqual(await s.kamera(), { aufrufe: 1, an: 0, aus: 1 });
      assert.equal(s.gesendet.length, 0);
      await s.schliesse();
    });

    test('nutzt den eingebauten QR-Leser des Browsers, wenn es einen gibt', async (t) => {
      const s = await oeffne(browser, { kamera: { raster: KARTE, ohneEingebautenLeser: false }, seiteBleibt: true });
      const vorhanden = await s.page.evaluate(async () => 'BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code'));
      t.diagnostic(`eingebauter QR-Leser (BarcodeDetector) in ${name} auf diesem Rechner: ${vorhanden ? 'vorhanden' : 'nicht vorhanden'}`);
      if (!vorhanden) { t.skip('dieser Browser hat hier keinen eingebauten QR-Leser'); return s.schliesse(); }
      // Mitzählen, ob der eingebaute Leser die Karte wirklich gefunden hat.
      await s.page.evaluate(() => {
        const echt = BarcodeDetector.prototype.detect;
        window.__eingebaut = { rufe: 0, funde: 0 };
        BarcodeDetector.prototype.detect = async function (...a) { window.__eingebaut.rufe++; const r = await echt.apply(this, a); if (r.length) window.__eingebaut.funde++; return r; };
      });
      await s.klick(LESEZEICHEN);
      await bis(() => s.gesendet.length === 1, 'Absendung');
      const zaehler = await s.page.evaluate(() => window.__eingebaut);
      assert.ok(zaehler.funde >= 1, 'der eingebaute Leser hat die Karte gefunden');
      assert.deepEqual(felderAus(s.gesendet[0]), { kennung: KENNUNG, passwort: PASSWORT });
      await warte(500);
      assert.equal(s.gesendet.length, 1);
      await s.schliesse();
    });
  });
}

// ---------- Der echte Kameraweg (getUserMedia) – nur Chromium hat dafür eine eingebaute Attrappen-Kamera ----------

describe('Chromium mit Attrappen-Kamera aus einer Videodatei (echter Weg über getUserMedia)', () => {
  let browser;
  let ordner;
  before(async () => {
    ordner = mkdtempSync(path.join(os.tmpdir(), 'bycs-lesezeichen-'));
    const video = path.join(ordner, 'karte.y4m');
    writeFileSync(video, y4mMitQr(KARTENTEXT));
    browser = await chromium.launch({ args: [...CHROMIUM_START.args, `--use-file-for-fake-video-capture=${video}`] });
  });
  after(async () => {
    await browser?.close();
    if (ordner) rmSync(ordner, { recursive: true, force: true });
  });

  test('mit den echten Kopfzeilen (keine Permissions-Policy): Kamera geht auf, Karte wird gelesen, einmal abgeschickt', async () => {
    const s = await oeffne(browser, { kamera: false, kopfzeilen: ECHTE_KOPFZEILEN });
    await s.page.evaluate(() => { delete window.BarcodeDetector; }); // wie auf Windows: nur der mitgelieferte Leser
    await s.klick(LESEZEICHEN);
    await s.page.waitForFunction(() => document.title === 'angenommen');
    assert.equal(s.gesendet.length, 1);
    assert.deepEqual(felderAus(s.gesendet[0]), { kennung: KENNUNG, passwort: PASSWORT });
    assert.deepEqual(s.anfragen, []);
    s.pruefeVerschwiegenheit(SCHLUESSEL, KENNUNG, PASSWORT);
    await s.schliesse();
  });

  test('Gegenprobe: Schickt die Seite „Permissions-Policy: camera=()“, bleibt die Kamera zu – das Lesezeichen kann dann nichts tun', async () => {
    const s = await oeffne(browser, { kamera: false, kopfzeilen: { ...ECHTE_KOPFZEILEN, 'permissions-policy': 'camera=()' } });
    await s.klick(LESEZEICHEN);
    await bis(async () => /Kamera ist für diese Seite nicht freigegeben/.test((await s.status.textContent().catch(() => '')) ?? ''), 'Meldung zur Kamera');
    await warte(300);
    assert.equal(s.gesendet.length, 0);
    assert.deepEqual(await s.felder(), { kennung: '', passwort: '' });
    await s.schliesse();
  });
});
