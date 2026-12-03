// Schul-Schlüssel: aus Text/Datei herauslesen und verschlüsselt aufbewahren – ohne Electron geprüft.
// Der "sichere Speicher" des Betriebssystems wird hier durch einen Nachbau ersetzt.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { neuerSchluessel, schluesselKennung } from '../../shared/bycs-karte.js';
import { bereinige, erstelleEinstellungen } from '../src/main/einstellungen.js';
import { DATEINAME, erstelleSchluesselSpeicher } from '../src/main/schluessel-speicher.js';
import { MAX_DATEI_BYTES, findeSchluessel, schluesselFehlerText } from '../src/main/schluessel-text.js';

const BOM = String.fromCharCode(0xfeff);

// ---------- Schlüssel im Text finden ----------

test('Schlüssel-Datei des Karten-Generators: genau die 43 Zeichen', () => {
  const k = neuerSchluessel();
  assert.deepEqual(findeSchluessel(k), { schluessel: k });
  assert.deepEqual(findeSchluessel(`${k}\n`), { schluessel: k });
  assert.deepEqual(findeSchluessel(`  ${k}\r\n\r\n`), { schluessel: k });
  assert.deepEqual(findeSchluessel(`${BOM}${k}`), { schluessel: k }, 'unsichtbares Zeichen am Dateianfang stört nicht');
});

test('Schlüssel mit Text drumherum wird gefunden', () => {
  const k = neuerSchluessel();
  assert.deepEqual(findeSchluessel(`Schul-Schlüssel: ${k}`), { schluessel: k });
  assert.deepEqual(findeSchluessel(`Unser Schlüssel lautet\n"${k}"\nBitte sicher aufbewahren (Kennung 1A2B).`), { schluessel: k });
  assert.deepEqual(findeSchluessel(JSON.stringify({ schule: 'Testschule', schluessel: k })), { schluessel: k });
  assert.deepEqual(findeSchluessel(`${k} ${k}`), { schluessel: k }, 'derselbe Schlüssel doppelt ist eindeutig');
});

test('Verwandte Schreibweise (Standard-Base64 mit + / =) wird verstanden', () => {
  const k = neuerSchluessel();
  const standard = `${k.replace(/-/g, '+').replace(/_/g, '/')}=`;
  assert.deepEqual(findeSchluessel(standard), { schluessel: k });
});

test('Kein, mehrere oder kaputte Schlüssel ergeben eine klare Auskunft', () => {
  const a = neuerSchluessel();
  let b = neuerSchluessel();
  while (b === a) b = neuerSchluessel();
  assert.deepEqual(findeSchluessel(''), { fehler: 'LEER' });
  assert.deepEqual(findeSchluessel('   \n '), { fehler: 'LEER' });
  assert.deepEqual(findeSchluessel(null), { fehler: 'LEER' });
  assert.deepEqual(findeSchluessel(undefined), { fehler: 'LEER' });
  assert.deepEqual(findeSchluessel('Hallo, das ist kein Schlüssel.'), { fehler: 'KEINER' });
  assert.deepEqual(findeSchluessel(a.slice(0, 42)), { fehler: 'KEINER' }, 'ein Zeichen zu kurz');
  assert.deepEqual(findeSchluessel(`${a}x`), { fehler: 'KEINER' }, 'ein Zeichen zu lang');
  assert.deepEqual(findeSchluessel(`${a}\n${b}`), { fehler: 'MEHRERE' });
  assert.deepEqual(findeSchluessel('x'.repeat(MAX_DATEI_BYTES + 1)), { fehler: 'KEINER' }, 'riesige Datei');
  assert.deepEqual(findeSchluessel('BYCS1:AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCd'), { fehler: 'KEINER' }, 'eine Karte ist kein Schlüssel');
});

test('Fehlermeldungen sind deutsch und nennen nie den Inhalt', () => {
  for (const fehler of ['LEER', 'KEINER', 'MEHRERE']) {
    for (const woher of ['text', 'datei']) {
      const text = schluesselFehlerText(fehler, woher);
      assert.ok(text.length > 15, text);
      assert.match(text, /Schlüssel|Datei/);
    }
  }
});

