// Die Ablauf-Regeln des ByCS-Fensters – ohne Electron geprüft, mit nachgebauten Fenstern.
//
// Hier lässt sich die Reihenfolge der Ereignisse genau vorgeben (z. B. "ByCS antwortet, bevor die
// Rückmeldung des Ausfüllens da ist"). Die wichtigste Regel: Pro Karte wird die Anmeldeseite
// höchstens EINMAL ausgefüllt – egal, was danach geschieht. Dieselben Regeln prüft
// programm.test.mjs zusätzlich im echten Programm.

import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

import { anmeldeSkript } from '../../shared/login-fill.js';
import { BEISPIEL_KENNUNGEN, erstelleAnmeldung, istBeispielKonto } from '../src/main/anmeldung.js';
import { BEISPIEL_ZEILEN } from '../../karten/webapp/js/csv.js';
import { ZIELE } from '../src/main/regeln.js';

const MAX = Object.freeze({ u: 'max.muster', p: 'Geheim-1234' });
const ANMELDE_URL = 'https://auth.bycs.de/realms/bycs/protocol/openid-connect/auth?client_id=test';
const AKTION_URL = 'https://auth.bycs.de/realms/bycs/login-actions/authenticate?session_code=TEST&execution=E1&tab_id=T1';
const KURSE_URL = 'https://lernplattform.bycs.de/my/courses.php';
const ABGESCHICKT = Object.freeze({ ok: true, status: 'ABGESCHICKT', meldung: 'Anmeldung wurde abgeschickt.' });

const pause = (ms) => new Promise((fertig) => { setTimeout(fertig, ms); });
/** Lässt alle bereits angestoßenen Schritte des Programms zu Ende laufen. */
const durchatmen = async () => { for (let i = 0; i < 5; i++) await new Promise((fertig) => { setImmediate(fertig); }); };

// ---------- Nachbauten von Fenster, Seiteninhalt und Sitzung ----------

class NachbauInhalt extends EventEmitter {
  adresse = '';
  /** Jeder Aufruf des Ausfüll-Skripts: { code, antworte, lehneAb } – die Antwort gibt der Test. */
  skripte = [];
  leseAufrufe = 0;
  /** Was das reine Nachlesen auf der Seite vorfindet. */
  lage = { formular: true, fehler: '' };
  oeffner = null;

  getURL() { return this.adresse; }
  setWindowOpenHandler(funktion) { this.oeffner = funktion; }
  executeJavaScript(code) {
    return new Promise((antworte, lehneAb) => { this.skripte.push({ code, antworte, lehneAb }); });
  }
  async executeJavaScriptInIsolatedWorld() {
    this.leseAufrufe += 1;
    return this.lage;
  }
}

class NachbauFenster extends EventEmitter {
  webContents = new NachbauInhalt();
  zerstoert = false;
  geladen = [];

  constructor(einstellungen) {
    super();
    this.einstellungen = einstellungen;
  }
  isDestroyed() { return this.zerstoert; }
  destroy() {
    if (this.zerstoert) return;
    this.zerstoert = true;
    this.emit('closed');
  }
  loadURL(url) {
    this.geladen.push(url);
    return Promise.resolve();
  }
}

class NachbauSitzung {
  aufrufe = [];
  regeln = {};

  constructor(name) { this.name = name; }
  setPermissionRequestHandler(funktion) { this.regeln.anfrage = funktion; }
  setPermissionCheckHandler(funktion) { this.regeln.pruefung = funktion; }
  setDevicePermissionHandler(funktion) { this.regeln.geraet = funktion; }
  async closeAllConnections() { this.aufrufe.push('closeAllConnections'); }
  async clearStorageData() { this.aufrufe.push('clearStorageData'); }
  async clearCache() { this.aufrufe.push('clearCache'); }
  async clearAuthCache() { this.aufrufe.push('clearAuthCache'); }
  async clearHostResolverCache() { this.aufrufe.push('clearHostResolverCache'); }
  async clearCodeCaches() { this.aufrufe.push('clearCodeCaches'); }
  async clearData() { this.aufrufe.push('clearData'); }
}

/** Alle in einem Test angelegten Anmeldungen – werden danach beendet, damit keine Frist weiterläuft. */
const angelegt = [];
afterEach(async () => {
  for (const anmeldung of angelegt.splice(0)) await anmeldung.beende('BEENDEN');
});

function aufbau({ wartezeitMs, antwortFristMs } = {}) {
  const fenster = [];
  const sitzungen = [];
  const extern = [];
  const protokoll = [];
  const zaehler = { aenderungen: 0 };
  class Fenster extends NachbauFenster {
    constructor(einstellungen) {
      super(einstellungen);
      fenster.push(this);
    }
  }
  const session = {
    fromPartition(name) {
      const sitzung = new NachbauSitzung(name);
      sitzungen.push(sitzung);
      return sitzung;
    },
  };
  const anmeldung = erstelleAnmeldung({
    BrowserWindow: Fenster,
    session,
    umgebung: { fensterZeigen: false, oeffneExtern: (url) => { extern.push(url); } },
    beiAenderung: () => { zaehler.aenderungen += 1; },
    protokoll: (stichwort) => { protokoll.push(stichwort); },
    ...(wartezeitMs ? { wartezeitMs } : {}),
    ...(antwortFristMs ? { antwortFristMs } : {}),
  });
  angelegt.push(anmeldung);
  return { anmeldung, fenster, sitzungen, extern, protokoll, zaehler };
}

