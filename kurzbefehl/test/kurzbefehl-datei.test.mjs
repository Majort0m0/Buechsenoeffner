// Tests für den Bau der Kurzbefehl-Datei (build-kurzbefehl.mjs).
//
// Geprüft wird: Die Datei ist eine gültige Property-List, enthält die erwarteten Aktionen in der
// erwarteten Reihenfolge, erscheint im Teilen-Menü für Safari-Webseiten – und das Bau-Programm gibt
// den Schul-Schlüssel nie auf dem Bildschirm aus. Das Signieren wird hier mit Attrappen geprüft
// (kein Kontakt zu Apple); ein echter Signier-Versuch ist ein eigener, freiwilliger Test.
//
// Alle Schlüssel sind Wegwerf-Schlüssel, alle Dateien landen in einem Ordner für Zwischendateien,
// der am Ende wieder gelöscht wird.

import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium, webkit } from 'playwright';

import { neuerSchluessel, schluesselKennung, verschluesseln } from '../../shared/bycs-karte.js';
import { BauFehler, FRAGE_NOCHMAL, FRAGE_SIGNIEREN, HINWEIS_SIGNIEREN, MAX_FRAGEN, SCHLUESSEL_STUECK, baue, enthaeltSchluesselStueck, erzeugeInhalte, frageZustimmung, istJa, istNein, kommandozeile, leseSchluessel, leseSchluesselDatei, ohneSchluessel, signiere } from '../build-kurzbefehl.mjs';
import { AKTION, AUSGABE, HINWEIS_OHNE_WEBSEITE, NAME_DES_KURZBEFEHLS, UUID, pruefeKurzbefehl } from '../lib/kurzbefehl.mjs';
import { xmlText, zuPlistXml } from '../lib/plist.mjs';
import { MARKE_KARTE, MARKE_QR_LESER, MARKE_SCHLUESSEL, PLATZHALTER, QR_LESER_DATEI, QR_LESER_LIZENZ_DATEI, fertigesSkript, ladeQrLeser, ladeVorlage, pruefeQrLeser, pruefeVorlage } from '../lib/skript.mjs';
import { bildGroesse, oeffneFotolabor } from './fotolabor.mjs';
import { hatPlutil, leseMeldungen, liesPlist, oeffneSeite, plutilLint, spieleKurzbefehl } from './hilfen.mjs';

const starte = promisify(execFile);
const BAU_PROGRAMM = fileURLToPath(new URL('../build-kurzbefehl.mjs', import.meta.url));
const MELDUNG = leseMeldungen();
// (Ein Schlüssel kann mit „-“ beginnen; für die Tests der Befehlszeile ist einer ohne das einfacher zu lesen.)
let SCHLUESSEL;
do { SCHLUESSEL = neuerSchluessel(); } while (SCHLUESSEL.startsWith('-'));
const KENNUNG = await schluesselKennung(SCHLUESSEL);
/**
 * Steht im Text weder der Schlüssel noch ein erkennbares Stück davon (8 Zeichen am Stück)?
 * (Bewusst unabhängig vom Filter im Bau-Programm geschrieben, damit der Test ihn wirklich prüft.)
 */
const keinSchluesselStueck = (text, schluessel = SCHLUESSEL) => {
  for (let i = 0; i + 8 <= schluessel.length; i++) if (String(text).includes(schluessel.slice(i, i + 8))) return false;
  return true;
};
const nurMitPlutil = hatPlutil ? {} : { skip: 'plutil gibt es nur auf dem Mac' };
const nurUnix = process.platform === 'win32' ? { skip: 'die Signier-Attrappen sind Shell-Skripte' } : {};

let ORDNER;
before(() => { ORDNER = mkdtempSync(path.join(tmpdir(), 'bycs-kurzbefehl-')); });
after(() => { rmSync(ORDNER, { recursive: true, force: true }); });

const unterordner = (name) => { const p = path.join(ORDNER, name); mkdirSync(p, { recursive: true }); return p; };
const schluesselDatei = (inhalt = `${SCHLUESSEL}\n`, name = 'schul-schluessel.txt') => { const p = path.join(unterordner('schluessel'), name); writeFileSync(p, inhalt, { mode: 0o600 }); return p; };

/** Legt eine Attrappe für „shortcuts sign“ an (Aufruf: sign --mode anyone --input <5> --output <7>). */
function attrappe(name, rumpf) {
  const p = path.join(unterordner('attrappen'), name);
  writeFileSync(p, `#!/bin/sh\n${rumpf}\n`);
  chmodSync(p, 0o755);
  return p;
}

/** Startet das Bau-Programm wie von der Befehlszeile. Liefert Ende-Code und alle Ausgaben. */
async function bauProgramm(argumente, umgebung = {}) {
  try {
    const { stdout, stderr } = await starte(process.execPath, [BAU_PROGRAMM, ...argumente], { env: { ...process.env, ...umgebung }, timeout: 60_000 });
    return { code: 0, text: stdout + stderr };
  } catch (fehler) {
    return { code: fehler.code, text: `${fehler.stdout ?? ''}${fehler.stderr ?? ''}` };
  }
}

// ---------- Vorlage und Skript ----------

test('Vorlage: Marken, Anführungszeichen und completion(...) sind da, wo der Bau sie erwartet', () => {
  const vorlage = ladeVorlage();
  assert.doesNotThrow(() => pruefeVorlage(vorlage));
  assert.throws(() => pruefeVorlage(vorlage.replace(MARKE_KARTE, 'X')), /Marke/);
  assert.throws(() => pruefeVorlage(vorlage.replace(`\`${MARKE_KARTE}\``, `'${MARKE_KARTE}'`)), /schräg/);
  assert.throws(() => pruefeVorlage(`${vorlage}\n// noch ein \` Zeichen`), /schräg/);
  assert.throws(() => pruefeVorlage(vorlage.replace(MARKE_SCHLUESSEL, 'X')), /Marke/);
  assert.throws(() => pruefeVorlage(vorlage.replace(MARKE_QR_LESER, 'X')), /Marke/);
  assert.throws(() => pruefeVorlage(vorlage.replace(` = ${MARKE_QR_LESER};`, `(${MARKE_QR_LESER});`)), /Zuweisung/);
  assert.throws(() => pruefeVorlage(vorlage.replaceAll('completion(', 'fertig(')), /completion/);
  assert.throws(() => pruefeVorlage(`${vorlage}${PLATZHALTER}`), /Variablen/);
});

test('QR-Leser: der gebündelte Stand passt, steckt im fertigen Skript, und Unpassendes wird abgelehnt', () => {
  const leser = ladeQrLeser();
  const [hinweis, ausdruck] = leser.split('\n');
  assert.match(hinweis, /jsQR 1\.4\.0/);
  assert.match(hinweis, /Apache License 2\.0/);
  assert.match(readFileSync(QR_LESER_LIZENZ_DATEI, 'utf8'), /Apache License\s+Version 2\.0/);
  const skript = fertigesSkript(SCHLUESSEL);
  assert.ok(skript.includes(hinweis), 'der Lizenzhinweis von jsQR steht auch im fertigen Skript');
  assert.ok(skript.includes(ausdruck));
  assert.ok(!skript.includes(MARKE_QR_LESER));
  assert.equal(typeof new Function(`return ${ausdruck};`)(), 'function');
  for (const falsch of [null, '', ausdruck, `${hinweis}\n${ausdruck}\n`, leser.replace('Apache License', 'Lizenz'), `${leser.slice(0, -1)}\`)`, `${leser.slice(0, -1)}ä)`, `${hinweis}\n// ${ausdruck}`, `${hinweis}\n(${MARKE_KARTE})`, `${hinweis}\n(completion)`, `${hinweis} x */\n${ausdruck}`]) {
    assert.throws(() => pruefeQrLeser(falsch), /QR-Leser/);
  }
});

test('QR-Leser: lib/qr-leser.js ist genau das, was „npm run qr-leser“ aus jsQR erzeugt', async () => {
  const erzeuger = await import('../lib/erzeuge-qr-leser.mjs');
  const { text, lizenz } = await erzeuger.erzeugeQrLeser();
  assert.equal(`${text}\n`, readFileSync(QR_LESER_DATEI, 'utf8'));
  assert.equal(lizenz, readFileSync(QR_LESER_LIZENZ_DATEI, 'utf8'));
});

test('fertiges Skript: nur ASCII, Schlüssel genau einmal, Marke für die Karte bleibt, Meldungen unverändert', () => {
  const skript = fertigesSkript(SCHLUESSEL, { kennung: KENNUNG });
  assert.ok(!/[^\x00-\x7f]/.test(skript), 'nur ASCII');
  assert.equal(skript.split(SCHLUESSEL).length - 1, 1);
  assert.equal(skript.split(MARKE_KARTE).length - 1, 1);
  assert.ok(!skript.includes(MARKE_SCHLUESSEL));
  assert.ok(skript.includes(`Schluessel-Kennung: ${KENNUNG}`));
  assert.ok(skript.includes('completion('), 'Kurzbefehle verlangt den Aufruf completion(...)');
  assert.doesNotThrow(() => new Function('completion', skript), 'gültiges JavaScript');
  // Die Meldungen sind nach dem Umschreiben der Umlaute dieselben wie in der lesbaren Vorlage.
  assert.deepEqual(leseMeldungen(skript), MELDUNG);
  // Der Schlüssel wird streng geprüft, bevor er in das Skript kommt.
  for (const falsch of ['', 'zu-kurz', `${SCHLUESSEL}x`, SCHLUESSEL.slice(1), `${SCHLUESSEL.slice(0, 42)}'`, `${SCHLUESSEL.slice(0, 40)}';//`, null, undefined]) {
    assert.throws(() => fertigesSkript(falsch), /ungültig/);
  }
  assert.throws(() => fertigesSkript(SCHLUESSEL, { kennung: "X';//" }), /Kennung/);
});

