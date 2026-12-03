// Zusatzprüfungen, die nur auf einem Mac laufen.
//
// 1. Das Kurzbefehle-System des Macs liest die erzeugte Datei selbst ein. So zeigt sich, ob macOS
//    die Aktionen, die Verweise auf Variablen und die Angaben zum Teilen-Menü so versteht, wie sie
//    gemeint sind. Das läuft in einer Sandbox ohne Netz und ohne Zugriff auf den Benutzerordner und
//    liest nur die Testdatei. Weil dafür interne Schnittstellen von macOS nötig sind, überspringt
//    sich der Test selbst, wenn sie sich geändert haben.
//
// 2. Das Kurzbefehle-System des Macs wird gefragt, welchen Text ein gescannter Code ergibt. Das stützt
//    zwei Annahmen des Kurzbefehls: Die „Text“-Aktion liefert genau den Inhalt der Karte, und ohne
//    sie würde das System aus dem Scan lieber ein Bild machen. Gleiche Sandbox, gleiche Vorsicht.
//
// 3. Auf Wunsch (BYCS_SIGNIER_TEST=1): Die Datei wird wirklich mit „shortcuts sign“ signiert, wieder
//    ausgepackt und mit der unsignierten Fassung verglichen. Das braucht Internet und eine
//    iCloud-Anmeldung und nimmt Kontakt zu Apple auf – deshalb läuft es nicht von allein.
//
// Beide Prüfungen verwenden einen Wegwerf-Schlüssel und räumen ihre Dateien wieder weg.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { neuerSchluessel, verschluesseln } from '../../shared/bycs-karte.js';
import { baue, erzeugeInhalte } from '../build-kurzbefehl.mjs';
import { AKTION, HINWEIS_OHNE_WEBSEITE, LERNPLATTFORM_URL, NAME_DES_KURZBEFEHLS, UUID } from '../lib/kurzbefehl.mjs';
import { PLATZHALTER } from '../lib/skript.mjs';
import { liesPlist } from './hilfen.mjs';

const starte = promisify(execFile);
const PROBE = fileURLToPath(new URL('./system/lies-kurzbefehl.jxa.js', import.meta.url));
const PROBE_CODE = fileURLToPath(new URL('./system/code-als-text.jxa.js', import.meta.url));
const SANDBOX = '/usr/bin/sandbox-exec';
const OSASCRIPT = '/usr/bin/osascript';
// Alles erlaubt – außer Netz und allem, was im Benutzerordner liegt.
const SANDBOX_REGELN = '(version 1)(allow default)(deny network*)(deny file-read* (subpath "/Users"))(deny file-write* (subpath "/Users"))';
const aufMac = process.platform === 'darwin' && existsSync(SANDBOX) && existsSync(OSASCRIPT);

const SCHLUESSEL = neuerSchluessel();
let ORDNER;
before(() => { ORDNER = mkdtempSync(path.join(tmpdir(), 'bycs-kurzbefehl-system-')); });
after(() => { rmSync(ORDNER, { recursive: true, force: true }); });