// ---------- Aufbewahren mit dem sicheren Speicher ----------

/** Nachbau des sicheren Speichers: "verschlüsselt" mit einem festen Byte, erkennbar verändert. */
function nachbauTresor({ verfuegbar = true, alt = false, kaputt = false } = {}) {
  const maske = (buf) => Buffer.from(buf.map((b) => b ^ 0x5a));
  const neu = {
    isAsyncEncryptionAvailable: async () => verfuegbar,
    encryptStringAsync: async (t) => Buffer.concat([Buffer.from('v10'), maske(Buffer.from(t, 'utf8'))]),
    decryptStringAsync: async (b) => {
      if (kaputt) throw new Error('Schlüsselbund gesperrt');
      return { result: maske(Buffer.from(b).subarray(3)).toString('utf8'), shouldReEncrypt: false };
    },
  };
  if (!alt) return neu;
  return {
    isEncryptionAvailable: () => verfuegbar,
    encryptString: (t) => Buffer.concat([Buffer.from('v10'), maske(Buffer.from(t, 'utf8'))]),
    decryptString: (b) => maske(Buffer.from(b).subarray(3)).toString('utf8'),
  };
}

const mitOrdner = async (funktion) => {
  const ordner = await mkdtemp(path.join(tmpdir(), 'bycs-desktop-schluessel-'));
  try { await funktion(ordner); } finally { await rm(ordner, { recursive: true, force: true }); }
};

for (const alt of [false, true]) {
  test(`Speichern und Laden (${alt ? 'ältere' : 'aktuelle'} Schnittstelle des sicheren Speichers)`, () => mitOrdner(async (ordner) => {
    const speicher = erstelleSchluesselSpeicher({ safeStorage: nachbauTresor({ alt }), ordner: path.join(ordner, 'neu', 'unterordner') });
    assert.deepEqual(await speicher.lade(), { status: 'KEINER' });

    const k = neuerSchluessel();
    assert.deepEqual(await speicher.speichere(k), { gespeichert: true });
    assert.equal(path.basename(speicher.datei), DATEINAME);

    const roh = await readFile(speicher.datei, 'utf8');
    assert.ok(!roh.includes(k), 'der Schlüssel steht nicht lesbar in der Datei');
    assert.ok(!roh.includes(Buffer.from(k).toString('base64')), 'auch nicht als Base64');
    assert.equal(JSON.parse(roh).kennung, await schluesselKennung(k));
    if (process.platform !== 'win32') assert.equal((await stat(speicher.datei)).mode & 0o077, 0, 'nur der eigene Benutzer darf die Datei lesen');
    assert.deepEqual((await readdir(path.dirname(speicher.datei))), [DATEINAME], 'keine Zwischendatei bleibt liegen');

    assert.deepEqual(await speicher.lade(), { status: 'OK', schluessel: k, kennung: await schluesselKennung(k) });

    // ersetzen
    let k2 = neuerSchluessel();
    while (k2 === k) k2 = neuerSchluessel();
    assert.deepEqual(await speicher.speichere(k2), { gespeichert: true });
    assert.equal((await speicher.lade()).schluessel, k2);

    // löschen
    assert.equal(await speicher.loesche(), true);
    assert.deepEqual(await speicher.lade(), { status: 'KEINER' });
    assert.equal(await speicher.loesche(), true, 'Löschen ohne Datei ist kein Fehler');
  }));
}

test('Ohne sicheren Speicher wird NICHTS auf die Festplatte geschrieben', () => mitOrdner(async (ordner) => {
  for (const tresor of [nachbauTresor({ verfuegbar: false }), nachbauTresor({ verfuegbar: false, alt: true }), null, {}]) {
    const speicher = erstelleSchluesselSpeicher({ safeStorage: tresor, ordner });
    assert.equal(await speicher.verfuegbar(), false);
    assert.deepEqual(await speicher.speichere(neuerSchluessel()), { gespeichert: false, grund: 'NICHT_VERFUEGBAR' });
    assert.deepEqual(await readdir(ordner), []);
  }
}));