test('Schlüssel-Datei: genau ein Schlüssel wird gefunden, Unpassendes verständlich abgelehnt', async () => {
  assert.equal(leseSchluessel(`${SCHLUESSEL}\n`), SCHLUESSEL);
  // So schreibt der Kartengenerator die Datei: genau die 43 Zeichen, ohne Zeilenende.
  assert.equal(leseSchluessel(SCHLUESSEL), SCHLUESSEL);
  assert.equal(await leseSchluesselDatei(schluesselDatei(SCHLUESSEL, `schul-schluessel-${KENNUNG}.txt`)), SCHLUESSEL);
  assert.equal(leseSchluessel(`\uFEFFSchul-Schlüssel: ${SCHLUESSEL}\r\n(bitte sicher aufbewahren)`), SCHLUESSEL);
  assert.equal(leseSchluessel(`${SCHLUESSEL}\n${SCHLUESSEL}\n`), SCHLUESSEL, 'derselbe Schlüssel doppelt ist in Ordnung');
  assert.throws(() => leseSchluessel('hier steht nichts'), BauFehler);
  assert.throws(() => leseSchluessel(`${SCHLUESSEL}\n${neuerSchluessel()}\n`), /mehrere/);
  assert.throws(() => leseSchluessel(`${SCHLUESSEL}A`), BauFehler, '44 Zeichen sind kein Schlüssel');
  assert.equal(await leseSchluesselDatei(schluesselDatei()), SCHLUESSEL);
  await assert.rejects(leseSchluesselDatei(path.join(ORDNER, 'gibt-es-nicht.txt')), /nicht gefunden/);
  await assert.rejects(leseSchluesselDatei(ORDNER), /keine Datei/);
  await assert.rejects(leseSchluesselDatei(schluesselDatei('x'.repeat(70_000), 'riesig.txt')), /zu groß/);
  // Der Schlüssel selbst statt einer Datei: Hinweis, ohne den Schlüssel zu wiederholen.
  await assert.rejects(leseSchluesselDatei(SCHLUESSEL), (fehler) => fehler instanceof BauFehler && !fehler.message.includes(SCHLUESSEL) && /nicht den Schlüssel selbst/.test(fehler.message));
  const vertippt = SCHLUESSEL.slice(0, 40);
  await assert.rejects(leseSchluesselDatei(vertippt), (fehler) => fehler instanceof BauFehler && !fehler.message.includes(vertippt));
});

// ---------- Property-List ----------

test('Property-List: Sonderzeichen werden so geschrieben, dass sie unverändert wieder herauskommen', nurMitPlutil, () => {
  const heikel = 'a & b < c > d "e" \'f\' ]]> <!-- --> &amp; \r\n Zeile\rnoch eine\tTab \uFFFC \u2028 \u2029 äöüß € 🙂 `${x}` \\';
  const datei = path.join(unterordner('plist'), 'heikel.plist');
  writeFileSync(datei, zuPlistXml({ Text: heikel, Liste: [heikel, 1, -5, true, false, {}, []], [`Name ${heikel}`]: 'x' }));
  assert.match(plutilLint(datei), /OK/);
  const gelesen = liesPlist(datei);
  assert.equal(gelesen.Text, heikel);
  assert.deepEqual(gelesen.Liste, [heikel, 1, -5, true, false, {}, []]);
  assert.equal(gelesen[`Name ${heikel}`], 'x');
  assert.equal(xmlText('<a&b>'), '&lt;a&amp;b&gt;');
  for (const verboten of ['\u0000', '\u0008', '\u001b', '\uFFFE', '\uD800']) assert.throws(() => xmlText(`x${verboten}y`), /nicht erlaubt/);
  assert.throws(() => zuPlistXml({ Zahl: 1.5 }), /ganze Zahlen/);
  assert.throws(() => zuPlistXml({ Nichts: undefined }), /passt nicht/);
});