/** So, als hätte das Fenster eine neue Seite geöffnet (und – wenn gewünscht – fertig geladen). */
function zeige(inhalt, url, { fertig = true } = {}) {
  inhalt.adresse = url;
  inhalt.emit('did-navigate', {}, url);
  if (fertig) inhalt.emit('did-finish-load');
}

/** Startet eine Anmeldung und liefert den Seiteninhalt des ByCS-Fensters. */
function starte(a, ziel = ZIELE.lernplattform, { daten = { u: MAX.u, p: MAX.p }, ...opt } = {}) {
  a.anmeldung.starte(daten, ziel, opt);
  return a.fenster.at(-1).webContents;
}

// ---------- genau einmal ----------

test('Die Anmeldeseite wird genau einmal ausgefüllt – mit den Daten der Karte, die danach sofort verworfen sind', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  assert.deepEqual(a.fenster[0].geladen, ['https://lernplattform.bycs.de/']);
  assert.equal(a.anmeldung.einblick().datenImSpeicher, true, 'bis zur Anmeldeseite warten die Daten im Arbeitsspeicher');
  assert.equal(a.anmeldung.zustand().phase, 'LAEDT');

  zeige(inhalt, ANMELDE_URL);
  assert.equal(inhalt.skripte.length, 1);
  assert.equal(inhalt.skripte[0].code, anmeldeSkript(MAX.u, MAX.p), 'ausgeführt wird genau das gemeinsame Ausfüll-Skript');
  assert.equal(a.anmeldung.einblick().datenImSpeicher, false, 'schon während des Ausfüllens kennt die Anmeldung die Daten nicht mehr');

  // die Seite meldet sich noch mehrmals als "fertig geladen", bevor das Ergebnis da ist
  inhalt.emit('did-finish-load');
  inhalt.emit('did-finish-load');
  assert.equal(inhalt.skripte.length, 1);

  inhalt.skripte[0].antworte(ABGESCHICKT);
  await durchatmen();
  assert.equal(a.anmeldung.zustand().phase, 'ABGESCHICKT');
  inhalt.emit('did-finish-load');
  await durchatmen();
  assert.equal(inhalt.skripte.length, 1);

  zeige(inhalt, KURSE_URL);
  assert.deepEqual({ ...a.anmeldung.zustand(), meldung: undefined }, { offen: true, phase: 'ANGEMELDET', art: 'ok', meldung: undefined });
  assert.equal(inhalt.skripte.length, 1);
  assert.equal(inhalt.leseAufrufe, 0, 'bei einer gelungenen Anmeldung wird auf der Seite nichts weiter ausgeführt');
});

test('Falsches Passwort: Die Anmeldeseite erscheint erneut – Begründung, kein zweiter Versuch, auch später nie', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  inhalt.skripte[0].antworte(ABGESCHICKT);
  await durchatmen();

  inhalt.lage = { formular: true, fehler: 'Ungültige Kennung oder ungültiges Passwort.' };
  zeige(inhalt, AKTION_URL);
  await durchatmen();
  const stand = a.anmeldung.zustand();
  assert.equal(stand.phase, 'ABGELEHNT');
  assert.equal(stand.art, 'fehler');
  assert.match(stand.meldung, /nicht angenommen: „Ungültige Kennung oder ungültiges Passwort\.“/);
  assert.match(stand.meldung, /kein zweiter Versuch/);
  assert.equal(inhalt.skripte.length, 1);
  assert.equal(inhalt.leseAufrufe, 1, 'die erneut gezeigte Seite wird nur einmal nachgelesen');

  // Egal, was danach im Fenster geschieht: ausgefüllt wird nie wieder, die Begründung bleibt stehen.
  zeige(inhalt, ANMELDE_URL);
  zeige(inhalt, `${ANMELDE_URL}&nochmal=1`);
  inhalt.emit('did-finish-load');
  zeige(inhalt, KURSE_URL);
  zeige(inhalt, ANMELDE_URL);
  await durchatmen();
  assert.equal(inhalt.skripte.length, 1);
  assert.equal(a.anmeldung.zustand().phase, 'ABGELEHNT');
});

test('Ohne lesbare Fehlermeldung der Seite gibt es trotzdem eine verständliche Begründung', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  inhalt.skripte[0].antworte(ABGESCHICKT);
  await durchatmen();
  inhalt.lage = { formular: true, fehler: '' };
  zeige(inhalt, AKTION_URL);
  await durchatmen();
  assert.match(a.anmeldung.zustand().meldung, /nicht angenommen\. Vermutlich stimmen Kennung oder Passwort/);
});

/** Bis zur abgelehnten Anmeldung (ohne lesbare Meldung der Seite) und die Meldung im Startfenster liefern. */
async function abgelehntMeldung(opt, fehler = '') {
  const a = aufbau();
  const inhalt = starte(a, ZIELE.lernplattform, opt);
  zeige(inhalt, ANMELDE_URL);
  inhalt.skripte[0].antworte(ABGESCHICKT);
  await durchatmen();
  inhalt.lage = { formular: true, fehler };
  zeige(inhalt, AKTION_URL);
  await durchatmen();
  assert.equal(a.anmeldung.zustand().phase, 'ABGELEHNT');
  return a.anmeldung.zustand().meldung;
}

