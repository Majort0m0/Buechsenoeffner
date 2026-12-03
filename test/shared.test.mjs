// Tests für das gemeinsame Fundament (Kartenformat + Ausfüll-Logik).
// Kein Test berührt den echten ByCS-Server: Die Anmeldeseite wird als Nachbau lokal eingespielt
// und jede andere Netzwerkanfrage wird abgebrochen.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

import { PREFIX, KartenFehler, neuerSchluessel, istSchluesselGueltig, schluesselKennung, istKartenText, verschluesseln, entschluesseln, toBase64Url, fromBase64Url } from '../shared/bycs-karte.js';
import { anmeldeSkript } from '../shared/login-fill.js';

const FIXTURE = readFileSync(fileURLToPath(new URL('./fixtures/anmeldeseite.html', import.meta.url)), 'utf8');
const LOGIN_URL = 'https://auth.bycs.de/realms/bycs/protocol/openid-connect/auth?client_id=test';
const ACTION_OK = 'https://auth.bycs.de/realms/bycs/login-actions/authenticate?session_code=TEST';

const code = async (fn) => { try { await fn(); } catch (e) { return e instanceof KartenFehler ? e.code : `anderer Fehler: ${e.message}`; } return 'kein Fehler'; };

// ---------- Kartenformat ----------

test('Schlüssel: Erzeugen, Form und Kennung', async () => {
  const k = neuerSchluessel();
  assert.equal(k.length, 43);
  assert.ok(istSchluesselGueltig(k));
  assert.ok(!istSchluesselGueltig('zu-kurz'));
  assert.ok(!istSchluesselGueltig(''));
  assert.match(await schluesselKennung(k), /^[0-9A-F]{4}$/);
  assert.notEqual(neuerSchluessel(), k);
});

test('Hin und zurück – auch mit Umlauten, Emoji und Sonderzeichen', async () => {
  const k = neuerSchluessel();
  for (const d of [
    { u: 'erika.muster', p: 'Beispielwort123' },
    { u: 'jürgen.müßig', p: 'Pässwört-"§$%&/()=?`´\\ €' },
    { u: 'a', p: '🙂 leer zeichen  am ende ' },
    { u: 'x'.repeat(60), p: 'y'.repeat(80) },
  ]) {
    const text = await verschluesseln(d, k);
    assert.ok(text.startsWith(PREFIX));
    assert.ok(istKartenText(text));
    assert.match(text.slice(PREFIX.length), /^[A-Za-z0-9_-]+$/, 'nur QR-freundliche Zeichen');
    assert.deepEqual(await entschluesseln(text, k), d);
    assert.deepEqual(await entschluesseln(`  ${text}\n`, k), d, 'Leerraum um den Scan stört nicht');
  }
});

test('Karte bleibt klein genug für einen gut lesbaren QR-Code', async () => {
  const text = await verschluesseln({ u: 'erika.muster', p: 'Beispielwort123' }, neuerSchluessel());
  assert.ok(text.length <= 120, `Länge ${text.length}`);
});

test('Gleiche Daten ergeben jedes Mal einen anderen QR-Text und verraten nichts', async () => {
  const k = neuerSchluessel();
  const a = await verschluesseln({ u: 'erika.muster', p: 'Beispielwort123' }, k);
  const b = await verschluesseln({ u: 'erika.muster', p: 'Beispielwort123' }, k);
  assert.notEqual(a, b);
  const roh = Buffer.from(fromBase64Url(a.slice(PREFIX.length))).toString('latin1');
  assert.ok(!roh.includes('muster') && !roh.includes('Beispielwort'));
});

