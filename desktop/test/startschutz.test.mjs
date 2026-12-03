// Startschutz des fertigen Programms (src/main/startschutz.js) – ohne Electron geprüft.
// Dass das fertig gebaute Programm sich damit wirklich weigert, prüft paket.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { istVerbotenerSchalter, startschutzText, unzulaessigeStartoptionen } from '../src/main/startschutz.js';
import { DESKTOP } from './hilfe.mjs';

const pruefe = (argumente, weiteres = {}) => unzulaessigeStartoptionen({ argumente, ...weiteres });

test('Schalter, mit denen sich das Programm beobachten oder umleiten ließe, werden erkannt – in jeder Schreibweise', () => {
  const faelle = [
    [['--remote-debugging-port=0'], 'remote-debugging-port'],
    [['--remote-debugging-port', '9222'], 'remote-debugging-port'],
    [['--REMOTE-DEBUGGING-PORT=9222'], 'remote-debugging-port'],
    [['-remote-debugging-pipe'], 'remote-debugging-pipe'],
    [['--remote-allow-origins=*'], 'remote-allow-origins'],
    [['--inspect=0'], 'inspect'],
    [['--inspect-brk'], 'inspect-brk'],
    [['--host-resolver-rules=MAP auth.bycs.de 10.0.0.1'], 'host-resolver-rules'],
    [['--host-rules=MAP * 10.0.0.1'], 'host-rules'],
    [['--proxy-server=http://10.0.0.1:8080'], 'proxy-server'],
    [['--proxy-pac-url=http://x/p.pac'], 'proxy-pac-url'],
    [['--ignore-certificate-errors'], 'ignore-certificate-errors'],
    [['--ignore-certificate-errors-spki-list=abc'], 'ignore-certificate-errors-spki-list'],
    [['--ssl-key-log-file=/tmp/k'], 'ssl-key-log-file'],
    [['--log-net-log=/tmp/n.json'], 'log-net-log'],
    [['--net-log-capture-mode=Everything'], 'net-log-capture-mode'],
    [['--js-flags=--allow-natives-syntax'], 'js-flags'],
    [['--load-extension=/tmp/e'], 'load-extension'],
    [['--no-sandbox'], 'no-sandbox'],
    [['--disable-web-security'], 'disable-web-security'],
    [['--renderer-cmd-prefix=lldb --'], 'renderer-cmd-prefix'],
    [['--browser-subprocess-path=/tmp/x'], 'browser-subprocess-path'],
    [['--use-fake-device-for-media-stream'], 'use-fake-device-for-media-stream'],
    [['--use-file-for-fake-video-capture=/tmp/karte.y4m'], 'use-file-for-fake-video-capture'],
    [['--enable-logging'], 'enable-logging'],
    [['--v=3'], 'v'],
    [['--auto-open-devtools-for-tabs'], 'auto-open-devtools-for-tabs'],
  ];
  for (const [argumente, name] of faelle) assert.deepEqual(pruefe(argumente), [name], argumente.join(' '));
  // unter Windows versteht Chromium auch "/schalter"
  assert.deepEqual(pruefe(['/remote-debugging-port=0'], { windows: true }), ['remote-debugging-port']);
  // mehrere auf einmal
  assert.deepEqual(pruefe(['--selbsttest', '--proxy-server=x', '--remote-debugging-port=1']), ['proxy-server', 'remote-debugging-port']);
});

test('Ein normaler Start wird nicht behindert', () => {
  for (const argumente of [
    [],
    ['--selbsttest'],
    ['-psn_0_123456'], // so startete der Finder früher Programme
    ['-NSDocumentRevisionsDebugMode', 'YES'],
    ['-AppleLanguages', '(de)'],
    ['C:\\Benutzer\\Klasse\\Desktop'],
    ['--', '--remote-debugging-port=0'], // nach "--" folgen keine Schalter mehr
  ]) {
    assert.deepEqual(pruefe(argumente), [], argumente.join(' '));
  }
  // "/…" ist nur unter Windows ein Schalter (am Mac ist das ein Ordner)
  assert.deepEqual(pruefe(['/remote-debugging-port=0'], { windows: false }), []);
  assert.equal(istVerbotenerSchalter(''), false);
  assert.equal(istVerbotenerSchalter('selbsttest'), false);
});

test('Auch was Electron selbst als Schalter kennt und Umgebungsvariablen für Mitschnitte zählen', () => {
  const gesetzt = new Set(['remote-debugging-port']);
  assert.deepEqual(pruefe([], { hatSchalter: (name) => gesetzt.has(name) }), ['remote-debugging-port']);
  assert.deepEqual(pruefe([], { hatSchalter: () => { throw new Error('kaputt'); } }), []);
  assert.deepEqual(pruefe([], { umgebung: { SSLKEYLOGFILE: '/tmp/schluessel.log' } }), ['SSLKEYLOGFILE']);
  assert.deepEqual(pruefe([], { umgebung: { ELECTRON_ENABLE_LOGGING: '1', HOME: '/Users/x' } }), ['ELECTRON_ENABLE_LOGGING']);
  assert.deepEqual(pruefe([], { umgebung: { SSLKEYLOGFILE: '' } }), []);
});

test('Die Meldung ist deutsch und nennt nur Namen, nie Werte', () => {
  const namen = pruefe(['--proxy-server=http://geheim.example:1', '--remote-debugging-port=4711']);
  const text = startschutzText(namen);
  assert.match(text, /^ByCS Karten-Login wurde mit unzulässigen Zusatz-Einstellungen gestartet \(proxy-server, remote-debugging-port\)\./);
  assert.match(text, /startet das Programm so nicht/);
  assert.ok(!text.includes('geheim.example') && !text.includes('4711'));
});

test('Im Hauptprogramm ist der Startschutz der allererste Schritt – nur im fertigen Programm', () => {
  const main = readFileSync(path.join(DESKTOP, 'src', 'main', 'main.js'), 'utf8');
  const schutz = main.indexOf('if (app.isPackaged) {\n  const verboten = unzulaessigeStartoptionen({');
  assert.ok(schutz > 0, 'Startschutz fehlt in main.js');
  assert.match(main.slice(schutz, schutz + 600), /argumente: process\.argv\.slice\(1\)[\s\S]*process\.exit\(78\);/);
  // nichts davor außer Importen und festen Werten
  const davor = main.slice(0, schutz).split('\n').filter((z) => z.trim() && !/^\s*(\/\/|\*|\/\*\*)/.test(z));
  for (const zeile of davor) assert.match(zeile, /^(import |const [A-Z_]+ = [^(]*;$)/, zeile);
  for (const spaeter of ['meldeStartSchemaAn(protocol)', 'app.enableSandbox()', "process.argv.includes('--selbsttest')", 'starteProgramm()']) {
    assert.ok(main.indexOf(spaeter) > schutz, `${spaeter} kommt erst nach dem Startschutz`);
  }
});
