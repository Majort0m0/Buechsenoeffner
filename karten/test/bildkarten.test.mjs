// Bildzeichen im Kartengenerator – Tests in echten Browser-Engines (Chromium und WebKit, die Engine von Safari).
//
// Geprüft wird: Spalte "Bildzeichen" in der Klassenliste (erkennen, Werte, Hinweise), Zuteilen ohne Doppelte,
// "Klassenliste mit Bildzeichen speichern" samt erneutem Laden, Karten mit QR-Code, Bildzeichen oder beidem
// (passt alles auf 85 × 55 mm?), die Bilder selbst (laden sie, nur als <img>?), die Bildwahl der einzelnen Karte
// und die PC-Liste für Computer ohne Kamera (öffnet sie sich mit dem ORIGINAL aus shared/ und dem Schlüssel?).
//
// Der Server läuft nur während des Tests auf 127.0.0.1. Kein Test spricht mit einem ByCS-Server.
// Alle Zugangsdaten und Kinder sind erfunden; jeder Test benutzt einen Wegwerf-Schlüssel.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Entschlüsselt und geöffnet wird bewusst mit den ORIGINALEN aus shared/, nicht mit den Kopien der Web-App.
import * as original from '../../shared/bycs-karte.js';
import { oeffneListe, zugangAusEintrag } from '../../shared/bycs-liste.js';
import { BILDZEICHEN } from '../../shared/bildzeichen.js';
import {
  ENGINES, MAX, starteTestServer, starteFremdfalle, erstelleNetzwaechter, oeffneApp, geheZu,
  ladeSchluessel, fuelleEinzelkarte, ladeListe, nachListe, bogenFertig, leseQrVonSeite, listenTabelle,
} from './hilfe.mjs';

const nameVon = (nr) => BILDZEICHEN.find((b) => b.nr === nr).name;
const nrVon = (name) => BILDZEICHEN.find((b) => b.name === name)?.nr;
const ALLE_NAMEN = BILDZEICHEN.map((b) => b.name);

let server;
let falle;
let waechter;

before(async () => {
  server = await starteTestServer();
  falle = await starteFremdfalle();
  waechter = erstelleNetzwaechter(server.ursprung);
});
after(async () => {
  await falle?.schliessen();
  await server?.schliessen();
});

/**
 * Tabelle der Klassenliste: je Zeile [Zeile, Name, Klasse, Bildzeichen, Kennung, Passwort, Prüfung] – wie die frühere
 * Prüf-Tabelle (Name wie auf der Karte; vom Passwort nur "vorhanden"/"fehlt").
 */
const tabelle = async (page) => (await listenTabelle(page))
  .map((z) => [z.zeile, z.karte || z.name || '–', z.klasse || '–', z.bild, z.kennung || 'fehlt', z.passwort, z.pruefung]);
/** Überschriften der sichtbaren Spalten der Tabelle */
const spalten = (page) => page.$$eval('#liste-tabelle thead th', (th) => th.filter((t) => !t.hidden).map((t) => t.innerText.trim()));
/** Die Überschriften der Tabelle bei einer Liste mit Vor- und Nachname */
const SPALTEN_VOR_NACH = ['Zeile', 'Vorname', 'Nachname', 'Klasse', 'Kennung', 'Passwort', 'Bildzeichen', 'Prüfung', ''];
/** Feld "Bildzeichen" der Tabelle: Name des Bildes ohne den Zusatz "(neu)" */
const bildSpalte = async (page) => {
  assert.ok((await spalten(page)).includes('Bildzeichen'), 'die Tabelle zeigt die Spalte „Bildzeichen“');
  return (await tabelle(page)).map((z) => z[3].replace(/\s*\(neu\)$/, ''));
};

/** Einen Knopf drücken, der einen Download startet. @returns {Promise<{name:string, bytes:Buffer}>} */
async function herunterladen(page, knopf) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click(knopf)]);
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

/** Den Kasten "Bildzeichen" der Klassenliste aufklappen (er ist zu, solange Bildzeichen kein Thema sind). */
const oeffneBildKasten = (page) => page.$eval('#liste-bild', (d) => { d.open = true; });

/** Was beim Drucken auf die Karten kommt, umstellen und auf den neuen Bogen warten. */
async function stelleInhaltEin(page, inhalt) {
  await geheZu(page, 'drucken');
  await page.check(`#druck-inhalt-${inhalt}`);
  await bogenFertig(page);
}

/** Alle Karten des Druckbogens vermessen (im Druck). Maße in mm. */
const vermesseKarten = (page) => page.$$eval('#druckbereich .karte', (karten, pxJeMm) => karten.map((karte) => {
  const r = karte.getBoundingClientRect();
  const mm = (px) => px / pxJeMm;
  // Was ragt über den Rand der Karte hinaus? (0,3 mm Spielraum für Rundungen)
  const draussen = Array.from(karte.querySelectorAll('*')).filter((e) => {
    const b = e.getBoundingClientRect();
    if (!b.width && !b.height) return false;
    return mm(r.left - b.left) > 0.3 || mm(b.right - r.right) > 0.3 || mm(r.top - b.top) > 0.3 || mm(b.bottom - r.bottom) > 0.3;
  }).map((e) => `${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''}`);
  // Was wird in seinem Kasten abgeschnitten? (Text, der nicht hineinpasst)
  const abgeschnitten = Array.from(karte.querySelectorAll('.karte-text, .karte-text > *, .karte-kennung, .karte-fuss, .karte-fuss > *, .karte-bildname'))
    .filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)
    .map((e) => `${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''}`);
  const bilder = Array.from(karte.querySelectorAll('img'), (img) => {
    const b = img.getBoundingClientRect();
    return { src: img.getAttribute('src'), breite: mm(b.width), hoehe: mm(b.height), geladen: img.complete && img.naturalWidth > 0 };
  });
  return {
    klasse: karte.getAttribute('class'), breite: mm(r.width), hoehe: mm(r.height), draussen, abgeschnitten, bilder,
    qr: karte.querySelectorAll('.karte-qr svg').length, text: karte.innerText.replace(/\s+/g, ' ').trim(),
  };
}), 96 / 25.4);