test('Bildzeichen-Anmeldung abgelehnt: die Meldung spricht von der PC-Liste, nicht von einer Karte', async () => {
  const meldung = await abgelehntMeldung({ herkunft: 'bildzeichen' });
  assert.match(meldung, /Kennung oder Passwort in der PC-Liste nicht \(mehr\)/);
  assert.doesNotMatch(meldung, /Karte/);
  assert.match(meldung, /kein zweiter Versuch/);
  assert.match(await abgelehntMeldung({}), /auf der Karte nicht \(mehr\)/, 'ohne Angabe: Karte');
});

test('Erfundenes Konto aus der Beispiel-Liste: klare Erklärung statt „Lehrkraft fragen“', async () => {
  for (const herkunft of ['karte', 'bildzeichen']) {
    const meldung = await abgelehntMeldung({ herkunft, daten: { u: 'Mia.Musterfrau ', p: 'Apfel-Wolke-27' } });
    assert.match(meldung, /frei erfundenes Konto aus der Beispiel-Liste/);
    assert.match(meldung, /echtes Konto/);
    assert.doesNotMatch(meldung, /Lehrkraft fragen/);
  }
  const mitSeite = await abgelehntMeldung({ daten: { u: 'tom.tester', p: 'Regen+Bogen7' } }, 'Ungültige Kennung oder ungültiges Passwort.');
  assert.match(mitSeite, /nicht angenommen: „Ungültige Kennung oder ungültiges Passwort\.“ Das ist ein frei erfundenes Konto/);
  assert.doesNotMatch(await abgelehntMeldung({ daten: { u: 'max.muster', p: 'x-1' } }), /Beispiel/);
});

test('Die Beispiel-Kennungen im Programm sind genau die der Beispiel-Liste im Kartengenerator', () => {
  const ausListe = BEISPIEL_ZEILEN.slice(1).map((z) => z[3].toLowerCase());
  assert.deepEqual([...BEISPIEL_KENNUNGEN].sort(), ausListe.sort());
  assert.equal(istBeispielKonto(' BEN.BEISPIEL '), true);
  assert.equal(istBeispielKonto('ben.beispiel2'), false);
  assert.equal(istBeispielKonto(undefined), false);
});

test('Text von der Internetseite wird gesäubert, bevor er im Startfenster erscheint', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  inhalt.skripte[0].antworte(ABGESCHICKT);
  await durchatmen();
  inhalt.lage = { formular: true, fehler: `  Konto\n\tgesperrt${String.fromCharCode(0, 7, 27)} ${'x'.repeat(500)}` };
  zeige(inhalt, AKTION_URL);
  await durchatmen();
  const { meldung } = a.anmeldung.zustand();
  assert.match(meldung, /„Konto gesperrt x+“/);
  assert.ok(![...meldung].some((zeichen) => zeichen.charCodeAt(0) < 0x20), 'keine Steuerzeichen und keine Zeilenumbrüche');
  assert.ok(meldung.length < 450, 'überlange Texte werden gekürzt');
});

// ---------- Reihenfolge der Ereignisse ----------

test('Wettlauf: ByCS antwortet schneller als die Rückmeldung des Ausfüllens – Erfolg wird trotzdem erkannt', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  zeige(inhalt, KURSE_URL); // die Antwort von ByCS ist schon da …
  assert.equal(a.anmeldung.zustand().phase, 'LAEDT');
  inhalt.skripte[0].antworte(ABGESCHICKT); // … erst jetzt meldet sich das Ausfüll-Skript
  await durchatmen();
  assert.equal(a.anmeldung.zustand().phase, 'ANGEMELDET');
  assert.equal(inhalt.skripte.length, 1);
  assert.equal(inhalt.leseAufrufe, 0);
});

test('Wettlauf: Auch eine Ablehnung wird erkannt, wenn sie vor der Rückmeldung des Ausfüllens eintrifft', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  inhalt.lage = { formular: true, fehler: 'Ungültige Kennung oder ungültiges Passwort.' };
  zeige(inhalt, AKTION_URL); // Anmeldeseite ist schon wieder da und fertig geladen
  await durchatmen();
  assert.equal(a.anmeldung.zustand().phase, 'LAEDT');
  assert.equal(inhalt.skripte.length, 1, 'die wieder erschienene Seite wird nicht ausgefüllt');

  inhalt.skripte[0].antworte(ABGESCHICKT);
  await durchatmen();
  assert.equal(a.anmeldung.zustand().phase, 'ABGELEHNT');
  assert.match(a.anmeldung.zustand().meldung, /Ungültige Kennung/);
  assert.equal(inhalt.skripte.length, 1);
  assert.equal(inhalt.leseAufrufe, 1);
});