test('das Kurzbefehle-System dieses Macs liest die Datei und versteht sie wie gemeint', { skip: aufMac ? false : 'nur auf einem Mac möglich' }, async (t) => {
  const inhalte = await erzeugeInhalte({ schluessel: SCHLUESSEL });
  const datei = path.join(ORDNER, 'Test.shortcut');
  writeFileSync(datei, inhalte.plist, { mode: 0o600 });
  if (realpathSync(datei).startsWith('/Users/')) { t.skip('Der Ordner für Zwischendateien liegt im Benutzerordner – dort darf die Sandbox nicht lesen.'); return; }

  let antwort;
  try {
    const { stdout } = await starte(SANDBOX, ['-p', SANDBOX_REGELN, OSASCRIPT, '-l', 'JavaScript', PROBE, realpathSync(datei)], { timeout: 90_000, maxBuffer: 16 * 1024 * 1024 });
    antwort = JSON.parse(stdout);
  } catch (fehler) {
    t.skip(`Die Prüfung über macOS ließ sich nicht starten (${String(fehler.message).split('\n')[0].slice(0, 120)}).`);
    return;
  }
  if (antwort.nichtAusfuehrbar) { t.skip(antwort.grund); return; }
  t.diagnostic(`geprüft mit macOS ${antwort.system}`);

  assert.equal(antwort.geladen, true, antwort.grund);

  // Teilen-Menü: nur Safari-Webseiten
  assert.deepEqual(antwort.workflowTypes, ['ActionExtension']);
  assert.deepEqual(antwort.inputClasses, ['WFSafariWebPageContentItem']);
  assert.deepEqual(antwort.wirksameEingaben, ['WFSafariWebPageContentItem'], 'macOS wertet die Angaben als „nimmt Safari-Webseiten aus dem Teilen-Menü an“');
  assert.equal(antwort.noInputBehavior ?? null, null, 'ohne Safari-Seite gestartet, läuft der Kurzbefehl weiter (und öffnet die Lernplattform)');
  assert.equal(antwort.minimumClientVersion, '900');

  // Aktionen: dieselben, in derselben Reihenfolge – und dem System bekannt
  const erwartet = inhalte.kurzbefehl.WFWorkflowActions.map((a) => a.WFWorkflowActionIdentifier);
  assert.deepEqual(antwort.aktionen.map((a) => a.kennung), erwartet);
  for (const aktion of antwort.aktionen) {
    // „QR- oder Strichcode scannen“ lässt sich am Mac in dieser Prüfung nicht laden (die Kamera-Aktion
    // ist für iPhone und iPad gemacht). Sie wird deshalb hier nicht weiter untersucht.
    if (aktion.kennung === AKTION.SCANNEN) continue;
    assert.equal(aktion.fehlend, false, `macOS kennt die Aktion ${aktion.kennung}`);
    for (const [name, zustand] of Object.entries(aktion.parameter)) {
      if (['UUID', 'CustomOutputName', 'GroupingIdentifier', 'WFControlFlowMode', 'WFCondition', 'WFConditionalActionString'].includes(name)) continue;
      if (aktion.kennung === AKTION.WENN && name === 'WFInput') continue; // steckt bei „Wenn“ in den Bedingungen
      assert.ok(zustand && !zustand.fehler, `macOS versteht ${name} von ${aktion.kennung}`);
    }
  }
  const [kommentar, ohneSeite, url, mitteilung, stopp, ohneSeiteEnde, , text, base64, js, meldung, wenn, hinweis, ende] = antwort.aktionen;
  assert.equal(kommentar.klasse, 'WFCommentAction');

  // Ohne Safari-Seite gestartet
  assert.equal(ohneSeite.klasse, 'WFConditionalAction');
  const ohneSeiteBedingungen = ohneSeite.bedingungen.gelesenAls.Value.WFActionParameterFilterTemplates;
  assert.equal(ohneSeiteBedingungen.length, 1);
  assert.equal(ohneSeiteBedingungen[0].WFCondition, 101, 'Bedingung „hat keinen Wert“');
  assert.equal(ohneSeiteBedingungen[0].WFInput.Variable.Value.Type, 'ExtensionInput', 'geprüft wird die Eingabe des Kurzbefehls (die Safari-Seite)');
  assert.equal(url.klasse, 'WFOpenURLAction');
  assert.equal(url.parameter.WFInput?.gelesenAls, LERNPLATTFORM_URL);
  assert.equal(mitteilung.klasse, 'WFNotificationAction');
  assert.equal(mitteilung.parameter.WFNotificationActionTitle?.gelesenAls, NAME_DES_KURZBEFEHLS);
  assert.equal(mitteilung.parameter.WFNotificationActionBody?.gelesenAls, HINWEIS_OHNE_WEBSEITE);
  assert.equal(stopp.klasse, 'WFExitAction');
  assert.equal(ohneSeiteEnde.klasse, 'WFConditionalAction');

  assert.equal(text.klasse, 'WFTextAction');
  assert.deepEqual(text.parameter.WFTextActionText.teile, [{ art: 'Variable', klasse: 'WFActionOutputVariable', uuid: UUID.SCAN }]);

  assert.equal(base64.klasse, 'WFBase64EncodingAction');
  assert.equal(base64.parameter.WFEncodeMode.gelesenAls, 'Encode');
  assert.equal(base64.parameter.WFBase64LineBreakMode.gelesenAls, 'None');
  assert.equal(base64.parameter.WFInput.variable, 'WFActionOutputVariable');
  assert.equal(base64.parameter.WFInput.gelesenAls.Value.OutputUUID, UUID.KARTENTEXT);

  assert.equal(js.klasse, 'WFRunJavaScriptOnWebPageAction');
  assert.equal(js.parameter.WFInput.variable, 'WFShortcutInputVariable', 'das Skript bekommt die Eingabe des Kurzbefehls (die Safari-Seite)');
  const skript = inhalte.kurzbefehl.WFWorkflowActions.find((a) => a.WFWorkflowActionIdentifier === AKTION.JAVASCRIPT).WFWorkflowActionParameters.WFJavaScript.Value.string;
  const stelle = skript.indexOf(PLATZHALTER);
  assert.deepEqual(js.parameter.WFJavaScript.teile, [
    { art: 'Text', laenge: stelle },
    { art: 'Variable', klasse: 'WFActionOutputVariable', uuid: UUID.BASE64 },
    { art: 'Text', laenge: skript.length - stelle - 1 },
  ], 'macOS setzt die Variable „Base64-Codiert“ genau an der vorgesehenen Stelle ein');

  assert.equal(meldung.klasse, 'WFTextAction');
  assert.deepEqual(meldung.parameter.WFTextActionText.teile, [{ art: 'Variable', klasse: 'WFActionOutputVariable', uuid: UUID.JAVASCRIPT }]);

  assert.equal(wenn.klasse, 'WFConditionalAction');
  const bedingungen = wenn.bedingungen.gelesenAls.Value.WFActionParameterFilterTemplates;
  assert.equal(bedingungen.length, 1);
  assert.equal(bedingungen[0].WFCondition, 5, 'Bedingung „ist nicht“');
  assert.equal(bedingungen[0].WFConditionalActionString, 'OK');
  assert.equal(bedingungen[0].WFInput.Variable.Value.OutputUUID, UUID.MELDUNG, 'verglichen wird der Text der Meldung');

  assert.equal(hinweis.klasse, 'WFAlertAction');
  assert.deepEqual(hinweis.parameter.WFAlertActionMessage.teile, [{ art: 'Variable', klasse: 'WFActionOutputVariable', uuid: UUID.MELDUNG }]);
  assert.equal(ende.klasse, 'WFConditionalAction');
});

