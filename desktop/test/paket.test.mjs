// Was kommt ins fertige Programm – und stimmt es mit dem Quelltext überein?
//
// Der erste Teil prüft die Bau-Einstellungen. Der zweite Teil sieht in die fertig gebauten Programme
// im Ordner release/ (falls schon gebaut wurde) und schlägt fehl, wenn dort etwas anderes steckt
// als im Projekt – vor allem, wenn die eingepackte Kopie des gemeinsamen Kartenformats (shared/)
// vom Original abweicht.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, writeFileSync, writeSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import * as asar from '@electron/asar';

import { DESKTOP, ELECTRON, PROJEKT } from './hilfe.mjs';

const starte = promisify(execFile);
const require = createRequire(import.meta.url);
const lies = (...teile) => readFileSync(path.join(DESKTOP, ...teile), 'utf8');
const GEMEINSAM = ['bycs-karte.js', 'login-fill.js', 'bildzeichen.js', 'bycs-liste.js'];
/** Die Bildzeichen (SVG) und ihr Lizenzhinweis – ebenfalls unverändert aus shared/bildzeichen/. */
const BILDZEICHEN_DATEIEN = readdirSync(path.join(PROJEKT, 'shared', 'bildzeichen'))
  .filter((d) => d.endsWith('.svg') || d === 'LIZENZ.txt')
  .map((d) => `bildzeichen/${d}`)
  .sort();
const NAME = 'ByCS Karten-Login';

/** Alle Quelltext-Dateien des Programms (ohne node_modules). */
function quelltextDateien(ordner = path.join(DESKTOP, 'src'), gefunden = []) {
  for (const eintrag of readdirSync(ordner, { withFileTypes: true })) {
    const pfad = path.join(ordner, eintrag.name);
    if (eintrag.isDirectory()) quelltextDateien(pfad, gefunden);
    else if (!eintrag.name.startsWith('.')) gefunden.push(pfad);
  }
  return gefunden;
}

// ---------- Bau-Einstellungen und Quelltext ----------

test('Bau-Einstellungen: Mac (Apple-Chip und Intel) und Windows, Kamera-Hinweis, kein Prüfbetrieb', () => {
  const yml = lies('electron-builder.yml');
  assert.match(yml, /^productName: ByCS Karten-Login$/m);
  // macOS zeigt diesen Text, wenn das Programm zum ersten Mal die Kamera benutzen will
  const kamera = yml.match(/NSCameraUsageDescription: "(.+)"/);
  assert.ok(kamera, 'Kamera-Hinweis für macOS fehlt');
  assert.match(kamera[1], /Kamera.*QR-Code/);
  // beide Mac-Bauarten und Windows
  const mac = yml.slice(yml.indexOf('\nmac:'), yml.indexOf('\ndmg:'));
  assert.match(mac, /arch: \[arm64, x64\]/);
  assert.match(mac, /^ {2}identity: null$/m, 'Mac: kein Zertifikat, kein Blick in den Schlüsselbund');
  assert.match(yml, /^ {2}resetAdHocDarwinSignature: true$/m, 'Mac: stattdessen lokal ("ad hoc") signiert – sonst startet das Programm auf Apple-Chips nicht');
  assert.ok(!/^\s*minimumSystemVersion:/m.test(yml), 'die älteste unterstützte macOS-Version gibt Electron vor, nicht diese Datei');
  const win = yml.slice(yml.indexOf('\nwin:'), yml.indexOf('\nnsis:'));
  assert.match(win, /target: nsis\s+arch: \[x64\]/);
  // der Prüfbetrieb wird nicht eingepackt
  assert.match(yml, /^ {2}- "!src\/main\/testmodus\.js"$/m);
  // das gemeinsame Kartenformat wird aus dem Projektordner shared/ INS Programm-Archiv mitgenommen
  const dateien = yml.slice(yml.indexOf('\nfiles:'), yml.indexOf('\nmac:'));
  assert.match(dateien, /- from: \.\.\/shared\s+to: shared\s+filter:\s+- bycs-karte\.js\s+- login-fill\.js\s+- bildzeichen\.js\s+- bycs-liste\.js\s+- bildzeichen\/\*\.svg\s+- bildzeichen\/LIZENZ\.txt\s*$/);
  assert.ok(!/^extraResources:|^extraFiles:/m.test(yml), 'nichts liegt ungeschützt neben dem Programm-Archiv');
  // Schutzschalter: kein Node-Modus, kein Node-Debugger, Archiv nur mit passender Prüfsumme
  const schalter = yml.slice(yml.indexOf('\nelectronFuses:'), yml.indexOf('\nfiles:'));
  for (const zeile of ['runAsNode: false', 'enableNodeOptionsEnvironmentVariable: false', 'enableNodeCliInspectArguments: false',
    'enableEmbeddedAsarIntegrityValidation: true', 'onlyLoadAppFromAsar: true', 'grantFileProtocolExtraPrivileges: false']) {
    assert.match(schalter, new RegExp(`^ {2}${zeile}$`, 'm'), zeile);
  }
  assert.ok(!/disableAsarIntegrity/.test(yml));
  assert.ok(!/publish: (?!null)/.test(yml), 'nichts wird irgendwohin hochgeladen');
});