test('Fehlerfälle liefern eindeutige Codes', async () => {
  const k = neuerSchluessel();
  const text = await verschluesseln({ u: 'kennung', p: 'passwort' }, k);

  assert.equal(await code(() => entschluesseln('https://example.org/irgendwas', k)), 'KEIN_BYCS_CODE');
  assert.equal(await code(() => entschluesseln('', k)), 'KEIN_BYCS_CODE');
  assert.equal(await code(() => entschluesseln(text, 'kaputt')), 'SCHLUESSEL_UNGUELTIG');
  assert.equal(await code(() => entschluesseln(PREFIX + 'AAAA', k)), 'BESCHAEDIGT');
  assert.equal(await code(() => entschluesseln(PREFIX + '!!!kein-base64!!!', k)), 'BESCHAEDIGT');
  assert.equal(await code(() => verschluesseln({ u: '', p: 'x' }, k)), 'INHALT_UNGUELTIG');
  assert.equal(await code(() => verschluesseln({ u: 'x', p: '' }, k)), 'INHALT_UNGUELTIG');

  // anderer Schul-Schlüssel (Schlüssel-Kennung weicht mit sehr hoher Wahrscheinlichkeit ab)
  let anderer = neuerSchluessel();
  while ((await schluesselKennung(anderer)) === (await schluesselKennung(k))) anderer = neuerSchluessel();
  assert.equal(await code(() => entschluesseln(text, anderer)), 'ANDERER_SCHLUESSEL');

  // ein einzelnes Bit im verschlüsselten Teil verändert -> wird erkannt
  const bytes = fromBase64Url(text.slice(PREFIX.length));
  bytes[bytes.length - 3] ^= 1;
  assert.equal(await code(() => entschluesseln(PREFIX + toBase64Url(bytes), k)), 'BESCHAEDIGT');

  // abgeschnittener Scan
  assert.equal(await code(() => entschluesseln(text.slice(0, text.length - 6), k)), 'BESCHAEDIGT');
});

// ---------- Ausfüll-Logik (in echten Browser-Engines, aber ohne echtes Netz) ----------

