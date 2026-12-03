// Baut den Kurzbefehl als Datenstruktur – genau so, wie die Kurzbefehle-App ihn in einer Datei speichert.
//
// Ablauf des Kurzbefehls (Reihenfolge der Aktionen):
//   1. Kommentar                          – Erklärung für die Lehrkraft
//   2. QR- oder Strichcode scannen        – Kamera, liefert die Karte
//   3. Text                               – macht aus dem Scan sicher einen reinen Text („Kartentext“).
//                                           Ein gescannter Code ließe sich sonst auch als Bild weiterreichen.
//   4. Base64-Codieren                    – Sicherheits-Schritt: danach sind nur noch harmlose Zeichen übrig
//   5. JavaScript auf Webseite ausführen  – entschlüsselt, füllt aus, drückt einmal auf „Login“
//   6. Text                               – macht aus der Rückmeldung des Skripts sicher einen Text („Meldung“).
//                                           Das Ergebnis eines Skripts könnte sonst auch eine Zahl oder Liste sein.
//   7. Wenn „Meldung“ ist nicht „OK“
//   8.     Hinweis anzeigen               – zeigt die Meldung des Skripts
//   9. Ende von „Wenn“
//
// Woher die Bezeichner stammen und wie sicher sie sind, steht in ANLEITUNG.md (Abschnitt „Quellen“).

import { MARKE_KARTE, PLATZHALTER, teileAnKartenMarke } from './skript.mjs';

export const NAME_DES_KURZBEFEHLS = 'ByCS-Anmeldung';
export const ERFOLG = 'OK';

export const AKTION = Object.freeze({
  KOMMENTAR: 'is.workflow.actions.comment',
  SCANNEN: 'is.workflow.actions.scanbarcode',
  TEXT: 'is.workflow.actions.gettext',
  BASE64: 'is.workflow.actions.base64encode',
  JAVASCRIPT: 'is.workflow.actions.runjavascriptonwebpage',
  WENN: 'is.workflow.actions.conditional',
  HINWEIS: 'is.workflow.actions.alert',
});

/** Feste Kennungen der Aktionen – über sie greift eine Aktion auf das Ergebnis einer früheren zu. */
export const UUID = Object.freeze({
  SCAN: 'B1C50001-5CA7-4B1C-8A01-0000000000A1',
  KARTENTEXT: 'B1C50002-5CA7-4B1C-8A01-0000000000A2',
  BASE64: 'B1C50003-5CA7-4B1C-8A01-0000000000A3',
  JAVASCRIPT: 'B1C50004-5CA7-4B1C-8A01-0000000000A4',
  MELDUNG: 'B1C50009-5CA7-4B1C-8A01-0000000000A9',
  WENN_GRUPPE: 'B1C50005-5CA7-4B1C-8A01-0000000000A5',
  WENN: 'B1C50006-5CA7-4B1C-8A01-0000000000A6',
  HINWEIS: 'B1C50007-5CA7-4B1C-8A01-0000000000A7',
  WENN_ENDE: 'B1C50008-5CA7-4B1C-8A01-0000000000A8',
});

/**
 * So heißen die Ergebnisse der Aktionen. Drei Namen sind die der deutschen Kurzbefehle-App; die
 * beiden „Text“-Aktionen bekommen eigene Namen, damit man sie im Kurzbefehl auseinanderhalten kann.
 */
export const AUSGABE = Object.freeze({
  SCAN: 'QR-/Strichcode',
  KARTENTEXT: 'Kartentext',
  BASE64: 'Base64-Codiert',
  JAVASCRIPT: 'JavaScript-Ergebnis',
  MELDUNG: 'Meldung',
});

/** Bedingung „ist nicht“ der Aktion „Wenn“ (Zahlenwert, wie ihn die Kurzbefehle-App speichert). */
export const BEDINGUNG_IST_NICHT = 5;

export const HINWEIS_OHNE_WEBSEITE = 'Bitte öffne zuerst die Lernplattform in Safari. Tippe dort auf „Teilen“ und wähle dann diesen Kurzbefehl.';

// ---------- Bausteine ----------

/** Verweis auf das Ergebnis einer früheren Aktion. */
const ergebnisVon = (uuid, name) => ({ OutputName: name, OutputUUID: uuid, Type: 'ActionOutput' });
/** Verweis auf das, was der Kurzbefehl aus dem „Teilen“-Menü bekommt (die Safari-Seite). */
const kurzbefehlEingabe = () => ({ Type: 'ExtensionInput' });
/** Eine Variable als alleiniger Wert eines Feldes. */
const alsVariable = (wert) => ({ Value: wert, WFSerializationType: 'WFTextTokenAttachment' });