test('Prüfbetrieb und Selbsttest: nur im Entwicklungsstand bzw. ohne Sonderrechte', () => {
  const main = lies('src', 'main', 'main.js');
  assert.match(main, /if \(!app\.isPackaged && process\.env\.BYCS_TESTMODUS === '1'\) \{\s+const \{ richteTestmodusEin \} = await import\('\.\/testmodus\.js'\);/);
  assert.equal(main.split('testmodus.js').length - 1, 2, 'testmodus.js wird nur an dieser einen Stelle geladen (plus Kommentar)');
  // (selbsttest.js prüft nur, dass die Datei im fertigen Programm fehlt)
  for (const datei of quelltextDateien().filter((d) => !/(testmodus|main|selbsttest)\.js$/.test(d))) {
    assert.ok(!readFileSync(datei, 'utf8').includes('testmodus'), `${path.basename(datei)} kennt den Prüfbetrieb nicht`);
  }
});

test('Das echte Internet kann nur das Skript für die eine Probe-Anmeldung von Hand einschalten – kein automatischer Test', () => {
  const kenner = [...quelltextDateien(), ...quelltextDateien(path.join(DESKTOP, 'test'))]
    .filter((datei) => /ECHTES_NETZ|echtesNetz/.test(readFileSync(datei, 'utf8')))
    .map((datei) => path.relative(DESKTOP, datei).split(path.sep).join('/'))
    .sort();
  assert.deepEqual(kenner, ['src/main/testmodus.js', 'test/hilfe.mjs', 'test/live-anmeldung.mjs', 'test/live-bildzeichen.mjs', 'test/paket.test.mjs']);
  // "npm test" erfasst nur Dateien, die auf .test.mjs enden – das Skript für die Probe-Anmeldung gehört nicht dazu
  const paket = JSON.parse(lies('package.json'));
  assert.equal(paket.scripts.test, 'node --test "test/**/*.test.mjs"');
  for (const [name, befehl] of Object.entries(paket.scripts)) assert.ok(!/live/i.test(befehl), `Befehl "${name}" startet keine echte Anmeldung`);
  // ohne ausdrücklichen Zusatz tun die Skripte nichts
  for (const skript of ['live-anmeldung.mjs', 'live-bildzeichen.mjs']) {
    assert.match(lies('test', skript), /if \(ECHT === TROCKEN\) \{[^}]*process\.exit\(2\);/s, skript);
  }
});

test('Kein "remote"-Modul, kein Ausführen von Text als Programm, Skripte in Seiten nur an den bekannten Stellen', () => {
  const paket = JSON.parse(lies('package.json'));
  for (const name of Object.keys({ ...paket.dependencies, ...paket.devDependencies })) assert.ok(!/remote/i.test(name), name);
  assert.ok(!existsSync(path.join(DESKTOP, 'node_modules', '@electron', 'remote')));
  const stellen = [];
  for (const datei of quelltextDateien()) {
    const text = readFileSync(datei, 'utf8');
    const name = path.basename(datei);
    assert.ok(!/enableRemoteModule|@electron\/remote|\.remote\b/.test(text), `${name} benutzt kein "remote"`);
    assert.ok(!/\beval\s*\(|new Function\s*\(|setTimeout\s*\(\s*['"`]/.test(text), `${name} führt keinen Text als Programm aus`);
    for (const [aufruf] of text.matchAll(/\bexecuteJavaScript\w*\(/g)) stellen.push(`${name}: ${aufruf}`);
  }
  // In einer Internetseite läuft nur: das gemeinsame Ausfüll-Skript (einmal pro Karte) und – falls die
  // Anmeldeseite danach erneut erscheint – ein reines Nachlesen der Fehlermeldung in abgeschirmter
  // Umgebung. Der Selbsttest fragt außerdem das EIGENE Startfenster ab (keine Internetseite).
  assert.deepEqual(stellen.sort(), [
    'anmeldung.js: executeJavaScript(',
    'anmeldung.js: executeJavaScriptInIsolatedWorld(',
    'selbsttest.js: executeJavaScript(',
  ]);
});

test('Das gemeinsame Kartenformat wird importiert, nicht nachgebaut', async () => {
  // Nur gemeinsam.js lädt aus shared/ – alle anderen Teile holen sich Kartenformat und Ausfüll-Regeln dort.
  let importe = 0;
  for (const datei of quelltextDateien()) {
    const text = readFileSync(datei, 'utf8');
    const name = path.basename(datei);
    if (name !== 'gemeinsam.js') assert.ok(!/from '[^']*shared\/|import\([^)]*shared/.test(text), `${name} lädt shared/ nicht selbst`);
    for (const _ of text.matchAll(/from '\.\/gemeinsam\.js'/g)) {
      assert.ok(datei.includes(`${path.sep}src${path.sep}main${path.sep}`), 'nur das Hauptprogramm benutzt das Kartenformat');
      importe += 1;
    }
    // keine eigene Verschlüsselung und kein eigenes Ausfüllen im Desktop-Programm
    assert.ok(!/AES-GCM|subtle\.(en|de)crypt|createDecipher/.test(text), `${name} verschlüsselt nicht selbst`);
  }
  assert.ok(importe >= 6);
  assert.deepEqual([...lies('src', 'main', 'gemeinsam.js').matchAll(/await lade\('([^']+)'\)/g)].map((t) => t[1]), GEMEINSAM);
  // Im Projekt lädt gemeinsam.js die Originale selbst – es sind dieselben Module, nicht bloß gleich aussehende.
  const gemeinsam = await import('../src/main/gemeinsam.js');
  const karte = await import('../../shared/bycs-karte.js');
  const ausfuellen = await import('../../shared/login-fill.js');
  assert.equal(gemeinsam.GEMEINSAM_ORDNER, path.join(PROJEKT, 'shared'));
  assert.equal(gemeinsam.IM_PROGRAMM_ARCHIV, false);
  for (const name of ['PREFIX', 'KartenFehler', 'neuerSchluessel', 'istSchluesselGueltig', 'schluesselKennung', 'istKartenText', 'verschluesseln', 'entschluesseln', 'fromBase64Url']) {
    assert.equal(gemeinsam[name], karte[name], name);
  }
  for (const name of ['LOGIN_HOST', 'SELEKTOREN', 'anmeldeSkript']) assert.equal(gemeinsam[name], ausfuellen[name], name);
  // Bildzeichen und PC-Liste: ebenfalls die Originale
  const zeichen = await import('../../shared/bildzeichen.js');
  const liste = await import('../../shared/bycs-liste.js');
  for (const name of ['BILDZEICHEN', 'ANZAHL_BILDZEICHEN', 'bildzeichen']) assert.equal(gemeinsam[name], zeichen[name], name);
  for (const name of ['PREFIX_LISTE', 'ListenFehler', 'oeffneListe', 'fuehreListenZusammen', 'istListenText', 'kennungsform']) assert.equal(gemeinsam[name], liste[name], name);
  assert.equal(gemeinsam.BILDZEICHEN_ORDNER, path.join(PROJEKT, 'shared', 'bildzeichen'));
  // Das Programm erstellt keine PC-Listen (das macht der Kartengenerator) – es liest sie nur.
  assert.equal(gemeinsam.erstelleListe, undefined);
  assert.equal(BILDZEICHEN_DATEIEN.length, zeichen.ANZAHL_BILDZEICHEN + 1);
  assert.ok(BILDZEICHEN_DATEIEN.includes('bildzeichen/LIZENZ.txt'));
  assert.match(lies('src', 'main', 'anmeldung.js'), /executeJavaScript\(anmeldeSkript\(daten\.u, daten\.p\)\)/);
  assert.equal(lies('src', 'main', 'anmeldung.js').split('anmeldeSkript(').length - 1, 1, 'das Ausfüll-Skript wird an genau einer Stelle aufgerufen');
});

test('Nichts wird aus dem Internet nachgeladen: keine fremden Adressen in Oberfläche und Programm', () => {
  for (const datei of quelltextDateien()) {
    const text = readFileSync(datei, 'utf8');
    const adressen = [...text.matchAll(/https?:\/\/[^\s'"`<>)]+/g)].map((m) => m[0]);
    const fremd = adressen.filter((a) => {
      if (a.startsWith('https://${')) return false; // zusammengesetzt aus den festen ByCS-Namen
      if (datei.endsWith('testmodus.js')) return false; // Nachbau-Adressen für die Tests, ohne Netz
      if (datei.endsWith('regeln.js')) return !/^https:\/\/(lernplattform|portal)\.bycs\.de\/$/.test(a);
      return true;
    });
    assert.deepEqual(fremd, [], `${path.basename(datei)} enthält Internetadressen`);
  }
  const paket = JSON.parse(lies('package.json'));
  assert.deepEqual(Object.keys(paket.dependencies), ['jsqr'], 'einzige mitgelieferte Bibliothek: der QR-Leser');
  assert.match(paket.devDependencies.electron, /^45\./);
  assert.ok(existsSync(path.join(DESKTOP, 'node_modules', 'jsqr', 'LICENSE')));
});

test('Quelltext enthält keine unsichtbaren Sonderzeichen', () => {
  const verdaechtig = (c) => c === 0x2028 || c === 0x2029 || c === 0xfeff || (c >= 0x200b && c <= 0x200f) || c === 0xad || (c < 0x20 && c !== 9 && c !== 10 && c !== 13);
  const dateien = [...quelltextDateien(), ...quelltextDateien(path.join(DESKTOP, 'test')), path.join(DESKTOP, 'electron-builder.yml'), path.join(DESKTOP, 'package.json')];
  for (const datei of dateien) {
    const text = readFileSync(datei, 'utf8');
    for (let i = 0; i < text.length; i++) {
      assert.ok(!verdaechtig(text.charCodeAt(i)), `${path.relative(DESKTOP, datei)}: Zeichen U+${text.charCodeAt(i).toString(16)} an Stelle ${i}`);
    }
  }
});

// ---------- fertig gebaute Programme ----------

const BAUTEN = [
  { name: 'Mac (Apple-Chip)', arch: 'arm64', plattform: 'darwin', app: path.join(DESKTOP, 'release', 'mac-arm64', `${NAME}.app`), ressourcen: ['Contents', 'Resources'] },
  { name: 'Mac (Intel)', arch: 'x64', plattform: 'darwin', app: path.join(DESKTOP, 'release', 'mac', `${NAME}.app`), ressourcen: ['Contents', 'Resources'] },
  { name: 'Windows', arch: 'x64', plattform: 'win32', app: path.join(DESKTOP, 'release', 'win-unpacked'), ressourcen: ['resources'] },
].map((b) => ({ ...b, ressourcen: path.join(b.app, ...b.ressourcen) }));

const vorhanden = BAUTEN.filter((b) => existsSync(path.join(b.ressourcen, 'app.asar')));
const HINWEIS = 'Bitte neu bauen (im Ordner desktop: "npm run bauen") oder den Ordner release/ löschen.';

test('Es gibt gebaute Programme zum Prüfen', { skip: vorhanden.length === 0 && 'noch nichts gebaut – "npm run bauen" erzeugt die Programme im Ordner release/' }, () => {
  assert.ok(vorhanden.length > 0);
});

for (const bau of vorhanden) {
  test(`${bau.name}: eingepacktes Kartenformat ist Byte für Byte das Original aus shared/ – im geschützten Programm-Archiv`, () => {
    const archiv = path.join(bau.ressourcen, 'app.asar');
    for (const datei of [...GEMEINSAM, ...BILDZEICHEN_DATEIEN]) {
      const original = readFileSync(path.join(PROJEKT, 'shared', ...datei.split('/')));
      let kopie;
      try {
        kopie = asar.extractFile(archiv, `shared/${datei}`);
      } catch {
        assert.fail(`${datei} fehlt im gebauten Programm. ${HINWEIS}`);
      }
      assert.ok(original.equals(kopie), `${datei} im gebauten Programm weicht vom Original ab. ${HINWEIS}`);
    }
    assert.equal(existsSync(path.join(bau.ressourcen, 'shared')), false, `neben dem Programm-Archiv liegt kein ungeschützter Ordner shared/. ${HINWEIS}`);
  });

  test(`${bau.name}: Schutzschalter gesetzt, Prüfsumme des Programm-Archivs eingetragen`, async () => {
    const { getCurrentFuseWire, FuseV1Options } = require('@electron/fuses');
    const programm = bau.plattform === 'darwin' ? bau.app : path.join(bau.app, `${NAME}.exe`);
    const draht = await getCurrentFuseWire(programm);
    const stand = (schalter) => String.fromCharCode(draht[schalter]);
    assert.equal(stand(FuseV1Options.EnableEmbeddedAsarIntegrityValidation), '1', `Prüfung des Programm-Archivs ist aus. ${HINWEIS}`);
    assert.equal(stand(FuseV1Options.OnlyLoadAppFromAsar), '1');
    assert.equal(stand(FuseV1Options.RunAsNode), '0');
    assert.equal(stand(FuseV1Options.EnableNodeOptionsEnvironmentVariable), '0');
    assert.equal(stand(FuseV1Options.EnableNodeCliInspectArguments), '0');
    assert.equal(stand(FuseV1Options.GrantFileProtocolExtraPrivileges), '0');
    // Die eingetragene Prüfsumme passt zum Inhaltsverzeichnis des Archivs (darin stehen wiederum die
    // Prüfsummen jeder einzelnen Datei).
    const pruefsumme = createHash('sha256').update(asar.getRawHeader(path.join(bau.ressourcen, 'app.asar')).headerString).digest('hex');
    if (bau.plattform === 'darwin') {
      const plist = readFileSync(path.join(bau.app, 'Contents', 'Info.plist'), 'utf8');
      const eintrag = plist.slice(plist.indexOf('<key>ElectronAsarIntegrity</key>'));
      assert.ok(plist.includes('<key>ElectronAsarIntegrity</key>'), 'Prüfsumme fehlt in Info.plist');
      assert.match(eintrag, /^<key>ElectronAsarIntegrity<\/key>\s*<dict>\s*<key>Resources\/app\.asar<\/key>/);
      assert.ok(eintrag.slice(0, 600).includes(`<string>${pruefsumme}</string>`), `die Prüfsumme in Info.plist passt nicht zum Archiv. ${HINWEIS}`);
    } else {
      const exe = readFileSync(programm);
      assert.ok(exe.includes(`"value":"${pruefsumme}"`), 'die Prüfsumme steht in der .exe');
      assert.ok(exe.includes('"file":"resources\\\\app.asar"'));
    }
  });

  test(`${bau.name}: eingepackt ist genau der aktuelle Quelltext – ohne Prüfbetrieb`, () => {
    const archiv = path.join(bau.ressourcen, 'app.asar');
    const inhalt = asar.listPackage(archiv, { isPack: false }).map((p) => p.split(path.sep).join('/').replace(/^\//, ''));
    const dateien = inhalt.filter((p) => /\.[a-z]+$/i.test(p) || p.endsWith('LICENSE'));
    const erwartet = [
      'package.json',
      'node_modules/jsqr/LICENSE',
      'node_modules/jsqr/dist/jsQR.js',
      'node_modules/jsqr/package.json',
      ...GEMEINSAM.map((d) => `shared/${d}`),
      ...BILDZEICHEN_DATEIEN.map((d) => `shared/${d}`),
      ...quelltextDateien().map((d) => path.relative(DESKTOP, d).split(path.sep).join('/')).filter((d) => d !== 'src/main/testmodus.js'),
    ].sort();
    assert.deepEqual(dateien.sort(), erwartet, `Der Inhalt des gebauten Programms passt nicht zum Projekt. ${HINWEIS}`);
    assert.ok(!inhalt.some((p) => /testmodus/i.test(p)), 'der Prüfbetrieb ist nicht eingepackt');
    // (package.json-Dateien schreibt das Bau-Werkzeug beim Einpacken um – sie werden unten eigens geprüft)
    for (const datei of erwartet.filter((d) => !d.endsWith('package.json'))) {
      const original = readFileSync(path.join(datei.startsWith('shared/') ? PROJEKT : DESKTOP, ...datei.split('/')));
      assert.ok(original.equals(asar.extractFile(archiv, datei)), `${datei} im gebauten Programm ist veraltet. ${HINWEIS}`);
    }
    const paket = JSON.parse(asar.extractFile(archiv, 'package.json').toString('utf8'));
    assert.equal(paket.main, 'src/main/main.js');
    assert.equal(paket.type, 'module');
    assert.equal(paket.version, JSON.parse(lies('package.json')).version, `Versionsnummer veraltet. ${HINWEIS}`);
  });
}

for (const bau of vorhanden.filter((b) => b.plattform === 'darwin')) {
  test(`${bau.name}: Kamera-Hinweis steht in der Programm-Beschreibung, Signatur ist in sich stimmig`, { skip: process.platform !== 'darwin' && 'nur auf dem Mac prüfbar' }, async () => {
    const plist = readFileSync(path.join(bau.app, 'Contents', 'Info.plist'), 'utf8');
    assert.match(plist, /<key>NSCameraUsageDescription<\/key>\s*<string>[^<]*Kamera[^<]*QR-Code[^<]*<\/string>/);
    assert.match(plist, /<key>CFBundleIdentifier<\/key>\s*<string>de\.schulprojekt\.bycs-karten-login<\/string>/);
    assert.match(plist, /<key>CFBundleIconFile<\/key>\s*<string>icon\.icns<\/string>/, 'eigenes Programm-Symbol statt des Electron-Symbols');
    // Das Programm verspricht keine ältere macOS-Version, als das eingebaute Electron unterstützt.
    const aeltestes = async (datei) => (await starte('/usr/bin/plutil', ['-extract', 'LSMinimumSystemVersion', 'raw', datei])).stdout.trim();
    const zahlen = (version) => version.split('.').map(Number);
    const [programm, electron] = [
      zahlen(await aeltestes(path.join(bau.app, 'Contents', 'Info.plist'))),
      // Vergleichswert: das unveränderte Electron aus node_modules (gleiche Version wie im gebauten Programm)
      zahlen(await aeltestes(path.join(DESKTOP, 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'Info.plist'))),
    ];
    assert.ok(programm.every(Number.isFinite) && electron.every(Number.isFinite) && programm.length > 0 && electron.length > 0);
    const vergleich = programm.map((teil, i) => teil - (electron[i] ?? 0)).find((unterschied) => unterschied !== 0) ?? 0;
    assert.ok(vergleich >= 0, `Programm verspricht macOS ${programm.join('.')}, Electron braucht ${electron.join('.')}`);
    // lokal ("ad hoc") signiert und unversehrt – sonst meldet macOS das Programm als "beschädigt"
    await starte('/usr/bin/codesign', ['--verify', '--deep', '--strict', bau.app]);
    const { stderr } = await starte('/usr/bin/codesign', ['-dv', bau.app]);
    assert.match(stderr, /Signature=adhoc/);
  });
}

// ---------- Selbsttest: startet das Programm wirklich – unsichtbar, ohne Internet, ohne Schlüsselbund ----------

/** Ruft ein Programm mit "--selbsttest" auf und liefert seine Ausgabe. Alles Vorübergehende landet in einem eigenen Ordner. */
async function selbsttest(programm, argumente = []) {
  const ordner = await mkdtemp(path.join(tmpdir(), 'bycs-desktop-paket-'));
  try {
    const env = { ...process.env, TMPDIR: ordner, TEMP: ordner, TMP: ordner };
    for (const name of ['ELECTRON_RUN_AS_NODE', 'NODE_OPTIONS', 'NODE_TEST_CONTEXT', 'BYCS_TESTMODUS']) delete env[name];
    const { stdout } = await starte(programm, [...argumente, '--selbsttest'], { env, timeout: 60_000 });
    return stdout;
  } finally {
    await rm(ordner, { recursive: true, force: true, maxRetries: 3 });
  }
}

const STARTFENSTER_PRUEFUNGEN = [
  'Startfenster: Oberfläche ist geladen und gestartet',
  'Startfenster: Verbindung zum Hauptprogramm',
  'Startfenster: QR-Leser ist geladen',
  'Startfenster: abgeschottet (kein Zugriff auf Node)',
  'Startfenster: bleibt beim Selbsttest unsichtbar',
];

test('Selbsttest im Entwicklungsstand: Das Startfenster lädt wirklich (unsichtbar, ohne Internet)', async () => {
  const stdout = await selbsttest(ELECTRON, [DESKTOP]);
  assert.match(stdout, /SELBSTTEST BESTANDEN \(Version [\d.]+, Entwicklungsstand, /);
  assert.ok(!stdout.includes('FEHLT'), stdout);
  for (const name of STARTFENSTER_PRUEFUNGEN) assert.ok(stdout.includes(`in Ordnung  ${name}`), name);
  assert.ok(!stdout.includes('[ByCS Karten-Login]'), 'der Selbsttest gibt nur sein eigenes Ergebnis aus');
});

const lauffaehig = vorhanden.find((b) => b.plattform === process.platform && b.arch === process.arch && b.plattform === 'darwin');
const OHNE_MAC_PROGRAMM = !lauffaehig && 'für diesen Computer ist kein gebautes Mac-Programm vorhanden';
const programmDatei = (app) => path.join(app, 'Contents', 'MacOS', NAME);

test('Das fertig gebaute Programm besteht seinen Selbsttest: alle Teile da, das Startfenster lädt (unsichtbar, ohne Internet)', { skip: OHNE_MAC_PROGRAMM }, async () => {
  const stdout = await selbsttest(programmDatei(lauffaehig.app));
  assert.match(stdout, /SELBSTTEST BESTANDEN \(Version [\d.]+, fertig gebautes Programm, darwin\//);
  assert.ok(!stdout.includes('FEHLT'), stdout);
  assert.match(stdout, /in Ordnung\s+Prüfbetrieb ist im fertigen Programm nicht enthalten/);
  assert.match(stdout, /in Ordnung\s+Kartenformat \(verschlüsseln und entschlüsseln\)/);
  assert.match(stdout, /in Ordnung\s+Kartenformat und Ausfüll-Regeln stammen aus dem geschützten Programm-Archiv/);
  for (const name of STARTFENSTER_PRUEFUNGEN) assert.ok(stdout.includes(`in Ordnung  ${name}`), name);
});

/** Startet ein Programm mit "--selbsttest" und liefert Ausgang und Ausgaben – auch wenn es sich weigert. */
async function selbsttestRoh(programm, argumente = [], zusatzUmgebung = {}) {
  const ordner = await mkdtemp(path.join(tmpdir(), 'bycs-desktop-paket-'));
  try {
    const env = { ...process.env, TMPDIR: ordner, TEMP: ordner, TMP: ordner, ...zusatzUmgebung };
    for (const name of ['ELECTRON_RUN_AS_NODE', 'NODE_OPTIONS', 'NODE_TEST_CONTEXT', 'BYCS_TESTMODUS', 'ELECTRON_ENABLE_LOGGING', 'SSLKEYLOGFILE']) {
      if (!Object.hasOwn(zusatzUmgebung, name)) delete env[name];
    }
    const kind = spawn(programm, [...argumente, '--selbsttest'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    kind.stdout.on('data', (s) => { stdout += s; });
    kind.stderr.on('data', (s) => { stderr += s; });
    const zeit = setTimeout(() => kind.kill('SIGKILL'), 60_000);
    const code = await new Promise((fertig) => { kind.on('close', (c) => fertig(c)); });
    clearTimeout(zeit);
    return { code, stdout, stderr };
  } finally {
    await rm(ordner, { recursive: true, force: true, maxRetries: 3 });
  }
}

test('Das fertige Programm startet nicht mit Schaltern, die ein Mitlesen oder Umleiten erlauben würden', { skip: OHNE_MAC_PROGRAMM }, async () => {
  const programm = programmDatei(lauffaehig.app);
  for (const [argumente, umgebung, name] of [
    [['--remote-debugging-port=0'], {}, 'remote-debugging-port'],
    [['--remote-debugging-pipe'], {}, 'remote-debugging-pipe'],
    [['--proxy-server=http://127.0.0.1:9'], {}, 'proxy-server'],
    [['--host-resolver-rules=MAP * 127.0.0.1'], {}, 'host-resolver-rules'],
    [['--ignore-certificate-errors'], {}, 'ignore-certificate-errors'],
    [[], { SSLKEYLOGFILE: path.join(tmpdir(), 'nie-geschrieben.log') }, 'SSLKEYLOGFILE'],
  ]) {
    const { code, stdout, stderr } = await selbsttestRoh(programm, argumente, umgebung);
    assert.equal(code, 78, `${name}: ${stderr}`);
    assert.ok(stderr.includes(`unzulässigen Zusatz-Einstellungen gestartet (${name})`), stderr);
    assert.ok(!/SELBSTTEST/.test(stdout), 'es läuft nicht einmal der Selbsttest');
    assert.ok(!/DevTools listening/.test(stderr), 'kein Debugger-Anschluss geöffnet');
  }
});

test('Ein verändertes Programm-Archiv startet nicht; Dateien neben dem Archiv werden nie geladen', { skip: OHNE_MAC_PROGRAMM }, async () => {
  const ordner = await mkdtemp(path.join(tmpdir(), 'bycs-desktop-manipulation-'));
  try {
    const kopie = path.join(ordner, `${NAME}.app`);
    await starte('/usr/bin/ditto', [lauffaehig.app, kopie]);
    const ressourcen = path.join(kopie, 'Contents', 'Resources');

    // 1. Eine "eigene" login-fill.js neben das Archiv legen (dort lagen die gemeinsamen Dateien früher)
    mkdirSync(path.join(ressourcen, 'shared'), { recursive: true });
    writeFileSync(path.join(ressourcen, 'shared', 'login-fill.js'), "console.log('MANIPULIERT'); export const LOGIN_HOST = 'example.org';\n");
    writeFileSync(path.join(ressourcen, 'shared', 'package.json'), '{"type":"module"}');
    const daneben = await selbsttestRoh(programmDatei(kopie));
    assert.equal(daneben.code, 0, daneben.stderr);
    assert.match(daneben.stdout, /SELBSTTEST BESTANDEN/);
    assert.ok(!`${daneben.stdout}${daneben.stderr}`.includes('MANIPULIERT'), 'die danebengelegte Datei wurde nicht geladen');

    // 2. Ein einziges Byte in login-fill.js IM Archiv ändern
    const archiv = path.join(ressourcen, 'app.asar');
    const { header, headerSize } = asar.getRawHeader(archiv);
    const stelle = 8 + headerSize + Number(header.files.shared.files['login-fill.js'].offset) + 10;
    const fd = openSync(archiv, 'r+');
    try {
      const byte = Buffer.alloc(1);
      readSync(fd, byte, 0, 1, stelle);
      byte[0] = byte[0] === 0x41 ? 0x42 : 0x41;
      writeSync(fd, byte, 0, 1, stelle);
    } finally {
      closeSync(fd);
    }
    const veraendert = await selbsttestRoh(programmDatei(kopie));
    assert.notEqual(veraendert.code, 0);
    assert.ok(!/SELBSTTEST BESTANDEN/.test(veraendert.stdout), 'das veränderte Programm läuft nicht');
    assert.match(veraendert.stderr, /ASAR Integrity Violation/);
  } finally {
    await rm(ordner, { recursive: true, force: true, maxRetries: 3 });
  }
});

// ---------- Die DMG: Programm, Ordner "Programme" und der Hinweis zur Warnung beim ersten Start ----------

const DMG_HINWEIS = path.join(DESKTOP, 'build', 'dmg', 'Bitte zuerst lesen.txt');

test('Hinweis für die DMG: erklärt die Warnung beim ersten Start und ist in den Bau-Einstellungen eingetragen', () => {
  const text = readFileSync(DMG_HINWEIS, 'utf8');
  assert.ok(text.startsWith('\uFEFF'), 'mit Kennzeichen für UTF-8, damit TextEdit die Umlaute richtig zeigt');
  for (const muss of [/in den Ordner|auf den Ordner „Programme“/, /nicht mit einem gekauften Hersteller-Zertifikat/, /Datenschutz & Sicherheit/,
    /„Dennoch öffnen“/, /NICHT auf „In den Papierkorb legen“/, /macOS 13.*14/, /Rechtsklick.*„Öffnen“/, /„beschädigt“/, /xattr -dr com\.apple\.quarantine/]) {
    assert.match(text, muss);
  }
  const dmg = lies('electron-builder.yml').split('\ndmg:')[1].split('\nwin:')[0];
  assert.match(dmg, /type: link\s+path: \/Applications/);
  assert.match(dmg, /type: file\s+path: "build\/dmg\/Bitte zuerst lesen\.txt"/);
});

/**
 * Liest aus der .DS_Store-Datei der DMG, wo der Finder die Symbole zeigt ("Iloc"-Einträge) und wie groß das Fenster
 * ist ("bwsp": WindowBounds). Reicht für die Prüfung des Layouts; kein vollständiger Leser des Formats.
 */
function dmgLayout(dsStore) {
  const symbole = {};
  for (let i = 8; i < dsStore.length - 20; i++) {
    if (dsStore.toString('latin1', i, i + 8) !== 'Ilocblob') continue;
    for (let n = 1; n <= 255; n++) {
      const start = i - 2 * n - 4;
      if (start < 0) break;
      if (dsStore.readUInt32BE(start) !== n) continue;
      const name = Buffer.from(dsStore.subarray(start + 4, i)).swap16().toString('utf16le');
      symbole[name] = { x: dsStore.readUInt32BE(i + 12), y: dsStore.readUInt32BE(i + 16) };
      break;
    }
  }
  const fenster = dsStore.toString('latin1').match(/\{\{-?\d+, -?\d+\}, \{(\d+), (\d+)\}\}/);
  return { symbole, fenster: fenster ? { breite: Number(fenster[1]), hoehe: Number(fenster[2]) } : null };
}

const DMGS = ['arm64', 'x64'].map((arch) => path.join(DESKTOP, 'release', `ByCS-Karten-Login-${JSON.parse(lies('package.json')).version}-Mac-${arch}.dmg`))
  .filter((datei) => existsSync(datei));

for (const dmg of DMGS) {
  test(`${path.basename(dmg)}: enthält Programm, Verweis auf „Programme“ und den Hinweis „Bitte zuerst lesen“`, { skip: process.platform !== 'darwin' && 'DMG-Dateien lassen sich nur auf dem Mac öffnen' }, async () => {
    const ordner = await mkdtemp(path.join(tmpdir(), 'bycs-dmg-'));
    const einhaengen = path.join(ordner, 'dmg');
    await starte('/usr/bin/hdiutil', ['attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', einhaengen, dmg]);
    try {
      const inhalt = readdirSync(einhaengen).filter((n) => !n.startsWith('.')).sort();
      assert.deepEqual(inhalt, ['Applications', 'Bitte zuerst lesen.txt', `${NAME}.app`]);
      assert.deepEqual(readFileSync(path.join(einhaengen, 'Bitte zuerst lesen.txt')), readFileSync(DMG_HINWEIS), 'Byte für Byte der Hinweis aus build/dmg');
      assert.ok(existsSync(path.join(einhaengen, `${NAME}.app`, 'Contents', 'Resources', 'app.asar')));

      // Anordnung im Fenster: Der Hinweis steht ganz oben (als Erstes zu sehen), Programm und "Programme" darunter
      // nebeneinander. Alles muss sichtbar sein: Vom Fenster gehen Titel- und Statusleiste ab (zusammen rund 60
      // Punkte), ein Symbol braucht mit Beschriftung etwa 40 Punkte über und 60 Punkte unter seiner Mitte.
      const { symbole, fenster } = dmgLayout(readFileSync(path.join(einhaengen, '.DS_Store')));
      assert.deepEqual(Object.keys(symbole).sort(), ['Applications', 'Bitte zuerst lesen.txt', `${NAME}.app`]);
      assert.ok(fenster, 'Fenstergröße steht in der DMG');
      const hinweis = symbole['Bitte zuerst lesen.txt'];
      const app = symbole[`${NAME}.app`];
      const programme = symbole.Applications;
      assert.ok(hinweis.y < app.y && hinweis.y < programme.y, 'der Hinweis steht über Programm und Ordner');
      assert.ok(Math.abs(hinweis.x - fenster.breite / 2) <= 20, 'der Hinweis steht in der Mitte');
      assert.equal(app.y, programme.y, 'Programm und Ordner auf einer Höhe (am Pfeil)');
      assert.ok(app.x < programme.x, 'Programm links, Ordner rechts');
      for (const [name, p] of Object.entries(symbole)) {
        assert.ok(p.y - 40 >= 0 && p.y + 60 <= fenster.hoehe - 60, `${name} liegt im sichtbaren Bereich (y=${p.y}, Fensterhöhe ${fenster.hoehe})`);
        assert.ok(p.x - 50 >= 0 && p.x + 50 <= fenster.breite, `${name} liegt im sichtbaren Bereich (x=${p.x})`);
      }
    } finally {
      await starte('/usr/bin/hdiutil', ['detach', einhaengen, '-force']).catch(() => {});
      await rm(ordner, { recursive: true, force: true, maxRetries: 3 });
    }
  });
}