for (const [name, engine] of [['Chromium', chromium], ['WebKit (wie Safari)', webkit]]) {
  let browser;
  before(async () => { browser = await engine.launch(); });
  after(async () => { await browser?.close(); });

  // Liefert eine Seite, in der NUR der Nachbau erreichbar ist; zeichnet Formular-Absendungen auf.
  const oeffne = async (url, { action = ACTION_OK, fehler = '', html = null } = {}) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const gesendet = [];
    const alle = [];
    await context.route('**/*', async (route) => {
      const req = route.request();
      alle.push(req.url());
      if (req.method() === 'POST') {
        gesendet.push({ url: req.url(), body: req.postData() ?? '' });
        return route.fulfill({ status: 200, contentType: 'text/html', body: '<title>angenommen</title>ok' });
      }
      if (req.url() === url) {
        return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html ?? FIXTURE.replace('__ACTION__', action).replace('<!--FEHLER-->', fehler) });
      }
      return route.abort();
    });
    await page.goto(url);
    return { context, page, gesendet, alle };
  };

  // Abwandlungen des Nachbaus für die Härtungs-Tests (Fundstellen gibt es im Nachbau genau einmal)
  const variante = (...ersetzungen) => ersetzungen.reduce((html, [alt, neu]) => {
    assert.ok(html.includes(alt), `Nachbau enthält "${alt}" nicht`);
    return html.replace(alt, neu);
  }, FIXTURE.replace('__ACTION__', ACTION_OK));
  const FORM_TAG_ENDE = 'novalidate="novalidate">';
  const KNOPF = '<button id="button-do-log-in"';

  const nichtsGesendet = async (page, gesendet, alle, geheim) => {
    await page.waitForTimeout(300); // eine eventuell ausgelöste Navigation hätte jetzt begonnen
    assert.equal(gesendet.length, 0, 'es darf nichts abgeschickt werden');
    assert.ok(!alle.some((u) => u.includes(geheim)), 'das Passwort darf in keiner Adresse stehen');
    assert.equal(await page.inputValue('#input-password'), '', 'das Passwortfeld muss leer bleiben');
  };

  test(`${name}: ein Feld namens "action" kann das wahre Ziel nicht verschleiern`, async () => {
    const html = variante(
      ['action="' + ACTION_OK + '"', 'action="https://boese.example.org/sammeln"'],
      [FORM_TAG_ENDE, FORM_TAG_ENDE + '<input type="hidden" name="action" value="https://auth.bycs.de/x"><input type="hidden" name="method" value="post">'],
    );
    const { context, page, gesendet, alle } = await oeffne(LOGIN_URL, { html });
    const erg = await page.evaluate(anmeldeSkript('kennung', 'geheim-action'));
    assert.equal(erg.status, 'FALSCHE_SEITE');
    await nichtsGesendet(page, gesendet, alle, 'geheim-action');
    await context.close();
  });

  test(`${name}: ein Knopf mit eigenem fremdem Ziel (formaction) wird nicht gedrückt`, async () => {
    const html = variante([KNOPF, KNOPF + ' formaction="https://boese.example.org/x"']);
    const { context, page, gesendet, alle } = await oeffne(LOGIN_URL, { html });
    const erg = await page.evaluate(anmeldeSkript('kennung', 'geheim-formaction'));
    assert.equal(erg.status, 'FALSCHE_SEITE');
    await nichtsGesendet(page, gesendet, alle, 'geheim-formaction');
    await context.close();
  });

  test(`${name}: relatives Knopf-Ziel mit fremdem <base> wird erkannt`, async () => {
    const html = variante(['<head>', '<head><base href="https://boese.example.org/">'], [KNOPF, KNOPF + ' formaction="sammeln"']);
    const { context, page, gesendet, alle } = await oeffne(LOGIN_URL, { html });
    const erg = await page.evaluate(anmeldeSkript('kennung', 'geheim-base'));
    assert.equal(erg.status, 'FALSCHE_SEITE');
    await nichtsGesendet(page, gesendet, alle, 'geheim-base');
    await context.close();
  });

  test(`${name}: ein GET-Formular (Passwort in der Adresse) wird nicht abgeschickt`, async () => {
    for (const html of [
      variante(['method="post"', 'method="get"']),
      variante([KNOPF, KNOPF + ' formmethod="get"']),
    ]) {
      const { context, page, gesendet, alle } = await oeffne(LOGIN_URL, { html });
      const erg = await page.evaluate(anmeldeSkript('kennung', 'geheim-get'));
      assert.equal(erg.status, 'FALSCHE_SEITE');
      await nichtsGesendet(page, gesendet, alle, 'geheim-get');
      await context.close();
    }
  });

  test(`${name}: ein Passwortfeld, das zu einem anderen Formular gehört, wird nicht befüllt`, async () => {
    const html = variante(
      ['<input id="input-password" name="password"', '<input id="input-password" form="fremd" name="password"'],
      ['</form>', '</form><form id="fremd" action="https://boese.example.org/x" method="post"></form>'],
    );
    const { context, page, gesendet, alle } = await oeffne(LOGIN_URL, { html });
    const erg = await page.evaluate(anmeldeSkript('kennung', 'geheim-fremd'));
    assert.equal(erg.ok, false);
    await nichtsGesendet(page, gesendet, alle, 'geheim-fremd');
    await context.close();
  });

  test(`${name}: ein zweiter Aufruf auf derselben Seite schickt nicht noch einmal ab`, async () => {
    const html = variante([FORM_TAG_ENDE, 'novalidate="novalidate" onsubmit="event.preventDefault(); window.__abgeschickt = (window.__abgeschickt || 0) + 1">']);
    const { context, page } = await oeffne(LOGIN_URL, { html });
    const erst = await page.evaluate(anmeldeSkript('kennung', 'geheim-zwei'));
    assert.equal(erst.status, 'ABGESCHICKT');
    const zweit = await page.evaluate(anmeldeSkript('kennung', 'geheim-zwei'));
    assert.equal(zweit.ok, false);
    assert.equal(zweit.status, 'SCHON_ABGESCHICKT');
    assert.equal(await page.evaluate(() => window.__abgeschickt), 1, 'das Formular darf nur einmal abgeschickt werden');
    await context.close();
  });

  test(`${name}: füllt aus und schickt genau einmal ab`, async () => {
    const { context, page, gesendet } = await oeffne(LOGIN_URL);
    const erg = await page.evaluate(anmeldeSkript('jürgen.müßig', 'Päss "wort" \\ 1'));
    assert.deepEqual({ ok: erg.ok, status: erg.status }, { ok: true, status: 'ABGESCHICKT' });
    await page.waitForFunction(() => document.title === 'angenommen');
    assert.equal(gesendet.length, 1);
    const felder = new URLSearchParams(gesendet[0].body);
    assert.equal(felder.get('username'), 'jürgen.müßig');
    assert.equal(felder.get('password'), 'Päss "wort" \\ 1');
    assert.ok(gesendet[0].url.startsWith('https://auth.bycs.de/'));
    await context.close();
  });

  test(`${name}: tut auf einer fremden Seite nichts`, async () => {
    const { context, page, gesendet } = await oeffne('https://auth.bycs.de.example.org/login', { action: 'https://auth.bycs.de.example.org/x' });
    const erg = await page.evaluate(anmeldeSkript('kennung', 'geheim'));
    assert.deepEqual({ ok: erg.ok, status: erg.status }, { ok: false, status: 'FALSCHE_SEITE' });
    assert.equal(await page.inputValue('#input-username'), '');
    assert.equal(await page.inputValue('#input-password'), '');
    assert.equal(gesendet.length, 0);
    await context.close();
  });

  test(`${name}: schickt nicht ab, wenn das Formular woandershin führt`, async () => {
    const { context, page, gesendet } = await oeffne(LOGIN_URL, { action: 'https://boese.example.org/sammeln' });
    const erg = await page.evaluate(anmeldeSkript('kennung', 'geheim'));
    assert.equal(erg.status, 'FALSCHE_SEITE');
    assert.equal(await page.inputValue('#input-password'), '');
    assert.equal(gesendet.length, 0);
    await context.close();
  });

  test(`${name}: kein zweiter Versuch, wenn die Seite schon einen Fehler zeigt`, async () => {
    const { context, page, gesendet } = await oeffne(LOGIN_URL, { fehler: '<span id="input-error" aria-live="polite">Ungültige Kennung oder ungültiges Passwort.</span>' });
    const erg = await page.evaluate(anmeldeSkript('kennung', 'geheim'));
    assert.equal(erg.status, 'FEHLER_ANGEZEIGT');
    assert.match(erg.meldung, /Ungültige Kennung/);
    assert.equal(gesendet.length, 0);
    await context.close();
  });

  test(`${name}: meldet sauber, wenn kein Formular da ist`, async () => {
    const url = 'https://auth.bycs.de/realms/bycs/irgendwo';
    const context = await browser.newContext();
    const page = await context.newPage();
    await context.route('**/*', (route) => route.request().url() === url ? route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Seite ohne Formular</h1>' }) : route.abort());
    await page.goto(url);
    const erg = await page.evaluate(anmeldeSkript('kennung', 'geheim'));
    assert.equal(erg.status, 'KEIN_FORMULAR');
    await context.close();
  });

  test(`${name}: das Ergebnis enthält keine Zugangsdaten`, async () => {
    const { context, page } = await oeffne(LOGIN_URL);
    const erg = await page.evaluate(anmeldeSkript('geheime.kennung', 'SehrGeheim123'));
    const text = JSON.stringify(erg);
    assert.ok(!text.includes('geheime.kennung') && !text.includes('SehrGeheim123'));
    await context.close();
  });
}
