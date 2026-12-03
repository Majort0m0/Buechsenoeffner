// Baut den Kurzbefehl als Datenstruktur – genau so, wie die Kurzbefehle-App ihn in einer Datei speichert.
//
// Ablauf des Kurzbefehls (Reihenfolge der Aktionen):
//    1. Kommentar                          – Erklärung für die Lehrkraft
//    2. Wenn „Kurzbefehleingabe“ hat keinen Wert
//                                            (gestartet ohne Safari-Seite: vom Home-Bildschirm, aus der
//                                            App Kurzbefehle oder mit Siri)
//    3.     URLs öffnen                     – öffnet die Lernplattform in Safari
//    4.     Mitteilung anzeigen             – „Tippe jetzt in Safari auf „Teilen“ und dann auf „ByCS-Anmeldung“.“
//    5.     Kurzbefehl stoppen
//    6. Ende von „Wenn“
//    7. Foto aufnehmen                     – Kamera mit Vorschau, Rückkamera vorgewählt; in der Vorschau
//                                            lässt sich zur Frontkamera wechseln. Das Kind tippt den Auslöser.
//    8. Bildgröße ändern                   – längste Kante 1600 Pixel (Begründung in ANLEITUNG.md, Abschnitt 7)
//    9. Bild konvertieren                  – JPEG, ohne Metadaten (keine Ortsangaben in die Webseite)
//   10. Base64-Codieren                    – Sicherheits-Schritt: danach sind nur noch harmlose Zeichen übrig
//   11. JavaScript auf Webseite ausführen  – liest den QR-Code aus dem Foto, entschlüsselt, füllt aus,
//                                            drückt einmal auf „Login“
//   12. Text                               – macht aus der Rückmeldung des Skripts sicher einen Text („Meldung“).
//                                            Das Ergebnis eines Skripts könnte sonst auch eine Zahl oder Liste sein.
//   13. Wenn „Meldung“ ist nicht „OK“
//   14.     Hinweis anzeigen               – zeigt die Meldung des Skripts
//   15. Ende von „Wenn“
//
// „Wenn es keine Eingabe gibt“ steht auf „Fortfahren“ (in der Datei: keine Angabe
// WFWorkflowNoInputBehavior) – nur so erreicht ein Start ohne Safari-Seite die Aktionen 2 bis 5.
//
// Woher die Bezeichner stammen und wie sicher sie sind, steht in ANLEITUNG.md (Abschnitt „Quellen“).

import { MARKE_KARTE, PLATZHALTER, teileAnKartenMarke } from './skript.mjs';

export const NAME_DES_KURZBEFEHLS = 'ByCS-Anmeldung';
export const ERFOLG = 'OK';
/** Diese Seite öffnet der Kurzbefehl, wenn er ohne Safari-Seite gestartet wird (dieselbe wie im Desktop-Programm). */
export const LERNPLATTFORM_URL = 'https://lernplattform.bycs.de/';

/** Einstellungen für das Foto der Karte. */
export const FOTO = Object.freeze({
  /** Rückkamera vorgewählt („Back“); in der Kameravorschau lässt sich zur Frontkamera wechseln. */
  KAMERA: 'Back',
  VORSCHAU: true,
  ANZAHL: 1,
  /**
   * Längste Kante nach „Bildgröße ändern“ in Pixeln. Der QR-Code braucht im Bild mindestens etwa
   * 2,5 Pixel pro Modul; bei 1600 Pixeln reicht das mit der Rückkamera bis etwa 40 cm Abstand.
   * Größere Fotos machen das Skript langsamer und den eingesetzten Text länger.
   */
  LAENGSTE_KANTE: 1600,
  FORMAT: 'JPEG',
});

export const AKTION = Object.freeze({
  KOMMENTAR: 'is.workflow.actions.comment',
  WENN: 'is.workflow.actions.conditional',
  URL_OEFFNEN: 'is.workflow.actions.openurl',
  MITTEILUNG: 'is.workflow.actions.notification',
  STOPP: 'is.workflow.actions.exit',
  FOTO: 'is.workflow.actions.takephoto',
  BILDGROESSE: 'is.workflow.actions.image.resize',
  KONVERTIEREN: 'is.workflow.actions.image.convert',
  BASE64: 'is.workflow.actions.base64encode',
  JAVASCRIPT: 'is.workflow.actions.runjavascriptonwebpage',
  TEXT: 'is.workflow.actions.gettext',
  HINWEIS: 'is.workflow.actions.alert',
});

