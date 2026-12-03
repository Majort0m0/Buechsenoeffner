// Läuft der Ordner "webapp" auch auf einem ganz gewöhnlichen Webserver?
//
// Die übrigen Tests benutzen den mitgelieferten Server (server.mjs), der zusätzliche Schutz-Kopfzeilen schickt
// und die App ganz oben ("/") ausliefert. Hier wird stattdessen ein möglichst schlichter Server nachgestellt,
// wie ihn eine Schul-Homepage hat: Die App liegt in einem Unterordner, es gibt keinerlei besondere Kopfzeilen,
// und die Dateitypen sind etwas anders benannt. Der Server läuft nur während des Tests auf 127.0.0.1.
// (Dort gilt die Adresse als geschützt – so wie auf einer echten Homepage mit https://.)

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as original from '../../shared/bycs-karte.js';
import {
  ENGINES, MAX, starteTestServer, starteFremdfalle, erstelleNetzwaechter, oeffneApp, beobachteFehler, ladeSchluessel, fuelleEinzelkarte,
  ladeListe, bogenFertig, leseQrVonSeite,
} from './hilfe.mjs';

const WEBAPP = fileURLToPath(new URL('../webapp/', import.meta.url));
const UNTERORDNER = '/schule/it/anmeldekarten/';
const TYPEN = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain' };

let server;
let ursprung;
/** Was der schlichte Server beantwortet hat: "200 /pfad" oder "404 /pfad" */
const beantwortet = [];

before(async () => {
  server = createServer(async (req, res) => {
    const pfad = decodeURIComponent(new URL(req.url, 'http://lokal').pathname);
    const innen = pfad.startsWith(UNTERORDNER) ? normalize(pfad.slice(UNTERORDNER.length) || 'index.html') : null;
    const erlaubt = innen !== null && !innen.split(sep).includes('..') && extname(innen) in TYPEN;
    let inhalt = null;
    if (erlaubt) inhalt = await readFile(join(WEBAPP, innen)).catch(() => null);
    beantwortet.push(`${inhalt ? 200 : 404} ${pfad}`);
    if (!inhalt) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('nicht gefunden'); return; }
    res.writeHead(200, { 'Content-Type': TYPEN[extname(innen)] }); // sonst keine einzige Kopfzeile
    res.end(inhalt);
  });
  await new Promise((fertig) => server.listen({ port: 0, host: '127.0.0.1' }, fertig));
  ursprung = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((zu) => { server.close(() => zu()); server.closeAllConnections?.(); });
});