test('ein gescannter Code ergibt als Text genau seinen Inhalt – deshalb steht vor „Base64-Codieren“ die Aktion „Text“', { skip: aufMac ? false : 'nur auf einem Mac möglich' }, async (t) => {
  // Erfundene Beispiele: eine Karte, eine Internetadresse mit Großbuchstaben, ein feindlicher Text, Umlaute.
  const karte = await verschluesseln({ u: 'max.muster', p: 'Geheim-1234' }, SCHLUESSEL);
  const texte = [karte, 'https://Example.ORG/Pfad?x=1', '`;alert(1);//${x}</script>', 'ÄÖÜ ß € 🙂'];
  let antwort;
  try {
    const { stdout } = await starte(SANDBOX, ['-p', SANDBOX_REGELN, OSASCRIPT, '-l', 'JavaScript', PROBE_CODE, JSON.stringify(texte)], { timeout: 90_000, maxBuffer: 4 * 1024 * 1024 });
    antwort = JSON.parse(stdout);
  } catch (fehler) {
    t.skip(`Die Prüfung über macOS ließ sich nicht starten (${String(fehler.message).split('\n')[0].slice(0, 120)}).`);
    return;
  }
  if (!antwort.ausgefuehrt) { t.skip(antwort.grund); return; }
  assert.deepEqual(antwort.codes.map((code) => code.alsText), texte, 'als Text kommt unverändert heraus, was im Code steht – auch Groß- und Kleinschreibung bleiben');
  t.diagnostic(`ohne die Aktion „Text“ würde macOS ${antwort.system} aus einem gescannten Code am liebsten machen: ${antwort.codes[0].bevorzugt}`);
});