test('Wettlauf: Die Antwort-Seite lädt noch, wenn die Rückmeldung kommt – bewertet wird sie, sobald sie fertig ist', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  inhalt.lage = { formular: true, fehler: 'Ungültige Kennung oder ungültiges Passwort.' };
  zeige(inhalt, AKTION_URL, { fertig: false });
  inhalt.skripte[0].antworte(ABGESCHICKT);
  await durchatmen();
  assert.equal(a.anmeldung.zustand().phase, 'ABGESCHICKT');
  assert.equal(inhalt.leseAufrufe, 0, 'eine halb geladene Seite wird noch nicht bewertet');

  inhalt.emit('did-finish-load');
  await durchatmen();
  assert.equal(a.anmeldung.zustand().phase, 'ABGELEHNT');
  assert.equal(inhalt.leseAufrufe, 1);
  assert.equal(inhalt.skripte.length, 1);
});

test('ByCS verlangt nach dem Abschicken noch etwas (Seite des Anmeldedienstes ohne Anmeldeformular): Hinweis statt Fehler', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  inhalt.skripte[0].antworte(ABGESCHICKT);
  await durchatmen();
  inhalt.lage = { formular: false, fehler: '' };
  zeige(inhalt, 'https://auth.bycs.de/realms/bycs/login-actions/required-action?execution=UPDATE_PASSWORD');
  await durchatmen();
  assert.deepEqual([a.anmeldung.zustand().phase, a.anmeldung.zustand().art], ['ZWISCHENSCHRITT', 'info']);
  // danach geht es weiter zur Lernplattform
  zeige(inhalt, KURSE_URL);
  assert.equal(a.anmeldung.zustand().phase, 'ANGEMELDET');
  assert.equal(inhalt.skripte.length, 1);
});

test('Nach dem Abschicken eine Fehlerseite von ByCS (ohne Anmeldeformular): Fehler mit dem Text der Seite, kein zweiter Versuch', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  inhalt.skripte[0].antworte(ABGESCHICKT);
  await durchatmen();
  inhalt.lage = { formular: false, fehler: 'Die Sitzung ist abgelaufen.' };
  zeige(inhalt, AKTION_URL);
  await durchatmen();
  const stand = a.anmeldung.zustand();
  assert.deepEqual([stand.phase, stand.art], ['FEHLER', 'fehler'], 'eine Fehlerseite ist kein harmloser Zwischenschritt');
  assert.match(stand.meldung, /Nach dem Abschicken zeigte ByCS eine Fehlermeldung: „Die Sitzung ist abgelaufen\.“/);
  assert.match(stand.meldung, /nicht noch einmal ab/);
  assert.match(stand.meldung, /„ByCS-Fenster schließen“/);
  // auch eine danach erscheinende Anmeldeseite wird nicht ausgefüllt
  inhalt.lage = { formular: true, fehler: '' };
  zeige(inhalt, ANMELDE_URL);
  await durchatmen();
  assert.equal(inhalt.skripte.length, 1);
  assert.equal(a.anmeldung.zustand().phase, 'FEHLER');
});

test('Bleibt die Antwort nach dem Abschicken aus, steht nach der Frist ein Hinweis da – abgeschickt wird nichts mehr', async () => {
  const a = aufbau({ antwortFristMs: 40 });
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  inhalt.skripte[0].antworte(ABGESCHICKT);
  await durchatmen();
  assert.equal(a.anmeldung.zustand().phase, 'ABGESCHICKT');
  await pause(120);
  const stand = a.anmeldung.zustand();
  assert.deepEqual([stand.phase, stand.art], ['KEINE_ANTWORT', 'hinweis']);
  assert.match(stand.meldung, /noch nicht geantwortet.*im ByCS-Fenster nachsehen.*nicht noch einmal ab/);
  // kommt die Antwort doch noch, wird sie erkannt
  zeige(inhalt, KURSE_URL);
  assert.equal(a.anmeldung.zustand().phase, 'ANGEMELDET');
  assert.equal(inhalt.skripte.length, 1);
});

test('Auch nach der Frist wird eine Ablehnung noch erkannt (und nicht erneut ausgefüllt)', async () => {
  const a = aufbau({ antwortFristMs: 30 });
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  inhalt.skripte[0].antworte(ABGESCHICKT);
  await pause(90);
  assert.equal(a.anmeldung.zustand().phase, 'KEINE_ANTWORT');
  inhalt.lage = { formular: true, fehler: 'Ungültige Kennung oder ungültiges Passwort.' };
  zeige(inhalt, AKTION_URL);
  await durchatmen();
  assert.equal(a.anmeldung.zustand().phase, 'ABGELEHNT');
  assert.equal(inhalt.skripte.length, 1);
});

test('Die Antwort-Frist läuft nicht weiter, wenn die Anmeldung schon entschieden oder beendet ist', async () => {
  const a = aufbau({ antwortFristMs: 30 });
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  inhalt.skripte[0].antworte(ABGESCHICKT);
  await durchatmen();
  zeige(inhalt, KURSE_URL);
  await pause(90);
  assert.equal(a.anmeldung.zustand().phase, 'ANGEMELDET');
});

// ---------- wo ausgefüllt wird ----------