for (const [engineName, engine] of ENGINES) {
  describe(engineName, () => {
    let browser;
    before(async () => { browser = await engine.launch(); });
    after(async () => { await browser?.close(); });

    test('Schlichter Webserver, App im Unterordner: Schlüssel, Karte, Liste und QR-Leser funktionieren – und jede Anfrage bleibt im Unterordner', async () => {
      const waechter = erstelleNetzwaechter(ursprung);
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler, foto } = await oeffneApp(browser, { url: `${ursprung}${UNTERORDNER}`, waechter });

      // Umlaute kommen richtig an, obwohl der Server keinen Zeichensatz nennt: in der Seite, im Programmtext und
      // im Stylesheet (dort steht der Hinweis, der auf einem noch leeren Druckbogen erscheinen würde)
      assert.match(await page.innerText('#tab-schluessel .einleitung'), /Generalschlüssel/);
      assert.match(await page.innerText('#schluessel-chip'), /Kein Schul-Schlüssel geladen/);
      await page.emulateMedia({ media: 'print' });
      assert.match(await page.$eval('#druckbereich', (bereich) => getComputedStyle(bereich, '::before').content), /Schul-Schlüssel und tragen Sie eine einzelne Karte ein/);
      await page.emulateMedia({ media: 'screen' });

      // einzelne Karte: QR-Code vom Bildschirm zurücklesen und mit dem Original entschlüsseln
      await ladeSchluessel(page, schluessel);
      await fuelleEinzelkarte(page, { ...MAX, name: 'Jürgen Müßig', passwort: 'Pässwört-€-1' });
      const qrText = await leseQrVonSeite(foto, page.locator('#einzel-vorschau .karte-qr svg'));
      assert.deepEqual(await original.entschluesseln(qrText, schluessel), { u: MAX.kennung, p: 'Pässwört-€-1' });
      assert.match(await page.innerText('#einzel-vorschau .karte'), /Jürgen Müßig/);

      // Klassenliste -> Druckbogen
      await ladeListe(page, 'Vorname;Nachname;Klasse;Kennung;Passwort\r\nMia;Musterfrau;5a;mia.musterfrau;Apfel-Wolke-27\r\nBen;Beispiel;5a;ben.beispiel;Tinte-Mond-42\r\n');
      await page.click('#liste-weiter');
      await bogenFertig(page, '[data-karten="2"]');
      assert.equal(await page.locator('#druckbereich .karte').count(), 2);
      // Karten mit Bildzeichen: Die Bilder kommen aus dem Unterordner und werden angezeigt
      await page.check('#druck-inhalt-bild');
      await bogenFertig(page, '[data-karten="2"]');
      const bilder = await page.$$eval('#druckbereich .karte img', (alle) => alle.map((b) => ({ pfad: new URL(b.src).pathname, geladen: b.complete && b.naturalWidth > 0 })));
      assert.equal(bilder.length, 2);
      for (const bild of bilder) {
        assert.ok(bild.pfad.startsWith(`${UNTERORDNER}bildzeichen/`) && bild.pfad.endsWith('.svg'), bild.pfad);
        assert.ok(bild.geladen, `Bild geladen: ${bild.pfad}`);
        assert.ok(beantwortet.includes(`200 ${bild.pfad}`), `der schlichte Server hat ${bild.pfad} ausgeliefert`);
      }

      // Der QR-Leser wird kurz nach dem Start nachgeladen – aus dem eigenen Unterordner
      await page.waitForFunction(() => typeof globalThis.jsQR === 'function', null, { timeout: 10000 });

      const pfade = waechter.lokale().map((url) => new URL(url).pathname);
      for (const datei of ['', 'css/app.css', 'css/karte.css', 'js/startwache.js', 'js/main.js', 'js/bycs-karte.js', 'js/pruefung.js', 'js/bildzeichen.js', 'js/bycs-liste.js', 'vendor/qrcode-generator.js', 'vendor/jsQR.js']) {
        assert.ok(pfade.includes(`${UNTERORDNER}${datei}`), `angefragt: ${datei || 'die Seite selbst'}`);
      }
      assert.deepEqual(pfade.filter((pfad) => !pfad.startsWith(UNTERORDNER)), [], 'keine Anfrage verlässt den Unterordner (es gibt also keine Pfade, die mit / beginnen)');
      assert.deepEqual(waechter.fremde(), [], 'nichts geht an einen anderen Server');
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Schlichter Webserver: Die Regeln der Seite gelten auch ohne Kopfzeilen des Servers (sie stehen in der Seite selbst)', async () => {
      // Diese Seite löst absichtlich Verstöße aus; deshalb wird hier nicht geprüft, ob die Konsole leer bleibt.
      const { context, page } = await oeffneApp(browser, { url: `${ursprung}${UNTERORDNER}index.html`, hash: '#pruefen' });
      assert.equal(await page.evaluate(() => document.body.dataset.tab), 'pruefen', 'Aufruf mit „index.html“ und Bereich in der Adresse');
      const vorher = beantwortet.length;
      const regeln = await page.evaluate(async () => {
        const verstoesse = [];
        document.addEventListener('securitypolicyviolation', (e) => verstoesse.push(e.effectiveDirective || e.violatedDirective));
        // nicht einmal eine eigene Datei darf die Seite von sich aus nachladen oder irgendwohin senden
        const eigeneDatei = await fetch('manifest.json').then(() => 'DURCHGELASSEN', () => 'blockiert');
        const gesendet = await fetch('index.html', { method: 'POST', body: 'geheim' }).then(() => 'DURCHGELASSEN', () => 'blockiert');
        const skript = document.createElement('script');
        skript.textContent = 'window.__eingeschleust = true';
        document.head.append(skript);
        const stil = document.createElement('style');
        stil.textContent = 'body { outline: 5px solid red; }';
        document.head.append(stil);
        await new Promise((weiter) => setTimeout(weiter, 200));
        return { eigeneDatei, gesendet, eingeschleust: window.__eingeschleust === true, stilWirkt: getComputedStyle(document.body).outlineStyle === 'solid', verstoesse: [...new Set(verstoesse)].sort() };
      });
      assert.deepEqual({ eigeneDatei: regeln.eigeneDatei, gesendet: regeln.gesendet, eingeschleust: regeln.eingeschleust, stilWirkt: regeln.stilWirkt },
        { eigeneDatei: 'blockiert', gesendet: 'blockiert', eingeschleust: false, stilWirkt: false });
      for (const regel of ['connect-src', 'script-src-elem', 'style-src-elem']) {
        assert.ok(regeln.verstoesse.includes(regel), `Verstoß gegen ${regel} wurde gemeldet (gemeldet: ${regeln.verstoesse.join(', ')})`);
      }
      assert.deepEqual(beantwortet.slice(vorher).filter((zeile) => /manifest\.json|index\.html/.test(zeile)), [], 'die blockierten Anfragen sind beim Server gar nicht erst angekommen');
      await context.close();
    });

    test('Schul-Homepage mit eigener Adresse (https://…): Der Schlüssel wird dort nie im Browser gespeichert – ein von einer anderen Seite untergeschobener wird nicht geladen, sondern gelöscht', async () => {
      // Die Homepage gibt es nur in diesem Test: Jede Antwort kommt direkt vom Test (abgefangen), keine Anfrage geht ins Netz.
      // Für alles andere ist eine Fremdfalle auf 127.0.0.1 als Stellvertreter eingetragen – sie müsste es bemerken.
      const HOMEPAGE = 'https://homepage.schule.invalid';
      const falle = await starteFremdfalle();
      const eigenerBrowser = await engine.launch({ proxy: { server: falle.adresse } });
      try {
        const context = await eigenerBrowser.newContext({ locale: 'de-DE', deviceScaleFactor: 3, viewport: { width: 1200, height: 900 } });
        const abgelehnt = [];
        await context.route('**/*', async (route) => {
          const url = new URL(route.request().url());
          if (url.origin === HOMEPAGE && url.pathname === '/andere-seite.html') {
            return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!DOCTYPE html><html lang="de"><title>Andere Seite der Homepage</title></html>' });
          }
          const innen = url.origin === HOMEPAGE && url.pathname.startsWith(UNTERORDNER) ? normalize(url.pathname.slice(UNTERORDNER.length) || 'index.html') : null;
          const inhalt = innen && !innen.split(sep).includes('..') && extname(innen) in TYPEN ? await readFile(join(WEBAPP, innen)).catch(() => null) : null;
          if (inhalt) return route.fulfill({ status: 200, contentType: TYPEN[extname(innen)], body: inhalt });
          abgelehnt.push(url.href);
          return route.abort();
        });

        // 1. Eine andere Seite derselben Homepage legt einen eigenen Schlüssel dort ab, wo die App früher nachgesehen hätte.
        const andere = await context.newPage();
        await andere.goto(`${HOMEPAGE}/andere-seite.html`);
        const untergeschoben = original.neuerSchluessel();
        await andere.evaluate((k) => localStorage.setItem('bycs-karten.schul-schluessel', k), untergeschoben);

        // 2. Die App lädt ihn nicht – und räumt ihn weg.
        const page = await context.newPage();
        const { fehler } = beobachteFehler(page);
        await page.goto(`${HOMEPAGE}${UNTERORDNER}`);
        await page.waitForFunction(() => document.documentElement.dataset.app === 'bereit');
        assert.equal(await page.evaluate(() => document.documentElement.dataset.schluessel ?? ''), '', 'der untergeschobene Schlüssel wurde nicht geladen');
        assert.match(await page.innerText('#schluessel-chip'), /Kein Schul-Schlüssel geladen/);
        assert.deepEqual(await andere.evaluate(() => Object.keys(localStorage)), [], 'der Eintrag wurde gelöscht');

        // 3. Schlüssel aus der Datei laden: kein Haken zum Speichern, stattdessen eine kurze Erklärung
        const schluessel = original.neuerSchluessel();
        await ladeSchluessel(page, schluessel);
        assert.ok(await page.isHidden('#schluessel-merken'), 'kein Haken „im Browser speichern“');
        assert.match(await page.innerText('#schluessel-merken-web'), /Webserver[\s\S]*nicht im Browser[\s\S]*bei jedem Besuch aus der Schlüssel-Datei/);
        // Auch wenn der (versteckte) Haken per Programm gesetzt wird, landet nichts im Speicher.
        await page.evaluate(() => { const haken = document.querySelector('#schluessel-merken'); haken.checked = true; haken.dispatchEvent(new Event('change')); });
        assert.equal(await page.isChecked('#schluessel-merken'), false);
        assert.deepEqual(await andere.evaluate(() => Object.keys(localStorage)), [], 'die andere Seite findet nichts');
        assert.equal(await page.evaluate(() => Object.keys(localStorage).length + Object.keys(sessionStorage).length), 0);
        // Die App funktioniert dort trotzdem: eine Karte entsteht und lässt sich mit dem Original entschlüsseln.
        await fuelleEinzelkarte(page, MAX);
        const qrText = await leseQrVonSeite((locator) => locator.screenshot(), page.locator('#einzel-vorschau .karte-qr svg'));
        assert.deepEqual(await original.entschluesseln(qrText, schluessel), { u: MAX.kennung, p: MAX.passwort });

        // 4. Nach dem Neuladen ist der Schlüssel weg (er wird bei jedem Besuch aus der Datei geladen).
        await page.reload();
        await page.waitForFunction(() => document.documentElement.dataset.app === 'bereit');
        assert.equal(await page.evaluate(() => document.documentElement.dataset.schluessel ?? ''), '');

        assert.deepEqual(fehler, []);
        assert.deepEqual(abgelehnt.filter((adresse) => adresse !== `${HOMEPAGE}/favicon.ico`), [], 'die App hat nur ihre eigenen Dateien angefragt');
        // Gemessen: WebKit baut zur erfundenen Homepage vorsorglich Verbindungen auf, obwohl jede Anfrage vom Test
        // beantwortet wird (Chromium nicht). Diese Versuche landen an der Fremdfalle auf 127.0.0.1 und werden dort
        // abgelehnt – sie verlassen den Computer also nicht und tragen keine Inhalte. Alles andere wäre ein Fehler.
        assert.deepEqual(falle.gesehen.filter((zeile) => zeile !== 'CONNECT homepage.schule.invalid:443'), [], 'am Stellvertreter ist sonst nichts angekommen');
        await context.close();
      } finally {
        await eigenerBrowser.close();
        await falle.schliessen();
      }
    });

    test('Eingebettet in eine fremde Seite startet die App nicht (Schutz vor untergeschobenen Klicks)', async () => {
      // Die "fremde Seite" gibt es nur in diesem Test: ein zweiter kleiner Server auf diesem Computer (andere
      // Adresse als die App, also für den Browser eine fremde Herkunft), dessen Seite den Kartengenerator einbettet.
      let eingebettet = `${ursprung}${UNTERORDNER}`;
      const fremd = createServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!DOCTYPE html><html lang="de"><title>fremde Seite</title><iframe src="${eingebettet}" width="900" height="600"></iframe></html>`);
      });
      await new Promise((fertig) => fremd.listen({ port: 0, host: '127.0.0.1' }, fertig));
      const fremdeSeite = `http://127.0.0.1:${fremd.address().port}/`;
      const eigener = await starteTestServer();
      const context = await browser.newContext({ locale: 'de-DE' });
      try {
        const angefragt = [];
        context.on('request', (anfrage) => angefragt.push(anfrage.url()));
        const page = await context.newPage();

        // 1. Schlichter Webserver (kann das Einbetten nicht verbieten): Die App merkt es selbst und bleibt gesperrt.
        await page.goto(fremdeSeite);
        const rahmen = await (await page.waitForSelector('iframe')).contentFrame();
        await rahmen.waitForFunction(() => document.documentElement.dataset.app !== undefined, null, { timeout: 10000 });
        assert.equal(await rahmen.evaluate(() => document.documentElement.dataset.app), 'gesperrt');
        assert.match(await rahmen.innerText('#startmeldung'), /Bitte in einem eigenen Fenster öffnen/);
        assert.equal(await rahmen.evaluate(() => getComputedStyle(document.querySelector('#startmeldung')).visibility), 'visible');
        assert.equal(await rahmen.evaluate(() => { const r = document.querySelector('#schluessel-neu').getBoundingClientRect(); return document.elementFromPoint(r.left + 5, r.top + 5)?.closest('#startmeldung') !== null; }), true, 'die Meldung verdeckt die Bedienelemente');
        assert.equal(await rahmen.evaluate(() => document.documentElement.dataset.schluessel ?? ''), '', 'kein Schlüssel wurde geladen');

        // 2. Mitgelieferter Server: Er verbietet das Einbetten per Kopfzeile – der Browser baut die Seite im Rahmen gar nicht erst auf.
        eingebettet = eigener.url;
        angefragt.length = 0;
        await page.goto(fremdeSeite);
        await page.waitForSelector('iframe');
        await page.waitForTimeout(700);
        const vomEigenen = angefragt.filter((url) => url.startsWith(eigener.ursprung)).map((url) => new URL(url).pathname);
        assert.ok(vomEigenen.includes('/'), 'der Rahmen hat die Seite angefragt');
        assert.deepEqual(vomEigenen.filter((pfad) => pfad.startsWith('/js/')), [], 'aber kein Baustein der App wurde geladen');
      } finally {
        await context.close();
        await eigener.schliessen();
        await new Promise((zu) => { fremd.close(() => zu()); fremd.closeAllConnections?.(); });
      }
    });
  });
}

test('Der schlichte Server musste keine Anfrage abweisen – im Ordner webapp fehlt nichts, was die Seite braucht', () => {
  assert.ok(beantwortet.length >= 40, `beantwortete Anfragen: ${beantwortet.length}`);
  assert.deepEqual(beantwortet.filter((zeile) => !zeile.startsWith('200 ')), []);
});