const signierTest = process.env.BYCS_SIGNIER_TEST === '1';
test('echtes Signieren mit „shortcuts sign“: die signierte Datei enthält unverändert dieselben Aktionen', { skip: !aufMac ? 'nur auf einem Mac möglich' : signierTest ? false : 'läuft nur auf Wunsch (nimmt Kontakt zu Apple auf): BYCS_SIGNIER_TEST=1 npm test' }, async () => {
  const ergebnis = await baue({ schluessel: SCHLUESSEL, ausgabe: path.join(ORDNER, 'signiert'), signieren: true });
  assert.equal(ergebnis.signatur.ok, true, ergebnis.signatur.erklaerung);
  const signiert = readFileSync(ergebnis.dateien.signiert);
  assert.equal(signiert.subarray(0, 4).toString('latin1'), 'AEA1');

  // Die Signatur-Angaben stehen am Anfang der Datei. Das erste Zertifikat darin gehört zum Unterzeichner.
  const angabenDatei = path.join(ORDNER, 'angaben.plist');
  writeFileSync(angabenDatei, signiert.subarray(12, 12 + signiert.readUInt32LE(8)));
  const angaben = execFileSync('/usr/bin/plutil', ['-convert', 'xml1', '-o', '-', angabenDatei], { encoding: 'utf8' });
  assert.match(angaben, /<key>SigningCertificateChain<\/key>/);
  const zertifikat = new X509Certificate(Buffer.from(/<data>([\s\S]*?)<\/data>/.exec(angaben)[1].replace(/\s+/g, ''), 'base64'));
  assert.ok(!/@/.test(zertifikat.subject), 'im Zertifikat steht keine E-Mail-Adresse');
  const jwk = zertifikat.publicKey.export({ format: 'jwk' });
  const oeffentlich = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);

  // Signatur prüfen und auspacken (macOS-Werkzeuge aea und aa).
  const archiv = path.join(ORDNER, 'inhalt.aar');
  const ausgepackt = path.join(ORDNER, 'inhalt');
  mkdirSync(ausgepackt);
  execFileSync('/usr/bin/aea', ['decrypt', '-i', ergebnis.dateien.signiert, '-o', archiv, '-sign-pub-value', `base64:${oeffentlich.toString('base64')}`], { stdio: 'pipe' });
  execFileSync('/usr/bin/aa', ['extract', '-i', archiv, '-d', ausgepackt], { stdio: 'pipe' });
  const inhalt = readdirSync(ausgepackt);
  assert.deepEqual(inhalt, ['Shortcut.wflow']);

  const innen = liesPlist(path.join(ausgepackt, 'Shortcut.wflow'));
  const aussen = liesPlist(ergebnis.dateien.unsigniert);
  assert.deepEqual(innen.WFWorkflowActions, aussen.WFWorkflowActions, 'die Aktionen sind nach dem Signieren unverändert');
  assert.deepEqual(innen.WFWorkflowTypes, aussen.WFWorkflowTypes);
  assert.deepEqual(innen.WFWorkflowInputContentItemClasses, aussen.WFWorkflowInputContentItemClasses);
  assert.equal('WFWorkflowNoInputBehavior' in innen, false, 'auch nach dem Signieren: „Wenn es keine Eingabe gibt: Fortfahren“');
  assert.equal(innen.WFWorkflowMinimumClientVersion, aussen.WFWorkflowMinimumClientVersion);
});