test('Seiten auf anderen Rechnern werden nie ausgefüllt – die Daten warten weiter auf die echte Anmeldeseite', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  for (const url of [
    'https://lernplattform.bycs.de/login/index.php',
    'https://portal.bycs.de/',
    'https://auth-test.bycs.de/realms/bycs/anmeldung',
    'https://xauth.bycs.de/realms/bycs',
    'https://auth.bycs.de.example.org/realms/bycs',
    'https://auth.bycs.de:8443/realms/bycs',
    'http://auth.bycs.de/realms/bycs',
    'blob:https://auth.bycs.de/3f0c9a52-1111-2222-3333-444455556666',
    'about:blank',
  ]) {
    inhalt.adresse = url;
    inhalt.emit('did-finish-load');
    await durchatmen();
    assert.equal(inhalt.skripte.length, 0, url);
  }
  assert.equal(a.anmeldung.einblick().datenImSpeicher, true);
  assert.equal(a.anmeldung.zustand().phase, 'LAEDT');

  zeige(inhalt, ANMELDE_URL);
  assert.equal(inhalt.skripte.length, 1);
});

for (const [name, ergebnis, erwartet] of [
  ['die Seite zeigte schon einen Fehler', { ok: false, status: 'FEHLER_ANGEZEIGT', meldung: 'Ihr Konto ist vorübergehend gesperrt.' }, /zeigte bereits eine Fehlermeldung: „Ihr Konto ist vorübergehend gesperrt\.“.*nichts abgeschickt/],
  ['kein Formular gefunden', { ok: false, status: 'KEIN_FORMULAR', meldung: 'x' }, /kein Anmeldeformular gefunden/],
  ['nicht die echte Anmeldeseite', { ok: false, status: 'FALSCHE_SEITE', meldung: 'x' }, /nicht die echte ByCS-Anmeldeseite/],
  ['Fehler im Skript', { ok: false, status: 'SKRIPTFEHLER', meldung: 'TypeError: x' }, /Ausfüllen der Anmeldeseite hat nicht funktioniert/],
  ['unverständliche Antwort', 'irgendwas', /Ausfüllen der Anmeldeseite hat nicht funktioniert/],
  ['gar keine Antwort', undefined, /Ausfüllen der Anmeldeseite hat nicht funktioniert/],
  ['"ok" ohne passenden Status', { ok: true, status: 'ETWAS_ANDERES' }, /Ausfüllen der Anmeldeseite hat nicht funktioniert/],
]) {
  test(`Kein Abschicken (${name}): Begründung im Startfenster – und kein zweiter Versuch`, async () => {
    const a = aufbau();
    const inhalt = starte(a);
    zeige(inhalt, ANMELDE_URL);
    inhalt.skripte[0].antworte(ergebnis);
    await durchatmen();
    const stand = a.anmeldung.zustand();
    assert.deepEqual([stand.phase, stand.art], ['FEHLER', 'fehler']);
    assert.match(stand.meldung, erwartet);
    assert.match(stand.meldung, /kein zweiter Versuch/);
    // technische Einzelheiten aus dem Skript erscheinen nicht
    assert.ok(!stand.meldung.includes('TypeError'));

    zeige(inhalt, ANMELDE_URL);
    zeige(inhalt, AKTION_URL);
    await durchatmen();
    assert.equal(inhalt.skripte.length, 1);
    assert.equal(a.anmeldung.zustand().phase, 'FEHLER', 'die Begründung bleibt stehen');
    assert.equal(a.anmeldung.einblick().datenImSpeicher, false);
  });
}

test('Die Seite war schon abgeschickt (Markierung der gemeinsamen Ausfüll-Regeln): ruhiger Hinweis, nichts noch einmal', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  inhalt.skripte[0].antworte({ ok: false, status: 'SCHON_ABGESCHICKT', meldung: 'Die Anmeldung wurde auf dieser Seite schon einmal abgeschickt.' });
  await durchatmen();
  const stand = a.anmeldung.zustand();
  assert.deepEqual([stand.phase, stand.art], ['FEHLER', 'hinweis'], 'ein Hinweis, kein Alarm');
  assert.match(stand.meldung, /schon abgeschickt worden.*nicht noch einmal ab.*nachsehen, ob die Anmeldung geklappt hat/);
  assert.ok(!/gesperrt|Fehler/i.test(stand.meldung), 'ruhig formuliert');
  assert.equal(a.anmeldung.einblick().datenImSpeicher, false);
  assert.ok(a.protokoll.includes('Anmeldung 1: nicht abgeschickt (SCHON_ABGESCHICKT)'));
  zeige(inhalt, ANMELDE_URL);
  zeige(inhalt, AKTION_URL);
  await durchatmen();
  assert.equal(inhalt.skripte.length, 1, 'kein zweiter Versuch');
  assert.equal(a.anmeldung.zustand().phase, 'FEHLER');
});

test('Lässt sich das Skript gar nicht ausführen, gilt das ebenfalls als der eine Versuch', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  inhalt.skripte[0].lehneAb(new Error('Script failed to execute'));
  await durchatmen();
  assert.equal(a.anmeldung.zustand().phase, 'FEHLER');
  zeige(inhalt, ANMELDE_URL);
  await durchatmen();
  assert.equal(inhalt.skripte.length, 1);
});

// ---------- Daten warten nicht ewig ----------