/**
 * Text, in dem Variablen stehen. `teile` mischt Textstücke und Variablen-Verweise.
 * An der Stelle jeder Variable steht im Text das Platzhalter-Zeichen; `attachmentsByRange` sagt,
 * welche Variable an welcher Stelle (Position, Länge 1) eingesetzt wird.
 */
export function textMitVariablen(teile) {
  let string = '';
  const attachmentsByRange = {};
  for (const teil of teile) {
    if (typeof teil === 'string') {
      if (teil.includes(PLATZHALTER)) throw new Error('Ein Textstück enthält das Platzhalter-Zeichen für Variablen.');
      string += teil;
    } else {
      attachmentsByRange[`{${string.length}, 1}`] = teil;
      string += PLATZHALTER;
    }
  }
  return { Value: { string, attachmentsByRange }, WFSerializationType: 'WFTextTokenString' };
}

const aktion = (kennung, parameter) => ({ WFWorkflowActionIdentifier: kennung, WFWorkflowActionParameters: parameter });

/**
 * Der komplette Kurzbefehl als Datenstruktur.
 * @param {{skript: string, kennung?: string, name?: string}} angaben
 *   skript  = fertiges Skript aus lib/skript.mjs (mit Schul-Schlüssel und der Marke für die Karte)
 *   kennung = ungefährliche Kurz-Kennung des Schlüssels (nur für den Kommentar)
 *   name    = Name des Kurzbefehls; er steht als Überschrift über den Hinweisen, die der Kurzbefehl zeigt
 */