describe('gebaute Kurzbefehl-Datei', () => {
  let ergebnis;
  let kurzbefehl;
  before(async () => {
    ergebnis = await baue({ schluessel: SCHLUESSEL, ausgabe: unterordner('bau'), signieren: false });
    if (hatPlutil) kurzbefehl = liesPlist(ergebnis.dateien.unsigniert);
  });

  test('Dateien: unsignierter Kurzbefehl und Skript zum Einfügen liegen bereit, nur für das eigene Konto lesbar', () => {
    assert.equal(ergebnis.kennung, KENNUNG);
    assert.equal(ergebnis.signatur.ok, false);
    assert.equal(ergebnis.signatur.grund, 'NICHT_VERSUCHT');
    assert.equal(path.basename(ergebnis.dateien.unsigniert), `${NAME_DES_KURZBEFEHLS}.shortcut`);
    assert.equal(path.basename(path.dirname(ergebnis.dateien.unsigniert)), 'unsigniert');
    assert.ok(!existsSync(ergebnis.dateien.signiert), 'ohne Signatur gibt es keine Datei für die iPads');
    for (const datei of [ergebnis.dateien.unsigniert, ergebnis.dateien.skript]) {
      assert.ok(statSync(datei).size > 1000);
      if (process.platform !== 'win32') assert.equal(statSync(datei).mode & 0o777, 0o600, 'nur für das eigene Konto lesbar');
    }
  });

  test('ist eine gültige Property-List (plutil -lint)', nurMitPlutil, () => {
    assert.match(plutilLint(ergebnis.dateien.unsigniert), /: OK\s*$/);
    assert.match(readFileSync(ergebnis.dateien.unsigniert, 'utf8'), /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<!DOCTYPE plist /);
  });

  test('enthält die erwarteten Aktionen in der erwarteten Reihenfolge', nurMitPlutil, () => {
    assert.deepEqual(kurzbefehl.WFWorkflowActions.map((a) => a.WFWorkflowActionIdentifier), [
      'is.workflow.actions.comment',                 // Erklärung für die Lehrkraft
      'is.workflow.actions.conditional',             // Wenn Kurzbefehleingabe hat keinen Wert (ohne Safari-Seite gestartet)
      'is.workflow.actions.openurl',                 //   Lernplattform in Safari öffnen
      'is.workflow.actions.notification',            //   Mitteilung: Teilen → ByCS-Anmeldung
      'is.workflow.actions.exit',                    //   Kurzbefehl stoppen
      'is.workflow.actions.conditional',             // Ende von „Wenn“
      'is.workflow.actions.takephoto',               // Foto aufnehmen
      'is.workflow.actions.image.resize',            // Bildgröße ändern
      'is.workflow.actions.image.convert',           // Bild konvertieren
      'is.workflow.actions.base64encode',            // Base64-Codieren
      'is.workflow.actions.runjavascriptonwebpage',  // JavaScript auf Webseite ausführen
      'is.workflow.actions.gettext',                 // Text (die Rückmeldung des Skripts)
      'is.workflow.actions.conditional',             // Wenn Meldung ist nicht OK
      'is.workflow.actions.alert',                   //   Hinweis anzeigen
      'is.workflow.actions.conditional',             // Ende von „Wenn“
    ]);
    const [kommentar, ohneSeite, url, mitteilung, stopp, ohneSeiteEnde, foto, kleiner, jpeg, base64, js, meldung, wenn, hinweis, ende] = kurzbefehl.WFWorkflowActions.map((a) => a.WFWorkflowActionParameters);

    assert.match(kommentar.WFCommentActionText, new RegExp(`Kennung ${KENNUNG}`));
    assert.ok(!kommentar.WFCommentActionText.includes(SCHLUESSEL));

    // Ohne Safari-Seite gestartet: Lernplattform öffnen, Mitteilung, aufhören.
    assert.deepEqual(ohneSeite, {
      UUID: UUID.OHNE_SEITE,
      GroupingIdentifier: UUID.OHNE_SEITE_GRUPPE,
      WFControlFlowMode: 0,
      WFInput: { Type: 'Variable', Variable: { WFSerializationType: 'WFTextTokenAttachment', Value: { Type: 'ExtensionInput' } } },
      WFCondition: 101,
    });
    assert.deepEqual(url, { UUID: UUID.URL_OEFFNEN, WFInput: 'https://lernplattform.bycs.de/' });
    assert.deepEqual(mitteilung, {
      UUID: UUID.MITTEILUNG,
      WFNotificationActionTitle: NAME_DES_KURZBEFEHLS,
      WFNotificationActionBody: 'Tippe jetzt in Safari auf „Teilen“ und dann auf „ByCS-Anmeldung“.',
      WFNotificationActionSound: false,
    });
    assert.equal(mitteilung.WFNotificationActionBody, HINWEIS_OHNE_WEBSEITE);
    assert.deepEqual(stopp, { UUID: UUID.STOPP });
    assert.deepEqual(ohneSeiteEnde, { UUID: UUID.OHNE_SEITE_ENDE, GroupingIdentifier: UUID.OHNE_SEITE_GRUPPE, WFControlFlowMode: 2 });

    // Foto: Rückkamera vorgewählt, mit Vorschau (nur dort lässt sich zur Frontkamera wechseln).
    assert.deepEqual(foto, { UUID: UUID.FOTO, WFCameraCaptureShowPreview: true, WFPhotoCount: 1, WFCameraCaptureDevice: 'Back' });
    assert.deepEqual(kleiner, {
      UUID: UUID.KLEINER,
      WFImageResizeKey: 'Longest Edge',
      WFImageResizeLength: '1600',
      WFImage: { WFSerializationType: 'WFTextTokenAttachment', Value: { Type: 'ActionOutput', OutputUUID: UUID.FOTO, OutputName: AUSGABE.FOTO } },
    });
    // Immer JPEG (iPads fotografieren oft als HEIF) und ohne Metadaten: In die Webseite kommen keine Ortsangaben.
    assert.deepEqual(jpeg, {
      UUID: UUID.JPEG,
      WFImageFormat: 'JPEG',
      WFImagePreserveMetadata: false,
      WFInput: { WFSerializationType: 'WFTextTokenAttachment', Value: { Type: 'ActionOutput', OutputUUID: UUID.KLEINER, OutputName: AUSGABE.KLEINER } },
    });

    assert.deepEqual(base64, {
      UUID: UUID.BASE64,
      WFEncodeMode: 'Encode',
      WFBase64LineBreakMode: 'None',
      WFInput: { WFSerializationType: 'WFTextTokenAttachment', Value: { Type: 'ActionOutput', OutputUUID: UUID.JPEG, OutputName: AUSGABE.JPEG } },
    });

    assert.deepEqual(Object.keys(js).sort(), ['UUID', 'WFInput', 'WFJavaScript']);
    assert.equal(js.UUID, UUID.JAVASCRIPT);
    assert.deepEqual(js.WFInput, { WFSerializationType: 'WFTextTokenAttachment', Value: { Type: 'ExtensionInput' } }, 'das Skript läuft auf der Safari-Seite aus dem Teilen-Menü');
    assert.equal(js.WFJavaScript.WFSerializationType, 'WFTextTokenString');

    // Die Rückmeldung des Skripts wird ausdrücklich zu Text gemacht – „Wenn“ vergleicht dann sicher Texte.
    assert.deepEqual(meldung, {
      UUID: UUID.MELDUNG,
      CustomOutputName: AUSGABE.MELDUNG,
      WFTextActionText: { WFSerializationType: 'WFTextTokenString', Value: { string: PLATZHALTER, attachmentsByRange: { '{0, 1}': { Type: 'ActionOutput', OutputUUID: UUID.JAVASCRIPT, OutputName: AUSGABE.JAVASCRIPT } } } },
    });
    assert.deepEqual(wenn, {
      UUID: UUID.WENN,
      GroupingIdentifier: UUID.WENN_GRUPPE,
      WFControlFlowMode: 0,
      WFInput: { Type: 'Variable', Variable: { WFSerializationType: 'WFTextTokenAttachment', Value: { Type: 'ActionOutput', OutputUUID: UUID.MELDUNG, OutputName: AUSGABE.MELDUNG } } },
      WFCondition: 5,
      WFConditionalActionString: 'OK',
    });
    assert.deepEqual(hinweis, {
      UUID: UUID.HINWEIS,
      WFAlertActionTitle: NAME_DES_KURZBEFEHLS,
      WFAlertActionMessage: { WFSerializationType: 'WFTextTokenString', Value: { string: PLATZHALTER, attachmentsByRange: { '{0, 1}': { Type: 'ActionOutput', OutputUUID: UUID.MELDUNG, OutputName: AUSGABE.MELDUNG } } } },
      WFAlertActionCancelButtonShown: false,
    });
    assert.deepEqual(ende, { UUID: UUID.WENN_ENDE, GroupingIdentifier: UUID.WENN_GRUPPE, WFControlFlowMode: 2 });

    const uuids = Object.values(UUID);
    assert.equal(new Set(uuids).size, uuids.length, 'jede Kennung nur einmal');
    for (const u of uuids) assert.match(u, /^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/);
  });

  test('erscheint im Teilen-Menü – und nur für Safari-Webseiten', nurMitPlutil, () => {
    assert.deepEqual(kurzbefehl.WFWorkflowTypes, ['ActionExtension']);
    assert.deepEqual(kurzbefehl.WFWorkflowInputContentItemClasses, ['WFSafariWebPageContentItem']);
    assert.equal(kurzbefehl.WFWorkflowHasShortcutInputVariables, true);
    // „Wenn es keine Eingabe gibt: Fortfahren“ (keine Angabe) – sonst käme ein Start vom Home-Bildschirm nie bei „Lernplattform öffnen“ an.
    assert.ok(!('WFWorkflowNoInputBehavior' in kurzbefehl));
    assert.equal(kurzbefehl.WFWorkflowMinimumClientVersion, 900);
    assert.equal(kurzbefehl.WFWorkflowMinimumClientVersionString, '900');
    assert.equal(typeof kurzbefehl.WFWorkflowClientVersion, 'string');
    assert.deepEqual(kurzbefehl.WFWorkflowImportQuestions, [], 'beim Hinzufügen wird nichts abgefragt');
    assert.deepEqual(Object.keys(kurzbefehl.WFWorkflowIcon).sort(), ['WFWorkflowIconGlyphNumber', 'WFWorkflowIconStartColor']);
  });

  test('das Skript in der Datei ist das Skript zum Einfügen – mit der Variable genau an der Stelle der Marke', nurMitPlutil, () => {
    const js = kurzbefehl.WFWorkflowActions.find((a) => a.WFWorkflowActionIdentifier === AKTION.JAVASCRIPT).WFWorkflowActionParameters.WFJavaScript.Value;
    const zumEinfuegen = readFileSync(ergebnis.dateien.skript, 'utf8');
    assert.ok(zumEinfuegen.endsWith('\n'));
    assert.equal(zumEinfuegen.split(MARKE_KARTE).length - 1, 1, 'die Marke steht genau einmal in der Datei zum Einfügen');
    assert.equal(js.string, zumEinfuegen.trimEnd().replace(MARKE_KARTE, PLATZHALTER));
    assert.equal(js.string.split(PLATZHALTER).length - 1, 1);
    assert.ok(!/[^\x00-\x7f]/.test(zumEinfuegen), 'die Datei zum Einfügen ist reines ASCII und übersteht jeden Kopierweg');
    const position = js.string.indexOf(PLATZHALTER);
    assert.deepEqual(js.attachmentsByRange, { [`{${position}, 1}`]: { Type: 'ActionOutput', OutputUUID: UUID.BASE64, OutputName: AUSGABE.BASE64 } });
    assert.equal(js.string.slice(position - 1, position + 2), `\`${PLATZHALTER}\``);
    assert.equal(js.string.split(SCHLUESSEL).length - 1, 1, 'der Schlüssel steht genau einmal im Skript');
    assert.equal(zumEinfuegen, `${fertigesSkript(SCHLUESSEL, { kennung: KENNUNG })}\n`);
  });

  test('gleicher Schlüssel ergibt Byte für Byte dieselbe Datei; anderer Schlüssel ändert nur den Schlüssel und die Kennung', async () => {
    const a = await erzeugeInhalte({ schluessel: SCHLUESSEL });
    const b = await erzeugeInhalte({ schluessel: SCHLUESSEL });
    assert.equal(a.plist, b.plist);
    assert.equal(a.plist, readFileSync(ergebnis.dateien.unsigniert, 'utf8'));
    const anderer = neuerSchluessel();
    const c = await erzeugeInhalte({ schluessel: anderer });
    assert.equal(c.plist.replaceAll(anderer, SCHLUESSEL).replaceAll(`Kennung ${c.kennung}`, `Kennung ${KENNUNG}`).replaceAll(`Kennung: ${c.kennung}`, `Kennung: ${KENNUNG}`), a.plist);
    assert.ok(!c.plist.includes(SCHLUESSEL));
  });

  for (const [name, engine] of [['WebKit (wie Safari)', webkit], ['Chromium', chromium]]) {
    test(`${name}: der Kurzbefehl aus der Datei meldet mit dem Foto einer echten Karte an und zeigt sonst die Meldung des Skripts`, nurMitPlutil, async () => {
      const browser = await engine.launch();
      const labor = await oeffneFotolabor(browser);
      const { bildwerkzeug } = labor;
      try {
        const zugang = { u: 'jürgen.müßig', p: 'Päss "wort" \'mit\' \\ `allem` ${drin} €' };
        // So groß fotografiert ein iPad (12 Megapixel); verkleinern und umwandeln übernimmt der Kurzbefehl.
        const aufnahme = await labor.foto(await verschluesseln(zugang, SCHLUESSEL), { breite: 4032, hoehe: 3024, karte: 1500 });
        let s = await oeffneSeite(browser);
        let lauf = await spieleKurzbefehl(kurzbefehl, aufnahme, async (skript) => (await s.fuehreAus(skript)).texte[0], { bildwerkzeug });
        assert.equal(lauf.ergebnis, 'OK');
        assert.deepEqual(lauf.hinweise, [], 'bei Erfolg zeigt der Kurzbefehl nichts an');
        assert.deepEqual([lauf.mitteilungen, lauf.geoeffnet, lauf.gestoppt], [[], [], false], 'aus Safari gestartet, läuft der Kurzbefehl bis zum Ende durch');
        assert.deepEqual(lauf.fotos, [{ kamera: 'Back', vorschau: true, anzahl: 1 }]);
        assert.equal(s.gesendet.length, 1);
        assert.equal(new URLSearchParams(s.gesendet[0].body).get('username'), zugang.u);
        assert.equal(new URLSearchParams(s.gesendet[0].body).get('password'), zugang.p);
        // In die Webseite kommt ein kleines JPEG, nicht das große Foto.
        const eingesetzt = Buffer.from(lauf.eingesetzt, 'base64');
        assert.deepEqual(bildGroesse(eingesetzt), { art: 'JPEG', breite: 1600, hoehe: 1200 });
        assert.ok(lauf.eingesetzt.length < 1_500_000, `der eingesetzte Text bleibt überschaubar (${lauf.eingesetzt.length} Zeichen)`);
        await s.schliesse();

        // Keine ByCS-Karte: Der Kurzbefehl zeigt die Meldung des Skripts als Hinweis.
        s = await oeffneSeite(browser);
        lauf = await spieleKurzbefehl(kurzbefehl, await labor.foto('https://example.org/'), async (skript) => (await s.fuehreAus(skript)).texte[0], { bildwerkzeug });
        assert.deepEqual(lauf.hinweise, [{ titel: NAME_DES_KURZBEFEHLS, text: MELDUNG.KEINE_KARTE }]);
        assert.equal(s.gesendet.length, 0);
        await s.schliesse();

        // Falsche Seite: Hinweis, zuerst die Lernplattform zu öffnen.
        s = await oeffneSeite(browser, 'https://lernplattform.bycs.de/my/courses.php');
        lauf = await spieleKurzbefehl(kurzbefehl, aufnahme, async (skript) => (await s.fuehreAus(skript)).texte[0], { bildwerkzeug });
        assert.deepEqual(lauf.hinweise, [{ titel: NAME_DES_KURZBEFEHLS, text: MELDUNG.FALSCHE_SEITE }]);
        assert.equal(s.gesendet.length, 0);
        await s.schliesse();
      } finally {
        await labor.schliesse();
        await browser.close();
      }
    });
  }

  test('ohne Safari-Seite gestartet (Home-Bildschirm): öffnet die Lernplattform, sagt per Mitteilung, wie es weitergeht, und hört auf', nurMitPlutil, async () => {
    const keinSkript = async () => { throw new Error('Ohne Safari-Seite darf kein Skript laufen.'); };
    const lauf = await spieleKurzbefehl(kurzbefehl, new Uint8Array(), keinSkript, { ausSafari: false });
    assert.deepEqual(lauf, {
      skript: null, eingesetzt: null, ergebnis: undefined, hinweise: [],
      mitteilungen: [{ titel: NAME_DES_KURZBEFEHLS, text: HINWEIS_OHNE_WEBSEITE }],
      geoeffnet: ['https://lernplattform.bycs.de/'],
      fotos: [], gestoppt: true,
    });
    // Mit eigenem Namen (--name) nennt die Mitteilung den Kurzbefehl so, wie er im Teilen-Menü heißt.
    const eigener = (await erzeugeInhalte({ schluessel: SCHLUESSEL, name: 'Anmeldung 3b' })).kurzbefehl;
    const zweiter = await spieleKurzbefehl(JSON.parse(JSON.stringify(eigener)), new Uint8Array(), keinSkript, { ausSafari: false });
    assert.deepEqual(zweiter.mitteilungen, [{ titel: 'Anmeldung 3b', text: 'Tippe jetzt in Safari auf „Teilen“ und dann auf „Anmeldung 3b“.' }]);
    // Die Selbstprüfung des Baus lässt die alte Einstellung (Fehlermeldung statt Fortfahren) nicht mehr zu.
    assert.throws(() => pruefeKurzbefehl({ ...eigener, WFWorkflowNoInputBehavior: { Name: 'WFWorkflowNoInputBehaviorShowError', Parameters: { Error: 'x' } } }), /Fortfahren/);
  });
});

