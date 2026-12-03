// Die festen Regeln des Programms – ohne Electron geprüft:
// Wohin darf das ByCS-Fenster? Wo wird ausgefüllt? Wer bekommt die Kamera?

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { LOGIN_HOST } from '../../shared/login-fill.js';
import {
  START_URL, STANDARD_ZIEL, ZIELE,
  darfExternGeoeffnetWerden, istAnmeldeSeite, istByCSAdresse, istByCSEigenerInhalt, navigationsEntscheidung, startfensterDarf, webinhaltDarf,
} from '../src/main/regeln.js';

test('Ziele: Lernplattform ist Standard, das Portal ist wählbar – beides ByCS-Adressen', () => {
  assert.equal(STANDARD_ZIEL, 'lernplattform');
  assert.equal(ZIELE.lernplattform.url, 'https://lernplattform.bycs.de/');
  assert.equal(ZIELE.portal.url, 'https://portal.bycs.de/');
  for (const ziel of Object.values(ZIELE)) assert.equal(navigationsEntscheidung(ziel.url), 'ERLAUBT');
});

test('Im ByCS-Fenster bleiben nur https-Adressen, deren Rechnername auf .bycs.de endet', () => {
  for (const url of [
    'https://lernplattform.bycs.de/',
    'https://lernplattform.bycs.de/my/courses.php?id=3#oben',
    'https://auth.bycs.de/realms/bycs/protocol/openid-connect/auth?client_id=x',
    'https://portal.bycs.de/index.html',
    'https://mediathek.mebis.bycs.de/irgendwas',
    'HTTPS://LERNPLATTFORM.BYCS.DE/',
  ]) {
    assert.equal(istByCSAdresse(url), true, url);
    assert.equal(navigationsEntscheidung(url), 'ERLAUBT', url);
  }
});

test('Andere Internetseiten gehen an den normalen Browser', () => {
  for (const url of [
    'http://lernplattform.bycs.de/',                  // ohne Verschlüsselung
    'https://bycs.de/',                                // endet nicht auf ".bycs.de"
    'https://xbycs.de/',
    'https://bycs.de.example.org/',
    'https://auth.bycs.de.example.org/realms/bycs',
    'https://lernplattform.bycs.de.evil.example/',
    'https://example.org/?weiter=https://auth.bycs.de/',
    'https://lernplattform.bycs.de:8443/',             // ungewöhnlicher Port
    'https://lernplattform.bycs.de./',                 // Punkt am Ende
    'https://www.youtube.com/watch?v=abc',
  ]) {
    assert.equal(istByCSAdresse(url), false, url);
    assert.equal(navigationsEntscheidung(url), 'EXTERN', url);
  }
});

test('Adressen mit eingebauten Zugangsdaten oder Täuschungsversuchen bleiben nicht im Fenster', () => {
  // "name@rechner": der echte Rechner steht HINTER dem @
  assert.equal(istByCSAdresse('https://lernplattform.bycs.de@example.org/'), false);
  assert.equal(istByCSAdresse('https://auth.bycs.de:geheim@example.org/'), false);
  assert.equal(istByCSAdresse('https://nutzer:passwort@lernplattform.bycs.de/'), false);
  assert.equal(navigationsEntscheidung('https://nutzer:passwort@lernplattform.bycs.de/'), 'BLOCKIERT');
  assert.equal(darfExternGeoeffnetWerden('https://nutzer:passwort@example.org/'), false);
  // umgekehrter Schrägstrich wird von Browsern wie "/" gelesen
  assert.equal(istByCSAdresse('https://example.org\\@lernplattform.bycs.de/'), false);
});

test('Alles, was keine gewöhnliche Internetadresse ist, wird verworfen', () => {
  for (const url of [
    'file:///etc/passwd',
    'javascript:alert(1)',
    'data:text/html,<h1>x</h1>',
    'blob:https://example.org/1234',
    'blob:http://lernplattform.bycs.de/1234',
    'blob:null/1234',
    'blob:',
    'bycs-app://start/index.html',
    'about:blank',
    'chrome://settings',
    'ms-settings:privacy-webcam',
    'mailto:jemand@example.org',
    'ftp://lernplattform.bycs.de/',
    '',
    'kein url',
    null,
    undefined,
    42,
    `https://lernplattform.bycs.de/${'x'.repeat(9000)}`,
  ]) {
    assert.equal(navigationsEntscheidung(url), 'BLOCKIERT', String(url).slice(0, 40));
    assert.equal(darfExternGeoeffnetWerden(url), false, String(url).slice(0, 40));
  }
});

