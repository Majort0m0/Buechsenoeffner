// Prüfungen am Quelltext und an den ausgelieferten Dateien – ohne Browser.
// Hier steht auch der Test, der fehlschlägt, sobald die Kopie des gemeinsamen Kartenformats
// (webapp/js/bycs-karte.js) vom Original (shared/bycs-karte.js) abweicht.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

import { KOPIEN, BILDZEICHEN_KOPIEN } from '../tools/kopien.mjs';
import { INHALTSREGELN } from '../server.mjs';
import { baueEinzeldatei, ZIEL as EINZELDATEI_ZIEL, ERSETZUNGEN, SVG_NAMENSRAUM } from '../tools/einzeldatei.mjs';
import { beispielDatei } from '../webapp/js/csv.js';
import { BILDZEICHEN } from '../../shared/bildzeichen.js';

const ORDNER = fileURLToPath(new URL('../', import.meta.url));
const WEBAPP = join(ORDNER, 'webapp');
const lies = (...teile) => readFileSync(join(ORDNER, ...teile), 'utf8');

/** alle Dateien unterhalb eines Ordners (ohne versteckte), als Pfade relativ zum Ordner mit "/" */
function alleDateien(ordner, unter = '') {
  return readdirSync(join(ordner, unter), { withFileTypes: true }).flatMap((eintrag) => {
    if (eintrag.name.startsWith('.')) return [];
    const pfad = unter ? `${unter}/${eintrag.name}` : eintrag.name;
    return eintrag.isDirectory() ? alleDateien(ordner, pfad) : [pfad];
  });
}

/** Kommentare aus JavaScript entfernen (grob, reicht für die Stichwort-Suche unten) */
const ohneKommentare = (js) => js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

const INDEX = lies('webapp', 'index.html');
const EIGENE_SKRIPTE = alleDateien(WEBAPP).filter((p) => p.startsWith('js/') && p.endsWith('.js'));
const EIGENE_STILE = alleDateien(WEBAPP).filter((p) => p.endsWith('.css'));
const BIBLIOTHEKEN = alleDateien(WEBAPP).filter((p) => p.startsWith('vendor/') && p.endsWith('.js'));

// ---------------------------------------------------------------------------------------------
// Kopien
// ---------------------------------------------------------------------------------------------

test('Die Kopie des Kartenformats in der Web-App ist Byte für Byte gleich dem Original in shared/', () => {
  const eintrag = KOPIEN.find((k) => k.nach === 'webapp/js/bycs-karte.js');
  assert.ok(eintrag, 'die Kopie steht in der Liste tools/kopien.mjs');
  assert.equal(eintrag.von, '../shared/bycs-karte.js');
  const originalDatei = readFileSync(join(ORDNER, '..', 'shared', 'bycs-karte.js'));
  const kopie = readFileSync(join(WEBAPP, 'js', 'bycs-karte.js'));
  assert.ok(originalDatei.length > 1000, 'das Original wurde gefunden');
  assert.ok(originalDatei.equals(kopie), 'webapp/js/bycs-karte.js weicht von shared/bycs-karte.js ab – bitte im Ordner karten „npm run sync“ ausführen');
});

test('Die mitgelieferten Bibliotheken (QR erzeugen, QR lesen) sind unveränderte Kopien der installierten Pakete', () => {
  // 4 = Kartenformat und QR-Bibliotheken; 2 = Bildzeichen und PC-Liste (Programmteile); dazu die 50 Bilder samt Lizenzhinweis
  assert.equal(KOPIEN.length, 4 + 2 + BILDZEICHEN_KOPIEN.length);
  assert.equal(BILDZEICHEN_KOPIEN.length, 51);
  for (const { von, nach } of KOPIEN) {
    assert.ok(readFileSync(join(ORDNER, von)).equals(readFileSync(join(ORDNER, nach))), `${nach} weicht von ${von} ab – bitte „npm run sync“ ausführen`);
  }
  const pakete = JSON.parse(lies('package.json')).devDependencies;
  assert.equal(JSON.parse(lies('node_modules', 'qrcode-generator', 'package.json')).version, pakete['qrcode-generator'], 'installierte Version = festgelegte Version');
  assert.equal(JSON.parse(lies('node_modules', 'jsqr', 'package.json')).version, pakete.jsqr);
  assert.match(lies('webapp', 'vendor', 'qrcode-generator.js'), /Licensed under the MIT license/);
  assert.match(lies('webapp', 'vendor', 'jsQR-LIZENZ.txt'), /Apache License/);
});