// ---------- Bau-Programm von der Befehlszeile ----------

describe('Bau-Programm', () => {
  test('baut ohne Signatur und gibt den Schlüssel nicht aus', async () => {
    const ziel = unterordner('cli-ohne');
    const lauf = await bauProgramm([schluesselDatei(), '--ausgabe', ziel, '--ohne-signatur']);
    assert.equal(lauf.code, 0, lauf.text);
    assert.ok(keinSchluesselStueck(lauf.text), 'der Schlüssel erscheint nicht auf dem Bildschirm');
    assert.match(lauf.text, new RegExp(`Schlüssel-Kennung ${KENNUNG}`));
    assert.match(lauf.text, /NICHT signiert/);
    assert.ok(!lauf.text.includes(HINWEIS_SIGNIEREN), 'ohne Signatur geht nichts an Apple – also auch kein Hinweis darauf');
    assert.match(lauf.text, /enthalten den Schul-Schlüssel/);
    assert.deepEqual(readdirSync(ziel).sort(), [`${NAME_DES_KURZBEFEHLS}-Skript.txt`, 'unsigniert']);
    assert.deepEqual(readdirSync(path.join(ziel, 'unsigniert')), [`${NAME_DES_KURZBEFEHLS}.shortcut`]);
  });

  test('nimmt die Schlüssel-Datei auch mit --schluessel und einen eigenen Namen mit --name', async () => {
    const ziel = unterordner('cli-name');
    const lauf = await bauProgramm(['--schluessel', schluesselDatei(), '--ausgabe', ziel, '--name', 'Mit Karte anmelden', '--ohne-signatur']);
    assert.equal(lauf.code, 0, lauf.text);
    assert.ok(existsSync(path.join(ziel, 'unsigniert', 'Mit Karte anmelden.shortcut')));
    assert.ok(keinSchluesselStueck(lauf.text));
    if (hatPlutil) {
      const eigener = liesPlist(path.join(ziel, 'unsigniert', 'Mit Karte anmelden.shortcut'));
      const hinweis = eigener.WFWorkflowActions.find((a) => a.WFWorkflowActionIdentifier === AKTION.HINWEIS).WFWorkflowActionParameters;
      assert.equal(hinweis.WFAlertActionTitle, 'Mit Karte anmelden', 'die Hinweise des Kurzbefehls tragen seinen Namen');
    }
    const schlecht = await bauProgramm([schluesselDatei(), '--ausgabe', ziel, '--name', '../boese', '--ohne-signatur']);
    assert.equal(schlecht.code, 1);
    assert.match(schlecht.text, /Name des Kurzbefehls/);
  });

  test('lehnt einen direkt angegebenen Schlüssel ab, ohne ihn zu wiederholen, und schreibt dann nichts', async () => {
    const ziel = path.join(ORDNER, 'cli-direkt');
    for (const argumente of [[SCHLUESSEL], ['--schluessel', SCHLUESSEL], [`--${SCHLUESSEL.slice(2)}`], [SCHLUESSEL.slice(0, 41)]]) {
      const lauf = await bauProgramm([...argumente, '--ausgabe', ziel, '--ohne-signatur']);
      assert.notEqual(lauf.code, 0);
      assert.ok(keinSchluesselStueck(lauf.text) && !lauf.text.includes(SCHLUESSEL.slice(2)) && !lauf.text.includes(SCHLUESSEL.slice(0, 41)), 'der Schlüssel wird nicht wiederholt');
      assert.ok(!existsSync(ziel), 'es wurde nichts geschrieben');
    }
    const lauf = await bauProgramm([SCHLUESSEL, '--ohne-signatur', '--ausgabe', ziel]);
    assert.match(lauf.text, /nicht den Schlüssel selbst angeben/);
  });

  test('erklärt verständlich, wenn die Schlüssel-Datei fehlt oder nicht passt', async () => {
    const ziel = path.join(ORDNER, 'cli-fehler');
    let lauf = await bauProgramm([path.join(ORDNER, 'fehlt.txt'), '--ausgabe', ziel, '--ohne-signatur']);
    assert.equal(lauf.code, 1);
    assert.match(lauf.text, /Das hat nicht geklappt: Die Schlüssel-Datei wurde nicht gefunden/);
    lauf = await bauProgramm([schluesselDatei('kein schluessel hier\n', 'leer.txt'), '--ausgabe', ziel, '--ohne-signatur']);
    assert.equal(lauf.code, 1);
    assert.match(lauf.text, /kein Schul-Schlüssel gefunden/);
    const zwei = `${SCHLUESSEL}\n${neuerSchluessel()}\n`;
    lauf = await bauProgramm([schluesselDatei(zwei, 'zwei.txt'), '--ausgabe', ziel, '--ohne-signatur']);
    assert.equal(lauf.code, 1);
    assert.match(lauf.text, /mehrere verschiedene Schlüssel/);
    assert.ok(keinSchluesselStueck(lauf.text));
    lauf = await bauProgramm([]);
    assert.equal(lauf.code, 0);
    assert.match(lauf.text, /node build-kurzbefehl\.mjs <Schlüssel-Datei>/);
    lauf = await bauProgramm(['--ausgabe']);
    assert.equal(lauf.code, 2);
    lauf = await bauProgramm([schluesselDatei(), schluesselDatei(), '--ohne-signatur', '--ausgabe', ziel]);
    assert.equal(lauf.code, 2);
    assert.ok(!existsSync(ziel));
  });

  test('Signieren gelingt (Attrappe): die signierte Datei liegt bereit', nurUnix, async () => {
    const ziel = unterordner('cli-signiert');
    const gut = attrappe('gut.sh', '[ "$1" = sign ] && [ "$2" = --mode ] && [ "$3" = anyone ] && [ "$4" = --input ] && [ "$6" = --output ] || exit 9\nprintf \'AEA1\' > "$7"\ncat "$5" >> "$7"');
    const lauf = await bauProgramm([schluesselDatei(), '--ausgabe', ziel, '--signieren'], { BYCS_KURZBEFEHL_SIGNIERPROGRAMM: gut });
    assert.equal(lauf.code, 0, lauf.text);
    assert.match(lauf.text, /Fertig und signiert/);
    // Vor dem Signieren steht der ehrliche Hinweis, dass dabei eine Kopie an Apple geht.
    assert.ok(lauf.text.includes(HINWEIS_SIGNIEREN));
    assert.ok(lauf.text.indexOf(HINWEIS_SIGNIEREN) < lauf.text.indexOf('Fertig und signiert'));
    assert.ok(keinSchluesselStueck(lauf.text));
    const signiert = path.join(ziel, `${NAME_DES_KURZBEFEHLS}.shortcut`);
    assert.equal(readFileSync(signiert).subarray(0, 4).toString('latin1'), 'AEA1');
    assert.equal(statSync(signiert).mode & 0o777, 0o600);
    assert.ok(existsSync(path.join(ziel, 'unsigniert', `${NAME_DES_KURZBEFEHLS}.shortcut`)));
  });

  test('Signieren klappt auch, wenn macOS nicht in den Zielordner schreiben darf (zweites Laufwerk); der Zwischenordner verschwindet', nurUnix, async () => {
    const ziel = unterordner('cli-anderes-laufwerk');
    const protokoll = path.join(unterordner('attrappen'), 'zwischenordner.txt');
    // Wie der abgeschottete Dienst von macOS: Schreiben in den Ausgabe-Ordner der Lehrkraft wird verweigert.
    const sandbox = attrappe('sandbox.sh', [
      'case "$7" in "$BYCS_TEST_VERBOTEN"/*) echo "Error: The file “x.shortcut” couldn’t be saved in the folder “dist”." >&2; exit 1;; esac',
      'case "$5" in "$BYCS_TEST_VERBOTEN"/*) exit 8;; esac',
      'dirname "$7" > "$BYCS_TEST_PROTOKOLL"',
      'ls -ld "$(dirname "$7")" | cut -c1-10 >> "$BYCS_TEST_PROTOKOLL"',
      "printf 'AEA1' > \"$7\"",
      'cat "$5" >> "$7"',
    ].join('\n'));
    const lauf = await bauProgramm([schluesselDatei(), '--ausgabe', ziel, '--signieren'],
      { BYCS_KURZBEFEHL_SIGNIERPROGRAMM: sandbox, BYCS_TEST_VERBOTEN: realpathSync(ziel), BYCS_TEST_PROTOKOLL: protokoll });
    assert.equal(lauf.code, 0, lauf.text);
    assert.match(lauf.text, /Fertig und signiert/);
    const signiert = path.join(ziel, `${NAME_DES_KURZBEFEHLS}.shortcut`);
    assert.equal(readFileSync(signiert).subarray(0, 4).toString('latin1'), 'AEA1');
    assert.equal(statSync(signiert).mode & 0o777, 0o600);
    const [zwischen, rechte] = readFileSync(protokoll, 'utf8').trim().split('\n');
    assert.ok(!realpathSync(path.dirname(zwischen)).startsWith(realpathSync(ziel)), 'signiert wird außerhalb des Ausgabe-Ordners');
    assert.equal(rechte, 'drwx------', 'nur der eigene Benutzer kann den Zwischenordner lesen');
    assert.equal(existsSync(zwischen), false, 'der Zwischenordner mit dem Schlüssel ist wieder gelöscht');
  });

  test('Verweigert macOS das Speichern trotzdem, sagt die Meldung, was zu tun ist; der Zwischenordner verschwindet', nurUnix, async () => {
    const ordner = unterordner('signieren-verweigert');
    const eingabe = path.join(ordner, 'ein.shortcut');
    const ausgabe = path.join(ordner, 'aus.shortcut');
    writeFileSync(eingabe, (await erzeugeInhalte({ schluessel: SCHLUESSEL })).plist, { mode: 0o600 });
    const protokoll = path.join(ordner, 'zwischenordner.txt');
    const vorher = process.env.BYCS_TEST_PROTOKOLL;
    process.env.BYCS_TEST_PROTOKOLL = protokoll;
    try {
      const erg = await signiere({ eingabe, ausgabe, programm: attrappe('verweigert.sh', 'dirname "$7" > "$BYCS_TEST_PROTOKOLL"\necho "Error: The file “aus.shortcut” couldn’t be saved in the folder “dist”." >&2\nexit 1') });
      assert.deepEqual({ ok: erg.ok, grund: erg.grund }, { ok: false, grund: 'FEHLER' });
      assert.match(erg.erklaerung, /macOS hat das Speichern der signierten Datei verweigert/);
      assert.doesNotMatch(erg.erklaerung, /iCloud/, 'keine falsche Fährte');
      assert.ok(!existsSync(ausgabe));
      assert.equal(existsSync(readFileSync(protokoll, 'utf8').trim()), false, 'der Zwischenordner ist auch nach einem Fehler gelöscht');
    } finally {
      if (vorher === undefined) delete process.env.BYCS_TEST_PROTOKOLL; else process.env.BYCS_TEST_PROTOKOLL = vorher;
    }
  });

  test('Signieren scheitert (Attrappe): deutsche Erklärung, unsignierte Datei und Skript bleiben, keine alte Datei bleibt liegen', nurUnix, async () => {
    const ziel = unterordner('cli-scheitert');
    const alt = path.join(ziel, `${NAME_DES_KURZBEFEHLS}.shortcut`);
    writeFileSync(alt, 'AEA1 eine ältere signierte Datei, vielleicht mit einem anderen Schlüssel '.repeat(4));
    const kaputt = attrappe('kaputt.sh', 'echo "Error: The operation couldn’t be completed. (WFSigningErrorDomain error 1.)" >&2\nexit 1');
    const lauf = await bauProgramm([schluesselDatei(), '--ausgabe', ziel, '--signieren'], { BYCS_KURZBEFEHL_SIGNIERPROGRAMM: kaputt });
    assert.equal(lauf.code, 3, lauf.text);
    assert.match(lauf.text, /ACHTUNG – das Signieren hat nicht geklappt/);
    assert.match(lauf.text, /hat einen Fehler gemeldet/);
    assert.match(lauf.text, /WFSigningErrorDomain/, 'die Meldung des Befehls wird zur Fehlersuche gezeigt');
    assert.match(lauf.text, /Internetverbindung/);
    assert.match(lauf.text, /iCloud/);
    assert.match(lauf.text, /ANLEITUNG\.md, Abschnitt 3/);
    assert.ok(keinSchluesselStueck(lauf.text));
    assert.ok(!existsSync(alt), 'die alte signierte Datei wurde entfernt');
    assert.ok(existsSync(path.join(ziel, 'unsigniert', `${NAME_DES_KURZBEFEHLS}.shortcut`)), 'die unsignierte Datei bleibt');
    assert.ok(existsSync(path.join(ziel, `${NAME_DES_KURZBEFEHLS}-Skript.txt`)), 'das Skript für den Bau von Hand bleibt');
  });

  test('Signieren: fehlendes Programm, Zeitüberschreitung und unbrauchbare Ausgabe werden erkannt', nurUnix, async () => {
    const ordner = unterordner('signieren');
    const eingabe = path.join(ordner, 'ein.shortcut');
    const ausgabe = path.join(ordner, 'aus.shortcut');
    writeFileSync(eingabe, (await erzeugeInhalte({ schluessel: SCHLUESSEL })).plist, { mode: 0o600 });

    let erg = await signiere({ eingabe, ausgabe, programm: path.join(ordner, 'gibt-es-nicht') });
    assert.deepEqual({ ok: erg.ok, grund: erg.grund }, { ok: false, grund: 'KEIN_PROGRAMM' });
    assert.match(erg.erklaerung, /nur auf einem Mac/);

    erg = await signiere({ eingabe, ausgabe, programm: attrappe('schlaeft.sh', 'exec sleep 30'), zeitMs: 400 });
    assert.deepEqual({ ok: erg.ok, grund: erg.grund }, { ok: false, grund: 'ZEIT' });
    assert.match(erg.erklaerung, /abgebrochen/);

    erg = await signiere({ eingabe, ausgabe, programm: attrappe('muell.sh', 'echo "kein Kurzbefehl" > "$7"') });
    assert.deepEqual({ ok: erg.ok, grund: erg.grund }, { ok: false, grund: 'KEINE_DATEI' });
    assert.ok(!existsSync(ausgabe), 'eine unbrauchbare Ausgabe wird nicht liegen gelassen');

    erg = await signiere({ eingabe, ausgabe, programm: attrappe('nichts.sh', 'exit 0') });
    assert.deepEqual({ ok: erg.ok, grund: erg.grund }, { ok: false, grund: 'KEINE_DATEI' });

    for (const e of [erg]) assert.ok(keinSchluesselStueck(e.erklaerung));
  });

  test('als Funktion aufgerufen: Meldungen kommen über die übergebenen Ausgaben und enthalten den Schlüssel nie', async () => {
    const zeilen = [];
    const code = await kommandozeile([schluesselDatei(), '--ausgabe', unterordner('funktion'), '--ohne-signatur'], { aus: (t) => zeilen.push(t), fehler: (t) => zeilen.push(t) });
    assert.equal(code, 0);
    assert.ok(keinSchluesselStueck(zeilen.join('\n')));
  });

  test('der Schlüssel – auch ein Stück davon – erscheint nie auf dem Bildschirm, wie auch immer er hineingerät', async () => {
    // Schlüssel versehentlich statt der Datei angegeben – mit Anführungszeichen, Leerzeichen, Satzzeichen,
    // angehängter Endung, als Teil eines Pfads oder unvollständig mit Tippfehler.
    const ziel = path.join(ORDNER, 'cli-schluessel-teil');
    for (const angabe of [
      `${SCHLUESSEL}.`, `'${SCHLUESSEL}'`, `"${SCHLUESSEL}"`, `${SCHLUESSEL} `, ` ${SCHLUESSEL}`, `${SCHLUESSEL}\n`,
      `x${SCHLUESSEL}`, `${SCHLUESSEL}.txt`, `/gibt/es/nicht/${SCHLUESSEL}`, `${SCHLUESSEL.slice(0, 30)}!`,
      `${SCHLUESSEL.slice(3)}`, `${SCHLUESSEL.slice(0, 20)}-tippfehler`, `Schlüssel: ${SCHLUESSEL}`,
    ]) {
      await assert.rejects(leseSchluesselDatei(angabe), (fehler) => fehler instanceof BauFehler && keinSchluesselStueck(fehler.message), 'Meldung ohne Schlüssel');
      const lauf = await bauProgramm([angabe, '--ausgabe', ziel, '--ohne-signatur']);
      assert.equal(lauf.code, 1, 'es wird nichts gebaut');
      assert.ok(keinSchluesselStueck(lauf.text), 'die Angabe wird nicht wiederholt');
      assert.ok(!existsSync(ziel), 'es wurde nichts geschrieben');
    }
    // Ist ein Schlüssel zu erkennen, gibt es den passenden Hinweis.
    for (const angabe of [`${SCHLUESSEL}.`, `'${SCHLUESSEL}'`, ` ${SCHLUESSEL}`, `${SCHLUESSEL}.txt`]) {
      await assert.rejects(leseSchluesselDatei(angabe), /nicht den Schlüssel selbst angeben/);
    }
    // Ein Stück des Schlüssels im Namen des Kurzbefehls wird abgelehnt (der Name erscheint auf jedem iPad) …
    for (const name of [SCHLUESSEL, `Anmeldung ${SCHLUESSEL.slice(10, 20)}`]) {
      const lauf = await bauProgramm([schluesselDatei(), '--ausgabe', ziel, '--name', name, '--ohne-signatur']);
      assert.equal(lauf.code, 1, lauf.code);
      assert.match(lauf.text, /darf keinen Teil des Schul-Schlüssels enthalten/);
      assert.ok(keinSchluesselStueck(lauf.text));
      assert.ok(!existsSync(ziel), 'es wurde nichts geschrieben');
    }
    // … und steckt eines im Ausgabe-Ordner, wird es in jeder Ausgabe abgedeckt.
    const ordnerMitStueck = path.join(ORDNER, `ordner-${SCHLUESSEL.slice(5, 17)}-ende`);
    const lauf = await bauProgramm([schluesselDatei(), '--ausgabe', ordnerMitStueck, '--ohne-signatur']);
    assert.equal(lauf.code, 0, 'gebaut wird trotzdem');
    assert.ok(keinSchluesselStueck(lauf.text));
    assert.match(lauf.text, /ordner-…-ende/);
    assert.ok(existsSync(path.join(ordnerMitStueck, 'unsigniert', `${NAME_DES_KURZBEFEHLS}.shortcut`)));
  });

  test('Filter für die Ausgabe: deckt jedes Stück ab 8 Zeichen ab und lässt alles andere stehen', () => {
    assert.equal(SCHLUESSEL_STUECK, 8);
    const k = SCHLUESSEL;
    assert.equal(ohneSchluessel(`vorher ${k} nachher`, k), 'vorher … nachher');
    assert.equal(ohneSchluessel(`a${k.slice(0, 8)}b${k.slice(20, 35)}c`, k), 'a…b…c');
    assert.equal(ohneSchluessel(`${k.slice(0, 7)}`, k), k.slice(0, 7), '7 Zeichen sind kein erkennbares Stück');
    assert.equal(ohneSchluessel('Schlüssel-Kennung AB12, nichts Geheimes', k), 'Schlüssel-Kennung AB12, nichts Geheimes');
    assert.equal(ohneSchluessel('beliebig', null), 'beliebig');
    assert.equal(enthaeltSchluesselStueck(`x${k.slice(30)}`, k), true);
    assert.equal(enthaeltSchluesselStueck('ganz harmlos', k), false);
    // Zufällige Texte mit eingestreuten Stücken: Danach ist nie mehr ein Stück zu finden.
    for (let i = 0; i < 300; i++) {
      const von = Math.floor(Math.random() * 36);
      const bis = von + 8 + Math.floor(Math.random() * (43 - von - 8 + 1));
      const text = `${'ä/ x'.repeat(i % 5)}${k.slice(von, bis)}${i % 3 ? k.slice(0, 9) : ''}-${i}`;
      assert.ok(keinSchluesselStueck(ohneSchluessel(text, k)), text.length);
    }
  });
});