/** Feste Kennungen der Aktionen – über sie greift eine Aktion auf das Ergebnis einer früheren zu. */
export const UUID = Object.freeze({
  OHNE_SEITE_GRUPPE: 'B1C5000A-5CA7-4B1C-8A01-0000000000AA',
  OHNE_SEITE: 'B1C5000B-5CA7-4B1C-8A01-0000000000AB',
  URL_OEFFNEN: 'B1C5000C-5CA7-4B1C-8A01-0000000000AC',
  MITTEILUNG: 'B1C5000D-5CA7-4B1C-8A01-0000000000AD',
  STOPP: 'B1C5000E-5CA7-4B1C-8A01-0000000000AE',
  OHNE_SEITE_ENDE: 'B1C5000F-5CA7-4B1C-8A01-0000000000AF',
  FOTO: 'B1C50010-5CA7-4B1C-8A01-0000000000B0',
  KLEINER: 'B1C50011-5CA7-4B1C-8A01-0000000000B1',
  JPEG: 'B1C50012-5CA7-4B1C-8A01-0000000000B2',
  BASE64: 'B1C50003-5CA7-4B1C-8A01-0000000000A3',
  JAVASCRIPT: 'B1C50004-5CA7-4B1C-8A01-0000000000A4',
  MELDUNG: 'B1C50009-5CA7-4B1C-8A01-0000000000A9',
  WENN_GRUPPE: 'B1C50005-5CA7-4B1C-8A01-0000000000A5',
  WENN: 'B1C50006-5CA7-4B1C-8A01-0000000000A6',
  HINWEIS: 'B1C50007-5CA7-4B1C-8A01-0000000000A7',
  WENN_ENDE: 'B1C50008-5CA7-4B1C-8A01-0000000000A8',
});

/**
 * So heißen die Ergebnisse der Aktionen – wie in der deutschen Kurzbefehle-App. Nur die „Text“-Aktion
 * bekommt einen eigenen Namen („Meldung“), damit man sie im Kurzbefehl leichter erkennt.
 */
export const AUSGABE = Object.freeze({
  FOTO: 'Foto',
  KLEINER: 'Geändertes Bild',
  JPEG: 'Konvertiertes Bild',
  BASE64: 'Base64-Codiert',
  JAVASCRIPT: 'JavaScript-Ergebnis',
  MELDUNG: 'Meldung',
});

/** Bedingungen der Aktion „Wenn“ (Zahlenwerte, wie sie die Kurzbefehle-App speichert). */
export const BEDINGUNG_IST_NICHT = 5;
export const BEDINGUNG_HAT_KEINEN_WERT = 101;

/** Die Mitteilung, wenn der Kurzbefehl ohne Safari-Seite gestartet wird. `name` = Name des Kurzbefehls. */
export const hinweisOhneWebseite = (name = NAME_DES_KURZBEFEHLS) => `Tippe jetzt in Safari auf „Teilen“ und dann auf „${name}“.`;
export const HINWEIS_OHNE_WEBSEITE = hinweisOhneWebseite(NAME_DES_KURZBEFEHLS);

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
 *   name    = Name des Kurzbefehls; er steht als Überschrift über den Hinweisen und Mitteilungen,
 *             die der Kurzbefehl zeigt, und in der Mitteilung beim Start ohne Safari-Seite
 */
