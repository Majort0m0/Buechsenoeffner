// Tests für den Erzeuger des Lesezeichens (erzeuge-lesezeichen.mjs).
// Nur frisch gewürfelte Test-Schlüssel; Dateien entstehen in einem eigenen Ordner im
// Zwischenspeicher-Ordner des Systems (TMPDIR) und werden am Ende gelöscht.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright';

import { neuerSchluessel, schluesselKennung } from '../../shared/bycs-karte.js';
import { GRENZE_FIREFOX, HINWEIS_FREMDE_SEITE, einrichtungsSeite, erzeugeLesezeichen, kodiere, leseSchluessel } from '../erzeuge-lesezeichen.mjs';

const ERZEUGER = fileURLToPath(new URL('../erzeuge-lesezeichen.mjs', import.meta.url));
const fuehreAus = promisify(execFile);
const SCHLUESSEL = neuerSchluessel();
let ordner;
before(() => { ordner = mkdtempSync(path.join(os.tmpdir(), 'bycs-lesezeichen-erzeuger-')); });
after(() => { if (ordner) rmSync(ordner, { recursive: true, force: true }); });

/** Ruft den Erzeuger wie von der Kommandozeile auf; liefert Rückgabewert und alle Ausgaben. */
const kommandozeile = async (...argumente) => {
  try {
    const { stdout, stderr } = await fuehreAus(process.execPath, [ERZEUGER, ...argumente], { timeout: 60000 });
    return { code: 0, ausgabe: stdout + stderr };
  } catch (e) {
    return { code: e.code, ausgabe: String(e.stdout) + String(e.stderr) };
  }
};

test('Aufbau: strenger Modus, dann der Wächter für die Adresse, erst danach das eigentliche Programm', async () => {
  const { url } = await erzeugeLesezeichen({ schluessel: SCHLUESSEL });
  assert.ok(url.startsWith('javascript:%22use%20strict%22;'), url.slice(0, 60));
  assert.match(url, /^[\x21-\x7e]+$/, 'nur sichtbare ASCII-Zeichen, keine Leerzeichen und Zeilenumbrüche');
  const code = decodeURIComponent(url.slice('javascript:'.length));
  assert.ok(code.startsWith('"use strict";void(()=>{if(location.protocol!=="https:"||location.host!=="auth.bycs.de"){alert("Das ist nicht die ByCS-Anmeldeseite.'), code.slice(0, 160));
  assert.ok(code.endsWith('})();'));
  assert.doesNotThrow(() => new Function(code), 'der Text ist gültiges JavaScript');
});

test('Größe: passt in die Grenze von Firefox (65.536 Zeichen)', async (t) => {
  const r = await erzeugeLesezeichen({ schluessel: SCHLUESSEL });
  assert.equal(r.zeichen, r.url.length);
  assert.ok(r.zeichen <= GRENZE_FIREFOX, `Länge ${r.zeichen}`);
  assert.equal(r.passtInFirefox, true);
  t.diagnostic(`Länge des Lesezeichens: ${r.zeichen} Zeichen`);
});

test('das Lesezeichen lädt nichts nach und spricht kein Netz an (Durchsicht des Programmtexts)', async () => {
  const code = decodeURIComponent((await erzeugeLesezeichen({ schluessel: SCHLUESSEL })).url.slice('javascript:'.length));
  for (const verboten of ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'EventSource', 'import(', 'importScripts', '<script', '.src=', 'localStorage', 'sessionStorage', 'indexedDB', 'console.']) {
    assert.ok(!code.includes(verboten), `das Lesezeichen enthält "${verboten}"`);
  }
});

test('bekannte Schwäche, hier nur festgehalten: Der Schul-Schlüssel steht lesbar im Lesezeichen', async () => {
  const { url, kennung } = await erzeugeLesezeichen({ schluessel: SCHLUESSEL });
  assert.ok(url.includes(SCHLUESSEL), 'wer das Lesezeichen hat, hat auch den Schlüssel (siehe BEWERTUNG.md)');
  assert.equal(kennung, await schluesselKennung(SCHLUESSEL));
});

test('ungültige Eingaben werden abgelehnt', async () => {
  await assert.rejects(erzeugeLesezeichen({ schluessel: 'zu-kurz' }), /Schul-Schlüssel ist ungültig/);
  await assert.rejects(erzeugeLesezeichen({ schluessel: SCHLUESSEL, wartezeitSekunden: 0 }), /Wartezeit/);
  await assert.rejects(erzeugeLesezeichen({ schluessel: SCHLUESSEL, wartezeitSekunden: 3600 }), /Wartezeit/);
  assert.throws(() => kodiere('ä'), /außerhalb von ASCII/);
});