// ---------- Doppelklick-Helfer ----------

describe('Doppelklick-Helfer „Kurzbefehl bauen.command“', () => {
  const HELFER = fileURLToPath(new URL('../Kurzbefehl bauen.command', import.meta.url));
  const ZSH = '/bin/zsh';
  const nurMitZsh = existsSync(ZSH) ? {} : { skip: 'braucht die Shell zsh (auf jedem Mac vorhanden)' };

  /**
   * Startet den Helfer ohne Terminal. Er wartet dann auf keine Taste und öffnet kein Fenster.
   * `eingabe` ist das, was jemand in das Fenster tippen oder ziehen würde.
   */
  async function helfer(argumente, eingabe = '') {
    const umgebung = { ...process.env, PATH: `${path.dirname(process.execPath)}:${process.env.PATH ?? ''}` };
    const lauf = starte(ZSH, [HELFER, ...argumente], { env: umgebung, timeout: 60_000 });
    lauf.child.stdin.end(eingabe);
    try {
      const { stdout, stderr } = await lauf;
      return { code: 0, text: stdout + stderr };
    } catch (fehler) {
      return { code: fehler.code, text: `${fehler.stdout ?? ''}${fehler.stderr ?? ''}` };
    }
  }

  test('lässt sich per Doppelklick starten und baut mit der angegebenen Schlüssel-Datei', nurMitZsh, async () => {
    assert.ok(statSync(HELFER).mode & 0o100, 'die Datei ist als ausführbar markiert');
    const ziel = path.join(ORDNER, 'helfer-angabe');
    const lauf = await helfer([schluesselDatei(), '--ausgabe', ziel, '--ohne-signatur']);
    assert.equal(lauf.code, 0, lauf.text);
    assert.match(lauf.text, new RegExp(`Schlüssel-Kennung ${KENNUNG}`));
    assert.ok(keinSchluesselStueck(lauf.text), 'der Schlüssel erscheint nicht auf dem Bildschirm');
    assert.ok(existsSync(path.join(ziel, 'unsigniert', `${NAME_DES_KURZBEFEHLS}.shortcut`)));
  });

  test('nimmt eine ins Fenster gezogene Datei an – auch mit Leerzeichen, Klammern und Umlauten im Namen', nurMitZsh, async () => {
    const ziel = path.join(ORDNER, 'helfer-gezogen');
    const datei = schluesselDatei(SCHLUESSEL, 'Schul-Schlüssel (Kopie 2).txt');
    // So trägt das Terminal eine hineingezogene Datei ein: vor Leer- und Sonderzeichen ein „\“, am Ende ein Leerzeichen.
    const gezogen = `${datei.replace(/([ ()'"\\&;])/g, '\\$1')} \n`;
    assert.notEqual(gezogen.trim(), datei);
    const lauf = await helfer(['', '--ausgabe', ziel, '--ohne-signatur'], gezogen);
    assert.equal(lauf.code, 0, lauf.text);
    assert.match(lauf.text, /Bitte ziehen Sie jetzt die Schlüssel-Datei/);
    assert.match(lauf.text, /Nur wenn Sie dann „ja“/, 'der Helfer kündigt an, dass nur „ja“ signiert');
    assert.match(lauf.text, new RegExp(`Schlüssel-Kennung ${KENNUNG}`));
    assert.ok(keinSchluesselStueck(lauf.text));
    assert.ok(existsSync(path.join(ziel, 'unsigniert', `${NAME_DES_KURZBEFEHLS}.shortcut`)));
  });

  test('ohne Datei – oder mit dem Schlüssel selbst – wird nichts gebaut und der Schlüssel nicht wiederholt', nurMitZsh, async () => {
    const ziel = path.join(ORDNER, 'helfer-nichts');
    let lauf = await helfer(['', '--ausgabe', ziel, '--ohne-signatur'], '\n');
    assert.equal(lauf.code, 2, lauf.text);
    assert.match(lauf.text, /keine Datei angegeben/);
    lauf = await helfer(['', '--ausgabe', ziel, '--ohne-signatur'], `${SCHLUESSEL}\n`);
    assert.equal(lauf.code, 1, lauf.text);
    assert.match(lauf.text, /nicht den Schlüssel selbst angeben/);
    assert.ok(keinSchluesselStueck(lauf.text));
    assert.ok(!existsSync(ziel), 'es wurde nichts geschrieben');
  });

  test('ohne Terminal gestartet (und ohne --signieren): baut, signiert aber nicht – auch nicht nach einem vorab getippten „ja“', { ...nurMitZsh, ...nurUnix }, async () => {
    const ziel = path.join(ORDNER, 'helfer-kein-terminal');
    const spur = path.join(unterordner('spuren'), 'helfer.txt');
    const verraeter = attrappe('helfer-verraeter.sh', `echo gestartet > "${spur}"\nexit 1`);
    const datei = schluesselDatei(SCHLUESSEL, 'helfer-schluessel.txt');
    const umgebung = { ...process.env, PATH: `${path.dirname(process.execPath)}:${process.env.PATH ?? ''}`, BYCS_KURZBEFEHL_SIGNIERPROGRAMM: verraeter };
    const lauf = starte(ZSH, [HELFER, '', '--ausgabe', ziel], { env: umgebung, timeout: 60_000 });
    lauf.child.stdin.end(`${datei}\nja\n`);
    const { stdout, stderr } = await lauf;
    const text = stdout + stderr;
    assert.match(text, /NICHT signiert/);
    assert.match(text, /--signieren/);
    assert.ok(!existsSync(spur), 'das Signier-Programm wurde nicht gestartet');
    assert.ok(keinSchluesselStueck(text));
    assert.ok(existsSync(path.join(ziel, 'unsigniert', `${NAME_DES_KURZBEFEHLS}.shortcut`)));
  });
});