test('Von einer ByCS-Seite selbst erzeugter Inhalt (blob:) darf im Fenster bleiben – ausgefüllt wird dort nie', () => {
  for (const url of ['blob:https://lernplattform.bycs.de/3f0c9a52-1111-2222-3333-444455556666', 'blob:https://auth.bycs.de/abc']) {
    assert.equal(istByCSEigenerInhalt(url), true, url);
    assert.equal(navigationsEntscheidung(url), 'ERLAUBT', url);
    assert.equal(istByCSAdresse(url), false, 'gilt nicht als ByCS-Internetadresse');
    assert.equal(istAnmeldeSeite(url), false, 'und nie als Anmeldeseite');
    assert.equal(darfExternGeoeffnetWerden(url), false);
  }
  for (const url of ['blob:https://example.org/abc', 'blob:https://bycs.de.example.org/abc', 'blob:http://lernplattform.bycs.de/abc', 'blob:null/abc', 'https://lernplattform.bycs.de/', '', null]) {
    assert.equal(istByCSEigenerInhalt(url), false, String(url));
  }
});

test('Ausgefüllt wird nur auf dem Anmeldedienst auth.bycs.de', () => {
  assert.equal(LOGIN_HOST, 'auth.bycs.de');
  assert.equal(istAnmeldeSeite('https://auth.bycs.de/realms/bycs/protocol/openid-connect/auth?client_id=x'), true);
  assert.equal(istAnmeldeSeite('https://auth.bycs.de/realms/bycs/login-actions/authenticate?session_code=abc'), true);
  for (const url of [
    'http://auth.bycs.de/realms/bycs',
    'https://lernplattform.bycs.de/',
    'https://portal.bycs.de/',
    'https://auth-test.bycs.de/',
    'https://xauth.bycs.de/',
    'https://auth.bycs.de.example.org/',
    'https://auth.bycs.de:444/',
    'https://nutzer@auth.bycs.de/',
    'https://example.org/auth.bycs.de',
    'about:blank',
    '',
    null,
  ]) {
    assert.equal(istAnmeldeSeite(url), false, String(url));
  }
});

test('Kamera: nur das eigene Startfenster, nur das Bild', () => {
  const anfrage = (mehr) => ({ permission: 'media', mediaTypes: ['video'], url: START_URL, istHauptrahmen: true, ...mehr });
  assert.equal(startfensterDarf(anfrage()), true);
  // Mikrofon gibt es nie – auch nicht zusammen mit dem Bild
  assert.equal(startfensterDarf(anfrage({ mediaTypes: ['audio'] })), false);
  assert.equal(startfensterDarf(anfrage({ mediaTypes: ['video', 'audio'] })), false);
  assert.equal(startfensterDarf(anfrage({ mediaTypes: [] })), false);
  // nur die eigene Oberfläche, nur der Hauptrahmen
  assert.equal(startfensterDarf(anfrage({ url: 'https://auth.bycs.de/' })), false);
  assert.equal(startfensterDarf(anfrage({ url: 'https://lernplattform.bycs.de/' })), false);
  assert.equal(startfensterDarf(anfrage({ url: 'bycs-app://startx/index.html' })), false);
  assert.equal(startfensterDarf(anfrage({ url: 'bycs-app://anders/index.html' })), false);
  assert.equal(startfensterDarf(anfrage({ url: undefined })), false);
  assert.equal(startfensterDarf(anfrage({ istHauptrahmen: false })), false);
  // nichts außer der Kamera
  for (const permission of ['geolocation', 'notifications', 'clipboard-read', 'display-capture', 'midi', 'hid', 'serial', 'usb', 'openExternal', 'fileSystem', 'unknown']) {
    assert.equal(startfensterDarf(anfrage({ permission })), false, permission);
  }
  assert.equal(startfensterDarf(null), false);
  assert.equal(startfensterDarf({}), false);
});

test('Kamera-Prüfung ohne Anfrage (z. B. für die Liste der Kameras): nur Bild, nur Startfenster', () => {
  const pruefung = (mehr) => ({ permission: 'media', mediaType: 'video', url: START_URL, istHauptrahmen: true, ...mehr });
  assert.equal(startfensterDarf(pruefung()), true);
  assert.equal(startfensterDarf(pruefung({ mediaType: 'audio' })), false);
  assert.equal(startfensterDarf(pruefung({ mediaType: 'unknown' })), false);
  assert.equal(startfensterDarf(pruefung({ mediaType: undefined })), false);
  assert.equal(startfensterDarf(pruefung({ istHauptrahmen: false })), false);
  assert.equal(startfensterDarf(pruefung({ url: 'https://auth.bycs.de/' })), false);
});

test('Internetseiten im ByCS-Fenster bekommen weder Kamera noch Mikrofon, Standort oder Geräte', () => {
  for (const permission of ['media', 'geolocation', 'notifications', 'clipboard-read', 'display-capture', 'midi', 'midiSysex', 'hid', 'serial', 'usb', 'openExternal', 'fileSystem', 'idle-detection', 'window-management', 'speaker-selection', 'unknown', undefined]) {
    assert.equal(webinhaltDarf(permission), false, String(permission));
  }
  // Harmloses bleibt möglich: Videos im Vollbild, "Kopieren"-Knöpfe
  assert.equal(webinhaltDarf('fullscreen'), true);
  assert.equal(webinhaltDarf('clipboard-sanitized-write'), true);
});