test('Ein "sicherer Speicher", der gar nicht verschlüsselt, wird nicht benutzt', () => mitOrdner(async (ordner) => {
  const scheinTresor = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (t) => Buffer.from(`klartext:${t}`),
    decryptStringAsync: async (b) => ({ result: Buffer.from(b).toString('utf8').slice(9), shouldReEncrypt: false }),
  };
  const speicher = erstelleSchluesselSpeicher({ safeStorage: scheinTresor, ordner });
  assert.deepEqual(await speicher.speichere(neuerSchluessel()), { gespeichert: false, grund: 'NICHT_VERFUEGBAR' });
  assert.deepEqual(await readdir(ordner), []);
}));

test('Linux ohne Schlüsselbund zählt als "nicht verfügbar"', () => mitOrdner(async (ordner) => {
  const tresor = { ...nachbauTresor(), getSelectedStorageBackend: () => 'basic_text' };
  assert.equal(await erstelleSchluesselSpeicher({ safeStorage: tresor, ordner, plattform: 'linux' }).verfuegbar(), false);
  assert.equal(await erstelleSchluesselSpeicher({ safeStorage: { ...tresor, getSelectedStorageBackend: () => 'gnome_libsecret' }, ordner, plattform: 'linux' }).verfuegbar(), true);
  assert.equal(await erstelleSchluesselSpeicher({ safeStorage: tresor, ordner, plattform: 'darwin' }).verfuegbar(), true);
}));

test('Ungültiger Schlüssel wird nicht gespeichert', () => mitOrdner(async (ordner) => {
  const speicher = erstelleSchluesselSpeicher({ safeStorage: nachbauTresor(), ordner });
  for (const k of ['', 'zu-kurz', null, undefined, 42, 'x'.repeat(44)]) {
    assert.deepEqual(await speicher.speichere(k), { gespeichert: false, grund: 'UNGUELTIG' });
  }
  assert.deepEqual(await readdir(ordner), []);
}));

test('Beschädigte oder fremde Datei: "unlesbar" statt Absturz – und nie ein falscher Schlüssel', () => mitOrdner(async (ordner) => {
  const speicher = erstelleSchluesselSpeicher({ safeStorage: nachbauTresor(), ordner });
  const k = neuerSchluessel();
  await speicher.speichere(k);
  const gut = await readFile(speicher.datei, 'utf8');

  for (const inhalt of ['', 'kein json', '{}', '[]', 'null', JSON.stringify({ format: 'anderes', daten: 'AAAA' }), JSON.stringify({ format: JSON.parse(gut).format, daten: 42 }), JSON.stringify({ format: JSON.parse(gut).format, daten: Buffer.from('v10kaputt').toString('base64') }), 'x'.repeat(20000)]) {
    await writeFile(speicher.datei, inhalt);
    assert.equal((await speicher.lade()).status, 'UNLESBAR', inhalt.slice(0, 30));
  }

  // Schlüsselbund verweigert das Entschlüsseln (z. B. Datei von einem anderen Computer)
  await writeFile(speicher.datei, gut);
  const gesperrt = erstelleSchluesselSpeicher({ safeStorage: nachbauTresor({ kaputt: true }), ordner });
  assert.deepEqual(await gesperrt.lade(), { status: 'UNLESBAR', kennung: await schluesselKennung(k) });

  // Datei vorhanden, aber der sichere Speicher steht nicht bereit
  const ohne = erstelleSchluesselSpeicher({ safeStorage: nachbauTresor({ verfuegbar: false }), ordner });
  assert.deepEqual(await ohne.lade(), { status: 'NICHT_VERFUEGBAR', kennung: await schluesselKennung(k) });
}));

test('Schlägt das Speichern fehl, bleibt die alte Datei unverändert', () => mitOrdner(async (ordner) => {
  const speicher = erstelleSchluesselSpeicher({ safeStorage: nachbauTresor(), ordner });
  const k = neuerSchluessel();
  await speicher.speichere(k);
  const kaputt = erstelleSchluesselSpeicher({ safeStorage: nachbauTresor({ kaputt: true }), ordner });
  assert.deepEqual(await kaputt.speichere(neuerSchluessel()), { gespeichert: false, grund: 'NICHT_VERFUEGBAR' });
  assert.equal((await speicher.lade()).schluessel, k);
}));