export function baueKurzbefehl({ skript, kennung = '', name = NAME_DES_KURZBEFEHLS }) {
  const { vor, nach } = teileAnKartenMarke(skript);
  if (kennung && !/^[0-9A-F]{4}$/.test(kennung)) throw new Error('Die Schlüssel-Kennung hat eine unerwartete Form.');
  const titel = String(name ?? '').trim();
  if (!titel || titel.includes(PLATZHALTER)) throw new Error('Der Name des Kurzbefehls fehlt oder enthält ein unzulässiges Zeichen.');

  const kommentar = [
    'ByCS-Anmeldung mit QR-Karte',
    '',
    'So geht es: In Safari die Lernplattform öffnen, auf „Teilen“ tippen, diesen Kurzbefehl wählen und die Karte vor die Kamera halten.',
    '',
    `Achtung: Dieser Kurzbefehl enthält den Schul-Schlüssel${kennung ? ` (Kennung ${kennung})` : ''}. Bitte nichts verändern und den Kurzbefehl nicht weitergeben.`,
  ].join('\n');

  const aktionen = [
    aktion(AKTION.KOMMENTAR, { WFCommentActionText: kommentar }),

    // Kamera öffnen und die Karte lesen.
    // Neuere Systemversionen kennen bei dieser Aktion zusätzlich einen Modus (Parameter
    // „WFScanCodeActionMode“: mit der Kamera scannen oder einen Code aus einem Bild lesen). Er wird hier
    // absichtlich NICHT gesetzt: Ohne Angabe gilt die Voreinstellung, und die muss „Scannen“ sein, sonst
    // liefen alle älteren Kurzbefehle mit dieser Aktion nicht mehr. Nachprüfen ließ sich das nur am iPad.
    aktion(AKTION.SCANNEN, { UUID: UUID.SCAN }),

    // Aus dem Scan einen reinen Text machen.
    aktion(AKTION.TEXT, {
      UUID: UUID.KARTENTEXT,
      CustomOutputName: AUSGABE.KARTENTEXT,
      WFTextActionText: textMitVariablen([ergebnisVon(UUID.SCAN, AUSGABE.SCAN)]),
    }),

    // Sicherheits-Schritt: Nur dieser Base64-Text wird später in das Skript eingesetzt.
    aktion(AKTION.BASE64, {
      UUID: UUID.BASE64,
      WFEncodeMode: 'Encode',
      WFBase64LineBreakMode: 'None',
      WFInput: alsVariable(ergebnisVon(UUID.KARTENTEXT, AUSGABE.KARTENTEXT)),
    }),

    // Das Skript in der geöffneten Safari-Seite ausführen.
    aktion(AKTION.JAVASCRIPT, {
      UUID: UUID.JAVASCRIPT,
      WFInput: alsVariable(kurzbefehlEingabe()),
      WFJavaScript: textMitVariablen([vor, ergebnisVon(UUID.BASE64, AUSGABE.BASE64), nach]),
    }),

    // Die Rückmeldung des Skripts als reinen Text festhalten – damit „Wenn“ sicher Texte vergleicht.
    aktion(AKTION.TEXT, {
      UUID: UUID.MELDUNG,
      CustomOutputName: AUSGABE.MELDUNG,
      WFTextActionText: textMitVariablen([ergebnisVon(UUID.JAVASCRIPT, AUSGABE.JAVASCRIPT)]),
    }),

    // Nur wenn die Anmeldung NICHT abgeschickt wurde, die Meldung des Skripts zeigen.
    aktion(AKTION.WENN, {
      UUID: UUID.WENN,
      GroupingIdentifier: UUID.WENN_GRUPPE,
      WFControlFlowMode: 0,
      WFInput: { Type: 'Variable', Variable: alsVariable(ergebnisVon(UUID.MELDUNG, AUSGABE.MELDUNG)) },
      WFCondition: BEDINGUNG_IST_NICHT,
      WFConditionalActionString: ERFOLG,
    }),
    aktion(AKTION.HINWEIS, {
      UUID: UUID.HINWEIS,
      WFAlertActionTitle: titel,
      WFAlertActionMessage: textMitVariablen([ergebnisVon(UUID.MELDUNG, AUSGABE.MELDUNG)]),
      WFAlertActionCancelButtonShown: false,
    }),
    aktion(AKTION.WENN, {
      UUID: UUID.WENN_ENDE,
      GroupingIdentifier: UUID.WENN_GRUPPE,
      WFControlFlowMode: 2,
    }),
  ];

  return {
    WFWorkflowMinimumClientVersion: 900,
    WFWorkflowMinimumClientVersionString: '900',
    WFWorkflowClientVersion: '1146.14',
    WFWorkflowIcon: {
      WFWorkflowIconStartColor: 463140863,
      WFWorkflowIconGlyphNumber: 59511,
    },
    WFWorkflowImportQuestions: [],
    // Erscheint im „Teilen“-Menü (Share-Sheet) – und zwar nur für Safari-Webseiten.
    WFWorkflowTypes: ['ActionExtension'],
    WFWorkflowInputContentItemClasses: ['WFSafariWebPageContentItem'],
    WFWorkflowOutputContentItemClasses: [],
    WFWorkflowHasShortcutInputVariables: true,
    WFWorkflowHasOutputFallback: false,
    // Ohne Safari-Seite gestartet (z. B. direkt in der Kurzbefehle-App): Hinweis zeigen und aufhören.
    WFWorkflowNoInputBehavior: {
      Name: 'WFWorkflowNoInputBehaviorShowError',
      Parameters: { Error: HINWEIS_OHNE_WEBSEITE },
    },
    WFWorkflowActions: aktionen,
  };
}

/** Kleine Selbstprüfung der fertigen Struktur – wirft, wenn etwas nicht zusammenpasst. */
export function pruefeKurzbefehl(kurzbefehl) {
  const aktionen = kurzbefehl.WFWorkflowActions;
  const js = aktionen.find((a) => a.WFWorkflowActionIdentifier === AKTION.JAVASCRIPT);
  const text = js.WFWorkflowActionParameters.WFJavaScript.Value;
  const stellen = Object.entries(text.attachmentsByRange);
  if (stellen.length !== 1) throw new Error('Im Skript muss genau eine Variable stehen.');
  const [[bereich, verweis]] = stellen;
  const treffer = /^\{(\d+), 1\}$/.exec(bereich);
  if (!treffer) throw new Error('Die Stelle der Variable im Skript ist nicht lesbar.');
  const position = Number(treffer[1]);
  if (text.string[position] !== PLATZHALTER || text.string.split(PLATZHALTER).length !== 2) throw new Error('Die Variable steht nicht an der vorgesehenen Stelle im Skript.');
  if (text.string[position - 1] !== '`' || text.string[position + 1] !== '`') throw new Error('Die Variable muss zwischen schrägen Anführungszeichen stehen.');
  if (verweis.OutputUUID !== UUID.BASE64) throw new Error('Im Skript darf nur das Ergebnis von „Base64-Codieren“ eingesetzt werden.');
  if (text.string.includes(MARKE_KARTE)) throw new Error('Die Marke für die Karte wurde nicht ersetzt.');
  return true;
}
