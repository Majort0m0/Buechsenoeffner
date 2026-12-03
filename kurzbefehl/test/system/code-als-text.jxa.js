// Fragt das Kurzbefehle-System dieses Macs: Welchen Text ergibt ein gescannter QR-Code, wenn eine
// Aktion ihn als Text haben möchte – und was würde das System von sich aus daraus machen?
//
// Wird von test/system.test.mjs mit „osascript“ gestartet, in einer Sandbox ohne Netz und ohne
// Zugriff auf den Benutzerordner. Es werden nur die übergebenen (erfundenen) Beispieltexte verwendet;
// die Kamera wird nicht benutzt, und es wird nichts gespeichert.
//
// Achtung: Das hier verwendet interne Schnittstellen von macOS. Sie können sich mit jedem Update
// ändern; der Test überspringt sich dann selbst.

ObjC.import('Foundation');

function beschreibung(objekt) {
  try { return ObjC.unwrap(objekt.description).replace(/\s+/g, ' '); } catch (e) { return null; }
}

function run(argumente) {
  const aus = { ausgefuehrt: false, codes: [] };
  try {
    for (const name of ['WorkflowKit', 'ContentKit', 'ActionKit']) {
      if (!$.NSBundle.bundleWithPath('/System/Library/PrivateFrameworks/' + name + '.framework').load) throw new Error(name + ' lässt sich nicht laden');
    }
    const Code = $.NSClassFromString('WFMachineReadableCode');
    const Inhalt = $.NSClassFromString('WFMachineReadableCodeContentItem');
    if (!Code || Code.isNil() || !Inhalt || Inhalt.isNil()) throw new Error('interne Klassen fehlen');
    aus.system = ObjC.unwrap($.NSProcessInfo.processInfo.operatingSystemVersionString);

    for (const text of JSON.parse(argumente[0])) {
      // Ein Code-Objekt, wie es die Aktion „QR- oder Strichcode scannen“ nach dem Scannen liefert.
      const code = Code.alloc.initWithTypeStringValueErrorCorrectionLevelBackgroundColorForegroundColorRounded('org.iso.QRCode', text, 'M', $(), $(), false);
      const inhalt = Inhalt.itemWithObject(code);
      const eintrag = { alsText: null, bevorzugt: null };
      const darstellung = inhalt.generateObjectRepresentationForClassOptionsError($.NSString, $(), null);
      if (darstellung && !darstellung.isNil()) eintrag.alsText = ObjC.unwrap(darstellung.object);
      eintrag.bevorzugt = beschreibung(inhalt.preferredObjectType);
      aus.codes.push(eintrag);
    }
    aus.ausgefuehrt = true;
  } catch (e) {
    aus.ausgefuehrt = false;
    aus.grund = 'Die Prüfung ließ sich nicht ausführen: ' + String(e);
  }
  return JSON.stringify(aus);
}