test('Schlüssel aus der Datei des Kartengenerators lesen (auch mit Zeilenende, BOM oder Text drumherum)', () => {
  assert.equal(leseSchluessel(SCHLUESSEL), SCHLUESSEL);
  assert.equal(leseSchluessel(`﻿${SCHLUESSEL}\r\n`), SCHLUESSEL);
  assert.equal(leseSchluessel(`Schul-Schlüssel:\n${SCHLUESSEL}\nBitte gut aufbewahren.`), SCHLUESSEL);
  assert.throws(() => leseSchluessel('nichts drin'), /kein Schul-Schlüssel gefunden/);
  assert.throws(() => leseSchluessel(`${SCHLUESSEL}\n${neuerSchluessel()}`), /mehrere verschiedene Schlüssel/);
});

test('Kommandozeile: legt beide Dateien an (nur für das eigene Konto lesbar) und zeigt den Schlüssel nie an', async () => {
  const schluesselDatei = path.join(ordner, 'schul-schluessel-TEST.txt');
  writeFileSync(schluesselDatei, SCHLUESSEL);
  const ziel = path.join(ordner, 'ausgabe');
  const { code, ausgabe } = await kommandozeile('--schluessel', schluesselDatei, '--ausgabe', ziel);
  assert.equal(code, 0, ausgabe);
  assert.ok(!ausgabe.includes(SCHLUESSEL), 'der Schlüssel darf nicht auf dem Bildschirm erscheinen');
  assert.ok(ausgabe.includes(await schluesselKennung(SCHLUESSEL)), 'die ungefährliche Kennung wird angezeigt');
  const text = path.join(ziel, 'lesezeichen.txt');
  const seite = path.join(ziel, 'lesezeichen-einrichten.html');
  for (const datei of [text, seite]) {
    assert.ok(existsSync(datei), datei);
    if (process.platform !== 'win32') assert.equal(statSync(datei).mode & 0o777, 0o600, `${path.basename(datei)} nur für das eigene Konto`);
  }
  assert.ok(readFileSync(text, 'utf8').startsWith('javascript:%22use%20strict%22;'));
});

test('Kommandozeile: verständliche Fehler – ohne den Schlüssel zu verraten', async () => {
  const leer = path.join(ordner, 'leer.txt');
  writeFileSync(leer, 'hier steht kein Schlüssel');
  const zwei = path.join(ordner, 'zwei.txt');
  writeFileSync(zwei, `${SCHLUESSEL}\n${neuerSchluessel()}`);
  for (const [argumente, erwartet] of [
    [['--schluessel', path.join(ordner, 'gibt-es-nicht.txt')], /konnte nicht gelesen werden/],
    [['--schluessel', leer], /kein Schul-Schlüssel gefunden/],
    [['--schluessel', zwei], /mehrere verschiedene Schlüssel/],
    [['--ausgabe', ordner], /Es fehlt die Angabe --schluessel/],
  ]) {
    const { code, ausgabe } = await kommandozeile(...argumente);
    assert.notEqual(code, 0);
    assert.match(ausgabe, erwartet);
    assert.ok(!ausgabe.includes(SCHLUESSEL));
  }
  const hilfe = await kommandozeile('--hilfe');
  assert.equal(hilfe.code, 0);
  assert.match(hilfe.ausgabe, /--schluessel/);
});

test('Einrichtungs-Seite: Der Knopf zum Ziehen trägt genau das Lesezeichen; ein Klick darauf zeigt nur den Hinweis', async () => {
  const fertig = await erzeugeLesezeichen({ schluessel: SCHLUESSEL });
  const html = einrichtungsSeite(fertig);
  assert.match(html, /Diese Seite enthält den Schul-Schlüssel/);
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const anfragen = [];
    await context.route('**/*', (route) => {
      if (route.request().url() === 'https://lehrkraft.example.org/einrichten') return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html });
      anfragen.push(route.request().url());
      return route.abort();
    });
    const hinweise = [];
    page.on('dialog', (d) => { hinweise.push(d.message()); d.accept().catch(() => {}); });
    await page.goto('https://lehrkraft.example.org/einrichten');
    assert.equal(await page.getAttribute('a.knopf', 'href'), fertig.url);
    await page.click('a.knopf');
    for (let i = 0; i < 100 && hinweise.length === 0; i++) await new Promise((r) => setTimeout(r, 30));
    assert.deepEqual(hinweise, [HINWEIS_FREMDE_SEITE]);
    assert.deepEqual(anfragen, []);
  } finally {
    await browser.close();
  }
});