test('Erscheint die Anmeldeseite nicht rechtzeitig, werden die Daten verworfen – später wird nichts mehr ausgefüllt', async () => {
  const a = aufbau({ wartezeitMs: 40 });
  const inhalt = starte(a);
  zeige(inhalt, 'https://lernplattform.bycs.de/');
  assert.equal(a.anmeldung.einblick().datenImSpeicher, true);
  await pause(120);
  assert.equal(a.anmeldung.zustand().phase, 'FEHLER');
  assert.match(a.anmeldung.zustand().meldung, /nicht rechtzeitig erschienen.*verworfen/);
  assert.equal(a.anmeldung.einblick().datenImSpeicher, false);
  zeige(inhalt, ANMELDE_URL);
  await durchatmen();
  assert.equal(inhalt.skripte.length, 0);
});

test('Ist die Anmeldeseite rechtzeitig da, läuft später keine Frist mehr ab', async () => {
  const a = aufbau({ wartezeitMs: 40 });
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  inhalt.skripte[0].antworte(ABGESCHICKT);
  await durchatmen();
  zeige(inhalt, KURSE_URL);
  await pause(120);
  assert.equal(a.anmeldung.zustand().phase, 'ANGEMELDET');
});

test('Lädt die Seite nicht (kein Internet), werden die Daten verworfen; abgebrochene und eingebettete Ladevorgänge zählen nicht', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  inhalt.emit('did-fail-load', {}, -3, 'ERR_ABORTED', 'https://lernplattform.bycs.de/', true);
  inhalt.emit('did-fail-load', {}, -106, 'ERR_INTERNET_DISCONNECTED', 'https://werbung.example.org/', false);
  assert.equal(a.anmeldung.zustand().phase, 'LAEDT');
  assert.equal(a.anmeldung.einblick().datenImSpeicher, true);

  inhalt.emit('did-fail-load', {}, -106, 'ERR_INTERNET_DISCONNECTED', 'https://lernplattform.bycs.de/', true);
  assert.equal(a.anmeldung.zustand().phase, 'FEHLER');
  assert.match(a.anmeldung.zustand().meldung, /konnte nicht geladen werden.*Internetverbindung/);
  assert.equal(a.anmeldung.einblick().datenImSpeicher, false);
  zeige(inhalt, ANMELDE_URL);
  await durchatmen();
  assert.equal(inhalt.skripte.length, 0, 'auch wenn die Anmeldeseite später doch noch kommt');
});

test('Stürzt die Seite ab, werden die Daten verworfen', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  inhalt.emit('render-process-gone', {}, { reason: 'crashed' });
  assert.equal(a.anmeldung.zustand().phase, 'FEHLER');
  assert.equal(a.anmeldung.einblick().datenImSpeicher, false);
  zeige(inhalt, ANMELDE_URL);
  await durchatmen();
  assert.equal(inhalt.skripte.length, 0);
});

// ---------- Abmelden und frische Sitzung ----------

test('Abmelden schließt das Fenster und löscht die Daten der Sitzung; die nächste Karte bekommt eine neue, nicht gespeicherte Sitzung', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  inhalt.skripte[0].antworte(ABGESCHICKT);
  await durchatmen();
  zeige(inhalt, KURSE_URL);

  assert.equal(await a.anmeldung.beende('ABMELDEN'), true);
  assert.equal(a.fenster[0].zerstoert, true);
  assert.deepEqual(a.sitzungen[0].aufrufe, ['closeAllConnections', 'clearStorageData', 'clearCache', 'clearAuthCache', 'clearHostResolverCache', 'clearCodeCaches', 'clearData']);
  const stand = a.anmeldung.zustand();
  assert.deepEqual([stand.offen, stand.phase, stand.art], [false, 'KEINE', 'info']);
  assert.match(stand.meldung, /Abgemeldet.*gelöscht/);
  assert.equal(await a.anmeldung.beende('ABMELDEN'), false, 'noch einmal abmelden schadet nicht');

  const zweiter = starte(a);
  assert.equal(a.sitzungen.length, 2);
  assert.notEqual(a.sitzungen[1].name, a.sitzungen[0].name);
  for (const sitzung of a.sitzungen) {
    assert.match(sitzung.name, /^bycs-scan-[0-9a-z]+-[0-9a-f]{16}$/);
    assert.ok(!sitzung.name.startsWith('persist:'), 'ohne "persist:" lebt die Sitzung nur im Arbeitsspeicher');
  }
  assert.equal(a.fenster[1].einstellungen.webPreferences.session, a.sitzungen[1], 'das neue Fenster benutzt die neue Sitzung');
  assert.equal(a.anmeldung.einblick().nr, 2);
  assert.equal(a.anmeldung.einblick().datenImSpeicher, true);
  // Seiten, die nach dem Abmelden noch Ereignisse des alten Fensters melden, bewirken nichts mehr
  zeige(inhalt, ANMELDE_URL);
  await durchatmen();
  assert.equal(inhalt.skripte.length, 1);
  assert.equal(zweiter.skripte.length, 0);
});

test('Wird das ByCS-Fenster geschlossen, während das Ausfüllen noch läuft, bleibt es beim Abmelden', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  a.fenster[0].destroy(); // Fenster von Hand geschlossen
  await durchatmen();
  assert.equal(a.anmeldung.zustand().offen, false);
  assert.match(a.anmeldung.zustand().meldung, /ByCS-Fenster wurde geschlossen/);
  inhalt.skripte[0].antworte(ABGESCHICKT);
  await durchatmen();
  assert.deepEqual([a.anmeldung.zustand().offen, a.anmeldung.zustand().phase], [false, 'KEINE']);
  assert.ok(a.sitzungen[0].aufrufe.includes('clearStorageData'));
});

