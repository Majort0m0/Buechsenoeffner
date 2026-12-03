// ByCS-Login per Knopfdruck – Stufe 1 (Machbarkeitstest)
//
// Öffnet ein Browserfenster, meldet sich mit den Zugangsdaten aus "Bycs testzugang.txt"
// an und landet in der Lernplattform (oder mit --portal im ByCS-Dashboard).
//
//   node login-test.mjs              sichtbares Fenster, Ziel: Lernplattform
//   node login-test.mjs --portal     sichtbares Fenster, Ziel: Portal/Dashboard
//   node login-test.mjs --headless   ohne Fenster, nur Ergebnis melden
//
// Sicherheitsregeln dieses Skripts:
//   - Es gibt genau EINEN Anmeldeversuch. Bei einem Fehler wird abgebrochen und die
//     Meldung der Anmeldeseite angezeigt – kein automatisches Wiederholen (Kontosperre!).
//   - Zugangsdaten werden nur aus der Datei gelesen und nur an auth.bycs.de gesendet.
//   - Im Protokoll erscheinen keine Passwörter, Cookies oder Token.

import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const HEADLESS = args.includes('--headless');
const PORTAL = args.includes('--portal');
const CRED_FILE = args.find((a) => !a.startsWith('--')) ?? join(HERE, 'Bycs testzugang.txt');

const LOGIN_HOST = 'auth.bycs.de';
const TARGET = PORTAL
  ? { name: 'Portal', start: 'https://portal.bycs.de/api/oauth2/authorization/bycs_webportal', host: 'portal.bycs.de' }
  : { name: 'Lernplattform', start: 'https://lernplattform.bycs.de/', host: 'lernplattform.bycs.de' };

function readCredentials(file) {
  const text = readFileSync(file, 'utf8');
  const user = text.match(/^\s*Kennung\s*:\s*(.+?)\s*$/im)?.[1];
  const pass = text.match(/^\s*Passwort\s*:\s*(.+?)\s*$/im)?.[1];
  if (!user || !pass) throw new Error(`In "${file}" fehlen die Zeilen "Kennung: …" und "Passwort: …".`);
  return { user, pass };
}

const where = (page) => { try { const u = new URL(page.url()); return u.host + u.pathname; } catch { return '(unbekannt)'; } };

let browser;
let exitCode = 0;
try {
  const { user, pass } = readCredentials(CRED_FILE);
  console.log(`Ziel: ${TARGET.name} – melde "${user}" an …`);

  browser = await chromium.launch({ headless: HEADLESS });
  const context = await browser.newContext({ locale: 'de-DE', viewport: HEADLESS ? { width: 1280, height: 900 } : null });
  const page = await context.newPage();

  const t0 = Date.now();
  await page.goto(TARGET.start, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('#kc-form-login', { timeout: 30000 });

  // Nur ausfüllen, wenn wir wirklich auf der echten ByCS-Anmeldeseite sind.
  if (new URL(page.url()).host !== LOGIN_HOST) {
    throw new Error(`Unerwartete Anmeldeseite (${where(page)}) – Zugangsdaten werden nicht eingetragen.`);
  }

  const t1 = Date.now();
  await page.fill('#input-username', user);
  await page.fill('#input-password', pass);
  await page.click('#button-do-log-in');

  const outcome = await Promise.race([
    page.waitForURL((u) => u.host === TARGET.host && !u.pathname.startsWith('/api/'), { timeout: 60000 }).then(() => 'ok'),
    page.waitForSelector('[id^="input-error"], .alert-error, #kc-error-message, [role="alert"]', { timeout: 60000 }).then(() => 'fehler'),
    page.waitForSelector('#password-new, #kc-terms-text, #otp, #kc-otp-login-form, #kc-form-webauthn', { timeout: 60000 }).then(() => 'zwischenseite'),
  ]).catch(() => 'unklar');

  if (outcome === 'ok') {
    await page.waitForLoadState('load', { timeout: 30000 }).catch(() => {});
    const sek = (ms) => (ms / 1000).toFixed(1).replace('.', ',');
    console.log(`✔ Angemeldet: ${await page.title()}`);
    console.log(`  Seite: ${where(page)}`);
    console.log(`  Dauer: ${sek(t1 - t0)} s bis zum Formular, ${sek(Date.now() - t1)} s vom Absenden bis zum Ziel.`);
    if (!HEADLESS) {
      console.log('\nDas Browserfenster bleibt offen. Zum Beenden das Fenster schließen.');
      await new Promise((resolve) => { page.once('close', resolve); browser.once('disconnected', resolve); });
    }
  } else {
    exitCode = 1;
    const meldung = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[id^="input-error"], .alert-error, #kc-error-message, [role="alert"], h1'))
        .map((e) => e.innerText.trim()).filter(Boolean).slice(0, 4).join(' | ')).catch(() => '');
    const grund = { fehler: 'Die Anmeldeseite meldet einen Fehler.', zwischenseite: 'ByCS verlangt einen zusätzlichen Schritt (z. B. Passwort ändern, Nutzungsbedingungen, zweiter Faktor).', unklar: 'Das Ziel wurde nicht erreicht.' }[outcome];
    console.error(`✘ Nicht angemeldet. ${grund}`);
    console.error(`  Seite: ${where(page)}`);
    if (meldung) console.error(`  Meldung: ${meldung}`);
    console.error('  Es wird bewusst KEIN zweiter Versuch gestartet.');
    if (!HEADLESS) {
      console.error('\nDas Browserfenster bleibt zur Ansicht offen. Zum Beenden das Fenster schließen.');
      await new Promise((resolve) => { page.once('close', resolve); browser.once('disconnected', resolve); });
    }
  }
} catch (err) {
  exitCode = 1;
  console.error(`✘ Abbruch: ${String(err.message).split('\n')[0]}`);
} finally {
  await browser?.close().catch(() => {});
}
process.exit(exitCode);