test('Bildzeichen und PC-Liste: Programmteile, die 50 Bilder und der Lizenzhinweis sind Byte für Byte gleich den Originalen in shared/', () => {
  for (const name of ['bildzeichen.js', 'bycs-liste.js']) {
    const eintrag = KOPIEN.find((k) => k.nach === `webapp/js/${name}`);
    assert.ok(eintrag, `${name} steht in der Liste tools/kopien.mjs`);
    assert.equal(eintrag.von, `../shared/${name}`);
    const originalDatei = readFileSync(join(ORDNER, '..', 'shared', name));
    assert.ok(originalDatei.length > 1000, `das Original ${name} wurde gefunden`);
    assert.ok(originalDatei.equals(readFileSync(join(WEBAPP, 'js', name))), `webapp/js/${name} weicht von shared/${name} ab – bitte „npm run sync“ ausführen`);
  }
  // Im Ordner webapp/bildzeichen liegen genau die 50 Bilder und der Lizenzhinweis – nichts fehlt, nichts ist zu viel.
  const imOrdner = alleDateien(join(WEBAPP, 'bildzeichen')).sort();
  assert.deepEqual(imOrdner, [...BILDZEICHEN.map((b) => b.datei), 'LIZENZ.txt'].sort());
  for (const datei of imOrdner) {
    const originalDatei = readFileSync(join(ORDNER, '..', 'shared', 'bildzeichen', datei));
    assert.ok(originalDatei.equals(readFileSync(join(WEBAPP, 'bildzeichen', datei))), `webapp/bildzeichen/${datei} weicht vom Original ab – bitte „npm run sync“ ausführen`);
  }
  // Der Lizenzhinweis (CC BY 4.0) wird mitgeliefert, wo die Bilder mitgeliefert werden.
  assert.match(lies('webapp', 'bildzeichen', 'LIZENZ.txt'), /Twemoji[\s\S]*CC BY 4\.0/);
  // ... und die Seite selbst nennt Herkunft und Lizenz der Bilder (Namensnennung)
  assert.match(lies('webapp', 'index.html'), /<footer[\s\S]*Twemoji[\s\S]*CC BY 4\.0[\s\S]*LIZENZ\.txt[\s\S]*<\/footer>/);
});