test('Bittet der sichere Speicher darum, wird die Datei beim Laden neu verschlüsselt – sonst bleibt sie unangetastet', () => mitOrdner(async (ordner) => {
  // Nachbau: Der sichere Speicher wechselt irgendwann seinen eigenen Schlüssel ("Generation").
  let generation = 1;
  let darfVerschluesseln = true;
  const maske = (buf) => Buffer.from(buf.map((b) => b ^ 0x5a));
  const tresor = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (t) => {
      if (!darfVerschluesseln) throw new Error('Schlüsselbund gesperrt');
      return Buffer.concat([Buffer.from(`g${generation}:`), maske(Buffer.from(t, 'utf8'))]);
    },
    decryptStringAsync: async (b) => {
      const daten = Buffer.from(b);
      return { result: maske(daten.subarray(3)).toString('utf8'), shouldReEncrypt: Number(daten.subarray(1, 2).toString()) < generation };
    },
  };
  const speicher = erstelleSchluesselSpeicher({ safeStorage: tresor, ordner });
  const k = neuerSchluessel();
  const erwartet = { status: 'OK', schluessel: k, kennung: await schluesselKennung(k) };
  const marke = async () => Buffer.from(JSON.parse(await readFile(speicher.datei, 'utf8')).daten, 'base64').subarray(0, 3).toString();

  assert.deepEqual(await speicher.speichere(k), { gespeichert: true });
  const zuerst = await readFile(speicher.datei, 'utf8');
  assert.deepEqual(await speicher.lade(), erwartet);
  assert.equal(await readFile(speicher.datei, 'utf8'), zuerst, 'ohne Anlass wird nichts neu geschrieben');

  generation = 2; // der sichere Speicher hat seinen Schlüssel gewechselt
  darfVerschluesseln = false; // … lässt sich aber gerade nicht benutzen: Laden klappt trotzdem, die alte Datei bleibt
  assert.deepEqual(await speicher.lade(), erwartet);
  assert.equal(await readFile(speicher.datei, 'utf8'), zuerst);

  darfVerschluesseln = true;
  assert.deepEqual(await speicher.lade(), erwartet);
  assert.equal(await marke(), 'g2:', 'die Datei ist jetzt mit dem neuen Schlüssel des sicheren Speichers verschlüsselt');
  assert.ok(!(await readFile(speicher.datei, 'utf8')).includes(k));
  assert.deepEqual(await readdir(ordner), [DATEINAME], 'keine Zwischendatei bleibt liegen');
  const danach = await readFile(speicher.datei, 'utf8');
  assert.deepEqual(await speicher.lade(), erwartet);
  assert.equal(await readFile(speicher.datei, 'utf8'), danach, 'danach ist wieder Ruhe');
}));

// ---------- Einstellungen ----------

test('Einstellungen: nur bekannte Ziele, sonst der Standard', () => mitOrdner(async (ordner) => {
  assert.deepEqual(bereinige(null), { ziel: 'lernplattform' });
  assert.deepEqual(bereinige({ ziel: 'portal' }), { ziel: 'portal' });
  assert.deepEqual(bereinige({ ziel: 'https://example.org/' }), { ziel: 'lernplattform' });
  assert.deepEqual(bereinige({ ziel: 'constructor' }), { ziel: 'lernplattform' });
  assert.deepEqual(bereinige({ ziel: 'portal', mehr: 'wird verworfen' }), { ziel: 'portal' });

  const e = erstelleEinstellungen({ ordner: path.join(ordner, 'x') });
  assert.deepEqual(await e.lade(), { ziel: 'lernplattform' }, 'ohne Datei gilt der Standard');
  assert.equal(await e.speichere({ ziel: 'portal' }), true);
  assert.deepEqual(await e.lade(), { ziel: 'portal' });
  await writeFile(e.datei, '{ kaputt');
  assert.deepEqual(await e.lade(), { ziel: 'lernplattform' }, 'kaputte Datei gilt als leer');
}));