test('Es gibt immer nur ein ByCS-Fenster; unvollständige Daten und fremde Ziele werden gar nicht erst geöffnet', () => {
  const a = aufbau();
  for (const [daten, ziel] of [
    [{ u: '', p: 'x' }, ZIELE.lernplattform],
    [{ u: 'x', p: '' }, ZIELE.lernplattform],
    [{ u: 'x' }, ZIELE.lernplattform],
    [null, ZIELE.lernplattform],
    [{ u: 'x', p: 'y' }, { url: 'https://example.org/', name: 'fremd' }],
    [{ u: 'x', p: 'y' }, { url: 'http://lernplattform.bycs.de/', name: 'ohne https' }],
    [{ u: 'x', p: 'y' }, undefined],
  ]) {
    assert.throws(() => a.anmeldung.starte(daten, ziel));
  }
  assert.equal(a.fenster.length, 0);
  assert.equal(a.sitzungen.length, 0);

  starte(a);
  assert.throws(() => a.anmeldung.starte({ u: 'erika.beispiel', p: 'Auch-Geheim-5678' }, ZIELE.lernplattform), /bereits ein ByCS-Fenster/);
  assert.equal(a.fenster.length, 1);
});

test('Das ByCS-Fenster bekommt kein Vorab-Skript und keinen Zugriff auf Node', () => {
  const a = aufbau();
  starte(a, ZIELE.portal);
  assert.deepEqual(a.fenster[0].geladen, ['https://portal.bycs.de/']);
  const e = a.fenster[0].einstellungen.webPreferences;
  assert.equal(e.preload, undefined);
  assert.deepEqual(
    [e.sandbox, e.contextIsolation, e.nodeIntegration, e.nodeIntegrationInSubFrames, e.nodeIntegrationInWorker, e.webSecurity, e.allowRunningInsecureContent, e.webviewTag, e.devTools],
    [true, true, false, false, false, true, false, false, false],
  );
  assert.equal(a.fenster[0].einstellungen.show, false, 'im Prüfbetrieb bleibt das Fenster unsichtbar');
});

// ---------- Navigation ----------

const ereignis = (url, istHauptrahmen = true) => ({ url, isMainFrame: istHauptrahmen, verhindert: false, preventDefault() { this.verhindert = true; } });

test('Navigation: ByCS bleibt im Fenster, andere Internetseiten gehen an den Browser, alles Übrige wird verworfen', () => {
  const a = aufbau();
  const inhalt = starte(a);

  const bycs = ereignis('https://mebis.bycs.de/seite');
  inhalt.emit('will-navigate', bycs, bycs.url);
  assert.equal(bycs.verhindert, false);

  const fremd = ereignis('https://example.org/fremd');
  inhalt.emit('will-navigate', fremd, fremd.url);
  assert.equal(fremd.verhindert, true);

  const ohneHttps = ereignis('http://lernplattform.bycs.de/unverschluesselt');
  inhalt.emit('will-navigate', ohneHttps, ohneHttps.url);
  assert.equal(ohneHttps.verhindert, true);

  for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,x', 'bycs-app://start/index.html', 'ms-settings:privacy-webcam']) {
    const sonder = ereignis(url);
    inhalt.emit('will-navigate', sonder, sonder.url);
    assert.equal(sonder.verhindert, true, url);
  }

  const umleitung = ereignis('https://example.org/umgeleitet');
  inhalt.emit('will-redirect', umleitung, umleitung.url, false, true);
  assert.equal(umleitung.verhindert, true);

  // eingebettete Inhalte innerhalb einer ByCS-Seite (z. B. ein Video) dürfen von woanders kommen
  const eingebettet = ereignis('https://video.example.org/embed/1', false);
  inhalt.emit('will-redirect', eingebettet, eingebettet.url, false, false);
  assert.equal(eingebettet.verhindert, false);

  assert.deepEqual(a.extern, ['https://example.org/fremd', 'http://lernplattform.bycs.de/unverschluesselt', 'https://example.org/umgeleitet']);
});

test('Neue Fenster: nur für ByCS-Seiten – mit denselben strengen Einstellungen; höchstens fünf Übergaben an den Browser in zehn Sekunden', () => {
  const a = aufbau();
  const inhalt = starte(a);

  const erlaubt = inhalt.oeffner({ url: 'https://drive.bycs.de/neues-fenster' });
  assert.equal(erlaubt.action, 'allow');
  const e = erlaubt.overrideBrowserWindowOptions.webPreferences;
  assert.deepEqual([e.preload, e.sandbox, e.contextIsolation, e.nodeIntegration, e.devTools], [undefined, true, true, false, false]);
  assert.equal(erlaubt.overrideBrowserWindowOptions.show, false);

  for (const url of ['about:blank', 'file:///etc/hosts', 'bycs-app://start/index.html', 'javascript:alert(1)', '']) {
    assert.deepEqual(inhalt.oeffner({ url }), { action: 'deny' }, url);
  }
  assert.deepEqual(a.extern, []);

  for (let i = 0; i < 12; i++) assert.deepEqual(inhalt.oeffner({ url: `https://example.org/werbung-${i}` }), { action: 'deny' });
  assert.deepEqual(a.extern, [0, 1, 2, 3, 4].map((i) => `https://example.org/werbung-${i}`));
});