export function baueKurzbefehl({ skript, kennung = '', name = NAME_DES_KURZBEFEHLS }) {
  const { vor, nach } = teileAnKartenMarke(skript);
  if (kennung && !/^[0-9A-F]{4}$/.test(kennung)) throw new Error('Die Schlüssel-Kennung hat eine unerwartete Form.');
  const titel = String(name ?? '').trim();
  if (!titel || titel.includes(PLATZHALTER)) throw new Error('Der Name des Kurzbefehls fehlt oder enthält ein unzulässiges Zeichen.');

  const kommentar = [
    'ByCS-Anmeldung mit QR-Karte',
    '',
    'So geht es: In Safari die Lernplattform öffnen, auf „Teilen“ tippen, diesen Kurzbefehl wählen, die Karte vor die Kamera halten und auf den Auslöser tippen.',
    '',
    'Ohne Safari-Seite gestartet (Home-Bildschirm, App Kurzbefehle, Siri) öffnet der Kurzbefehl nur die Lernplattform und sagt per Mitteilung, wie es weitergeht.',
    '',
    `Achtung: Dieser Kurzbefehl enthält den Schul-Schlüssel${kennung ? ` (Kennung ${kennung})` : ''}. Bitte nichts verändern und den Kurzbefehl nicht weitergeben.`,
  ].join('\n');

  const aktionen = [
    aktion(AKTION.KOMMENTAR, { WFCommentActionText: kommentar }),

    // Ohne Safari-Seite gestartet: Lernplattform öffnen, sagen, wie es weitergeht, und aufhören.
    // („JavaScript auf Webseite ausführen“ geht nur mit einer Safari-Seite aus dem Teilen-Menü.)
    aktion(AKTION.WENN, {
      UUID: UUID.OHNE_SEITE,
      GroupingIdentifier: UUID.OHNE_SEITE_GRUPPE,
      WFControlFlowMode: 0,
      WFInput: { Type: 'Variable', Variable: alsVariable(kurzbefehlEingabe()) },
      WFCondition: BEDINGUNG_HAT_KEINEN_WERT,
    }),
    aktion(AKTION.URL_OEFFNEN, { UUID: UUID.URL_OEFFNEN, WFInput: LERNPLATTFORM_URL }),
    aktion(AKTION.MITTEILUNG, {
      UUID: UUID.MITTEILUNG,
      WFNotificationActionTitle: titel,
      WFNotificationActionBody: hinweisOhneWebseite(titel),
      // Ohne Ton: Im Klassenzimmer piepen sonst viele iPads gleichzeitig.
      WFNotificationActionSound: false,
    }),
    aktion(AKTION.STOPP, { UUID: UUID.STOPP }),
    aktion(AKTION.WENN, {
      UUID: UUID.OHNE_SEITE_ENDE,
      GroupingIdentifier: UUID.OHNE_SEITE_GRUPPE,
      WFControlFlowMode: 2,
    }),

    // Kamera öffnen: Rückkamera vorgewählt, mit Vorschau (dort lässt sich die Kamera wechseln).
    aktion(AKTION.FOTO, {
      UUID: UUID.FOTO,
      WFCameraCaptureShowPreview: FOTO.VORSCHAU,
      WFPhotoCount: FOTO.ANZAHL,
      WFCameraCaptureDevice: FOTO.KAMERA,
    }),

    // Verkleinern: genug Pixel für einen kleinen QR-Code im Bild, aber kein riesiger Text im Skript.
    aktion(AKTION.BILDGROESSE, {
      UUID: UUID.KLEINER,
      WFImageResizeKey: 'Longest Edge',
      WFImageResizeLength: String(FOTO.LAENGSTE_KANTE),
      WFImage: alsVariable(ergebnisVon(UUID.FOTO, AUSGABE.FOTO)),
    }),

    // Immer als JPEG (iPads fotografieren oft im HEIF-Format) und ohne Metadaten (keine Ortsangaben).
    aktion(AKTION.KONVERTIEREN, {
      UUID: UUID.JPEG,
      WFImageFormat: FOTO.FORMAT,
      WFImagePreserveMetadata: false,
      WFInput: alsVariable(ergebnisVon(UUID.KLEINER, AUSGABE.KLEINER)),
    }),

    // Sicherheits-Schritt: Nur dieser Base64-Text wird später in das Skript eingesetzt.
    aktion(AKTION.BASE64, {
      UUID: UUID.BASE64,
      WFEncodeMode: 'Encode',
      WFBase64LineBreakMode: 'None',
      WFInput: alsVariable(ergebnisVon(UUID.JPEG, AUSGABE.JPEG)),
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
    // Absichtlich KEINE Angabe WFWorkflowNoInputBehavior: Das bedeutet „Wenn es keine Eingabe gibt:
    // Fortfahren“. Ohne Safari-Seite gestartet, läuft der Kurzbefehl dann in den Zweig oben
    // (Lernplattform öffnen, Mitteilung). Mit „Stoppen und antworten“ käme er dort nie an.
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
  // „Base64-Codieren“ bekommt das konvertierte Bild (JPEG ohne Metadaten), nicht das Foto selbst.
  const base64 = aktionen.find((a) => a.WFWorkflowActionIdentifier === AKTION.BASE64).WFWorkflowActionParameters;
  if (base64.WFInput?.Value?.OutputUUID !== UUID.JPEG) throw new Error('„Base64-Codieren“ muss das Ergebnis von „Bild konvertieren“ bekommen.');
  // Ohne Safari-Seite darf der Kurzbefehl nicht mit einem Fehler aufhören, sonst erreicht er den Zweig
  // „Lernplattform öffnen“ nie.
  if ('WFWorkflowNoInputBehavior' in kurzbefehl) throw new Error('„Wenn es keine Eingabe gibt“ muss auf „Fortfahren“ stehen.');
  return true;
}
