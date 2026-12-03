// Tests für den kleinen lokalen Webserver (server.mjs) und die Startskripte.
// Alle Verbindungen gehen an diesen Computer selbst.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request, createServer } from 'node:http';
import { connect } from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import { readFileSync, statSync, mkdtempSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { starteServer, dateiPfad, HOST, STANDARD_PORT, WEBAPP_ORDNER, INHALTSREGELN } from '../server.mjs';

const ORDNER = fileURLToPath(new URL('../', import.meta.url));
let server;

before(async () => { server = await starteServer({ port: 0 }); });
after(async () => { await server?.schliessen(); });

/** Anfrage genau so senden, wie angegeben (der Pfad wird nicht "aufgeräumt"). */
function hole(pfad, { methode = 'GET', host = undefined, zielHost = HOST, port = server.port } = {}) {
  return new Promise((fertig, gescheitert) => {
    const anfrage = request({ host: zielHost, port, path: pfad, method: methode, headers: host === undefined ? {} : { Host: host }, timeout: 3000 }, (res) => {
      const teile = [];
      res.on('data', (t) => teile.push(t));
      res.on('end', () => fertig({ status: res.statusCode, kopf: res.headers, inhalt: Buffer.concat(teile) }));
    });
    anfrage.on('timeout', () => anfrage.destroy(new Error('Zeitüberschreitung')));
    anfrage.on('error', gescheitert);
    anfrage.end();
  });
}

/** Anfrage Zeichen für Zeichen von Hand senden; liefert den Anfang der Antwort. */
function roh(text) {
  return new Promise((fertig, gescheitert) => {
    let antwort = '';
    const leitung = connect({ host: HOST, port: server.port }, () => leitung.write(text));
    leitung.setTimeout(3000, () => leitung.destroy(new Error('Zeitüberschreitung')));
    leitung.on('data', (t) => { antwort += t.toString('latin1'); });
    leitung.on('close', () => fertig(antwort));
    leitung.on('error', gescheitert);
  });
}

test('Server ist nur unter 127.0.0.1 erreichbar – nicht über die Netzwerk-Adresse des Computers', async () => {
  assert.equal(HOST, '127.0.0.1');
  assert.equal(server.adresse, '127.0.0.1');
  assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  assert.equal((await hole('/')).status, 200);

  // IPv6-Schleife und alle anderen eigenen Adressen: dort lauscht nichts
  const andere = ['::1', ...Object.values(networkInterfaces()).flat().filter((n) => n && !n.internal && n.family === 'IPv4').map((n) => n.address)];
  for (const adresse of andere) {
    const ausgang = await hole('/', { zielHost: adresse, host: `127.0.0.1:${server.port}` }).then((a) => `Antwort ${a.status}`, (e) => e.code ?? e.message);
    assert.match(ausgang, /ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|EADDRNOTAVAIL|Zeitüberschreitung/, `unter ${adresse} darf der Server nicht antworten`);
  }
});

test('Server liefert die Dateien der Web-App mit dem richtigen Typ und mit Schutz-Kopfzeilen', async () => {
  for (const [pfad, typ] of [
    ['/', 'text/html; charset=utf-8'],
    ['/index.html', 'text/html; charset=utf-8'],
    ['/js/main.js', 'text/javascript; charset=utf-8'],
    ['/js/bycs-karte.js', 'text/javascript; charset=utf-8'],
    ['/vendor/jsQR.js', 'text/javascript; charset=utf-8'],
    ['/css/karte.css', 'text/css; charset=utf-8'],
    ['/manifest.json', 'application/json; charset=utf-8'],
    ['/icons/icon.svg', 'image/svg+xml; charset=utf-8'],
    ['/icons/icon-192.png', 'image/png'],
    ['/vendor/jsQR-LIZENZ.txt', 'text/plain; charset=utf-8'],
  ]) {
    const a = await hole(pfad);
    assert.equal(a.status, 200, pfad);
    assert.equal(a.kopf['content-type'], typ, pfad);
    assert.equal(Number(a.kopf['content-length']), a.inhalt.length, pfad);
    assert.equal(a.kopf['cache-control'], 'no-store', 'nichts bleibt im Zwischenspeicher – Änderungen wirken sofort');
    assert.equal(a.kopf['x-content-type-options'], 'nosniff');
    assert.equal(a.kopf['referrer-policy'], 'no-referrer');
    assert.equal(a.kopf['x-frame-options'], 'DENY');
    assert.equal(a.kopf['content-security-policy'], INHALTSREGELN);
    assert.match(a.kopf['permissions-policy'], /camera=\(self\)/);
    assert.match(a.kopf['permissions-policy'], /microphone=\(\)/);
  }
  const index = await hole('/');
  assert.deepEqual(index.inhalt, readFileSync(WEBAPP_ORDNER + 'index.html'), 'ausgeliefert wird die Datei unverändert');

  const nurKopf = await hole('/js/main.js', { methode: 'HEAD' });
  assert.equal(nurKopf.status, 200);
  assert.equal(nurKopf.inhalt.length, 0);
});

test('Server gibt nichts außerhalb des Ordners "webapp" heraus', async () => {
  const geheimnis = /"name": "bycs-karten"|createServer|Kartengenerator starten/; // Inhalte von package.json, server.mjs, README.md
  for (const pfad of [
    '/../package.json', '/../server.mjs', '/..%2fpackage.json', '/%2e%2e/package.json', '/%2e%2e%2fpackage.json', '/js/../../package.json',
    '/js/..%2f..%2fpackage.json', '/..\\package.json', '/%5c..%5cpackage.json', '/....//package.json', '//../package.json', '/%00/../package.json',
    '/js/%2e%2e/%2e%2e/README.md', '/../README.md', '/../test/hilfe.mjs', '/%c0%ae%c0%ae/package.json', '/..;/package.json',
  ]) {
    const a = await hole(pfad);
    assert.notEqual(a.status, 200, pfad);
    assert.ok(!geheimnis.test(a.inhalt.toString('utf8')), pfad);
  }
  for (const pfad of ['/gibtsnicht.html', '/js', '/js/', '/.DS_Store', '/.versteckt.txt', '/js/.geheim.js', '/index.html.bak', '/index.php', '/%', '/%zz']) {
    assert.equal((await hole(pfad)).status, 404, pfad);
  }
  // der Pfad wird streng geprüft, bevor überhaupt eine Datei angefasst wird
  assert.equal(dateiPfad('/tmp/wurzel/', '/'), '/tmp/wurzel/index.html');
  assert.equal(dateiPfad('/tmp/wurzel', '/js/main.js?x=1#y'), '/tmp/wurzel/js/main.js');
  assert.equal(dateiPfad('/tmp/wurzel/', '/unterordner/'), '/tmp/wurzel/unterordner/index.html');
  for (const boese of ['/..%2fx.js', '/a/..%2f..%2fx.js', '/%2e%2e%2fx.js', '/.git/config.txt', '/a%5c..%5cx.js', '/x.exe', '/x', '/%00.js', '/%', '/.x.js']) {
    assert.equal(dateiPfad('/tmp/wurzel/', boese), null, boese);
  }
  // "/../" löst schon die Adress-Verarbeitung auf – das Ergebnis bleibt in jedem Fall im Ordner
  for (const [anfrage, ziel] of [['/../x.js', '/tmp/wurzel/x.js'], ['/a/../../x.js', '/tmp/wurzel/x.js'], ['/%2e%2e/x.js', '/tmp/wurzel/x.js'], ['/a/./b/../c.js', '/tmp/wurzel/a/c.js'], ['/a\\..\\x.js', '/tmp/wurzel/x.js']]) {
    assert.equal(dateiPfad('/tmp/wurzel/', anfrage), ziel, anfrage);
  }
});

test('Server nimmt nur Lese-Anfragen an, die an diesen Computer gerichtet sind', async () => {
  for (const methode of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
    assert.equal((await hole('/', { methode })).status, 405, methode);
  }
  assert.equal((await hole('/', { host: `localhost:${server.port}` })).status, 200, 'localhost ist dieselbe Adresse');
  for (const host of ['boese.example', `boese.example:${server.port}`, `127.0.0.1:${server.port + 1}`, '127.0.0.1', `127.0.0.1.boese.example:${server.port}`]) {
    assert.equal((await hole('/', { host })).status, 403, `Host „${host}“`);
  }
  // ganz ohne oder mit leerer Host-Angabe (von Hand gesendet, weil normale Programme sie immer mitschicken)
  assert.match(await roh('GET / HTTP/1.0\r\n\r\n'), /^HTTP\/1\.[01] 40[03] /);
  assert.match(await roh('GET / HTTP/1.1\r\nHost:\r\nConnection: close\r\n\r\n'), /^HTTP\/1\.[01] 40[03] /);
  assert.match(await roh(`GET / HTTP/1.1\r\nHost: 127.0.0.1:${server.port}\r\nConnection: close\r\n\r\n`), /^HTTP\/1\.1 200 /, 'Gegenprobe');
});

test('Server: Ein belegter Anschluss wird nicht stillschweigend geteilt', async () => {
  await assert.rejects(() => starteServer({ port: server.port }), (e) => e.code === 'EADDRINUSE');
  assert.equal(STANDARD_PORT, 8642);
});

test('Start wie per Doppelklick (node server.mjs): läuft, meldet die Adresse, zweiter Start erkennt den ersten, Beenden räumt auf', async () => {
  // freien Anschluss finden
  const probe = await starteServer({ port: 0 });
  const port = probe.port;
  await probe.schliessen();

  const starte = () => {
    const kind = spawn(process.execPath, ['server.mjs', '--port', String(port)], { cwd: ORDNER, stdio: ['ignore', 'pipe', 'pipe'] });
    let ausgabe = '';
    kind.stdout.on('data', (t) => { ausgabe += t; });
    kind.stderr.on('data', (t) => { ausgabe += t; });
    const ende = new Promise((r) => kind.on('exit', (code, signal) => r({ code, signal })));
    const bis = (muster) => new Promise((ok, nein) => {
      const frist = setTimeout(() => nein(new Error(`keine Ausgabe „${muster}“ – bisher: ${ausgabe}`)), 10000);
      const pruefe = () => { if (muster.test(ausgabe)) { clearTimeout(frist); ok(); } else if (kind.exitCode === null) setTimeout(pruefe, 30); else { clearTimeout(frist); nein(new Error(`beendet: ${ausgabe}`)); } };
      pruefe();
    });
    return { kind, ende, bis, ausgabe: () => ausgabe };
  };

  const erster = starte();
  try {
    await erster.bis(/Der Kartengenerator läuft\./);
    assert.match(erster.ausgabe(), new RegExp(`Adresse:\\s+http://127\\.0\\.0\\.1:${port}/`));
    assert.match(erster.ausgabe(), /nur auf diesem Computer erreichbar/);
    const a = await hole('/', { port });
    assert.equal(a.status, 200);
    assert.match(a.inhalt.toString('utf8'), /<title>Anmeldekarten für ByCS<\/title>/);

    // zweiter Start auf demselben Anschluss: erkennt den laufenden Kartengenerator und beendet sich sauber
    const zweiter = starte();
    const { code } = await zweiter.ende;
    assert.equal(code, 0);
    assert.match(zweiter.ausgabe(), new RegExp(`läuft bereits: http://127\\.0\\.0\\.1:${port}/`));
    assert.equal((await hole('/', { port })).status, 200, 'der erste läuft weiter');
  } finally {
    erster.kind.kill('SIGTERM');
  }
  const { code, signal } = await erster.ende;
  assert.ok(code === 0 || signal === 'SIGTERM', `beendet (code ${code}, signal ${signal})`);
  await assert.rejects(() => hole('/', { port }), /ECONNREFUSED/, 'nach dem Beenden lauscht nichts mehr');
});

test('Start: Belegt ein anderes Programm den üblichen Anschluss, nimmt der Server den nächsten freien und sagt das dazu', async () => {
  // Das "andere Programm": irgendein kleiner Webserver auf diesem Computer, der kein Kartengenerator ist.
  let fremd;
  let belegt;
  do {
    if (fremd) await new Promise((zu) => fremd.close(() => zu()));
    fremd = createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('anderes Programm'); });
    await new Promise((fertig) => fremd.listen({ port: 0, host: HOST }, fertig));
    belegt = fremd.address().port;
  } while (belegt > 65500); // darüber gäbe es keine zehn Anschlüsse mehr zum Ausweichen

  const kind = spawn(process.execPath, ['server.mjs', '--port', String(belegt)], { cwd: ORDNER, stdio: ['ignore', 'pipe', 'pipe'] });
  let ausgabe = '';
  kind.stdout.on('data', (t) => { ausgabe += t; });
  kind.stderr.on('data', (t) => { ausgabe += t; });
  const ende = new Promise((r) => kind.on('exit', r));
  try {
    for (let i = 0; i < 400 && !/Zum Beenden/.test(ausgabe) && kind.exitCode === null; i++) await new Promise((r) => setTimeout(r, 25));
    assert.match(ausgabe, /Der Kartengenerator läuft\./, ausgabe);
    const port = Number(ausgabe.match(/Adresse:\s+http:\/\/127\.0\.0\.1:(\d+)\//)?.[1]);
    assert.ok(port > belegt && port <= belegt + 9, `ausgewichen auf ${port} (belegt war ${belegt})`);
    assert.match(ausgabe, new RegExp(`Der übliche Anschluss ${belegt} war belegt`));
    assert.match(ausgabe, /gespeicherter Schul-Schlüssel[\s\S]*neu geladen werden/, 'Hinweis: Ein im Browser gespeicherter Schlüssel gehört zur üblichen Adresse');
    const eigene = await hole('/', { port });
    assert.equal(eigene.status, 200);
    assert.match(eigene.inhalt.toString('utf8'), /<title>Anmeldekarten für ByCS<\/title>/);
    assert.equal((await hole('/', { port: belegt })).inhalt.toString('utf8'), 'anderes Programm', 'das andere Programm bleibt ungestört');
  } finally {
    kind.kill('SIGTERM');
    await ende;
    await new Promise((zu) => { fremd.close(() => zu()); fremd.closeAllConnections?.(); });
  }
});

test('Start: unbrauchbare Angaben werden mit verständlicher Meldung abgelehnt', async () => {
  for (const angabe of ['abc', '80', '70000']) {
    const kind = spawn(process.execPath, ['server.mjs', '--port', angabe], { cwd: ORDNER, stdio: ['ignore', 'pipe', 'pipe'] });
    let ausgabe = '';
    kind.stderr.on('data', (t) => { ausgabe += t; });
    const code = await new Promise((r) => kind.on('exit', r));
    assert.equal(code, 2, angabe);
    assert.match(ausgabe, /Zahl zwischen 1024 und 65535/);
  }
});

test('Startskripte: vorhanden, für Doppelklick geeignet, starten den Server mit Browser', () => {
  const mac = ORDNER + 'Kartengenerator starten.command';
  const win = ORDNER + 'Kartengenerator starten.bat';
  const macText = readFileSync(mac, 'utf8');
  assert.ok(macText.startsWith('#!/bin/'), 'beginnt mit der Angabe des Kommando-Programms');
  assert.ok((statSync(mac).mode & 0o111) !== 0, 'die .command-Datei ist ausführbar (sonst startet der Doppelklick nicht)');
  assert.match(macText, /server\.mjs" --oeffnen|server\.mjs --oeffnen/);
  assert.ok(!macText.includes('\r'), 'Zeilenenden wie am Mac üblich');

  const winBytes = readFileSync(win);
  const winText = winBytes.toString('latin1');
  assert.match(winText, /server\.mjs" --oeffnen|server\.mjs --oeffnen/);
  assert.ok(winBytes.every((b) => b < 0x80), 'nur einfache Zeichen – so gibt es unter Windows keine Probleme mit Umlauten');
  assert.deepEqual(winText.split('\r\n').filter((z) => z.includes('\n')), [], 'Zeilenenden wie unter Windows üblich (CRLF)');
  // Der Server wird mit vollem Pfad gestartet (%~dp0 = Ordner der Start-Datei) – egal, von wo aus gestartet wird, und
  // auch von einem Netzlaufwerk, in das die Eingabeaufforderung nicht wechseln kann. Ob Windows das wirklich so
  // ausführt, lässt sich auf einem Mac nicht prüfen; hier wird nur die Zeile selbst festgehalten.
  assert.match(winText, /^node "%~dp0server\.mjs" --oeffnen\r$/m);
  assert.ok(!/^cd /m.test(winText), 'kein Wechsel des Ordners nötig');
  assert.match(winText, /^where node >nul 2>nul\r\nif errorlevel 1 goto ohne_node\r$/m, 'fehlt Node.js, gibt es eine Erklärung statt einer Fehlermeldung');
});

test('Startskript am Mac, wirklich ausgeführt: wechselt in seinen Ordner, ruft „node server.mjs --oeffnen“ auf und gibt dessen Ergebnis weiter', { skip: process.platform !== 'darwin' && 'nur am Mac' }, () => {
  // Ausgeführt wird eine unveränderte Kopie des Skripts in einem sonst leeren Ordner – mit einem Platzhalter namens
  // "node", der nur aufschreibt, wie er aufgerufen wurde. So startet garantiert kein Server und kein Browser.
  const ordner = mkdtempSync(join(ORDNER, 'test', '.tmp-start-'));
  try {
    const skript = join(ordner, 'Kartengenerator starten.command');
    writeFileSync(skript, readFileSync(ORDNER + 'Kartengenerator starten.command'), { mode: 0o755 });
    const laufe = (ergebnis) => {
      writeFileSync(join(ordner, 'node'), `#!/bin/sh\necho "ORDNER=$(pwd -P)"\necho "AUFRUF=$*"\nexit ${ergebnis}\n`, { mode: 0o755 });
      return spawnSync('/bin/zsh', [skript], { cwd: '/', env: { PATH: `${ordner}:/usr/bin:/bin`, HOME: ordner }, input: '', encoding: 'utf8', timeout: 15000 });
    };
    const gut = laufe(0);
    assert.equal(gut.status, 0, gut.stderr);
    assert.match(gut.stdout, /^AUFRUF=server\.mjs --oeffnen$/m);
    assert.ok(gut.stdout.includes(`ORDNER=${realpathSync(ordner)}`), 'gestartet wird im Ordner des Skripts, nicht dort, von wo es aufgerufen wurde');

    // Scheitert der Start, wird der Fehler weitergemeldet (und das Skript bleibt ohne Tastatur nicht hängen)
    const schlecht = laufe(3);
    assert.equal(schlecht.status, 3);

    // In einem echten Terminal-Fenster (hier nachgestellt mit dem Systemprogramm "script") bleibt das Fenster nach einem
    // Fehler offen, bis die Eingabetaste gedrückt wird – so kann man die Meldung lesen.
    // ("script" braucht seine Eingabe über eine Shell-Leitung; die eine Leerzeile ist der Druck auf die Eingabetaste.)
    const imFenster = spawnSync('/bin/sh', ['-c', 'echo | /usr/bin/script -q /dev/null /bin/zsh "$0"', skript],
      { cwd: '/', env: { PATH: `${ordner}:/usr/bin:/bin`, HOME: ordner }, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', timeout: 15000 });
    assert.match(imFenster.stdout, /AUFRUF=server\.mjs --oeffnen/, imFenster.stderr);
    assert.match(imFenster.stdout, /Zum Schließen die Eingabetaste drücken/);
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
});

test('Start mit --oeffnen: Der Browser wird mit genau der Adresse des Servers aufgerufen (hier fängt ein Platzhalter den Aufruf ab – es geht kein Fenster auf)', { skip: process.platform !== 'darwin' && 'nur am Mac' }, async () => {
  // Der Server ruft am Mac das Systemprogramm "open" auf. Für den Test bekommt er einen Suchpfad, in dem NUR ein
  // Platzhalter dieses Namens liegt. Der schreibt auf, womit er aufgerufen wurde, und öffnet nichts.
  const ordner = mkdtempSync(join(ORDNER, 'test', '.tmp-oeffnen-'));
  const probe = await starteServer({ port: 0 });
  const port = probe.port;
  await probe.schliessen();
  const protokoll = join(ordner, 'aufruf.txt');
  writeFileSync(join(ordner, 'open'), `#!/bin/sh\necho "$@" >> "${protokoll}"\n`, { mode: 0o755 });
  const kinder = [];
  const starte = () => {
    const kind = spawn(process.execPath, ['server.mjs', '--oeffnen', '--port', String(port)], { cwd: ORDNER, env: { PATH: ordner }, stdio: ['ignore', 'pipe', 'pipe'] });
    kinder.push(kind);
    let ausgabe = '';
    kind.stdout.on('data', (t) => { ausgabe += t; });
    return { kind, ausgabe: () => ausgabe, ende: new Promise((r) => kind.on('exit', r)) };
  };
  const warteAuf = async (bedingung, was) => {
    for (let i = 0; i < 200; i++) { if (bedingung()) return; await new Promise((r) => setTimeout(r, 25)); }
    assert.fail(`nicht eingetreten: ${was}`);
  };
  const aufrufe = () => { try { return readFileSync(protokoll, 'utf8').trim().split('\n'); } catch { return []; } };
  try {
    const erster = starte();
    await warteAuf(() => /Der Kartengenerator läuft\./.test(erster.ausgabe()), 'Server gestartet');
    await warteAuf(() => aufrufe().length === 1, 'Browser-Aufruf');
    assert.deepEqual(aufrufe(), [`http://127.0.0.1:${port}/`]);

    // zweiter Doppelklick: Der laufende Kartengenerator wird erkannt und einfach noch einmal im Browser gezeigt
    const zweiter = starte();
    assert.equal(await zweiter.ende, 0);
    await warteAuf(() => aufrufe().length === 2, 'zweiter Browser-Aufruf');
    assert.deepEqual(aufrufe(), [`http://127.0.0.1:${port}/`, `http://127.0.0.1:${port}/`]);
  } finally {
    for (const kind of kinder) kind.kill('SIGTERM');
    await Promise.all(kinder.map((kind) => (kind.exitCode !== null || kind.signalCode !== null ? null : new Promise((r) => kind.on('exit', r)))));
    rmSync(ordner, { recursive: true, force: true });
  }
});
