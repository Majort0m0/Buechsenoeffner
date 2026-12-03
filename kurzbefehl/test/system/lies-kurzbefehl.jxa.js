// Lässt das Kurzbefehle-System dieses Macs eine Kurzbefehl-Datei lesen und gibt als JSON aus, wie
// es die Datei versteht. Wird von test/system.test.mjs mit „osascript“ gestartet – und zwar in einer
// Sandbox ohne Netz und ohne Zugriff auf den Benutzerordner. Gelesen wird nur die angegebene Datei;
// die eigene Kurzbefehle-Sammlung des Benutzers wird nicht berührt.
//
// Achtung: Das hier verwendet interne Schnittstellen von macOS. Sie können sich mit jedem Update
// ändern; der Test überspringt sich dann selbst.

ObjC.import('Foundation');

function klasse(objekt) {
  try { return ObjC.unwrap($.NSStringFromClass(objekt.class)); } catch (e) { return null; }
}

function alsJson(objekt) {
  try {
    if (!objekt || objekt.isNil()) return null;
    if (!$.NSJSONSerialization.isValidJSONObject(objekt)) return { nichtDarstellbar: klasse(objekt) };
    const daten = $.NSJSONSerialization.dataWithJSONObjectOptionsError(objekt, 0, null);
    return JSON.parse(ObjC.unwrap($.NSString.alloc.initWithDataEncoding(daten, $.NSUTF8StringEncoding)));
  } catch (e) {
    return { fehler: String(e) };
  }
}

function alsText(objekt) {
  try { return ObjC.unwrap(objekt.description); } catch (e) { return null; }
}

// Wie versteht das System den Wert eines Parameters?
function zustand(aktion, name) {
  let z;
  try { z = aktion.parameterStateForKey(name); } catch (e) { return { fehler: String(e) }; }
  if (!z || z.isNil()) return null;
  const aus = { klasse: klasse(z) };
  try { const v = z.variable; if (v && !v.isNil()) aus.variable = klasse(v); } catch (e) { /* kein Variablen-Feld */ }
  try {
    const vs = z.variableString;
    if (vs && !vs.isNil()) {
      const teile = vs.stringsAndVariables;
      aus.teile = [];
      for (let i = 0; i < teile.count; i++) {
        const t = teile.objectAtIndex(i);
        const k = klasse(t);
        if (/String/.test(k)) aus.teile.push({ art: 'Text', laenge: ObjC.unwrap(t).length });
        else { const eintrag = { art: 'Variable', klasse: k }; try { eintrag.uuid = ObjC.unwrap(t.outputUUID); } catch (e) { /* keine Aktions-Variable */ } aus.teile.push(eintrag); }
      }
    }
  } catch (e) { /* kein Text mit Variablen */ }
  try {
    const s = z.serializedRepresentation;
    // Den Text des Skripts (mit dem Schlüssel) nicht ausgeben – nur kurze Werte.
    if (name !== 'WFJavaScript') { const j = alsJson(s); aus.gelesenAls = (j && j.nichtDarstellbar) ? ObjC.unwrap(s) : j; }
  } catch (e) { /* nicht darstellbar */ }
  return aus;
}

function run(argumente) {
  const aus = { geladen: false };
  try {
    for (const name of ['WorkflowKit', 'ActionKit']) {
      if (!$.NSBundle.bundleWithPath('/System/Library/PrivateFrameworks/' + name + '.framework').load) throw new Error(name + ' lässt sich nicht laden');
    }
    const WFWorkflowFile = $.NSClassFromString('WFWorkflowFile');
    const WFActionRegistry = $.NSClassFromString('WFActionRegistry');
    const WFWorkflow = $.NSClassFromString('WFWorkflow');
    if (!WFWorkflowFile || WFWorkflowFile.isNil() || !WFActionRegistry || WFActionRegistry.isNil()) throw new Error('interne Klassen fehlen');

    const daten = $.NSData.dataWithContentsOfFile(argumente[0]);
    if (!daten || daten.isNil()) throw new Error('Datei nicht lesbar');
    const datei = WFWorkflowFile.alloc.initWithFileDataNameError(daten, 'Test', null);
    if (!datei || datei.isNil()) { aus.grund = 'Das System konnte die Datei nicht als Kurzbefehl lesen.'; return JSON.stringify(aus); }

    aus.geladen = true;
    aus.system = ObjC.unwrap($.NSProcessInfo.processInfo.operatingSystemVersionString);
    aus.workflowTypes = alsJson(datei.workflowTypes);
    aus.inputClasses = alsJson(datei.inputClasses);
    aus.noInputBehavior = alsJson(datei.noInputBehavior);
    aus.minimumClientVersion = alsText(datei.minimumClientVersion);

    // Welche Eingaben nimmt ein Kurzbefehl mit diesen Angaben nach Ansicht des Systems wirklich an?
    try {
      const klassen = $.NSMutableArray.array;
      for (const name of aus.inputClasses) klassen.addObject($.NSClassFromString(name));
      const wirksam = WFWorkflow.effectiveInputClassesFromInputClassesWorkflowTypes(klassen, datei.workflowTypes);
      aus.wirksameEingaben = [];
      for (let i = 0; i < wirksam.count; i++) aus.wirksameEingaben.push(ObjC.unwrap($.NSStringFromClass(wirksam.objectAtIndex(i))));
    } catch (e) { aus.wirksameEingabenFehler = String(e); }

    const registry = WFActionRegistry.sharedRegistry;
    const aktionen = datei.actions;
    aus.aktionen = [];
    for (let i = 0; i < aktionen.count; i++) {
      const eintrag = aktionen.objectAtIndex(i);
      const kennung = ObjC.unwrap(eintrag.objectForKey('WFWorkflowActionIdentifier'));
      const parameter = eintrag.objectForKey('WFWorkflowActionParameters');
      const aktion = registry.createActionWithIdentifierSerializedParameters(kennung, parameter);
      const info = { kennung: kennung, klasse: klasse(aktion), fehlend: !!aktion.isMissing, parameter: {} };
      const namen = ObjC.deepUnwrap(parameter.allKeys);
      for (const name of namen) info.parameter[name] = zustand(aktion, name);
      if (kennung === 'is.workflow.actions.conditional') info.bedingungen = zustand(aktion, 'WFConditions');
      aus.aktionen.push(info);
    }
  } catch (e) {
    aus.geladen = false;
    aus.grund = 'Die Prüfung ließ sich nicht ausführen: ' + String(e);
    aus.nichtAusfuehrbar = true;
  }
  return JSON.stringify(aus);
}