test('Die Bilder der Bildzeichen sind harmlos und werden nur als Bild (<img>) eingebunden – nie in die Seite eingefügt oder als Dokument geöffnet', () => {
  for (const b of BILDZEICHEN) {
    const svg = lies('webapp', 'bildzeichen', b.datei);
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 36 36">/, b.datei);
    // nichts, was etwas ausführt oder nachlädt
    assert.doesNotMatch(svg, /<script|javascript:|\son\w+\s*=|href\s*=|<foreignObject|<image|<use|@import|url\(|<style/i, b.datei);
    const adressen = [...svg.matchAll(/(?:https?:|wss?:|ftp:)?\/\/[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z]{2,}[^\s"'`)<]*/g)].map((m) => m[0]);
    assert.deepEqual(adressen.filter((a) => a !== 'http://www.w3.org/2000/svg'), [], b.datei);
  }
  // Der Pfad zu den Bildern steht im eigenen Programmtext an genau einer Stelle: in der Funktion, die ein <img> baut.
  const stellen = [];
  for (const datei of EIGENE_SKRIPTE) {
    const text = ohneKommentare(lies('webapp', datei));
    for (const m of text.matchAll(/bildzeichen\//g)) stellen.push(`${datei}:${text.slice(Math.max(0, m.index - 120), m.index + 40)}`);
  }
  assert.equal(stellen.length, 1, `genau eine Stelle: ${stellen.join(' | ')}`);
  assert.match(stellen[0], /^js\/karte\.js:[\s\S]*el\('img', \{ src: `bildzeichen\/\$\{/, 'diese Stelle baut ein <img> mit src');
  // Weder die Seite noch die Stile verweisen auf die Bilder; es gibt keine Rahmen, Objekte oder eingebetteten Dokumente.
  assert.ok(!INDEX.includes('bildzeichen/'));
  for (const datei of EIGENE_STILE) assert.ok(!lies('webapp', datei).includes('bildzeichen/'), datei);
  assert.ok(!/<(iframe|object|embed)\b/i.test(INDEX));
  for (const datei of EIGENE_SKRIPTE) {
    assert.ok(!/createElement(NS)?\([^)]*['"](iframe|object|embed|use|image)['"]/.test(ohneKommentare(lies('webapp', datei))), `${datei}: keine Rahmen oder eingebetteten Dokumente`);
  }
});

// ---------------------------------------------------------------------------------------------
// Nichts von außen, nichts nach außen
// ---------------------------------------------------------------------------------------------

test('Die Seite bindet nur eigene Dateien ein – mit Pfaden, die in jedem Unterordner eines Webservers funktionieren', () => {
  const verweise = [...INDEX.matchAll(/\s(?:src|href|action|data|poster|srcset)\s*=\s*"([^"]*)"/g)].map((m) => m[1]);
  assert.ok(verweise.length >= 20, 'Verweise gefunden');
  for (const v of verweise) {
    assert.ok(!/^[a-z][a-z0-9+.-]*:/i.test(v), `kein Verweis mit Adresse nach außen: ${v}`);
    assert.ok(!v.startsWith('/') && !v.startsWith('\\') && !v.includes('..'), `nur Pfade unterhalb des eigenen Ordners: ${v}`);
    assert.ok(existsSync(join(WEBAPP, v)), `die Datei gibt es: ${v}`);
  }
  const adressen = (text) => [...text.matchAll(/(?:https?:|wss?:|ftp:)?\/\/[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z]{2,}[^\s"'`)<]*/g)].map((m) => m[0]);
  for (const datei of [...EIGENE_SKRIPTE, ...EIGENE_STILE, 'index.html', 'manifest.json', 'icons/icon.svg']) {
    // einzige erlaubte "Adresse": der Name des SVG-Formats (wird nie aufgerufen)
    assert.deepEqual(adressen(lies('webapp', datei)).filter((a) => a !== 'http://www.w3.org/2000/svg'), [], datei);
  }
  for (const datei of EIGENE_STILE) {
    const css = lies('webapp', datei);
    assert.ok(!/@import/.test(css) && !/url\(/.test(css), `${datei}: keine nachgeladenen Stile, Schriften oder Bilder`);
  }
});

test('Weder der eigene Programmtext noch die Bibliotheken enthalten Befehle, die Daten übertragen oder fremden Programmtext ausführen', () => {
  const VERBOTEN = /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|serviceWorker|new\s+(Shared)?Worker|\beval\s*\(|new\s+Function|document\.write|\bimport\s*\(/;
  for (const datei of [...EIGENE_SKRIPTE, ...BIBLIOTHEKEN]) {
    const treffer = ohneKommentare(lies('webapp', datei)).match(VERBOTEN);
    assert.equal(treffer, null, `${datei}: ${treffer?.[0]}`);
  }
  // Der eigene Programmtext setzt Inhalte nie als HTML ein, schreibt keine Stil-Angaben in Elemente und protokolliert nichts.
  const EIGENE_REGELN = /innerHTML|outerHTML|insertAdjacentHTML|setAttribute\(\s*['"]style|cssText|\bstyle\s*:|console\.|localStorage|sessionStorage|indexedDB|document\.cookie/;
  for (const datei of EIGENE_SKRIPTE) {
    const text = ohneKommentare(lies('webapp', datei));
    // einzige Ausnahme: schluessel.js darf den Schlüssel auf ausdrücklichen Wunsch im Browser ablegen
    const geprueft = datei === 'js/schluessel.js' ? text.replace(/globalThis\.localStorage/g, '') : text;
    const treffer = geprueft.match(EIGENE_REGELN);
    assert.equal(treffer, null, `${datei}: ${treffer?.[0]}`);
  }
  assert.match(lies('webapp', 'js', 'schluessel.js'), /globalThis\.localStorage/, 'Gegenprobe: die Suche findet solche Stellen');
});

test('Strenge Regeln der Seite (Content-Security-Policy): nur eigene Dateien, keine Verbindung nach außen', () => {
  const meta = INDEX.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  assert.ok(meta, 'die Regeln stehen in der Seite');
  const regeln = Object.fromEntries(meta[1].split(';').map((r) => r.trim()).filter(Boolean).map((r) => { const [name, ...werte] = r.split(/\s+/); return [name, werte.join(' ')]; }));
  assert.deepEqual(regeln, {
    'default-src': "'none'",
    'script-src': "'self'",
    'style-src': "'self'",
    'img-src': "'self' blob:",
    'media-src': "'none'",
    'manifest-src': "'self'",
    'worker-src': "'none'",
    'connect-src': "'none'",
    'font-src': "'none'",
    'object-src': "'none'",
    'frame-src': "'none'",
    'base-uri': "'none'",
    'form-action': "'none'",
  });
  assert.ok(!/unsafe|\*|data:|https?:|wss?:/.test(meta[1]), 'keine Lockerungen');
  // Der mitgelieferte Server schickt dieselben Regeln als Kopfzeile – plus das Verbot, die Seite in fremde Seiten einzubetten.
  assert.equal(INHALTSREGELN, `${meta[1]}; frame-ancestors 'none'`);
  // Die Regeln stehen vor allem anderen, was etwas laden könnte.
  const kopf = INDEX.slice(0, INDEX.indexOf('</head>'));
  assert.ok(kopf.indexOf(meta[0]) < kopf.search(/<(link|script|style)\b/), 'die Regeln stehen vor dem ersten Verweis');
  assert.match(kopf, /<meta name="referrer" content="no-referrer">/);
});

test('In der Seite selbst steht kein Programmtext und keine Stil-Angabe (alles liegt in eigenen Dateien)', () => {
  const skripte = [...INDEX.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.equal(skripte.length, 2);
  assert.equal(skripte[0][1].trim(), 'src="js/startwache.js"', 'zuerst die Startwache – als gewöhnliches Skript, damit sie auch läuft, wenn die App nicht starten kann');
  assert.equal(skripte[1][1].trim(), 'type="module" src="js/main.js"');
  for (const [, , inhalt] of skripte) assert.equal(inhalt.trim(), '', 'kein Programmtext in der Seite selbst');
  assert.ok(!/<style\b/i.test(INDEX), 'kein <style>');
  assert.ok(!/\sstyle\s*=/i.test(INDEX), 'kein style-Attribut');
  assert.ok(!/\son[a-z]+\s*=/i.test(INDEX), 'keine Ereignis-Attribute wie onclick');
  assert.ok(!/javascript:/i.test(INDEX));
  assert.ok(!/<(iframe|object|embed|form)\b/i.test(INDEX), 'keine Rahmen, keine Formulare, die etwas abschicken könnten');
  assert.match(INDEX, /<html lang="de">/);
});

// ---------------------------------------------------------------------------------------------
// Vollständigkeit des Ordners
// ---------------------------------------------------------------------------------------------

/** alle Dateien, die js/main.js über import-Anweisungen einbindet (einschließlich main.js selbst) */
function importGraph() {
  const gesehen = new Set();
  const besuche = (datei) => {
    if (gesehen.has(datei)) return;
    gesehen.add(datei);
    const text = ohneKommentare(readFileSync(datei, 'utf8'));
    for (const m of text.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm)) {
      const ziel = m[1] ?? m[2];
      assert.ok(ziel.startsWith('./') || ziel.startsWith('../'), `${relative(WEBAPP, datei)}: nur eigene Dateien einbinden (${ziel})`);
      const pfad = resolve(dirname(datei), ziel);
      assert.ok(pfad.startsWith(WEBAPP + sep), `${ziel} liegt innerhalb des Ordners webapp`);
      besuche(pfad);
    }
  };
  besuche(join(WEBAPP, 'js', 'main.js'));
  return [...gesehen].map((p) => relative(WEBAPP, p).split(sep).join('/')).sort();
}

test('Der Ordner webapp ist in sich vollständig: Alle Bausteine liegen darin und werden gleich zu Beginn angefordert', () => {
  const bausteine = importGraph();
  assert.ok(bausteine.includes('js/bycs-karte.js') && bausteine.includes('vendor/qrcode-generator.js') && bausteine.length >= 14);
  const vorab = [...INDEX.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]).sort();
  assert.deepEqual(vorab, bausteine, 'die modulepreload-Liste in index.html nennt genau die Bausteine der App');
  // im Ordner js liegen genau die Bausteine der App – und die Startwache, die als einzige kein Baustein (Modul) ist
  assert.deepEqual(EIGENE_SKRIPTE.slice().sort(), [...bausteine.filter((b) => b.startsWith('js/')), 'js/startwache.js'].sort(), 'im Ordner js liegt nichts Überflüssiges und es fehlt nichts');
  // der QR-Leser wird erst bei Bedarf geladen – aus dem eigenen Ordner
  assert.match(lies('webapp', 'js', 'scanner.js'), /new URL\('\.\.\/vendor\/jsQR\.js', import\.meta\.url\)/);

  const ERLAUBT = new Set(['.html', '.js', '.css', '.json', '.svg', '.png', '.txt']);
  for (const datei of alleDateien(WEBAPP)) assert.ok(ERLAUBT.has(extname(datei)), `unerwartete Datei im Ordner webapp: ${datei}`);
});

test('Die Startwache ist ein gewöhnliches Skript in alter Schreibweise – sie läuft auch dort, wo die App selbst nicht starten kann', () => {
  const text = ohneKommentare(lies('webapp', 'js', 'startwache.js'));
  assert.ok(!/^\s*(import|export)\b/m.test(text), 'kein Modul: Module lädt der Browser von file:// nicht');
  assert.equal(text.match(/=>|\bconst\b|\blet\b|`|\?\.|\?\?|\bclass\b|\basync\b|\bawait\b|\.\.\./)?.[0] ?? null, null, 'nur Sprachmittel, die auch alte Browser verstehen');
  assert.match(text, /location\.protocol === 'file:'/);
  assert.match(text, /setTimeout\(melde, 15000\)/);
  // Sie setzt nur ein Kennzeichen am Seitenanfang; welche Meldung erscheint, regelt das Stylesheet.
  const css = lies('webapp', 'css', 'app.css');
  assert.match(css, /html\[data-start\] \.startmeldung \{ visibility: visible; animation: none; \}|\.startmeldung\.sofort, html\[data-start\] \.startmeldung \{ visibility: visible; animation: none; \}/);
  assert.match(css, /animation: startmeldung-zeigen 0s linear 20s forwards/, 'Sicherheitsnetz ganz ohne Programm');
  assert.ok(INDEX.indexOf('src="js/startwache.js"') < INDEX.indexOf('src="js/main.js"'), 'sie steht vor der App');
});

test('Versionsangabe der App stimmt mit package.json überein', () => {
  const version = lies('webapp', 'js', 'main.js').match(/export const VERSION = '([^']+)'/)?.[1];
  assert.equal(version, JSON.parse(lies('package.json')).version);
});

test('Für den iPad-Home-Bildschirm: Beschreibung der App (Manifest) und Symbole', () => {
  const manifest = JSON.parse(lies('webapp', 'manifest.json'));
  assert.equal(manifest.name, 'Anmeldekarten für ByCS');
  assert.ok(manifest.short_name.length <= 13, 'kurzer Name passt unter das Symbol');
  assert.equal(manifest.lang, 'de');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './index.html');
  assert.equal(manifest.scope, './');
  assert.match(manifest.theme_color, /^#[0-9a-f]{6}$/);

  for (const symbol of manifest.icons) {
    assert.ok(!/^[a-z]+:|^\//i.test(symbol.src), symbol.src);
    const datei = join(WEBAPP, symbol.src);
    assert.ok(existsSync(datei), symbol.src);
    if (symbol.type !== 'image/png') continue;
    const bild = PNG.sync.read(readFileSync(datei));
    assert.equal(`${bild.width}x${bild.height}`, symbol.sizes, symbol.src);
    if (symbol.purpose === 'maskable') assert.ok(bild.data.every((wert, i) => i % 4 !== 3 || wert === 255), 'zuschneidbares Symbol ohne durchsichtige Stellen');
  }
  assert.deepEqual(manifest.icons.filter((s) => s.type === 'image/png').map((s) => s.sizes).sort(), ['192x192', '512x512', '512x512']);

  // iPad/iPhone: eigenes Symbol, 180 × 180, ohne Durchsichtigkeit (sonst erscheint ein schwarzer Rand)
  const apfel = PNG.sync.read(readFileSync(join(WEBAPP, 'icons', 'apple-touch-icon.png')));
  assert.deepEqual([apfel.width, apfel.height], [180, 180]);
  assert.ok(apfel.data.every((wert, i) => i % 4 !== 3 || wert === 255));

  assert.match(INDEX, /<link rel="manifest" href="manifest\.json">/);
  assert.match(INDEX, /<link rel="apple-touch-icon" href="icons\/apple-touch-icon\.png">/);
  assert.match(INDEX, /<meta name="apple-mobile-web-app-capable" content="yes">/);
  assert.match(INDEX, /<meta name="viewport" content="width=device-width, initial-scale=1/);
  assert.match(lies('webapp', 'icons', 'icon.svg'), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 512 512">/);
});

test('Die Beispiel-Klassenliste im Ordner ist dieselbe, die die App zum Herunterladen anbietet', () => {
  assert.ok(readFileSync(join(ORDNER, 'beispiel-klassenliste.csv')).equals(Buffer.from(beispielDatei())), 'bitte „npm run beispiel“ ausführen');
});

test('Anleitung für die Lehrkraft ist vorhanden und nennt die wichtigen Schritte', () => {
  const anleitung = lies('README.md');
  for (const stichwort of [
    'Kartengenerator starten.command', 'Kartengenerator starten.bat', 'Schul-Schlüssel', 'Einzelne Karte', 'Klassenliste', 'beispiel-klassenliste.csv',
    'Tatsächliche Größe', '100 %', 'Kopf- und Fußzeilen', 'Kontrollmaß', 'Karte prüfen', 'https://', 'file://',
  ]) {
    assert.ok(anleitung.includes(stichwort), `in der Anleitung fehlt: ${stichwort}`);
  }
  assert.ok(/[äöüß]/.test(anleitung) && !/\b(fuer|ueber|koennen|Schluessel|pruefen|Groesse)\b/.test(anleitung), 'mit echten Umlauten geschrieben');
});

// ---------------------------------------------------------------------------------------------
// Einzeldatei (einzeldatei/ByCS-Kartengenerator.html) – die ganze App in einer HTML-Datei
// ---------------------------------------------------------------------------------------------

const EINZELDATEI_PFAD = join(ORDNER, 'einzeldatei', 'ByCS-Kartengenerator.html');
const einzeldatei = () => readFileSync(EINZELDATEI_PFAD, 'utf8');
/** SHA-256-Prüfsumme in der Schreibweise der Content-Security-Policy – hier unabhängig vom Bau-Skript berechnet */
const prueffsummeCsp = (text) => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;
const regelnAus = (inhalt) => Object.fromEntries(inhalt.split(';').map((r) => r.trim()).filter(Boolean).map((r) => { const [name, ...werte] = r.split(/\s+/); return [name, werte.join(' ')]; }));
/** Inhalt der eingebetteten Blöcke: [[Attribute, Inhalt], …] */
const bloecke = (html, tag) => [...html.matchAll(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => [m[1], m[2]]);
/** Die Seite ohne eingebettete Skripte und Stile (nur das HTML-Gerüst) */
const nurGeruest = (html) => html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, '<$1></$1>');
const ADRESSE_MIT_NAMEN = /(?:https?:|wss?:|ftp:)?\/\/[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z]{2,}[^\s"'`)<]*/g;
const ADRESSE_MIT_SCHEMA = /\b(?:https?|wss?|ftp|file):\/\/\/?[A-Za-z0-9[%][^\s"'`)<>\]]*/gi;
const adressenIn = (text) => [...new Set([...text.matchAll(ADRESSE_MIT_NAMEN), ...text.matchAll(ADRESSE_MIT_SCHEMA)].map((m) => m[0]))];

test('Einzeldatei: Die abgelegte Datei ist genau das, was „npm run einzeldatei“ aus dem aktuellen Quelltext baut – zweimal bauen ergibt dieselben Bytes', async () => {
  assert.ok(existsSync(EINZELDATEI_PFAD), 'die Einzeldatei fehlt – bitte im Ordner karten „npm run einzeldatei“ ausführen');
  const eins = await baueEinzeldatei();
  const zwei = await baueEinzeldatei();
  assert.ok(eins.bytes.equals(zwei.bytes), 'zweimal bauen ergibt dieselben Bytes');
  assert.ok(readFileSync(EINZELDATEI_PFAD).equals(eins.bytes),
    'einzeldatei/ByCS-Kartengenerator.html passt nicht zum aktuellen Quelltext (veraltet oder von Hand geändert) – bitte im Ordner karten „npm run einzeldatei“ ausführen');
  assert.equal(EINZELDATEI_ZIEL, EINZELDATEI_PFAD);
  // Gebündelt wird mit einer fest vereinbarten esbuild-Version (dieselbe wie im Ordner lesezeichen)
  const paket = JSON.parse(lies('package.json'));
  assert.equal(paket.devDependencies.esbuild, '0.28.2');
  assert.equal(JSON.parse(lies('node_modules', 'esbuild', 'package.json')).version, '0.28.2', 'installierte Version = festgelegte Version');
  assert.equal(paket.scripts.einzeldatei, 'node tools/einzeldatei.mjs');
  // Was die Einzeldatei anders macht als die Web-App, steht an einer Stelle und ist jeweils begründet
  assert.equal(ERSETZUNGEN.length, 7);
  for (const e of ERSETZUNGEN) assert.ok(e.grund && e.grund.length > 20 && e.datei.startsWith('js/'), e.alt);
});

test('Einzeldatei: Strenge Regeln (Content-Security-Policy) – Skripte und Stile nur über die Prüfsummen genau der eingebetteten Blöcke, alles andere wie in der Web-App', () => {
  const html = einzeldatei();
  const meta = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  assert.ok(meta, 'die Regeln stehen in der Seite');
  const regeln = regelnAus(meta[1]);
  const skripte = bloecke(html, 'script');
  const stile = bloecke(html, 'style');
  assert.equal(skripte.length, 2, 'genau zwei Skripte: Startwache und App');
  assert.equal(skripte[0][0], '', 'zuerst die Startwache – als gewöhnliches Skript, damit sie auch läuft, wenn die App nicht starten kann');
  assert.equal(skripte[0][1], lies('webapp', 'js', 'startwache.js'), 'die Startwache ist unverändert eingebettet');
  assert.equal(skripte[1][0], ' type="module"');
  assert.equal(stile.length, 1, 'genau ein Stil-Block');
  assert.deepEqual(regeln, {
    'default-src': "'none'",
    'script-src': skripte.map(([, inhalt]) => prueffsummeCsp(inhalt)).join(' '),
    'style-src': prueffsummeCsp(stile[0][1]),
    'img-src': 'data: blob:',
    'media-src': "'none'",
    'manifest-src': 'data:',
    'worker-src': "'none'",
    'connect-src': "'none'",
    'font-src': "'none'",
    'object-src': "'none'",
    'frame-src': "'none'",
    'base-uri': "'none'",
    'form-action': "'none'",
  });
  // Bis auf die eingebetteten Teile (Skripte, Stile, Bilder, Manifest) dieselben Regeln wie die Web-App
  const webapp = regelnAus(INDEX.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)[1]);
  for (const [name, wert] of Object.entries(webapp)) {
    if (!['script-src', 'style-src', 'img-src', 'manifest-src'].includes(name)) assert.equal(regeln[name], wert, name);
  }
  assert.deepEqual(Object.keys(regeln).sort(), Object.keys(webapp).sort());
  assert.ok(!/unsafe|\*|https?:|wss?:|'self'|nonce-/.test(meta[1]), 'keine Lockerungen');
  // frame-ancestors wirkt in einem meta-Tag nicht (die Browser melden das als Fehler) – den Schutz übernimmt die App (siehe einzeldatei.test.mjs)
  assert.ok(!/frame-ancestors|sandbox|report-uri/.test(meta[1]));
  for (const [art, inhalt] of [...skripte, ...stile]) {
    assert.ok(!inhalt.includes('\r'), `${art}: kein Wagenrücklauf (sonst stimmte die Prüfsumme nach dem Einlesen nicht)`);
  }

  // Reihenfolge im Kopf: Zeichensatz in den ersten 1024 Bytes, dann die Regeln vor allem, was etwas laden könnte
  assert.ok(Buffer.from(html, 'utf8').subarray(0, 1024).toString('latin1').includes('<meta charset="utf-8">'));
  const kopf = html.slice(0, html.indexOf('</head>'));
  assert.ok(kopf.indexOf(meta[0]) > 0 && kopf.indexOf(meta[0]) < kopf.search(/<(link|script|style)\b/), 'die Regeln stehen vor dem ersten Verweis');
  assert.match(kopf, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /^<!DOCTYPE html>\n<html lang="de">/);

  // Im HTML-Gerüst: keine Ereignis-Attribute, keine Stil-Attribute, keine Rahmen, Objekte oder Formulare
  const geruest = nurGeruest(html);
  assert.ok(!/\sstyle\s*=/i.test(geruest), 'kein style-Attribut');
  assert.ok(!/\son[a-z]+\s*=/i.test(geruest), 'keine Ereignis-Attribute wie onclick');
  assert.ok(!/javascript:/i.test(geruest));
  assert.ok(!/<(iframe|object|embed|form|base)\b/i.test(geruest), 'keine Rahmen, keine Formulare, kein <base>');
  assert.ok(!/<svg\b/i.test(geruest), 'kein SVG direkt in der Seite');
});

test('Einzeldatei: keine Adresse nach außen und kein Verweis auf andere Dateien – auch nicht in den eingebetteten data:-Adressen', () => {
  const html = einzeldatei();
  // einzige erlaubte "Adresse": der Name des SVG-Formats (wird nie aufgerufen)
  assert.deepEqual(adressenIn(html).filter((a) => a !== SVG_NAMENSRAUM), []);

  // Jeder Verweis im HTML-Gerüst ist eine data:-Adresse – die Seite braucht keine einzige weitere Datei.
  const geruest = nurGeruest(html);
  const verweise = [...geruest.matchAll(/\s(?:src|href|action|data|poster|srcset)\s*=\s*"([^"]*)"/g)].map((m) => m[1]);
  assert.equal(verweise.length, 4, 'Manifest, zwei Symbole, Symbol für den Home-Bildschirm');
  for (const v of verweise) assert.match(v, /^data:(image\/png;base64|image\/svg\+xml|application\/manifest\+json;base64),/, v.slice(0, 40));

  // Auch in allen eingebetteten data:-Adressen (Bilder, Symbole, Manifest – und den Symbolen darin) keine Adresse nach außen
  const gesehen = [];
  const pruefeDaten = (text, wo) => {
    for (const [adresse] of text.matchAll(/data:[a-z+.\/-]+(?:;charset=[\w-]+)?(?:;base64)?,[^"'\s)\\<>]+/gi)) {
      const komma = adresse.indexOf(',');
      const inhalt = adresse.slice(0, komma).endsWith(';base64')
        ? Buffer.from(adresse.slice(komma + 1), 'base64').toString('latin1')
        : decodeURIComponent(adresse.slice(komma + 1));
      gesehen.push(adresse.slice(0, komma));
      assert.deepEqual(adressenIn(inhalt).filter((a) => a !== SVG_NAMENSRAUM), [], `${wo}: ${adresse.slice(0, 50)}`);
      if (adresse.startsWith('data:application/manifest+json')) pruefeDaten(Buffer.from(adresse.slice(komma + 1), 'base64').toString('utf8'), 'Manifest');
    }
  };
  pruefeDaten(html, 'Seite');
  assert.equal(gesehen.filter((a) => a === 'data:image/svg+xml').length, 50 + 1 + 1, 'die 50 Bildzeichen, das Symbol der Seite und das im Manifest');
  assert.equal(gesehen.filter((a) => a === 'data:image/png;base64').length, 2 + 3, 'zwei Symbole der Seite und drei im Manifest');

  // Kein Programmtext lädt etwas nach: keine Pfade zu den Dateien der Web-App, keine Module, kein import.meta
  const programm = bloecke(html, 'script')[1][1];
  assert.ok(!/['"`]\.{0,2}\/?(bildzeichen|vendor|js|css|icons)\//.test(programm), 'keine Pfade zu Dateien der Web-App');
  assert.ok(!/\bimport\s*\(|^\s*import\s|^\s*export\s|import\.meta/m.test(programm), 'ein einziges, in sich geschlossenes Modul');
  assert.ok(!/@import|url\(/.test(bloecke(html, 'style')[0][1]), 'keine nachgeladenen Stile, Schriften oder Bilder');
});

test('Einzeldatei: Lizenzen von Twemoji (CC BY 4.0), jsQR (Apache 2.0) und qrcode-generator (MIT) stehen im Kommentar und sichtbar im Fuß', () => {
  const html = einzeldatei();
  const kopf = html.slice(0, html.indexOf('<meta http-equiv="Content-Security-Policy"'));
  assert.match(kopf, /<!--[\s\S]*Twemoji[\s\S]*CC BY 4\.0[\s\S]*jsQR[\s\S]*Apache License 2\.0[\s\S]*qrcode-generator[\s\S]*MIT[\s\S]*-->/, 'Kommentar am Anfang der Datei');
  const fuss = html.match(/<footer[\s\S]*<\/footer>/)?.[0] ?? '';
  const sichtbar = fuss.replace(/<details[\s\S]*<\/details>/, '');
  assert.match(sichtbar, /Twemoji[\s\S]*CC BY 4\.0[\s\S]*jsQR[\s\S]*Apache-Lizenz 2\.0[\s\S]*qrcode-generator[\s\S]*MIT-Lizenz/, 'sichtbar im Fuß der Seite');
  const texte = fuss.match(/<details class="klappe lizenzen">\s*<summary>Lizenztexte<\/summary>\s*<pre>([\s\S]*?)<\/pre>/)?.[1];
  assert.ok(texte, 'die vollständigen Lizenztexte stehen aufklappbar im Fuß');
  // Die Texte der Web-App vollständig – nur die Web-Adressen ohne „https://“ (die Datei enthält keine aufrufbaren Adressen)
  const alsHtml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const ohneSchema = (t) => t.replace(/\b(?:https?|ftp):\/\//g, '');
  assert.ok(texte.includes(alsHtml(ohneSchema(lies('webapp', 'bildzeichen', 'LIZENZ.txt')).trim())), 'Lizenzhinweis der Bildzeichen vollständig');
  assert.ok(texte.includes(alsHtml(ohneSchema(lies('webapp', 'vendor', 'jsQR-LIZENZ.txt')).trimEnd())), 'Apache-Lizenz von jsQR vollständig');
  assert.match(texte, /creativecommons\.org\/licenses\/by\/4\.0/);
  assert.match(texte, /Copyright \(c\) 2009 Kazuhiko Arase[\s\S]*Permission is hereby granted/);
});

test('Einzeldatei: enthält die ganze Web-App – jeden Baustein, die Stile unverändert und die 50 Bilder Byte für Byte, die nur als Bild (<img>) eingebunden werden', () => {
  const html = einzeldatei();
  const programm = bloecke(html, 'script')[1][1];
  // jeder Baustein der Web-App (esbuild schreibt vor jeden seinen Pfad) – dazu der QR-Leser
  for (const baustein of [...importGraph(), 'vendor/jsQR.js']) assert.ok(programm.includes(`\n// webapp/${baustein}\n`), `eingebaut: ${baustein}`);
  // Stile: app.css und karte.css (ohne @charset) unverändert
  const stil = bloecke(html, 'style')[0][1];
  assert.ok(stil.includes(lies('webapp', 'css', 'app.css').trimEnd()));
  assert.ok(stil.includes(lies('webapp', 'css', 'karte.css').replace(/^@charset "UTF-8";\n/, '').trimEnd()));

  // die 50 Bilder: in fester Reihenfolge, als data:-Adresse, beim Zurückwandeln Byte für Byte die Originale aus shared/
  const bilder = [...programm.matchAll(/^ {2}"([0-9a-f-]+\.svg)": "data:image\/svg\+xml,([^"]+)",?$/gm)];
  assert.deepEqual(bilder.map((m) => m[1]), BILDZEICHEN.map((b) => b.datei));
  for (const [, datei, inhalt] of bilder) {
    assert.ok(Buffer.from(decodeURIComponent(inhalt), 'utf8').equals(readFileSync(join(ORDNER, '..', 'shared', 'bildzeichen', datei))), datei);
  }
  // ... und werden nur an einer Stelle benutzt: dort, wo die Karte ein <img> baut
  const stellen = [...programm.matchAll(/bildzeichenAdresse\(/g)].map((m) => programm.slice(Math.max(0, m.index - 60), m.index + 40));
  assert.equal(stellen.length, 2, 'Bereitstellung und genau eine Benutzung');
  assert.match(stellen[1], /el\("img", \{ src: bildzeichenAdresse\(b\.datei\)/);
  assert.ok(!/createElement(NS)?\([^)]*['"](iframe|object|embed|use|image|svg)['"]\)/.test(programm.replace(/createElementNS\(SVG_NS, "svg"\)/, '')), 'keine Rahmen oder eingebetteten Dokumente (SVG nur für den QR-Code)');
  assert.equal([...programm.matchAll(/createElementNS\(SVG_NS, "svg"\)/g)].length, 1, 'SVG entsteht nur an einer Stelle: beim QR-Code');
});

test('Einzeldatei: kein Befehl, der Daten überträgt oder fremden Programmtext ausführt; den Schlüssel speichert sie nur bei http(s) auf diesem Computer', () => {
  const programm = ohneKommentare(bloecke(einzeldatei(), 'script')[1][1]);
  const VERBOTEN = /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|serviceWorker|new\s+(Shared)?Worker|\beval\s*\(|new\s+Function|document\.write|\bimport\s*\(/;
  assert.equal(programm.match(VERBOTEN)?.[0] ?? null, null);
  assert.equal(programm.match(/innerHTML|outerHTML|insertAdjacentHTML|sessionStorage|indexedDB|document\.cookie|console\./)?.[0] ?? null, null);
  assert.equal([...programm.matchAll(/localStorage/g)].length, 1, 'der Browser-Speicher kommt nur an einer Stelle vor (schluessel.js)');
  // Speichern im Browser: nur bei http:// oder https:// – als Datei geöffnet (file://) nie
  assert.match(programm, /function darfImBrowserSpeichern\(\) \{\n\s+try \{\n\s+return \/\^https\?:\$\/\.test\(String\(globalThis\.location\?\.protocol \?\? ""\)\) && NUR_DIESER_COMPUTER\.has\(/);
  assert.match(programm, /\$\("#schluessel-merken-datei"\)\.hidden = darfSpeichern \|\| !alsDatei;/);
  assert.match(einzeldatei(), /<p id="schluessel-merken-datei" class="klein" hidden>Diese Seite wurde als Datei geöffnet[\s\S]*?Bei jeder Sitzung die Schlüssel-Datei laden/);
  // Die Meldungen nennen keine Start-Dateien und keinen Ordner „webapp“, die es neben der Einzeldatei nicht gibt
  const html = einzeldatei();
  assert.ok(!/Kartengenerator starten\.(command|bat)|„webapp“|Ordner <strong>webapp/.test(html));
});

test('Anleitung: Abschnitt zur Einzeldatei', () => {
  const anleitung = lies('README.md');
  for (const stichwort of ['Ohne Installation: die Einzeldatei', 'einzeldatei/ByCS-Kartengenerator.html', 'npm run einzeldatei', 'USB-Stick', 'Zum Home-Bildschirm', 'Bei jeder Sitzung']) {
    assert.ok(anleitung.includes(stichwort), `in der Anleitung fehlt: ${stichwort}`);
  }
});