for (const [engineName, engine] of ENGINES) {
  describe(engineName, () => {
    let browser;
    before(async () => {
      // Alles, was nicht an 127.0.0.1 geht, müsste durch die Fremdfalle – dort wird es bemerkt und abgelehnt.
      browser = await engine.launch({ proxy: { server: falle.adresse, bypass: '127.0.0.1' } });
    });
    after(async () => { await browser?.close(); });

    const oeffne = (opt = {}) => oeffneApp(browser, { url: server.url, waechter, ...opt });

    // ------------------------------------------------------------------------------------------
    // A. Spalte "Bildzeichen" in der Klassenliste
    // ------------------------------------------------------------------------------------------

    test('Bildzeichen-Spalte: wird erkannt (auch „Emoji“); Nummer, Name, Emoji und Dateiname gelten; Unbekanntes und Doppeltes wird je Zeile gemeldet, nichts still ersetzt', async () => {
      const { context, page, fehler } = await oeffne();
      await ladeSchluessel(page, original.neuerSchluessel());
      const csv = [
        'Vorname;Nachname;Klasse;Kennung;Passwort;Emoji',
        'Anna;Ähre;4a;anna.aehre;Pw-Anna-1;7', // Nummer -> Igel
        'Ben;Bär;4a;ben.baer;Pw-Ben-2; elefant ', // Name, klein geschrieben, mit Leerzeichen -> Elefant
        'Cem;Çelik;4a;cem.celik;Pw-Cem-3;🐸', // Emoji -> Frosch
        'Dana;Dorn;4a;dana.dorn;Pw-Dana-4;1f427.svg', // Dateiname -> Pinguin
        'Emil;Eck;4a;emil.eck;Pw-Emil-5;Raumschiff', // gibt es nicht
        'Fritz;Fuchs;4a;fritz.fuchs;Pw-Fritz-6;Igel', // wie Anna, dieselbe Klasse
        'Gül;Gans;4b;guel.gans;Pw-Guel-7;Igel', // wie Anna, aber andere Klasse
        'Hana;Hof;4a;hana.hof;Pw-Hana-8;', // leer -> bekommt eines
      ].join('\r\n') + '\r\n';
      await ladeListe(page, csv);
      assert.deepEqual(await spalten(page), SPALTEN_VOR_NACH);
      const bilder = await bildSpalte(page);
      assert.deepEqual(bilder.slice(0, 7), ['Igel', 'Elefant', 'Frosch', 'Pinguin', 'unbekannt', 'Igel', 'Igel']);
      // Hana bekommt eines, das in der Klasse 4a noch frei ist; als neu gekennzeichnet
      assert.ok(ALLE_NAMEN.includes(bilder[7]), `zugeteilt: ${bilder[7]}`);
      assert.ok(!['Igel', 'Elefant', 'Frosch', 'Pinguin'].includes(bilder[7]), 'zugeteilt wird ein in der Klasse noch freies Bildzeichen');
      const zeilen = await tabelle(page);
      assert.match(zeilen[7][3], /\(neu\)$/);
      assert.ok(!/\(neu\)/.test(zeilen.slice(0, 7).map((z) => z[3]).join()), 'nur das zugeteilte ist neu');

      // unbekannter Wert: Hinweis in der Zeile, kein Ersatz – und der Inhalt der Zelle wird nicht wiederholt (könnte ein Passwort sein)
      assert.match(zeilen[4][6], /Hinweis: In der Spalte „Bildzeichen“ steht keines der 50 Bildzeichen/);
      assert.match(zeilen[4][6], /kein Bildzeichen/);
      assert.ok(!(await page.innerText('#tab-liste')).includes('Raumschiff'), 'der unbekannte Wert erscheint nirgends auf der Seite');
      // doppelt in derselben Klasse: Hinweis, aber kein Fehler; in einer anderen Klasse: gar nichts
      assert.match(zeilen[5][6], /Hinweis: Dasselbe Bildzeichen hat in dieser Klasse auch Zeile 2/);
      assert.match(zeilen[0][6], /Hinweis: Dasselbe Bildzeichen hat in dieser Klasse auch Zeile 7/);
      assert.equal(zeilen[6][6], 'in Ordnung');
      assert.deepEqual(await page.$$eval('#liste-tabelle tbody tr', (tr) => tr.map((z) => z.className)),
        ['mit-hinweis', '', '', '', 'mit-hinweis', 'mit-hinweis', '', '']);
      assert.equal(await page.$eval('#liste-bild', (d) => d.open), true, 'der Kasten „Bildzeichen“ ist offen');
      const stand = await page.innerText('#liste-bild-stand');
      assert.match(stand, /1 Kind hatte noch kein Bildzeichen/);
      assert.match(stand, /Bei 1 Kind steht in der Liste ein Bildzeichen, das es nicht gibt/);
      assert.match(stand, /2 Kinder haben ein Bildzeichen, das in derselben Klasse noch jemand hat/);

      // Drucken: Die Liste hat Bildzeichen -> "beides" ist voreingestellt; ohne gültiges Bild keine Karte (mit Hinweis)
      await page.click('#liste-weiter');
      await bogenFertig(page);
      assert.equal(await page.isChecked('#druck-inhalt-beides'), true);
      assert.equal(await page.locator('#druckbereich .karte').count(), 7);
      assert.match(await page.innerText('#druck-bild-hinweis'), /1 Kind hat kein gültiges Bildzeichen – seine Karte wird mit dieser Einstellung nicht gedruckt/);
      assert.match(await page.innerText('#druck-bild-hinweis'), /1 Kind hat sein Bildzeichen eben erst bekommen/);
      await stelleInhaltEin(page, 'qr');
      assert.equal(await page.locator('#druckbereich .karte').count(), 8, 'QR-Karten gibt es für alle');
      assert.ok(await page.isHidden('#druck-bild-hinweis'));

      // Die gespeicherte Liste behält den unbekannten Wert, wie er war (nichts wird ersetzt)
      await geheZu(page, 'liste');
      const { bytes } = await herunterladen(page, '#liste-csv-speichern');
      const gespeichert = new TextDecoder().decode(bytes.subarray(3)).split('\r\n');
      assert.equal(gespeichert[5], 'Emil;Eck;4a;emil.eck;Pw-Emil-5;Raumschiff');
      assert.equal(gespeichert[8], `Hana;Hof;4a;hana.hof;Pw-Hana-8;${bilder[7]}`);
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Bildzeichen-Spalte von Hand zuordnen: unbekannte Überschrift -> Bedeutung „Bildzeichen“ wählen', async () => {
      const { context, page, fehler } = await oeffne();
      await ladeListe(page, 'Name;Klasse;Kennung;Passwort;Geheimnis\r\nMax Muster;5a;max.muster;Geheim-1234;Eule\r\nMia Musterfrau;5a;mia.musterfrau;Apfel-Wolke-27;8\r\n');
      // Die Spalte ist unbekannt: QR-Karten wie bisher – das Feld "Bildzeichen" der Tabelle zeigt nur "automatisch", kein Bild
      assert.deepEqual(await spalten(page), ['Zeile', 'Name', 'Klasse', 'Kennung', 'Passwort', 'Bildzeichen', 'Prüfung', '']);
      assert.deepEqual((await tabelle(page)).map((z) => z[3]), ['automatisch', 'automatisch']);
      assert.equal(await page.locator('#liste-tabelle img').count(), 0);
      await page.$eval('#liste-zuordnung', (d) => { d.open = true; });
      const optionen = await page.$$eval('#liste-spalten select[data-spalte="4"] option', (o) => o.map((x) => [x.value, x.textContent.trim()]));
      assert.ok(optionen.some(([wert, text]) => wert === 'bild' && text === 'Bildzeichen'), 'die Bedeutung „Bildzeichen“ ist wählbar');
      await page.selectOption('#liste-spalten select[data-spalte="4"]', 'bild');
      assert.deepEqual(await bildSpalte(page), ['Eule', 'Pinguin']);
      // Spaltenübersicht: Mit der Bedeutung "Bildzeichen" ist das Beispiel der erkannte Name
      const beispiel = await page.$eval('#liste-spalten tbody tr:nth-child(5)', (tr) => tr.cells[2].innerText.trim());
      assert.equal(beispiel, 'Eule');
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Bildzeichen zuteilen: Ohne Spalte bleibt alles wie bisher (QR-Code); mit „Bildzeichen“ bekommt jedes Kind eines – in jeder Klasse verschiedene, stabil beim Umstellen', async () => {
      const { context, page, fehler } = await oeffne();
      await ladeSchluessel(page, original.neuerSchluessel());
      const kinder = [];
      for (const klasse of ['5a', '5b']) {
        for (let i = 1; i <= 26; i++) kinder.push(`Kind${i};${klasse === '5a' ? 'A' : 'B'}${i};${klasse};k${i}.${klasse};Pw-${klasse}-${i}`);
      }
      await ladeListe(page, `Vorname;Nachname;Klasse;Kennung;Passwort\r\n${kinder.join('\r\n')}\r\n`);
      // ohne Spalte "Bildzeichen": Die Tabelle zeigt kein zugeteiltes Bild, nur "automatisch"
      assert.ok((await tabelle(page)).every((z) => z[3] === 'automatisch'));
      assert.equal(await page.locator('#liste-tabelle img').count(), 0);
      assert.equal(await page.$eval('#liste-bild', (d) => d.open), false, 'der Kasten „Bildzeichen“ bleibt zu');
      await page.click('#liste-weiter');
      await bogenFertig(page);
      assert.equal(await page.isChecked('#druck-inhalt-qr'), true, 'ohne Bildzeichen in der Liste bleibt der QR-Code voreingestellt');
      assert.equal(await page.locator('#druckbereich .karte img').count(), 0);
      // Fragt der Browser beim Schließen nach? Nicht, solange nur QR-Karten im Spiel sind.
      const wuerdeWarnen = () => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
      assert.equal(await wuerdeWarnen(), false);

      await stelleInhaltEin(page, 'bild');
      assert.equal(await wuerdeWarnen(), true, 'neu zugeteilte Bildzeichen, die noch nicht gespeichert sind: Rückfrage beim Schließen');
      assert.equal(await page.locator('#druckbereich .karte').count(), 52);
      assert.match(await page.innerText('#druck-bild-hinweis'), /52 Kinder haben ihr Bildzeichen eben erst bekommen/);
      await geheZu(page, 'liste');
      const bilder = await bildSpalte(page);
      for (const [klasse, teil] of [['5a', bilder.slice(0, 26)], ['5b', bilder.slice(26)]]) {
        assert.ok(teil.every((n) => ALLE_NAMEN.includes(n)), `Klasse ${klasse}: jedes Kind hat ein Bildzeichen`);
        assert.equal(new Set(teil).size, 26, `Klasse ${klasse}: keine zwei Kinder mit demselben Bild`);
      }
      assert.match(await page.innerText('#liste-bild-stand'), /52 Kinder hatten noch kein Bildzeichen.*Bitte speichern Sie die Klassenliste mit Bildzeichen/s);
      // Auf den Karten steht dasselbe Bild wie in der Tabelle
      const karten = await page.$$eval('#druckbereich .karte .karte-bildname strong', (s) => s.map((x) => x.textContent));
      assert.deepEqual(karten, bilder);

      // Umstellen (Kopfzeile aus und wieder an) würfelt nicht neu
      await page.$eval('#liste-zuordnung', (d) => { d.open = true; });
      await page.uncheck('#liste-kopfzeile');
      await page.check('#liste-kopfzeile');
      assert.deepEqual(await bildSpalte(page), bilder, 'nach dem Umstellen hat jedes Kind noch sein Bild');
      // gespeichert -> keine Erinnerung und keine Rückfrage mehr
      await herunterladen(page, '#liste-csv-speichern');
      assert.equal(await wuerdeWarnen(), false);
      assert.ok(!(await page.innerText('#liste-bild-stand')).includes('Bitte speichern'));
      await geheZu(page, 'drucken');
      await bogenFertig(page);
      assert.ok(await page.isHidden('#druck-bild-hinweis'));
      assert.deepEqual(fehler, []);
      await context.close();
    });

    // ------------------------------------------------------------------------------------------
    // B. Klassenliste mit Bildzeichen speichern
    // ------------------------------------------------------------------------------------------

    test('Klassenliste mit Bildzeichen speichern: dieselbe Liste plus Spalte „Bildzeichen“, UTF-8 mit BOM; wieder geladen -> dieselben Bildzeichen (Umlaute, Komma, Windows-1252)', async () => {
      const { context, page, fehler } = await oeffne();
      await ladeSchluessel(page, original.neuerSchluessel());
      // Eine Liste aus Excel unter Windows: Komma als Trennzeichen, Windows-1252, Anführungszeichen wo nötig
      const zeilen = [
        'Vorname,Nachname,Klasse,Kennung,Passwort',
        'Jürgen,"Müßig, Jr.",4a,juergen.muessig,"Pä;ss""wört-1"',
        'Zoë,Özdemir,4a,zoe.oezdemir,Grün-Äpfel-2',
        'Ömer,Straße,4a,oemer.strasse,Weiß-3',
        ',,,,',
        'Lîa,Ñúñez,4b,lia.nunez,Señor-4',
      ];
      await ladeListe(page, Buffer.from(zeilen.join('\r\n') + '\r\n', 'latin1'), 'Klasse 4a.csv');
      assert.deepEqual((await tabelle(page)).map((z) => z[1]), ['Jürgen Müßig, Jr.', 'Zoë Özdemir', 'Ömer Straße', 'Lîa Ñúñez']);
      await oeffneBildKasten(page);
      const hinweis = await page.innerText('#liste-bild');
      assert.match(hinweis, /Die Datei enthält wie Ihre bisherige Liste alle Passwörter/);
      assert.match(hinweis, /Sie ersetzt Ihre bisherige Liste/);

      const { name, bytes } = await herunterladen(page, '#liste-csv-speichern');
      assert.equal(name, 'Klasse 4a mit Bildzeichen.csv');
      assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'UTF-8 mit BOM (daran erkennt Excel die Umlaute)');
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(3));
      const gespeichert = text.split('\r\n');
      assert.equal(gespeichert.at(-1), '', 'jede Zeile endet mit CR LF');
      assert.equal(gespeichert[0], `${zeilen[0]},Bildzeichen`);
      const bilder = await bildSpalte(page);
      for (const [i, z] of [[1, 0], [2, 1], [3, 2], [5, 3]]) {
        assert.equal(gespeichert[i], `${zeilen[i]},${bilder[z]}`, `Zeile ${i + 1}: unverändert, nur das Bildzeichen kommt dazu`);
      }
      assert.equal(gespeichert[4], ',,,,', 'die leere Zeile bleibt leer');
      assert.equal(gespeichert.length, zeilen.length + 1);
      assert.match(await page.innerText('#liste-csv-status'), /Download von „Klasse 4a mit Bildzeichen\.csv“ wurde gestartet/);
      assert.match(await page.innerText('#liste-bild-stand'), /wurden mit der Klassenliste gespeichert/);

      // wieder laden: dieselben Bildzeichen, nichts mehr neu, "beides" voreingestellt
      await ladeListe(page, bytes, name);
      assert.deepEqual(await bildSpalte(page), bilder);
      assert.ok(!(await page.innerText('#liste-tabelle')).includes('(neu)'));
      assert.match(await page.innerText('#liste-bild-stand'), /Jedes Kind hat ein Bildzeichen aus der Liste/);
      assert.deepEqual((await tabelle(page)).map((z) => z[1]), ['Jürgen Müßig, Jr.', 'Zoë Özdemir', 'Ömer Straße', 'Lîa Ñúñez']);
      await page.click('#liste-weiter');
      await bogenFertig(page);
      assert.equal(await page.isChecked('#druck-inhalt-beides'), true);
      // noch einmal gespeichert: dieselbe Datei (der Name bekommt kein zweites "mit Bildzeichen")
      await geheZu(page, 'liste');
      const zweimal = await herunterladen(page, '#liste-csv-speichern');
      assert.equal(zweimal.name, 'Klasse 4a mit Bildzeichen.csv');
      assert.deepEqual(zweimal.bytes, bytes);

      // eingefügt statt geladen (die Zwischenablage trennt mit Tabulatoren): gespeichert wird eine CSV-Datei mit Semikolon
      await page.click('#liste-einfuegen-kasten summary');
      await nachListe(page, () => page.evaluate((text) => {
        const dt = new DataTransfer();
        dt.setData('text/plain', text);
        document.querySelector('#liste-text').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      }, 'Name\tKennung\tPasswort\nMia Musterfrau\tmia.musterfrau\tApfel-Wolke-27\n'));
      await oeffneBildKasten(page);
      const eingefuegt = await herunterladen(page, '#liste-csv-speichern');
      assert.equal(eingefuegt.name, 'Klassenliste mit Bildzeichen.csv');
      const [kopf, zeile] = new TextDecoder().decode(eingefuegt.bytes.subarray(3)).split('\r\n');
      assert.equal(kopf, 'Name;Kennung;Passwort;Bildzeichen');
      assert.match(zeile, /^Mia Musterfrau;mia\.musterfrau;Apfel-Wolke-27;\S+$/);
      assert.deepEqual(fehler, []);
      await context.close();
    });

    // ------------------------------------------------------------------------------------------
    // C. Karten: QR-Code, Bildzeichen oder beides
    // ------------------------------------------------------------------------------------------

    test('Karten mit Bildzeichen: Jede Karte misst 85 × 55 mm, nichts ragt heraus oder wird abgeschnitten – auch bei langen Namen, Klassen und Kennungen; das Bild ist groß genug und geladen', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler, foto } = await oeffne();
      await ladeSchluessel(page, schluessel);
      const kinder = [
        ['Mia', 'Musterfrau', '4a', 'mia.musterfrau', 'Apfel-1', 'Schmetterling'],
        ['Maximilian-Alexander', 'von Hohenzollern-Sigmaringen', '4a', 'maximilian.alexander.vonhohenzollern', 'Pw-2', 'Schneeflocke'],
        ['Ben', 'Beispiel', 'Lerngruppe Blau Mittwoch Nachmittag', 'ben.beispiel', 'Pw-3', 'Marienkäfer'],
        ['Çağla Zeynep Gülşen', 'Özdemir-Wolkenstein', 'Ganztagsgruppe Mittwoch', 'cagla.zeynep.guelsen.oezdemir-wolkenstein', 'Pw-4', 'Regenschirm'],
        ['Jo', 'Li', '4a', 'jo.li', 'Pw-5', 'Eis'],
        ['Annalena-Sophie-Charlotte', 'Schmidt-Müller-Lüdenscheidt-Obermeier', 'Klasse 4a Ganztag Gruppe B', 'annalena.schmidtmuellerluedenscheidtobermeier1234567890', 'Pw-6', 'Dinosaurier'],
        ['Xaver', 'Wolkenkratzer', '4a', 'x'.repeat(60), 'Pw-7', 'Schildkröte'],
        ['Tom', 'Tester', '4a', 'tom.tester@schule.example', 'Pw-8', 'Fußball'],
      ];
      await ladeListe(page, `Vorname;Nachname;Klasse;Kennung;Passwort;Bildzeichen\r\n${kinder.map((k) => k.join(';')).join('\r\n')}\r\n`);
      await page.click('#liste-weiter');
      await bogenFertig(page);

      for (const inhalt of ['beides', 'bild', 'qr']) {
        await stelleInhaltEin(page, inhalt);
        await page.emulateMedia({ media: 'print' });
        const karten = await vermesseKarten(page);
        assert.equal(karten.length, kinder.length, inhalt);
        for (const [i, k] of karten.entries()) {
          const wo = `${inhalt}, Karte ${i + 1}`;
          assert.ok(Math.abs(k.breite - 85) <= 0.5 && Math.abs(k.hoehe - 55) <= 0.5, `${wo}: ${k.breite.toFixed(2)} × ${k.hoehe.toFixed(2)} mm`);
          assert.deepEqual(k.draussen, [], `${wo}: nichts ragt über den Rand der Karte`);
          assert.deepEqual(k.abgeschnitten, [], `${wo}: kein Text wird abgeschnitten`);
          const [vorname, nachname, klasse, kennung, , bild] = kinder[i];
          assert.ok(k.text.includes(`${vorname} ${nachname}`), `${wo}: Name`);
          assert.ok(k.text.includes(klasse), `${wo}: Klasse`);
          assert.ok(k.text.replace(/\s/g, '').includes(kennung), `${wo}: Kennung`);
          if (inhalt === 'qr') {
            assert.deepEqual(k.bilder, [], `${wo}: kein Bild`);
            assert.equal(k.qr, 1);
            assert.ok(!k.text.includes('geheimes Bild'), `${wo}: kein Hinweis auf ein Bild`);
            continue;
          }
          assert.equal(k.qr, inhalt === 'beides' ? 1 : 0, `${wo}: QR-Code nur bei „beides“`);
          assert.equal(k.bilder.length, 1, `${wo}: genau ein Bild`);
          const [img] = k.bilder;
          const datei = BILDZEICHEN.find((b) => b.name === bild).datei;
          assert.equal(img.src, `bildzeichen/${datei}`, `${wo}: das Bild aus dem eigenen Ordner`);
          assert.ok(img.geladen, `${wo}: das Bild ist geladen (kein kaputtes Bild)`);
          assert.ok(Math.min(img.breite, img.hoehe) >= 18, `${wo}: Bild ${img.breite.toFixed(1)} × ${img.hoehe.toFixed(1)} mm`);
          assert.ok(k.text.includes(`Dein geheimes Bild: ${bild}`), `${wo}: Name des Bildes`);
        }
        if (inhalt === 'beides') {
          // der QR-Code bleibt lesbar und gehört zum Kind
          for (const i of [1, 5]) {
            const qrText = await leseQrVonSeite(foto, page.locator('#druckbereich .karte').nth(i).locator('.karte-qr svg'));
            assert.deepEqual(await original.entschluesseln(qrText, schluessel), { u: kinder[i][3], p: kinder[i][4] }, `Karte ${i + 1}: QR-Code`);
          }
          const qrMm = await page.$eval('#druckbereich .karte-qr svg', (s, px) => s.getBoundingClientRect().width / px, 96 / 25.4);
          assert.ok(Math.abs(qrMm - 40) <= 0.3, `QR-Code wie bisher 40 mm (${qrMm.toFixed(1)} mm)`);
        }
        if (engineName === 'Chromium') {
          // Druck als PDF: ein A4-Blatt (die Kopf- und Fußzeilen des Browsers bleiben aus)
          const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
          assert.equal((pdf.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length, 1, `${inhalt}: eine Seite`);
        }
        await page.emulateMedia({ media: 'screen' });
      }
      // Hinweiszeilen je Art
      await stelleInhaltEin(page, 'bild');
      assert.match(await page.innerText('#druckbereich .karte'), /Am Computer: Namen antippen, dann dein Bild/);
      await stelleInhaltEin(page, 'beides');
      assert.match(await page.innerText('#druckbereich .karte'), /QR-Code zeigen – oder Name und Bild antippen/);
      assert.deepEqual(fehler, []);
      await context.close();
    });

    // ------------------------------------------------------------------------------------------
    // D. Einzelne Karte: Bildzeichen wählen; alle 50 Bilder
    // ------------------------------------------------------------------------------------------

    test('Einzelne Karte: Bildzeichen aus allen 50 wählen oder zufällig; alle 50 Bilder laden aus dem eigenen Ordner und stehen nur als Bild (<img>) in der Seite', async () => {
      const schluessel = original.neuerSchluessel();
      const { context, page, fehler, foto } = await oeffne();
      await ladeSchluessel(page, schluessel);
      await fuelleEinzelkarte(page, MAX);
      const vorschau = () => page.waitForSelector('#einzel-vorschau[data-bereit="ja"]', { state: 'attached' });
      // ohne Bild: die QR-Karte wie bisher
      assert.equal(await page.locator('#einzel-vorschau .karte img').count(), 0);
      assert.equal(await page.innerText('#einzel-bild-anzeige'), 'keines gewählt');
      assert.equal(await page.locator('#einzel-bild-raster button').count(), 0, 'die Bilder werden erst beim Aufklappen geladen');

      await page.click('#einzel-bild-wahl summary');
      await page.waitForFunction(() => {
        const bilder = Array.from(document.querySelectorAll('#einzel-bild-raster img'));
        return bilder.length === 50 && bilder.every((b) => b.complete && b.naturalWidth > 0);
      }, null, { timeout: 15000 });
      const raster = await page.$$eval('#einzel-bild-raster button', (knoepfe) => knoepfe.map((k) => ({ name: k.getAttribute('aria-label'), src: k.querySelector('img').getAttribute('src'), gedrueckt: k.getAttribute('aria-pressed') })));
      assert.deepEqual(raster.map((r) => r.name), ALLE_NAMEN, 'alle 50 in fester Reihenfolge');
      assert.deepEqual(raster.map((r) => r.src), BILDZEICHEN.map((b) => `bildzeichen/${b.datei}`));
      assert.ok(raster.every((r) => r.gedrueckt === 'false'));
      // In der ganzen Seite: Bildzeichen nur als <img>, nie als eingebettetes SVG oder Dokument
      const eingebettet = await page.evaluate(() => ({
        svgInRaster: document.querySelectorAll('#einzel-bild-raster svg').length,
        dokumente: document.querySelectorAll('iframe, object, embed').length,
        andereVerweise: Array.from(document.querySelectorAll('[src*="bildzeichen/"], [href*="bildzeichen/"], [data*="bildzeichen/"]')).filter((e) => e.tagName !== 'IMG').length,
      }));
      assert.deepEqual(eingebettet, { svgInRaster: 0, dokumente: 0, andereVerweise: 0 });

      // Igel wählen -> Vorschau zeigt "beides": QR-Code (lesbar) und Bild
      await page.click('#einzel-bild-raster button[aria-label="Igel"]');
      await vorschau();
      assert.equal(await page.innerText('#einzel-bild-anzeige'), 'Igel');
      assert.deepEqual(await page.$$eval('#einzel-bild-raster button[aria-pressed="true"]', (k) => k.map((x) => x.getAttribute('aria-label'))), ['Igel']);
      assert.match(await page.getAttribute('#einzel-vorschau .karte', 'class'), /beides/);
      assert.equal(await page.getAttribute('#einzel-vorschau .karte img', 'src'), `bildzeichen/${BILDZEICHEN[6].datei}`);
      assert.match(await page.innerText('#einzel-vorschau .karte'), /Dein geheimes Bild:\s*Igel/);
      const qrText = await leseQrVonSeite(foto, page.locator('#einzel-vorschau .karte-qr svg'));
      assert.deepEqual(await original.entschluesseln(qrText, schluessel), { u: MAX.kennung, p: MAX.passwort });

      // Drucken: "beides" ist voreingestellt; "Bildzeichen" -> Karte ohne QR-Code
      await page.click('#einzel-drucken');
      await bogenFertig(page);
      assert.equal(await page.isChecked('#druck-inhalt-beides'), true);
      await stelleInhaltEin(page, 'bild');
      assert.equal(await page.locator('#druckbereich .karte').count(), 1);
      assert.equal(await page.locator('#druckbereich .karte .karte-qr').count(), 0);
      assert.match(await page.innerText('#druckbereich .karte'), /Dein geheimes Bild:\s*Igel/);

      // "Keines": Mit der Einstellung "Bildzeichen" gibt es dann keine Karte, sondern einen Hinweis
      await geheZu(page, 'einzeln');
      await page.click('#einzel-bild-keines');
      await vorschau();
      assert.equal(await page.innerText('#einzel-bild-anzeige'), 'keines gewählt');
      assert.equal(await page.locator('#einzel-vorschau .karte').count(), 0);
      assert.match(await page.innerText('#einzel-vorschau'), /Bitte wählen Sie links ein Bildzeichen/);
      assert.ok(await page.isDisabled('#einzel-drucken'));
      await geheZu(page, 'drucken');
      assert.match(await page.innerText('#druck-bild-hinweis'), /Für die einzelne Karte ist kein Bildzeichen gewählt/);

      // "Zufällig": irgendeines der 50
      await geheZu(page, 'einzeln');
      await page.click('#einzel-bild-zufall');
      await vorschau();
      const zufall = await page.innerText('#einzel-bild-anzeige');
      assert.ok(ALLE_NAMEN.includes(zufall), zufall);
      assert.match(await page.innerText('#einzel-vorschau .karte'), new RegExp(`Dein geheimes Bild:\\s*${zufall}`));
      assert.ok(await page.isEnabled('#einzel-drucken'));
      // "Felder leeren" nimmt auch das Bild weg
      await page.click('#einzel-leeren');
      assert.equal(await page.innerText('#einzel-bild-anzeige'), 'keines gewählt');
      assert.deepEqual(fehler, []);
      await context.close();
    });

    // ------------------------------------------------------------------------------------------
    // E. PC-Liste für Computer ohne Kamera
    // ------------------------------------------------------------------------------------------

    test('PC-Liste: lässt sich mit dem Original aus shared/ und dem Schlüssel öffnen und enthält genau die richtigen Kinder mit ihren Bildzeichen und Karten', async () => {
      const schluessel = original.neuerSchluessel();
      const kennung = await original.schluesselKennung(schluessel);
      const { context, page, fehler, foto } = await oeffne();
      const csv = [
        'Vorname;Nachname;Klasse;Kennung;Passwort;Bildzeichen',
        'Anna;Ähre;4a;anna.aehre;Pw-Anna-1;Igel',
        'Ben;Bär;4a;ben.baer;Pw-Ben-2;',
        'Cem;Çelik;4a;cem.celik;;Frosch', // Fehler: kein Passwort -> weder Karte noch PC-Liste
        'Dana;Dorn;4a;dana.dorn;Pw-Dana-4;Raumschiff', // unbekanntes Bild -> nicht in der PC-Liste
        'Emil;Eck;4a;emil.eck;Pw-Emil-5;46',
      ].join('\r\n') + '\r\n';
      // erst die Liste, dann der Schlüssel: Ohne Schlüssel geht es nicht – mit Begründung
      await ladeListe(page, csv);
      assert.ok(await page.isDisabled('#liste-pc-speichern'));
      assert.match(await page.innerText('#liste-pc-status'), /Schul-Schlüssel gebraucht/);
      assert.ok(await page.isHidden('#liste-pc-bezeichnung-feld'), 'die Liste hat eine Spalte „Klasse“');
      await ladeSchluessel(page, schluessel);
      await geheZu(page, 'liste');
      assert.ok(await page.isEnabled('#liste-pc-speichern'));
      assert.match(await page.innerText('#liste-pc-status'), /Die PC-Liste enthält 3 Kinder\. Nicht dabei: Zeile 5 \(kein gültiges Bildzeichen\)\./);
      const kasten = await page.innerText('#liste-bild');
      assert.match(kasten, /„ByCS Karten-Login“/);
      assert.match(kasten, /Weniger sicher als die QR-Karte/);
      const bilder = await bildSpalte(page);

      const { name, bytes } = await herunterladen(page, '#liste-pc-speichern');
      assert.equal(name, `PC-Liste 4a (${kennung}).bycsliste`);
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      assert.ok(text.startsWith('BYCSLISTE1:'));
      for (const geheim of ['Anna Ähre', 'anna.aehre', 'Pw-Anna-1', 'Pw-Ben-2', 'Igel']) assert.ok(!text.slice(11).includes(geheim), `nichts im Klartext: ${geheim}`);
      assert.match(await page.innerText('#liste-pc-status'), /Download von „PC-Liste 4a \([0-9A-F]{4}\)\.bycsliste“ mit 3 Kindern wurde gestartet.*Zeile 5/s);

      const liste = await oeffneListe(text, schluessel);
      assert.deepEqual(liste.eintraege.map((e) => [e.name, e.klasse, e.kennung, e.bild]), [
        ['Anna Ähre', '4a', 'anna.aehre', 7],
        ['Ben Bär', '4a', 'ben.baer', nrVon(bilder[1])],
        ['Emil Eck', '4a', 'emil.eck', 46],
      ]);
      const zugaenge = await Promise.all(liste.eintraege.map((e) => zugangAusEintrag(e, schluessel)));
      assert.deepEqual(zugaenge, [{ u: 'anna.aehre', p: 'Pw-Anna-1' }, { u: 'ben.baer', p: 'Pw-Ben-2' }, { u: 'emil.eck', p: 'Pw-Emil-5' }]);
      await assert.rejects(oeffneListe(text, original.neuerSchluessel()), /anderen Schul-Schlüssel/);

      // ... und die Karten dazu: dasselbe Bild, derselbe Zugang
      await page.click('#liste-weiter');
      await bogenFertig(page);
      assert.equal(await page.isChecked('#druck-inhalt-beides'), true);
      const karten = await page.$$eval('#druckbereich .karte', (k) => k.map((x) => [x.querySelector('.karte-name').textContent, x.querySelector('.karte-bildname strong').textContent]));
      assert.deepEqual(karten, [['Anna Ähre', 'Igel'], ['Ben Bär', nameVon(liste.eintraege[1].bild)], ['Emil Eck', 'Rakete']]);
      const qrText = await leseQrVonSeite(foto, page.locator('#druckbereich .karte').nth(1).locator('.karte-qr svg'));
      assert.deepEqual(await original.entschluesseln(qrText, schluessel), zugaenge[1]);
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('PC-Liste: ohne Spalte „Klasse“ eine Bezeichnung für alle (oder keine); ohne Namen geht es nicht – mit Begründung', async () => {
      const schluessel = original.neuerSchluessel();
      const kennung = await original.schluesselKennung(schluessel);
      const { context, page, fehler } = await oeffne();
      await ladeSchluessel(page, schluessel);

      await ladeListe(page, 'Name;Kennung;Passwort;Bildzeichen\r\nMia Musterfrau;mia.musterfrau;Apfel-Wolke-27;Eule\r\nBen Beispiel;ben.beispiel;Tinte-Mond-42;Ente\r\n');
      assert.ok(await page.isVisible('#liste-pc-bezeichnung-feld'));
      await page.fill('#liste-pc-bezeichnung', 'Lerngruppe Blau');
      let datei = await herunterladen(page, '#liste-pc-speichern');
      assert.equal(datei.name, `PC-Liste Lerngruppe Blau (${kennung}).bycsliste`);
      let liste = await oeffneListe(datei.bytes.toString('utf8'), schluessel);
      assert.deepEqual(liste.eintraege.map((e) => [e.name, e.klasse, e.bild]), [['Mia Musterfrau', 'Lerngruppe Blau', 9], ['Ben Beispiel', 'Lerngruppe Blau', 10]]);

      // leer gelassen: ohne Gruppen, im Dateinamen steht das Datum
      await page.fill('#liste-pc-bezeichnung', '');
      datei = await herunterladen(page, '#liste-pc-speichern');
      assert.match(datei.name, new RegExp(`^PC-Liste \\d{4}-\\d{2}-\\d{2} \\(${kennung}\\)\\.bycsliste$`));
      liste = await oeffneListe(datei.bytes.toString('utf8'), schluessel);
      assert.deepEqual(liste.eintraege.map((e) => [e.name, e.klasse]), [['Mia Musterfrau', ''], ['Ben Beispiel', '']]);

      // ohne Namen: nicht möglich – und die Seite sagt, warum
      await ladeListe(page, 'Kennung;Passwort;Bildzeichen\r\nmia.musterfrau;Apfel-Wolke-27;Eule\r\n');
      assert.ok(await page.isDisabled('#liste-pc-speichern'));
      assert.match(await page.innerText('#liste-pc-status'), /braucht die Klassenliste eine Spalte mit dem Namen: Am Computer tippt jedes Kind zuerst auf seinen Namen/);
      // ... die Klassenliste mit Bildzeichen lässt sich trotzdem speichern
      assert.ok(await page.isEnabled('#liste-csv-speichern'));
      assert.deepEqual(fehler, []);
      await context.close();
    });

    test('Datenschutz: Während des gesamten Testlaufs hat keine Anfrage 127.0.0.1 verlassen – auch die Bilder kamen aus dem eigenen Ordner', async () => {
      assert.deepEqual(waechter.fremde(), [], 'keine Seite hat etwas anderes als die eigenen Dateien angefragt');
      assert.deepEqual(falle.gesehen, [], 'am Stellvertreter für fremde Adressen ist nichts angekommen');
      const lokale = new Set(waechter.lokale().map((url) => new URL(url).pathname));
      for (const b of BILDZEICHEN) assert.ok(lokale.has(`/bildzeichen/${b.datei}`), `mitgeschrieben: ${b.datei}`);
      for (const pfad of ['/js/bildzeichen.js', '/js/bycs-liste.js']) assert.ok(lokale.has(pfad), `mitgeschrieben: ${pfad}`);
    });
  });
}