// ---------- Rückfrage vor dem Signieren ----------

describe('Rückfrage vor dem Signieren (dabei geht eine Kopie des Kurzbefehls an Apple)', () => {
  /** Lässt das Bau-Programm für die Dauer von `tue` statt „shortcuts sign“ eine Attrappe verwenden. */
  async function mitSignierProgramm(programm, tue) {
    const vorher = process.env.BYCS_KURZBEFEHL_SIGNIERPROGRAMM;
    process.env.BYCS_KURZBEFEHL_SIGNIERPROGRAMM = programm;
    try { return await tue(); } finally {
      if (vorher === undefined) delete process.env.BYCS_KURZBEFEHL_SIGNIERPROGRAMM; else process.env.BYCS_KURZBEFEHL_SIGNIERPROGRAMM = vorher;
    }
  }
  /** Eine Attrappe, die eine Spur hinterlässt, falls sie doch gestartet wird. */
  const verraeter = (name) => {
    const spur = path.join(unterordner('spuren'), `${name}.txt`);
    return { spur, programm: attrappe(`${name}.sh`, `echo gestartet > "${spur}"\nexit 1`) };
  };
  const GUT = '[ "$1" = sign ] || exit 9\nprintf \'AEA1\' > "$7"\ncat "$5" >> "$7"';

  test('nur „ja“ oder „j“ ist eine Zustimmung; leer oder „nein“ heißt nein; Unklares wird höchstens dreimal erfragt', async () => {
    for (const a of ['j', 'J', 'ja', 'Ja', 'JA', ' ja ', 'ja\n']) assert.equal(istJa(a), true, a);
    for (const a of ['', ' ', '\n', 'n', 'nein', 'nee', 'Nein!', 'nein.', 'nicht', 'nein danke', 'abbrechen', 'stopp', 'q', '0', 'y', 'yes', 'jaa', 'ja!', 'jein', 'ok', 'Ja bitte', undefined, null]) {
      assert.equal(istJa(a), false, String(a));
    }
    for (const a of ['', ' ', '\n', 'n', 'N', ' n ', 'nein', 'Nein!', 'NEIN', 'nee', 'nö', 'no', 'nicht', 'nein danke', undefined, null]) assert.equal(istNein(a), true, String(a));
    for (const a of ['ja', 'j', 'yes', 'abbrechen', 'stopp', 'q', '0', 'ok']) assert.equal(istNein(a), false, a);

    assert.equal(MAX_FRAGEN, 3);
    /** Beantwortet die Fragen der Reihe nach; sind keine Antworten mehr da, wird die Frage abgebrochen (wie mit ctrl-D). */
    const mit = async (...antworten) => {
      const fragen = [];
      const zeilen = [];
      const ok = await frageZustimmung(async (text) => { fragen.push(text); if (!antworten.length) throw new Error('abgebrochen'); return antworten.shift(); }, (t) => zeilen.push(t));
      return { ok, fragen, text: zeilen.join('\n') };
    };
    assert.deepEqual((await mit('ja')).ok, true);
    for (const nein of ['', 'n', 'nee', 'Nein!']) assert.deepEqual(await mit(nein), { ok: false, fragen: [FRAGE_SIGNIEREN], text: '' }, nein);
    assert.deepEqual(await mit('yes', 'j'), { ok: true, fragen: [FRAGE_SIGNIEREN, FRAGE_NOCHMAL], text: '' });
    assert.deepEqual(await mit('abbrechen', 'n'), { ok: false, fragen: [FRAGE_SIGNIEREN, FRAGE_NOCHMAL], text: '' });
    const unklar = await mit('?', 'jaa', 'ok', 'ja');
    assert.equal(unklar.ok, false, 'nach drei unklaren Antworten wird nicht mehr gefragt und nicht signiert');
    assert.equal(unklar.fragen.length, 3);
    assert.match(unklar.text, /Keine eindeutige Antwort – es wird nicht signiert/);
    const abgebrochen = await mit();
    assert.equal(abgebrochen.ok, false);
    assert.match(abgebrochen.text, /Keine Antwort erhalten – es wird nicht signiert/);
    // Die Frage sagt, was zu tun ist.
    assert.match(FRAGE_SIGNIEREN, /„ja“ eintippen/);
    assert.match(FRAGE_SIGNIEREN, /nur Eingabetaste = nein/);
  });

  test('Antwort „n“: es wird nicht signiert – das Signier-Programm wird gar nicht erst gestartet', nurUnix, async () => {
    const { spur, programm } = verraeter('nein');
    const zeilen = [];
    const fragen = [];
    const code = await mitSignierProgramm(programm, () => kommandozeile([schluesselDatei(), '--ausgabe', unterordner('frage-nein')], {
      aus: (text) => zeilen.push(text), fehler: (text) => zeilen.push(text), frage: async (text) => { fragen.push(text); return ' N '; },
    }));
    const text = zeilen.join('\n');
    assert.equal(code, 0, text);
    assert.deepEqual(fragen, [FRAGE_SIGNIEREN], 'es wird genau einmal gefragt');
    assert.ok(!existsSync(spur), 'nichts wurde an das Signier-Programm (und damit an Apple) gegeben');
    assert.ok(text.includes(HINWEIS_SIGNIEREN), 'vor der Frage steht, was beim Signieren geschieht');
    assert.match(text, /NICHT signiert/);
    assert.match(text, /Doch signieren/);
    assert.ok(keinSchluesselStueck(text));
    assert.ok(existsSync(path.join(ORDNER, 'frage-nein', 'unsigniert', `${NAME_DES_KURZBEFEHLS}.shortcut`)), 'die Fassung für den Bau von Hand liegt bereit');
  });

  test('nur die Eingabetaste (leere Antwort) oder ein „nein“ in jeder Schreibweise: es wird nicht signiert', nurUnix, async () => {
    let nr = 0;
    for (const antwort of ['', ' ', 'n', 'nein', 'Nein!', 'nee', 'nö', 'no', 'nicht', 'nein danke']) {
      nr += 1;
      const { spur, programm } = verraeter(`nein-${nr}`);
      const fragen = [];
      const zeilen = [];
      const code = await mitSignierProgramm(programm, () => kommandozeile([schluesselDatei(), '--ausgabe', unterordner(`frage-nein-${nr}`)], {
        aus: (text) => zeilen.push(text), fehler: (text) => zeilen.push(text), frage: async (text) => { fragen.push(text); return antwort; },
      }));
      const text = zeilen.join('\n');
      assert.equal(code, 0, text);
      assert.deepEqual(fragen, [FRAGE_SIGNIEREN], `Antwort ${JSON.stringify(antwort)}: es wird genau einmal gefragt`);
      assert.ok(!existsSync(spur), `Antwort ${JSON.stringify(antwort)}: nichts wurde an das Signier-Programm (und damit an Apple) gegeben`);
      assert.match(text, /NICHT signiert/);
      assert.match(text, /nicht mit „ja“ geantwortet/);
      assert.match(text, /bei der Frage „ja“ eintippen/);
    }
  });

  test('Antwort „ja“: es wird signiert – bei einer unklaren Antwort erst nach der zweiten Frage', nurUnix, async () => {
    for (const [antworten, erwarteteFragen] of [[['ja'], [FRAGE_SIGNIEREN]], [[' J '], [FRAGE_SIGNIEREN]], [['yes', 'ja'], [FRAGE_SIGNIEREN, FRAGE_NOCHMAL]]]) {
      const zeilen = [];
      const fragen = [];
      const ziel = unterordner(`frage-ja-${fragen.length}-${antworten.length}-${antworten[0].trim()}`);
      const code = await mitSignierProgramm(attrappe('gut-frage.sh', GUT), () => kommandozeile([schluesselDatei(), '--ausgabe', ziel], {
        aus: (text) => zeilen.push(text), fehler: (text) => zeilen.push(text), frage: async (text) => { fragen.push(text); return antworten.shift(); },
      }));
      assert.equal(code, 0, zeilen.join('\n'));
      assert.deepEqual(fragen, erwarteteFragen);
      assert.match(zeilen.join('\n'), /Fertig und signiert/);
      assert.ok(existsSync(path.join(ziel, `${NAME_DES_KURZBEFEHLS}.shortcut`)));
    }
  });

  test('drei unklare Antworten: es wird nicht signiert', nurUnix, async () => {
    const { spur, programm } = verraeter('unklar');
    const antworten = ['yes', 'jaa', 'ok'];
    const fragen = [];
    const zeilen = [];
    const code = await mitSignierProgramm(programm, () => kommandozeile([schluesselDatei(), '--ausgabe', unterordner('frage-unklar')], {
      aus: (text) => zeilen.push(text), fehler: (text) => zeilen.push(text), frage: async (text) => { fragen.push(text); return antworten.shift(); },
    }));
    assert.equal(code, 0);
    assert.deepEqual(fragen, [FRAGE_SIGNIEREN, FRAGE_NOCHMAL, FRAGE_NOCHMAL]);
    assert.ok(!existsSync(spur));
    assert.match(zeilen.join('\n'), /Keine eindeutige Antwort – es wird nicht signiert/);
    assert.match(zeilen.join('\n'), /NICHT signiert/);
  });

  test('abgebrochene Rückfrage: keine Zustimmung, also kein Signieren', nurUnix, async () => {
    const { spur, programm } = verraeter('abbruch');
    const zeilen = [];
    const code = await mitSignierProgramm(programm, () => kommandozeile([schluesselDatei(), '--ausgabe', unterordner('frage-abbruch')], {
      aus: (text) => zeilen.push(text), fehler: (text) => zeilen.push(text), frage: async () => { throw new Error('Eingabe beendet'); },
    }));
    const text = zeilen.join('\n');
    assert.equal(code, 0, text);
    assert.match(text, /Keine Antwort erhalten – es wird nicht signiert/);
    assert.match(text, /NICHT signiert/);
    assert.ok(!existsSync(spur));
  });

  test('mit --ohne-signatur wird nicht gefragt; ohne Terminal wird nur mit --signieren signiert', nurUnix, async () => {
    const { spur, programm } = verraeter('ohne');
    let gefragt = 0;
    let code = await mitSignierProgramm(programm, () => kommandozeile([schluesselDatei(), '--ausgabe', unterordner('frage-ohne'), '--ohne-signatur'], {
      aus: () => {}, fehler: () => {}, frage: async () => { gefragt += 1; return 'ja'; },
    }));
    assert.equal(code, 0);
    assert.equal(gefragt, 0, 'wer nicht signieren will, wird nicht gefragt');
    assert.ok(!existsSync(spur));

    // Ohne Terminal (ein anderes Programm startet den Bau) und ohne Angabe: keine Frage möglich – also
    // wird NICHT signiert. Die Ausgabe sagt, wie es doch geht.
    const kein = verraeter('kein-terminal');
    let zeilen = [];
    const ziel = unterordner('frage-kein-terminal');
    code = await mitSignierProgramm(kein.programm, () => kommandozeile([schluesselDatei(), '--ausgabe', ziel], {
      aus: (text) => zeilen.push(text), fehler: (text) => zeilen.push(text),
    }));
    let text = zeilen.join('\n');
    assert.equal(code, 0, text);
    assert.ok(!existsSync(kein.spur), 'ohne ausdrückliche Zustimmung geht nichts an Apple');
    assert.match(text, /NICHT signiert/);
    assert.match(text, /nicht in einem Terminal-Fenster/);
    assert.match(text, /--signieren anhängen/);
    assert.ok(existsSync(path.join(ziel, 'unsigniert', `${NAME_DES_KURZBEFEHLS}.shortcut`)));
    assert.ok(!existsSync(path.join(ziel, `${NAME_DES_KURZBEFEHLS}.shortcut`)));
    // Ebenso, wenn das Programm wirklich ohne Terminal gestartet wird.
    const lauf = await bauProgramm([schluesselDatei(), '--ausgabe', unterordner('frage-kein-terminal-befehl')], { BYCS_KURZBEFEHL_SIGNIERPROGRAMM: kein.programm });
    assert.equal(lauf.code, 0, lauf.text);
    assert.ok(!existsSync(kein.spur));
    assert.match(lauf.text, /--signieren/);
    // Auch als Funktion: baue() signiert nur mit signieren: true.
    const standard = await mitSignierProgramm(kein.programm, () => baue({ schluessel: SCHLUESSEL, ausgabe: unterordner('baue-standard') }));
    assert.equal(standard.signatur.grund, 'NICHT_VERSUCHT');
    assert.ok(!existsSync(kein.spur));

    // Mit --signieren: ohne Frage signiert (auch im Terminal) – aber erst nach dem Hinweis, was dabei geschieht.
    zeilen = [];
    gefragt = 0;
    code = await mitSignierProgramm(attrappe('gut-ohne-frage.sh', GUT), () => kommandozeile([schluesselDatei(), '--ausgabe', unterordner('frage-signieren'), '--signieren'], {
      aus: (t) => zeilen.push(t), fehler: (t) => zeilen.push(t), frage: async () => { gefragt += 1; return 'n'; },
    }));
    text = zeilen.join('\n');
    assert.equal(code, 0, text);
    assert.equal(gefragt, 0);
    assert.ok(text.includes(HINWEIS_SIGNIEREN));
    assert.ok(text.indexOf(HINWEIS_SIGNIEREN) < text.indexOf('Fertig und signiert'));

    // Beide Angaben zugleich: Fehler – nichts gebaut, nichts signiert.
    const beide = path.join(ORDNER, 'frage-beide');
    const widerspruch = await bauProgramm([schluesselDatei(), '--ausgabe', beide, '--signieren', '--ohne-signatur'], { BYCS_KURZBEFEHL_SIGNIERPROGRAMM: kein.programm });
    assert.equal(widerspruch.code, 2);
    assert.match(widerspruch.text, /nur eine der beiden Angaben/);
    assert.ok(!existsSync(beide));
    assert.ok(!existsSync(kein.spur));
  });

  const SCRIPT = '/usr/bin/script';
  const nurMitScheinTerminal = process.platform === 'darwin' && existsSync(SCRIPT) ? {} : { skip: 'braucht das macOS-Werkzeug „script“ für ein Schein-Terminal' };
  /**
   * Startet das Bau-Programm in einem Schein-Terminal – ohne Fenster. `vorab` wird sofort getippt, also
   * bevor die Frage erscheint; `antwort` wird getippt, sobald die Frage zu sehen ist.
   * („cat“ davor, weil „script“ seine Eingabe nicht direkt von Node entgegennimmt.)
   */
  async function imScheinTerminal({ programm, ziel, vorab = '', antwort, befehl = [process.execPath, BAU_PROGRAMM, schluesselDatei(), '--ausgabe', ziel] }) {
    const kind = spawn('/bin/sh', ['-c', `cat | ${SCRIPT} -q /dev/null "$@"`, 'sh', ...befehl], {
      env: { ...process.env, PATH: `${path.dirname(process.execPath)}:${process.env.PATH ?? ''}`, BYCS_KURZBEFEHL_SIGNIERPROGRAMM: programm }, stdio: ['pipe', 'pipe', 'pipe'], detached: true,
    });
    let text = '';
    let fragen = 0;
    let wecker;
    try {
      if (vorab) kind.stdin.write(vorab);
      await new Promise((weiter, abbruch) => {
        wecker = setTimeout(() => abbruch(new Error(`Zeit abgelaufen. Bisherige Ausgabe:\n${text}`)), 30_000);
        kind.stdout.on('data', (stueck) => {
          text += stueck;
          // (genau der Wortlaut der Frage – der Doppelklick-Helfer kündigt sie vorher schon in eigenen Worten an)
          const gestellt = text.split(FRAGE_SIGNIEREN.trim()).length - 1;
          if (gestellt > fragen) { fragen = gestellt; kind.stdin.write(antwort); }
          if (text.includes('nach dem Einrichten der iPads')) weiter();
        });
        kind.stderr.on('data', (stueck) => { text += stueck; });
        kind.on('error', abbruch);
      });
    } finally {
      clearTimeout(wecker);
      kind.stdin.destroy();
      try { process.kill(-kind.pid, 'SIGKILL'); } catch { /* schon beendet */ }
    }
    return { text, fragen };
  }

  test('in einem Terminal-Fenster erscheint die Frage wirklich; „n“ baut ohne Signatur', nurMitScheinTerminal, async () => {
    const { spur, programm } = verraeter('terminal');
    const ziel = path.join(ORDNER, 'frage-terminal');
    const { text, fragen } = await imScheinTerminal({ programm, ziel, antwort: 'n\n' });
    assert.equal(fragen, 1, 'die Frage wurde gestellt');
    assert.ok(text.indexOf('an Apple') < text.indexOf('Jetzt signieren?'), 'erst der Hinweis, dann die Frage');
    assert.match(text, /NICHT signiert/);
    assert.ok(!existsSync(spur), 'das Signier-Programm wurde nicht gestartet');
    assert.ok(keinSchluesselStueck(text));
    assert.ok(existsSync(path.join(ziel, 'unsigniert', `${NAME_DES_KURZBEFEHLS}.shortcut`)));
    assert.ok(!existsSync(path.join(ziel, `${NAME_DES_KURZBEFEHLS}.shortcut`)));
  });

  test('im Terminal zählt nur, was nach dem Erscheinen der Frage getippt wird', nurMitScheinTerminal, async () => {
    // „ja“ schon vorher getippt – mit oder ohne Eingabetaste –, auf die Frage dann nur die Eingabetaste: nicht signiert.
    for (const [name, vorab] of [['vorab-ja', 'ja\n'], ['vorab-halb', 'ja']]) {
      const { spur, programm } = verraeter(name);
      const ziel = path.join(ORDNER, name);
      const { text, fragen } = await imScheinTerminal({ programm, ziel, vorab, antwort: '\n' });
      assert.equal(fragen, 1, name);
      assert.match(text, /NICHT signiert/, name);
      assert.ok(!existsSync(spur), `${name}: das vorab Getippte galt nicht als Antwort`);
      assert.ok(keinSchluesselStueck(text));
    }
    // Ein ungeduldiges zweites Drücken der Eingabetaste (nach dem Hineinziehen der Schlüssel-Datei) zählt
    // ebenfalls nicht als Antwort: Die Frage wartet trotzdem – wer dann „ja“ eintippt, signiert.
    const ziel = path.join(ORDNER, 'vorab-eingabetaste');
    const { text, fragen } = await imScheinTerminal({ programm: attrappe('gut-terminal.sh', GUT), ziel, vorab: '\n\n', antwort: 'ja\n' });
    assert.equal(fragen, 1);
    assert.match(text, /Fertig und signiert/);
    assert.ok(existsSync(path.join(ziel, `${NAME_DES_KURZBEFEHLS}.shortcut`)));
    assert.ok(keinSchluesselStueck(text));
  });

  test('Doppelklick-Helfer im Terminal: Datei hineinziehen, zweimal Eingabetaste – das zweite Mal ist keine Zustimmung', { ...nurMitScheinTerminal, ...(existsSync('/bin/zsh') ? {} : { skip: 'braucht zsh' }) }, async () => {
    const { spur, programm } = verraeter('helfer-terminal');
    const ziel = path.join(ORDNER, 'helfer-terminal');
    const helfer = fileURLToPath(new URL('../Kurzbefehl bauen.command', import.meta.url));
    const datei = schluesselDatei(SCHLUESSEL, 'helfer-terminal-schluessel.txt');
    // So wie im Terminal-Fenster: Pfad (mit Leerzeichen am Ende), Eingabetaste, gleich noch einmal Eingabetaste.
    // Auf die Frage dann nur die Eingabetaste.
    const { text, fragen } = await imScheinTerminal({ programm, ziel, befehl: ['/bin/zsh', helfer, '', '--ausgabe', ziel], vorab: `${datei} \n\n`, antwort: '\n' });
    assert.equal(fragen, 1, 'die Frage erscheint und wartet auf eine Antwort');
    assert.match(text, /NICHT signiert/);
    assert.ok(!existsSync(spur), 'das Signier-Programm wurde nicht gestartet');
    assert.ok(keinSchluesselStueck(text));
    assert.ok(existsSync(path.join(ziel, 'unsigniert', `${NAME_DES_KURZBEFEHLS}.shortcut`)));
  });
});
