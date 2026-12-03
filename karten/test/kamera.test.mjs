// "Karte prüfen" mit der echten Kamera-Schnittstelle des Browsers (getUserMedia).
//
// Die übrigen Tests ersetzen die Kamera durch einen selbst gebauten Videostrom. Hier wird stattdessen die
// Ersatz-Kamera benutzt, die Chromium für Tests eingebaut hat: Der Browser liefert dann über den ganz
// normalen Weg (Anfrage an die Kamera, Geräteliste, Videostrom) ein vorgegebenes Bild.
// Das geht nur in Chromium; WebKit hat keine solche Ersatz-Kamera, die sich von außen steuern lässt.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

import * as original from '../../shared/bycs-karte.js';
import { MAX, starteTestServer, erstelleNetzwaechter, oeffneApp, ladeSchluessel, geheZu, qrPng } from './hilfe.mjs';

let server;
let ordner;
let waechter;

before(async () => {
  server = await starteTestServer();
  waechter = erstelleNetzwaechter(server.ursprung);
  // Hilfsdatei (ein kurzes Video) in einem eigenen Unterordner des Testordners; er wird am Ende wieder gelöscht
  ordner = mkdtempSync(join(fileURLToPath(new URL('.', import.meta.url)), '.tmp-kamera-'));
});
after(async () => {
  await server?.schliessen();
  if (ordner) rmSync(ordner, { recursive: true, force: true });
});

/** Aus einem Bild (PNG) ein kurzes Video im einfachen Format "Y4M" machen: das Bild mittig auf grauem Grund. */
function videoAusBild(png, breite = 640, hoehe = 480, bilder = 6) {
  const bild = PNG.sync.read(png);
  const kante = 400;
  const x0 = (breite - kante) / 2;
  const y0 = (hoehe - kante) / 2;
  const hell = Buffer.alloc(breite * hoehe, 150);
  for (let y = 0; y < kante; y++) for (let x = 0; x < kante; x++) {
    const i = (Math.floor(y * bild.height / kante) * bild.width + Math.floor(x * bild.width / kante)) * 4;
    hell[(y0 + y) * breite + x0 + x] = Math.round(0.299 * bild.data[i] + 0.587 * bild.data[i + 1] + 0.114 * bild.data[i + 2]);
  }
  const farbe = Buffer.alloc(breite * hoehe / 2, 128); // keine Farbe
  const einBild = Buffer.concat([Buffer.from('FRAME\n', 'latin1'), hell, farbe]);
  return Buffer.concat([Buffer.from(`YUV4MPEG2 W${breite} H${hoehe} F10:1 Ip A1:1 C420jpeg\n`, 'latin1'), ...Array.from({ length: bilder }, () => einBild)]);
}

test('Chromium mit eingebauter Ersatz-Kamera: Karte wird über die echte Kamera-Schnittstelle gelesen und entschlüsselt', async () => {
  const schluessel = original.neuerSchluessel();
  const video = join(ordner, 'karte.y4m');
  writeFileSync(video, videoAusBild(qrPng(await original.verschluesseln({ u: MAX.kennung, p: MAX.passwort }, schluessel))));

  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${video}`] });
  try {
    const { context, page, fehler } = await oeffneApp(browser, { url: server.url, waechter });
    await ladeSchluessel(page, schluessel);
    await geheZu(page, 'pruefen');
    assert.equal(await page.evaluate(() => /\[native code\]/.test(String(navigator.mediaDevices.getUserMedia))), true, 'die Kamera-Schnittstelle ist die echte des Browsers');

    await page.click('#pruefen-start');
    await page.waitForSelector('#pruefen-ergebnis[data-ergebnis="OK"]');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.kamera), 'an');
    assert.equal(await page.innerText('#pruefen-kennung'), MAX.kennung);
    assert.match(await page.innerText('#pruefen-passwort'), /^•+$/);
    assert.ok(!(await page.content()).includes(MAX.passwort));
    const bild = await page.$eval('#pruefen-video', (v) => ({ breite: v.videoWidth, hoehe: v.videoHeight, spuren: v.srcObject.getVideoTracks().length, ton: v.srcObject.getAudioTracks().length }));
    assert.ok(bild.breite > 0 && bild.hoehe > 0 && bild.spuren === 1);
    assert.equal(bild.ton, 0, 'es wird kein Ton angefordert');

    // stoppen: der Videostrom ist beendet und vom Bild getrennt
    const spur = await page.evaluateHandle(() => document.querySelector('#pruefen-video').srcObject.getVideoTracks()[0]);
    await page.click('#pruefen-stopp');
    assert.equal(await spur.evaluate((s) => s.readyState), 'ended');
    assert.equal(await page.$eval('#pruefen-video', (v) => v.srcObject), null);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.kamera), 'aus');
    assert.deepEqual(fehler, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('Chromium mit zwei Ersatz-Kameras: „Andere Kamera“ erscheint und wechselt wirklich das Gerät', async () => {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream=device-count=2', '--use-fake-ui-for-media-stream'] });
  try {
    const { context, page, fehler } = await oeffneApp(browser, { url: server.url, waechter });
    await geheZu(page, 'pruefen');
    assert.ok(await page.isHidden('#pruefen-wechseln'), 'vor dem Start ist der Knopf nicht zu sehen');
    await page.click('#pruefen-start');
    await page.waitForFunction(() => document.documentElement.dataset.kamera === 'an');
    const geraet = () => page.$eval('#pruefen-video', (v) => v.srcObject.getVideoTracks()[0].getSettings().deviceId);
    const kameras = await page.evaluate(async () => (await navigator.mediaDevices.enumerateDevices()).filter((g) => g.kind === 'videoinput').length);
    assert.equal(kameras, 2, 'der Browser meldet zwei Kameras');
    assert.ok(await page.isVisible('#pruefen-wechseln'));

    const erste = await geraet();
    const ersteSpur = await page.evaluateHandle(() => document.querySelector('#pruefen-video').srcObject.getVideoTracks()[0]);
    const wechsle = async () => {
      await page.click('#pruefen-wechseln');
      await page.waitForFunction(() => document.documentElement.dataset.kamera === 'an'); // während des Wechsels steht dort "startet"
    };
    await wechsle();
    const zweite = await geraet();
    assert.notEqual(zweite, erste, 'die andere Kamera ist jetzt aktiv');
    assert.equal(await ersteSpur.evaluate((s) => s.readyState), 'ended', 'die erste Kamera wurde dabei ausgeschaltet');
    // noch einmal wechseln führt zurück zur ersten
    await wechsle();
    assert.equal(await geraet(), erste);

    await page.click('#pruefen-stopp');
    assert.ok(await page.isHidden('#pruefen-wechseln'));
    assert.deepEqual(fehler, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('Auch in diesen Läufen hat keine Seite etwas anderes als die eigenen Dateien angefragt', () => {
  assert.deepEqual(waechter.fremde(), []);
  assert.ok(waechter.lokale().some((url) => url.endsWith('/vendor/jsQR.js')), 'der QR-Leser wurde aus dem eigenen Ordner geladen');
});