test('Ein zusätzliches ByCS-Fenster gehört zur Anmeldung: gleiche Regeln, wird beim Abmelden mit geschlossen', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  const kind = new NachbauFenster({});
  inhalt.emit('did-create-window', kind, { url: 'https://drive.bycs.de/neues-fenster' });
  assert.equal(a.anmeldung.einblick().fenster, 2);
  assert.equal(a.anmeldung.gehoertDazu(kind), true);

  const fremd = ereignis('https://example.org/aus-dem-zweiten-fenster');
  kind.webContents.emit('will-navigate', fremd, fremd.url);
  assert.equal(fremd.verhindert, true);
  assert.deepEqual(kind.webContents.oeffner({ url: 'https://example.org/noch-eins' }), { action: 'deny' });

  // im zusätzlichen Fenster wird nie ausgefüllt – auch nicht auf der Anmeldeseite
  zeige(kind.webContents, ANMELDE_URL);
  await durchatmen();
  assert.equal(kind.webContents.skripte.length, 0);

  await a.anmeldung.beende('ABMELDEN');
  assert.equal(kind.zerstoert, true);
  assert.equal(a.fenster[0].zerstoert, true);

  // ein Fenster, das erst nach dem Abmelden entsteht, wird sofort wieder geschlossen
  const spaet = new NachbauFenster({});
  inhalt.emit('did-create-window', spaet, {});
  assert.equal(spaet.zerstoert, true);
});

test('Sicherheitsnetz: Landet trotz allem eine fremde Seite im Fenster, wird es geschlossen', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  zeige(inhalt, 'about:blank'); // leere Seite: harmlos
  zeige(inhalt, 'blob:https://lernplattform.bycs.de/3f0c9a52-1111-2222-3333-444455556666'); // von ByCS selbst erzeugt
  assert.equal(a.anmeldung.zustand().offen, true);

  zeige(inhalt, 'https://example.org/direkt');
  await durchatmen();
  const stand = a.anmeldung.zustand();
  assert.deepEqual([stand.offen, stand.art], [false, 'fehler']);
  assert.match(stand.meldung, /außerhalb von ByCS/);
  assert.equal(a.fenster[0].zerstoert, true);
  assert.equal(a.anmeldung.einblick(), null);
});

// ---------- Berechtigungen und Protokoll ----------

test('Die Sitzung des ByCS-Fensters gibt Internetseiten weder Kamera noch Mikrofon, Standort oder Geräte', () => {
  const a = aufbau();
  starte(a);
  const { regeln } = a.sitzungen[0];
  for (const berechtigung of ['media', 'geolocation', 'notifications', 'display-capture', 'clipboard-read', 'openExternal', 'hid', 'usb', 'serial']) {
    let antwort = null;
    regeln.anfrage(null, berechtigung, (erlaubt) => { antwort = erlaubt; }, { mediaTypes: ['video'] });
    assert.equal(antwort, false, berechtigung);
    assert.equal(regeln.pruefung(null, berechtigung, 'https://lernplattform.bycs.de', { mediaType: 'video' }), false, berechtigung);
  }
  assert.equal(regeln.geraet({ deviceType: 'usb' }), false);
  assert.equal(regeln.pruefung(null, 'fullscreen'), true, 'Harmloses wie Vollbild bleibt möglich');
});

test('Ins Protokoll kommen nur feste Stichworte – keine Zugangsdaten, keine Adressen, keine Seitentexte', async () => {
  const a = aufbau();
  const inhalt = starte(a);
  zeige(inhalt, ANMELDE_URL);
  inhalt.skripte[0].antworte(ABGESCHICKT);
  await durchatmen();
  inhalt.lage = { formular: true, fehler: 'Geheimer Seitentext 4711' };
  zeige(inhalt, AKTION_URL);
  await durchatmen();
  const fremd = ereignis('https://example.org/fremd?geheim=1');
  inhalt.emit('will-navigate', fremd, fremd.url);
  await a.anmeldung.beende('ABMELDEN');

  const b = aufbau();
  const inhaltB = starte(b);
  zeige(inhaltB, ANMELDE_URL);
  inhaltB.skripte[0].antworte({ ok: false, status: `BOESE ${MAX.p}`, meldung: MAX.p });
  await durchatmen();

  const alles = [...a.protokoll, ...b.protokoll];
  assert.ok(alles.length >= 6);
  assert.ok(a.protokoll.includes('Anmeldung 1: ABGESCHICKT'));
  assert.ok(a.protokoll.includes('Anmeldung 1: ABGELEHNT'));
  assert.ok(b.protokoll.includes('Anmeldung 1: nicht abgeschickt (UNBEKANNT)'), 'ein unerwarteter Status wird nicht wörtlich mitgeschrieben');
  for (const zeile of alles) {
    assert.match(zeile, /^[A-Za-zÄÖÜäöüß0-9 :()_–-]+$/, zeile);
    for (const verboten of [MAX.u, MAX.p, 'example.org', 'auth.bycs.de', 'session_code', 'Geheimer Seitentext']) {
      assert.ok(!zeile.includes(verboten), zeile);
    }
  }
});
