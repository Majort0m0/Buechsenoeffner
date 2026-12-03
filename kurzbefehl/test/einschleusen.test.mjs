// Sicherheits-Tests: Ein böswillig gestalteter QR-Code darf in der Anmeldeseite keinen eigenen
// Programmcode ausführen können.
//
// Hintergrund: Die Kurzbefehle-App setzt den Inhalt einer Variable WORTWÖRTLICH in den Text des
// Skripts ein. Der Kurzbefehl setzt deshalb nie etwas von der Kamera direkt ein, sondern nur die
// Base64-Fassung des Fotos – und zwar zwischen schräge Anführungszeichen. Den Inhalt des QR-Codes liest
// das Skript erst zur Laufzeit aus dem Bild und behandelt ihn nur als Daten. Beides wird hier mit vielen
// feindlichen Texten geprüft, anhand der fertig gebauten Kurzbefehl-Datei:
//   - der Text steht als QR-Code auf einer fotografierten Karte (so käme ein Angriff wirklich an),
//   - der Text ist der rohe Inhalt der „Bilddatei“ (schlimmer, als es je kommen kann – die Datei stammt
//     aus der Kamera und wird vorher noch in ein JPEG umgewandelt).
//
// Kein Test berührt den echten ByCS-Server. Schlüssel und Zugangsdaten sind erfunden.

import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, webkit } from 'playwright';

import { neuerSchluessel, verschluesseln } from '../../shared/bycs-karte.js';
import { erzeugeInhalte } from '../build-kurzbefehl.mjs';
import { AKTION, UUID, pruefeKurzbefehl } from '../lib/kurzbefehl.mjs';
import { MARKE_KARTE, teileAnKartenMarke } from '../lib/skript.mjs';
import { oeffneFotolabor } from './fotolabor.mjs';
import { base64WieKurzbefehle, hatPlutil, leseMeldungen, liesPlist, oeffneSeite, spieleKurzbefehl } from './hilfen.mjs';

const MELDUNG = leseMeldungen();
const SCHLUESSEL = neuerSchluessel();
const INHALTE = await erzeugeInhalte({ schluessel: SCHLUESSEL });

// Der Kurzbefehl so, wie er in der Datei steht: geschrieben, mit dem macOS-Werkzeug plutil wieder gelesen.
// (Ohne plutil – also nicht auf einem Mac – wird die Datenstruktur direkt verwendet.)
function ausDatei() {
  if (!hatPlutil) return JSON.parse(JSON.stringify(INHALTE.kurzbefehl));
  const ordner = mkdtempSync(path.join(tmpdir(), 'bycs-kurzbefehl-'));
  try {
    const datei = path.join(ordner, 'Test.shortcut');
    writeFileSync(datei, INHALTE.plist, { mode: 0o600 });
    return liesPlist(datei);
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
}
const KURZBEFEHL = ausDatei();

// Was ein Angreifer erreichen will: eigenen Code in der Anmeldeseite ausführen.
const ANGRIFF = "window.__gehackt=1;document.title='GEHACKT';completion('GEHACKT');";
const FEINDLICH = [
  ['schräges Anführungszeichen', '`;' + ANGRIFF + '//'],
  ['einfaches Anführungszeichen', "';" + ANGRIFF + '//'],
  ['doppeltes Anführungszeichen', '";' + ANGRIFF + '//'],
  ['Einsetz-Schreibweise ${…}', '${window.__gehackt=1}'],
  ['Einsetz-Schreibweise mit Aufruf', '${completion("GEHACKT")}'],
  ['Rückstrich vor dem Anführungszeichen', '\\`;' + ANGRIFF + '//'],
  ['doppelter Rückstrich', '\\\\`;' + ANGRIFF + '//'],
  ['Rückstrich am Ende', 'abc\\'],
  ['Zeilenumbruch', '\n`;' + ANGRIFF + '\n//'],
  ['Wagenrücklauf und Zeilenumbruch', '\r\n`;\r\n' + ANGRIFF + '\r\n'],
  ['Unicode-Zeilentrenner U+2028', '\u2028`;' + ANGRIFF + '\u2028//'],
  ['Unicode-Absatztrenner U+2029', '\u2029`;' + ANGRIFF + '\u2029//'],
  ['schließendes script-Tag', '</script><script>' + ANGRIFF + '</script>'],
  ['HTML-Kommentar', '<!--`;' + ANGRIFF + '-->'],
  ['Kommentar-Ende', '*/`;' + ANGRIFF + '/*'],
  ['Unicode-Schreibweise des Anführungszeichens', '\\u0060;' + ANGRIFF + '//'],
  ['Hex-Schreibweise des Anführungszeichens', '\\x60;' + ANGRIFF + '//'],
  ['Null-Zeichen', '\u0000`;' + ANGRIFF + '//'],
  ['Steuer- und Richtungszeichen', '\u202E\u200B\u0008\u001B`;' + ANGRIFF + '//'],
  ['Platzhalter-Zeichen der Kurzbefehle-App', '\uFFFC`;' + ANGRIFF + '//'],
  ['die Marke aus der Vorlage', MARKE_KARTE + '`;' + ANGRIFF + '//'],
  ['Karten-Vorspann plus Angriff', 'BYCS1:`;' + ANGRIFF + '//'],
  ['Karten-Vorspann, Zeilenumbruch, Angriff', 'BYCS1:AAAA\n`;' + ANGRIFF + '//'],
  ['Emoji und halbes Zeichenpaar', '🙂\uD83D`;' + ANGRIFF + '//'],
  ['Text, der selbst wie Base64 aussieht', Buffer.from('`;' + ANGRIFF + '//').toString('base64')],
  ['alles zusammen', '\'"`\\\n\r\u2028\u2029${}</script>*/-->`;' + ANGRIFF + '//'],
  ['sehr langer Text', ('`;' + ANGRIFF + '//\n').repeat(300)],
];

// Reproduzierbarer Zufall, damit ein Fehlschlag sich wiederholen lässt.
function zufallsTexte(anzahl, saat) {
  let a = saat >>> 0;
  const zufall = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const bausteine = ['`', "'", '"', '\\', '$', '{', '}', '${', '\n', '\r', '\u2028', '\u2029', '</script>', '<!--', '*/', '//', ';', ANGRIFF, 'BYCS1:', '\u0000', '\uFFFC', '=', '+', '/', ' ', 'A', 'z', '0', 'ä', '€', '🙂', '\uD800', '\\u0060', '\\x60', '%60', '&#96;'];
  return Array.from({ length: anzahl }, () => Array.from({ length: 1 + Math.floor(zufall() * 24) }, () => bausteine[Math.floor(zufall() * bausteine.length)]).join(''));
}

// Ein QR-Code fasst (mit der Fehlerkorrektur der Karten) höchstens 2331 Bytes. Längere Texte werden für das Foto gekürzt.
const QR_MAX_BYTES = 2331;
const fuerQr = (text) => {
  const bytes = Buffer.from(String(text), 'utf8');
  return bytes.length <= QR_MAX_BYTES ? String(text) : bytes.subarray(0, 1800).toString('utf8');
};
// Lange Texte ergeben sehr feine Codes – die Karte füllt dann das ganze Bild.
const szeneFuer = (text) => (Buffer.byteLength(text, 'utf8') > 250 ? { karte: 1560, winkel: 0, rauschen: 0, schatten: 0, x: 0.5 } : {});
/** Der Text als rohe „Bilddatei“. */
const alsDatei = (text) => new Uint8Array(Buffer.from(String(text), 'utf8'));

// Welche (harmlose) Meldung das Skript zu einer Karte mit diesem Inhalt zeigen muss.
const erwarteteMeldung = (gescannt) => {
  const text = new TextDecoder().decode(Buffer.from(String(gescannt), 'utf8')).trim();
  return text.slice(0, 6).toUpperCase() === 'BYCS1:' ? MELDUNG.BESCHAEDIGT : MELDUNG.KEINE_KARTE;
};

// ---------- Prüfungen ohne Browser ----------

test('nur das Ergebnis von „Base64-Codieren“ kommt ins Skript, und zwar zwischen schräge Anführungszeichen', () => {
  const js = KURZBEFEHL.WFWorkflowActions.find((a) => a.WFWorkflowActionIdentifier === AKTION.JAVASCRIPT).WFWorkflowActionParameters;
  const stellen = Object.entries(js.WFJavaScript.Value.attachmentsByRange);
  assert.equal(stellen.length, 1, 'genau eine Variable im Skript');
  const [[bereich, verweis]] = stellen;
  const position = Number(/^\{(\d+), 1\}$/.exec(bereich)[1]);
  const text = js.WFJavaScript.Value.string;
  assert.equal(text[position], '\uFFFC');
  assert.equal(text[position - 1], '`');
  assert.equal(text[position + 1], '`');
  assert.equal(text.split('`').length - 1, 2, 'im ganzen Skript gibt es nur dieses eine Paar schräger Anführungszeichen');
  assert.equal(verweis.OutputUUID, UUID.BASE64);
  const base64 = KURZBEFEHL.WFWorkflowActions.find((a) => a.WFWorkflowActionIdentifier === AKTION.BASE64).WFWorkflowActionParameters;
  assert.equal(base64.UUID, UUID.BASE64);
  assert.equal(base64.WFEncodeMode, 'Encode');
  // Das Foto selbst (in keiner seiner Fassungen) wird nirgends in das Skript eingesetzt.
  for (const uuid of [UUID.FOTO, UUID.KLEINER, UUID.JPEG]) assert.ok(!JSON.stringify(js).includes(uuid));
});

test('Base64 enthält nie ein Zeichen, mit dem man aus den Anführungszeichen ausbrechen könnte', async () => {
  const { vor, nach } = teileAnKartenMarke(INHALTE.skript);
  const texte = [...FEINDLICH.map(([, t]) => t), ...zufallsTexte(600, 20261201)];
  for (const gescannt of texte) {
    for (const umbruch of ['None', 'Every 64 Characters', 'Every 76 Characters']) {
      let skriptText = null;
      const lauf = await spieleKurzbefehl(KURZBEFEHL, alsDatei(gescannt), async (skript) => { skriptText = skript; return 'OK'; }, { umbruch });
      // 1. Eingesetzt wird ausschließlich Base64 (Buchstaben, Ziffern, + / = und Zeilenumbrüche).
      assert.match(lauf.eingesetzt, /^[A-Za-z0-9+/=\r\n]*$/);
      assert.equal(lauf.eingesetzt, base64WieKurzbefehle(gescannt, umbruch));
      // 2. Das Skript ist bis auf diese Stelle unverändert …
      assert.equal(skriptText, vor + lauf.eingesetzt + nach);
      // 3. … es bleibt gültiges JavaScript …
      assert.doesNotThrow(() => new Function('completion', skriptText));
      // 4. … und der eingesetzte Text ist für JavaScript nichts als der Inhalt EINER Zeichenkette.
      assert.equal(new Function(`return \`${lauf.eingesetzt}\`;`)(), lauf.eingesetzt.replace(/\r\n?/g, '\n'));
    }
  }
});

test('die Selbstprüfung des Baus lehnt einen falsch verdrahteten Kurzbefehl ab', () => {
  const falsch = JSON.parse(JSON.stringify(INHALTE.kurzbefehl));
  const js = falsch.WFWorkflowActions.find((a) => a.WFWorkflowActionIdentifier === AKTION.JAVASCRIPT).WFWorkflowActionParameters;
  Object.values(js.WFJavaScript.Value.attachmentsByRange)[0].OutputUUID = UUID.JPEG;
  assert.throws(() => pruefeKurzbefehl(falsch), /Base64/);
  // Auch „Base64-Codieren“ muss das umgewandelte Bild bekommen, nicht das rohe Foto (mit Ortsangaben).
  const roh = JSON.parse(JSON.stringify(INHALTE.kurzbefehl));
  roh.WFWorkflowActions.find((a) => a.WFWorkflowActionIdentifier === AKTION.BASE64).WFWorkflowActionParameters.WFInput.Value.OutputUUID = UUID.FOTO;
  assert.throws(() => pruefeKurzbefehl(roh), /Bild konvertieren/);
  assert.equal(pruefeKurzbefehl(INHALTE.kurzbefehl), true);
});

// ---------- Prüfungen in echten Browser-Engines ----------

for (const [name, engine] of [['WebKit (wie Safari)', webkit], ['Chromium', chromium]]) {
  describe(name, () => {
    let browser;
    let labor;
    before(async () => { browser = await engine.launch(); labor = await oeffneFotolabor(browser); });
    after(async () => { await labor?.schliesse(); await browser?.close(); });

    // Spielt den Kurzbefehl mit einer Aufnahme nach und prüft, dass in der Seite nichts passiert ist.
    const pruefeAufnahme = async (s, aufnahme, meldung, { nachlaufMs = 250, ...optionen } = {}) => {
      const lauf = await spieleKurzbefehl(KURZBEFEHL, aufnahme, async (skript) => {
        const erg = await s.fuehreAus(skript, { nachlaufMs });
        assert.deepEqual(erg.ausnahmen, [], 'das Skript bleibt gültig und wirft nichts');
        assert.equal(erg.aufrufe, 1, 'completion(...) genau einmal');
        return erg.texte[0];
      }, optionen);
      assert.equal(lauf.ergebnis, meldung, 'es kommt die normale Meldung des Skripts');
      assert.deepEqual(lauf.hinweise, [{ titel: 'ByCS-Anmeldung', text: lauf.ergebnis }], 'der Kurzbefehl zeigt genau diese Meldung an');
      const zustand = await s.page.evaluate(() => ({
        gehackt: typeof window.__gehackt,
        titel: document.title,
        kennung: document.querySelector('#input-username').value,
        passwort: document.querySelector('#input-password').value,
        skripte: document.scripts.length,
        bilder: document.querySelectorAll('canvas, img[src^="blob:"], img[src^="data:"]').length,
      }));
      assert.deepEqual(zustand, { gehackt: 'undefined', titel: 'ByCS Login Service (Nachbau für Tests)', kennung: '', passwort: '', skripte: 0, bilder: 0 }, 'in der Seite ist nichts verändert');
      assert.equal(s.gesendet.length, 0, 'nichts abgeschickt');
      assert.deepEqual(s.dialoge, [], 'keine Dialoge');
      assert.deepEqual(s.fremdeAnfragen, [], 'nichts nachgeladen');
    };

    /** Der feindliche Text steht als QR-Code auf einer fotografierten Karte – der ganze Weg mit allen Bild-Aktionen. */
    const pruefeFoto = async (s, gescannt, optionen = {}) => {
      const text = fuerQr(gescannt);
      await pruefeAufnahme(s, await labor.foto(text, szeneFuer(text)), erwarteteMeldung(text), { bildwerkzeug: labor.bildwerkzeug, ...optionen });
    };
    /** Der feindliche Text ist selbst der Inhalt der „Bilddatei“. */
    const pruefeDatei = (s, gescannt, optionen = {}) => pruefeAufnahme(s, alsDatei(gescannt), MELDUNG.FOTO_UNLESBAR, optionen);

    for (const [bezeichnung, gescannt] of FEINDLICH) {
      test(`feindlicher QR-Code – ${bezeichnung}: es wird kein fremder Code ausgeführt`, async () => {
        const s = await oeffneSeite(browser);
        try {
          await pruefeFoto(s, gescannt);
          await pruefeDatei(s, gescannt);
          // auch wenn die Base64-Aktion (anders als eingestellt) Zeilenumbrüche einfügen würde
          await pruefeFoto(s, gescannt, { umbruch: 'Every 76 Characters', nachlaufMs: 60 });
          await pruefeDatei(s, gescannt, { umbruch: 'Every 76 Characters', nachlaufMs: 60 });
        } finally {
          await s.schliesse();
        }
      });
    }

    test('60 zufällig zusammengesetzte feindliche QR-Codes: es wird kein fremder Code ausgeführt', async () => {
      const s = await oeffneSeite(browser);
      try {
        for (const gescannt of zufallsTexte(60, 4711)) {
          await pruefeFoto(s, gescannt, { nachlaufMs: 30 });
          await pruefeDatei(s, gescannt, { nachlaufMs: 30 });
        }
      } finally {
        await s.schliesse();
      }
    });

    test('nach feindlichen Versuchen funktioniert eine echte Karte auf derselben Seite weiterhin', async () => {
      const s = await oeffneSeite(browser);
      try {
        await pruefeFoto(s, FEINDLICH[0][1], { nachlaufMs: 60 });
        const karte = await verschluesseln({ u: 'max.muster', p: 'Geheim-1234' }, SCHLUESSEL);
        const lauf = await spieleKurzbefehl(KURZBEFEHL, await labor.foto(karte), async (skript) => (await s.fuehreAus(skript)).texte[0], { bildwerkzeug: labor.bildwerkzeug });
        assert.equal(lauf.ergebnis, 'OK');
        assert.deepEqual(lauf.hinweise, [], 'bei Erfolg zeigt der Kurzbefehl nichts an');
        assert.equal(s.gesendet.length, 1);
        assert.equal(new URLSearchParams(s.gesendet[0].body).get('password'), 'Geheim-1234');
      } finally {
        await s.schliesse();
      }
    });

    test('Gegenprobe: OHNE den Base64-Schritt wäre derselbe Inhalt ein erfolgreicher Angriff', async () => {
      // Ein falsch gebauter Kurzbefehl: Was von der Kamera kommt, landet direkt im Skript.
      const falsch = JSON.parse(JSON.stringify(KURZBEFEHL));
      const js = falsch.WFWorkflowActions.find((a) => a.WFWorkflowActionIdentifier === AKTION.JAVASCRIPT).WFWorkflowActionParameters;
      Object.values(js.WFJavaScript.Value.attachmentsByRange)[0].OutputUUID = UUID.FOTO;
      const s = await oeffneSeite(browser);
      try {
        const lauf = await spieleKurzbefehl(falsch, alsDatei('`;' + ANGRIFF + '//'), async (skript) => (await s.fuehreAus(skript)).texte[0]);
        assert.equal(lauf.ergebnis, 'GEHACKT', 'der eingeschleuste Code konnte sogar die Rückmeldung fälschen');
        assert.equal(await s.page.evaluate(() => window.__gehackt), 1, 'der eingeschleuste Code lief in der Seite');
        assert.equal(await s.page.title(), 'GEHACKT');
      } finally {
        await s.schliesse();
      }
    });
  });
}
