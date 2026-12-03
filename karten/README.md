# Kartengenerator – Anmeldekarten für die ByCS-Lernplattform

Mit dem Kartengenerator erstellen Sie für Ihre Schülerinnen und Schüler kleine Karten (85 × 55 mm, wie eine Visitenkarte) mit einem QR-Code. Im QR-Code stehen Kennung und Passwort – verschlüsselt mit dem Schul-Schlüssel Ihrer Schule. Die Kinder halten später nur noch ihre Karte vor die Kamera, statt Kennung und Passwort zu tippen.

Für Computer **ohne Kamera** gibt es zusätzlich Karten mit einem **geheimen Bild** (Bildzeichen) und eine verschlüsselte PC-Liste für das Programm „ByCS Karten-Login“ – siehe Abschnitt 8. Diese Variante ist deutlich weniger sicher als die QR-Karte.

Der Kartengenerator ist eine Seite im Browser. **Alles bleibt auf Ihrem Gerät:** Namen, Kennungen und Passwörter werden nirgendwohin übertragen und nicht gespeichert.

> Wichtig: Der Kartengenerator **erstellt und prüft** die Karten. Die eigentliche Anmeldung übernimmt am iPad der Kurzbefehl und am Computer das Anmeldeprogramm – eine Webseite darf sich aus Sicherheitsgründen nicht selbst in eine andere Seite eintragen.

## Was geprüft wurde – und was nicht

**Geprüft** (automatische Tests an einem Mac, mit der Technik von Chrome/Edge und von Safari): Schlüssel anlegen und laden, einzelne Karte, Klassenliste (auch Dateien aus älterem Excel für Windows und Mac, nachgebaut), Druckbogen (Maße per Druckvorschau, Seitenzahl als PDF), Karte prüfen (mit einem nachgestellten Kamerabild), dass nichts das Gerät verlässt, und dass auf einer Homepage-Adresse kein Schlüssel im Browser liegen bleibt. Für die Bildzeichen (Abschnitt 8): Spalte in der Liste erkennen, Bilder zuteilen ohne Doppelte, Hinweise bei unbekannten und doppelten Bildern, Liste mit Bildzeichen speichern und wieder laden (mit Umlauten), Karten mit Bild (Maße per Druckvorschau, nichts ragt heraus; als PDF erzeugt und angesehen), Bildwahl der einzelnen Karte, alle 50 Bilder laden aus dem eigenen Ordner, und die PC-Liste – sie wurde mit dem gemeinsamen Programmteil geöffnet und enthielt genau die richtigen Kinder, Bilder und Zugangsdaten. Für die Tabelle zum Bearbeiten (Abschnitt 4): Liste selbst eintragen nur mit der Tastatur, jede Änderung sofort geprüft, Zeilen löschen und zurückholen, geladene Datei ändern und dann drucken (QR-Code mit dem gemeinsamen Kartenformat entschlüsselt), als CSV speichern (Spalten, Trennzeichen, Umlaute bleiben) und als PC-Liste ausgeben, Bildzeichen je Zeile wählen, einzelne Karten sammeln (11 Karten = 2 Blätter), Hinweis auf die erfundenen Beispiel-Konten, verdeckte Passwörter, Rückfrage beim Schließen nur bei ungespeicherten Änderungen, nichts im Speicher des Browsers.

**Geprüft für die Einzeldatei** (Abschnitt „Ohne Installation“; jeweils mit der Technik von Chrome/Edge und von Safari, **als Datei geöffnet und von einem schlichten Webserver aus einem Unterordner**): Sie startet ohne Fehlermeldung und ohne Verstoß gegen ihre strengen Regeln; Schlüssel erzeugen, herunterladen, zur Kontrolle wieder auswählen und aus der Datei laden; einzelne Karte mit QR-Code und Bildzeichen (QR-Code mit dem gemeinsamen Kartenformat entschlüsselt); Klassenliste laden und Druckbogen mit Bildern (alle Bilder geladen, Byte für Byte die Originale); PC-Liste erstellt und mit dem gemeinsamen Programmteil geöffnet; Karte prüfen mit nachgestelltem Kamerabild und per Foto; keine einzige Anfrage außer der Datei selbst; als Datei geöffnet bleibt nichts im Speicher des Browsers (auch nicht nach dem Versuch, den Haken per Programm zu setzen); eingebettet in eine fremde Seite startet sie nicht; Klassenliste in der Seite bearbeiten und einzelne Karten sammeln (Tabelle, Auswahl der Bildzeichen, CSV, Druck) – als Datei, vom Webserver und von einer https://-Adresse, ohne Verstoß gegen die Regeln. Die Kamera-Schnittstelle selbst: in der Technik von Chrome/Edge mit deren Ersatz-Kamera (Karte gelesen, auch als Datei), in der Technik von Safari nur, dass die Kamera mit Erlaubnis startet (dort zeigt die Ersatz-Kamera keine Karte) und ohne Erlaubnis die Meldung „nicht freigegeben“ kommt.

**Noch nicht ausprobiert – bitte beim ersten Mal genau hinsehen:**

- **iPad:** Kamera in „Karte prüfen“, „Zum Home-Bildschirm“, Schlüssel-Datei laden und herunterladen, Drucken.
- **Windows-PC:** die Start-Datei „Kartengenerator starten.bat“ und die Browser dort.
- **Safari am Mac und Firefox:** nicht selbst geöffnet (getestet wurde nur deren Technik bzw. gar nicht).
- **Echter Ausdruck:** Maße auf Papier – deshalb der Kontrollstrich (siehe Abschnitt 5).
- **Echte Kamera mit gedruckter und laminierter Karte** (Licht, Abstand, Spiegelung).
- **Liste aus echtem Excel, Numbers oder LibreOffice** – als Datei und durch Kopieren und Einfügen.
- **Startpasswörter:** Ob ByCS bei der ersten Anmeldung ein neues Passwort verlangt, wurde nicht geprüft (siehe Abschnitt 6).
- **Bildzeichen-Karten auf Papier** – in Farbe und schwarzweiß. Die Graustufen wurden nur am Bildschirm angesehen: Die Formen bleiben erkennbar, helle Bilder (Schneeflocke, Wolke, Eis) wirken aber blass.
- **PC-Liste im Programm „ByCS Karten-Login“** an einem echten Computer – geprüft wurde nur, dass sie sich mit dem gemeinsamen Programmteil öffnen lässt.
- **Liste mit Bildzeichen in Excel** öffnen und erneut speichern.
- **Tabelle zum Bearbeiten am iPad** (Bildschirmtastatur, Antippen der Bildzeichen) und eine damit gespeicherte CSV-Datei in echtem Excel oder Numbers.
- **Einzeldatei:** „Zum Home-Bildschirm“ am echten iPad (Symbol und Vollbild sind nur in der Datei angelegt und in der Technik von Chrome/Edge gelesen worden, siehe unten); Doppelklick in Safari am Mac, in Firefox und an einem Windows-PC; vom USB-Stick an einem Schul-PC; Kamera als Datei mit echter Kamera in Safari und Chrome.

## 1. Starten

**Am eigenen Computer (empfohlen zum Erstellen und Drucken)**

- Mac: Doppelklick auf **„Kartengenerator starten.command“**
- Windows: Doppelklick auf **„Kartengenerator starten.bat“** (noch nicht auf einem Windows-PC ausprobiert)

Es öffnet sich ein kleines Fenster mit Text und danach Ihr Browser mit der Adresse `http://127.0.0.1:8642/`. Lassen Sie das kleine Fenster offen, solange Sie arbeiten; zum Beenden schließen Sie es einfach. Die Seite ist nur auf Ihrem Computer erreichbar, nicht aus dem Schulnetz oder dem Internet.

- Einmalige Voraussetzung: das kostenlose Programm **Node.js** (https://nodejs.org, Version 20 oder neuer). Fehlt es, sagt Ihnen das Startfenster Bescheid.
- Weigert sich ein Mac, die Start-Datei zu öffnen (das kann passieren, wenn der Ordner aus dem Internet geladen oder per E-Mail weitergegeben wurde): in den Systemeinstellungen unter „Datenschutz & Sicherheit“ auf „Dennoch öffnen“ klicken – bei älteren macOS-Versionen genügt ein Rechtsklick auf die Datei und dann „Öffnen“. (Der Doppelklick im Finder selbst wurde nicht ausprobiert.)

**Über die Schul-Homepage oder einen anderen Webserver (auch fürs iPad)**

Wer den Webserver betreut, lädt den Ordner **`webapp`** vollständig hoch. Die Adresse muss mit **https://** beginnen. Zum Öffnen braucht das Gerät eine Verbindung zu diesem Webserver; gearbeitet wird danach nur im Gerät. Am iPad sollte sich die Seite in Safari über „Teilen“ → „Zum Home-Bildschirm“ wie eine App ablegen lassen (auf einem echten iPad noch nicht ausprobiert). Auf einem Webserver speichert die Seite den Schul-Schlüssel nie im Browser – siehe Abschnitt 2.

**Nicht möglich: `index.html` direkt doppelklicken**

Dann beginnt die Adresse mit `file://`, und die Seite startet nicht. Das wurde gemessen (Dezember 2026, mit Chromium 156 – der Technik von Chrome und Edge – und WebKit 27.2 – der Technik von Safari): Die Browser laden die Programm-Bausteine der Seite aus Sicherheitsgründen nicht von `file://`. Statt der App erscheint sofort eine Anleitung, die auf die beiden Start-Dateien verweist. Firefox wurde nicht gemessen.

Ohne Start-Datei und ohne Node.js geht es mit der **Einzeldatei** – siehe nächster Abschnitt.

## Ohne Installation: die Einzeldatei

Im Ordner **`einzeldatei`** liegt **`ByCS-Kartengenerator.html`** (`einzeldatei/ByCS-Kartengenerator.html`): der ganze Kartengenerator in einer einzigen Datei (rund 0,7 MB) – mit allen 50 Bildzeichen, dem QR-Leser und den Symbolen. Sie enthält **keinen Schlüssel und keine Daten** und darf deshalb weitergegeben werden.

- **Online, ohne Herunterladen:** Dieselbe Datei steht unter **https://majort0m0.github.io/Buechsenoeffner/** (GitHub Pages, wird mit jedem neuen Stand automatisch aktualisiert). Die Seite rechnet nur im Browser; Schlüssel, Namen und Passwörter gehen nicht an GitHub. Der Schlüssel wird dort nie im Browser gespeichert – bei jedem Besuch die Schlüssel-Datei laden. Auch auf dem iPad geht dieser Weg („Zum Home-Bildschirm“).
- **Doppelklick:** Die Datei öffnet sich im Browser (die Adresse beginnt mit `file://`) und läuft sofort – ohne Node.js, ohne Start-Datei, ohne kleines Fenster. Das geht auch vom **USB-Stick**.
- **Auf den Schul-Webserver stellen:** Die eine Datei hochladen, gern in einen Unterordner der Schul-Homepage. Weitere Dateien braucht sie nicht. Die Adresse sollte mit **https://** beginnen (sonst erklärt die Seite, was zu tun ist). Für das **iPad** ist das der Weg.
- **iPad, „Zum Home-Bildschirm“:** Symbol, Name und App-Beschreibung (Manifest) stecken in der Datei selbst. In der Technik von Chrome/Edge wurde geprüft, dass der Browser die Beschreibung fehlerfrei liest und die Seite als installierbar ansieht; in der Technik von Safari nur, dass sich Symbol und Beschreibung laden lassen. **Am echten iPad wurde es nicht ausprobiert.** Übernimmt Safari die eingebettete Beschreibung nicht, legt „Zum Home-Bildschirm“ trotzdem ein Symbol an – die Seite öffnet dann womöglich mit Adressleiste statt im Vollbild. Als Startseite gilt die Adresse, unter der die Datei liegt.

**Unterschiede zur Web-App**

- **Schul-Schlüssel – als Datei geöffnet nie gespeichert:** Den Haken „Schlüssel in diesem Browser speichern“ gibt es dann nicht. In Chrome und Edge teilen sich alle Dateien, die im Browser geöffnet werden, denselben Speicher – jede andere HTML-Datei (etwa aus einem Download) könnte den Schlüssel sonst lesen. **Bei jeder Sitzung die Schlüssel-Datei laden.** Ein Test prüft, dass dabei nichts im Speicher des Browsers landet. Auf einem Webserver gilt dieselbe Regel wie bei der Web-App (Abschnitt 2).
- **Kamera („Karte prüfen“):** Auch als Datei fragt der Browser, ob die Seite die Kamera benutzen darf. Gemessen mit der Technik von Chrome/Edge: Mit deren Ersatz-Kamera startet die Kamera auch als Datei, und eine Karte wird gelesen. Mit der Technik von Safari: Mit Erlaubnis startet die Kamera auch als Datei; ohne Erlaubnis erscheint „nicht freigegeben“. Mit einer echten Kamera wurde das als Datei nicht ausprobiert (auch nicht, ob der Browser bei jedem Öffnen neu fragt). Ohne Kamera geht immer „Foto der Karte auswählen“.
- **Stand:** Die Datei ändert sich nicht von selbst. Gibt es eine neue Fassung, die alte Datei (auch auf USB-Sticks) ersetzen.
- **Nicht einbetten:** Wie die Web-App startet sie nicht, wenn eine fremde Seite sie in einen Rahmen einbettet.

**Neu bauen** (nur nötig, wenn sich etwas im Ordner `webapp` geändert hat): im Ordner `karten` einmal `npm install`, dann `npm run einzeldatei`. Ein Test schlägt fehl, solange die abgelegte Datei nicht zum aktuellen Stand passt.

## 2. Schul-Schlüssel anlegen (nur ein einziges Mal pro Schule)

1. Bereich **„Schul-Schlüssel“** → **„Neuen Schul-Schlüssel erzeugen“** → Rückfrage mit **„Ja, neuen Schlüssel erzeugen“** bestätigen. Gibt es an Ihrer Schule schon einen Schlüssel, laden Sie stattdessen diesen: Karten mit einem neuen Schlüssel funktionieren nicht auf iPads und Computern, die mit dem alten eingerichtet sind.
2. **„Als Datei herunterladen“**. Die Datei heißt zum Beispiel `schul-schluessel-9CBE.txt`. Bewahren Sie sie auf wie einen Generalschlüssel (Schultresor, Passwort-Speicher der Schule) – nicht per E-Mail verschicken, nicht in einen geteilten Ordner legen.
3. **Bestätigen**, dass die Datei angekommen ist: am besten mit **„Gespeicherte Datei zur Kontrolle auswählen …“** (die Seite vergleicht sie mit dem Schlüssel). Vorher bleibt die gelbe Warnung stehen, und der Browser fragt beim Schließen nach – denn ob ein Download wirklich geklappt hat, kann die Seite nicht wissen.
4. Merken Sie sich die **Schlüssel-Kennung** (vier Zeichen, hier `9CBE`). Sie ist nicht geheim, steht klein auf jeder Karte und hilft beim Vergleichen: Karte, Kurzbefehl und Anmeldeprogramm müssen dieselbe Kennung zeigen.

Beim nächsten Mal laden Sie den Schlüssel über **„Schlüssel-Datei auswählen …“**. Ohne weiteres Zutun vergisst die Seite den Schlüssel, sobald Sie sie schließen oder neu laden.

**„Schlüssel in diesem Browser speichern“** gibt es nur, wenn der Kartengenerator mit der Start-Datei auf Ihrem eigenen Computer läuft (`127.0.0.1`). Setzen Sie den Haken nur auf Ihrem eigenen Gerät – er ersetzt die Datei nicht, denn Browser räumen ihren Speicher gelegentlich auf. Beim Öffnen sagt die Seite dann, welcher Schlüssel (Kennung) aus dem Browser geladen wurde; stimmt die Kennung nicht, entfernen Sie ihn. Auf einer Schul-Homepage gibt es den Haken absichtlich nicht: Dort könnten andere Seiten unter derselben Adresse (etwa Zusätze des Homepage-Baukastens) einen gespeicherten Schlüssel lesen oder austauschen.

- **Schlüssel verloren?** Dann lassen sich vorhandene Karten nicht mehr einrichten oder prüfen: neuen Schlüssel erzeugen, Karten neu drucken, Geräte neu einrichten.
- **Schlüssel in falschen Händen?** Wer den Schlüssel *und* eine Karte hat, kann Kennung und Passwort lesen. Dann: neuen Schlüssel erzeugen, alle Karten neu drucken, Geräte neu einrichten und die Passwörter der Kinder ändern.

## 3. Einzelne Karte

Bereich **„Einzelne Karte“**: Name, Klasse (freiwillig), ByCS-Kennung und Passwort eintragen. Rechts erscheint sofort die Vorschau. Mit **„Weiter zum Drucken“** geht es zum Druckbogen. Das Passwort steht nur verschlüsselt im QR-Code und wird nie lesbar gedruckt.

Fällt an den Zugangsdaten etwas auf – zum Beispiel ein Leerzeichen am Ende des Passworts, das beim Kopieren leicht mitkommt –, steht unter der Vorschau ein Hinweis. Die Karte wird trotzdem erstellt; prüfen Sie sie in diesem Fall am besten gleich im Bereich „Karte prüfen“.

**Mehrere einzelne Karten sammeln:** Mit **„Zur Liste hinzufügen“** kommt die Karte als neue Zeile in die Klassenliste (Abschnitt 4). Danach sind die Felder frei für die nächste Karte; die Klasse bleibt stehen. Unter dem Knopf steht, wie viele Karten schon gesammelt sind, mit einem Knopf **„Zur Klassenliste“**. Dort lassen sich alle zusammen drucken (10 pro A4-Blatt), als CSV-Datei speichern und als PC-Liste ausgeben. Ist schon eine Klassenliste geladen, kommt die Karte an deren Ende. Auch die gesammelte Liste ist nur in der Seite – speichern Sie sie als CSV, wenn Sie sie später noch brauchen.

## 4. Ganze Klasse aus einer Liste (CSV)

Bereich **„Klassenliste“**: Sie brauchen eine Tabelle mit einer Zeile pro Kind und den Spalten **Kennung** und **Passwort**; dazu am besten **Vorname**, **Nachname** (oder **Name**) und **Klasse**. Die Datei **`beispiel-klassenliste.csv`** in diesem Ordner zeigt das Muster (erfundene Namen); die App bietet dieselbe Datei auch zum Herunterladen an.

- Aus Excel (Windows und Mac): „Speichern unter“ → **„CSV UTF-8 (durch Trennzeichen getrennt)“**. Das ist der sichere Weg. Bei älteren Formaten (einfach „CSV“) steht in der Datei nicht, wie Umlaute gespeichert sind; die Seite rät dann (Windows oder Mac) und zeigt einen gelben Hinweis. Prüfen Sie dann die Umlaute in den Namen in der Tabelle.
- Laden: Datei auswählen, in das Feld ziehen – oder die Zellen in der Tabellenkalkulation kopieren und einfügen.
- Die Seite erkennt Trennzeichen und übliche Überschriften selbst (zum Beispiel auch „Benutzername“, „Login“, „Kennwort“, „Initialpasswort“). Ist sie nicht sicher, klappt **„Spalten zuordnen“** auf, und Sie wählen bei jeder Spalte die Bedeutung. Beispielwerte erscheinen dort erst, wenn eine Spalte eine Bedeutung hat; Passwörter werden nie gezeigt, auch nicht teilweise.
- Darunter steht für jede Zeile, ob sie in Ordnung ist. Zeilen mit **fehlender Kennung**, **fehlendem Passwort** oder **doppelter Kennung** werden rot markiert und nicht gedruckt.
- Lässt sich eine neue Liste nicht lesen, wird die vorher geladene entfernt – so wird nie aus Versehen die falsche Klasse gedruckt.
- Freiwillig: eine Spalte **Bildzeichen** für Computer ohne Kamera – siehe Abschnitt 8.

Die Liste wird nur in der Seite verarbeitet. Die CSV-Datei selbst enthält aber alle Passwörter im Klartext – löschen Sie sie nach dem Drucken oder bewahren Sie sie sicher auf.

**Die Beispiel-Konten sind erfunden.** Mit der Beispiel-Datei können Sie Karten, Bildzeichen und PC-Liste ausprobieren – **anmelden kann man sich damit nicht**, ByCS lehnt diese Konten ab. Stehen solche Konten in der Liste, sagt die Seite das deutlich: in der Klassenliste, bei der PC-Liste und beim Drucken. Für einen echten Test tragen Sie eine Zeile mit einem echten Konto ein (zum Beispiel Ihrem eigenen Test-Konto).

### Liste selbst eintragen und bearbeiten

Unter der Liste steht eine Tabelle zum Bearbeiten: **Vorname, Nachname, Klasse, Kennung, Passwort, Bildzeichen**. Sie brauchen dafür kein Excel.

- **Ohne Datei anfangen:** **„Liste selbst eintragen“** – es erscheint eine leere Zeile, der Cursor steht im ersten Feld.
- **Tastatur:** **Tab** springt zum nächsten Feld, **Eingabetaste** in dieselbe Spalte der nächsten Zeile (Umschalt + Eingabetaste: eine Zeile nach oben). In der letzten Zeile beginnt die Eingabetaste eine neue Zeile. Mit **„Zeile hinzufügen“** geht es auch per Maus; **„Löschen“** entfernt eine Zeile, **„Rückgängig“** holt sie zurück.
- **Jede Änderung wird sofort geprüft:** In der Spalte „Prüfung“ steht wie beim Laden, ob die Zeile in Ordnung ist (fehlende oder doppelte Kennung, Leerzeichen, Bildzeichen …). Die Zusammenfassung, „Weiter zum Drucken“, der Druckbogen und die PC-Liste richten sich immer nach dem, was gerade in der Tabelle steht. Leere Zeilen werden übergangen.
- **Geladene oder eingefügte Listen** erscheinen in derselben Tabelle und lassen sich genauso ändern. Die Zeilennummern sind die der Datei (Zeile 1 = Überschriften). Steht der Name in Ihrer Datei in einer einzigen Spalte („Name“), zeigt auch die Tabelle ein Feld „Name“; steht er als „Muster, Max“ darin, sagt die Prüfung, wie er auf der Karte steht („Max Muster“). Fehlt der Datei eine Spalte (zum Beispiel „Klasse“), legt die Seite sie an, sobald Sie dort etwas eintragen.
- **Spalten ohne Bedeutung** für die Karten (zum Beispiel „Notiz“ oder „Geburtstag“) zeigt die Tabelle nicht – sie bleiben aber unverändert erhalten und kommen beim Speichern wieder in die Datei. „Spalten zuordnen“, der Haken für die Überschriften und die Hinweise zum Zeichensatz und zu Startpasswörtern funktionieren wie bisher; Ihre Änderungen in der Tabelle bleiben dabei erhalten.
- **Bildzeichen:** auf das Feld in der Spalte „Bildzeichen“ klicken und eines der 50 Bilder wählen (auch mit den Pfeiltasten). **„Automatisch zuteilen“** leert das Feld – dann teilt die Seite eines zu wie bisher (Abschnitt 8). Solange Bildzeichen kein Thema sind, steht dort nur „automatisch“.
- **Passwörter sind verdeckt.** **„Passwörter zeigen“** macht sie lesbar – nur, wenn niemand mitliest (Beamer, geteilter Bildschirm). Wechseln Sie den Bereich, sind sie wieder verdeckt.
- **„Als CSV speichern“** speichert die Tabelle mit allen Änderungen: als „CSV UTF-8“ mit Kennzeichen am Anfang (Excel erkennt die Umlaute). Eine geladene Datei behält ihre Spalten, Reihenfolge und ihr Trennzeichen und auch ihren Namen; selbst eingetragene Listen und aus der Tabellenkalkulation eingefügte Tabellen werden mit Semikolon als „Klassenliste.csv“ gespeichert. Sind Bildzeichen im Spiel, kommen die zugeteilten Bilder mit hinein (wie „Klassenliste mit Bildzeichen speichern“, Abschnitt 8). Zeilen, die Sie in der Seite angefangen und leer gelassen haben, kommen nicht in die Datei.
- **Nichts wird im Browser gespeichert** – auch nicht zwischendurch. Wer die Seite schließt oder neu lädt, verliert ungespeicherte Änderungen. Deshalb fragt der Browser beim Schließen nach, solange Änderungen nicht als CSV gespeichert sind; ebenso die Seite, bevor eine andere Liste geladen oder die Liste entfernt wird.
- Die Tabelle wird nicht mitgedruckt – gedruckt werden nur die Karten.

## 5. Drucken

Bereich **„Drucken“** → **„Drucken …“**. Auf ein A4-Blatt passen 10 Karten (2 nebeneinander, 5 untereinander). Im Druckfenster des Browsers einstellen:

| Einstellung | Wert |
|---|---|
| Papier | **A4, Hochformat** |
| Größe / Skalierung | **100 %** bzw. **„Tatsächliche Größe“** (nicht „An Seite anpassen“, nicht „Verkleinern“) |
| Ränder | **Standard** |
| Kopf- und Fußzeilen | **aus** |

Zwei schnelle Kontrollen:

- **Seitenzahl:** Unter dem Druck-Knopf steht, wie viele Blätter es werden (zum Beispiel „23 Karten auf 3 Blättern“). Das Druckfenster muss dieselbe Seitenzahl zeigen. Zeigt es mehr, stimmt dort eine Einstellung nicht.
- **Kontrollmaß:** Am linken Rand wird ein Strich mitgedruckt. Er muss genau **100 mm** lang sein. Ist er kürzer oder länger, wurde verkleinert oder vergrößert gedruckt.

Tipps: stärkeres Papier (160–200 g/m²) verwenden und an den feinen Schnittlinien schneiden. Wollen Sie laminieren, **testen Sie zuerst eine einzige laminierte Karte** im Bereich „Karte prüfen“ – glänzende Folie kann die Kamera blenden. Schnittlinien, die lesbare Kennung und das Kontrollmaß lassen sich abschalten.

Geprüft wurde der Druck nur mit der Technik von Chrome und Edge (als PDF) und per Druckvorschau mit der Technik von Safari. Ältere Safari-Versionen (vor 18.2, also auch ältere iPads) setzen eigene Seitenränder; der Bogen ist so angelegt, dass trotzdem fünf Reihen auf ein Blatt passen, solange diese Ränder oben und unten zusammen höchstens 22 mm betragen.

## 6. Wenn sich ein Passwort ändert oder eine Karte verloren geht

- **Eine Karte gilt nur, solange das Passwort gilt.** Hat ein Kind ein neues Passwort, funktioniert seine Karte nicht mehr: im Bereich „Einzelne Karte“ eine neue drucken und die alte vernichten. Die alte Karte nicht immer wieder ausprobieren – viele falsche Anmeldungen können das Konto sperren.
- **Startpasswörter:** Drucken Sie Karten am besten erst, wenn die Kinder ihr endgültiges Passwort haben. Heißt die Passwort-Spalte Ihrer Liste „Initialpasswort“, „Startpasswort“ o. Ä., erinnert die Seite daran. Ob ByCS bei der ersten Anmeldung ein neues Passwort verlangt, wurde hier nicht geprüft.
- **Karte verloren?** Ohne Schul-Schlüssel zeigt sie nur Zeichensalat. Auf einem eingerichteten Schulgerät würde sie aber funktionieren – ändern Sie deshalb das Passwort des Kindes und drucken Sie eine neue Karte.

## 7. Karte prüfen

Bereich **„Karte prüfen“** → **„Kamera starten“** und eine gedruckte Karte davorhalten. Die Seite zeigt, ob der QR-Code lesbar ist und zum geladenen Schul-Schlüssel passt, dazu die Kennung. Das Passwort bleibt verdeckt und erscheint nur, solange Sie den Knopf gedrückt halten. Weitere Karten können Sie einfach nacheinander davorhalten. Ohne Kamera wählen Sie stattdessen ein Foto der Karte aus.

Der Browser fragt beim ersten Mal, ob die Seite die Kamera benutzen darf. Das Kamerabild wird nur in der Seite ausgewertet – es wird nichts aufgenommen, gespeichert oder übertragen. Getestet wurde dieser Bereich nur mit einem nachgestellten Kamerabild, nicht mit einer echten Kamera und einer gedruckten Karte.

## 8. Bildzeichen: Anmeldung an Computern ohne Kamera

An einem Computer ohne Kamera tippt das Kind auf seinen Namen (vorher, falls gruppiert, auf seine Klasse) und dann auf sein **geheimes Bild** – eines von 50 Bildzeichen (Tiere, Obst, Wetter, Dinge). Dazu braucht es zweierlei: **Karten mit dem Bild** und eine **PC-Liste** für das Programm **„ByCS Karten-Login“** auf diesen Computern (dessen Anleitung: `desktop/README.md`). Alles dazu steht im Bereich „Klassenliste“ im Kasten **„Bildzeichen – für Computer ohne Kamera“**.

**Spalte „Bildzeichen“ in der Klassenliste**

- Die Spalte ist freiwillig. Erkannt werden auch die Überschriften „Bild“, „Symbol“ oder „Emoji“; sonst wählen Sie unter „Spalten zuordnen“ die Bedeutung „Bildzeichen“. In der Spalte darf die Nummer (1 bis 50), der Name („Elefant“), das Emoji selbst oder der Dateiname des Bildes stehen.
- Steht dort etwas, das keines der 50 Bildzeichen ist, meldet die Tabelle das in dieser Zeile. **Ersetzt wird nichts:** Das Kind hat dann kein Bildzeichen – keine Bildzeichen-Karte, kein Eintrag in der PC-Liste –, bis die Liste berichtigt oder die Zelle geleert ist. Den falschen Wert zeigt die Seite nicht an (es könnte versehentlich ein Passwort sein).
- **Leere Zelle oder keine Spalte:** Die Seite teilt jedem Kind ein Bild zu – **in jeder Klasse verschiedene**, solange die 50 reichen; Bilder, die in der Klasse schon vergeben sind, werden gemieden. Sind in einer Klasse mehr als 50 Kinder, gibt es einen Hinweis.
- Haben zwei Kinder derselben Klasse in Ihrer Liste dasselbe Bild, gibt es einen Hinweis. Das ist erlaubt (jedes Kind tippt ja zuerst auf seinen Namen), aber besser vermeiden.

**Klassenliste mit Bildzeichen speichern – wichtig nach dem ersten Zuteilen**

Zugeteilte Bilder merkt sich die Seite nicht. Mit **„Klassenliste mit Bildzeichen speichern (CSV)“** bekommen Sie Ihre Liste zurück – dieselben Zeilen, Spalten, Reihenfolge und Trennzeichen, samt Ihren Änderungen in der Tabelle –, dazu mit gefüllter bzw. zusätzlicher Spalte „Bildzeichen“ (darin der Name des Bildes). Eine eingefügte statt geladene Tabelle wird mit Semikolon gespeichert. Gespeichert wird als „CSV UTF-8“ mit Kennzeichen am Anfang, damit Excel die Umlaute erkennt; der Name ist zum Beispiel „5a mit Bildzeichen.csv“.

- Die Datei enthält **wie Ihre bisherige Liste alle Passwörter** – bewahren Sie sie genauso sicher auf.
- Sie **ersetzt Ihre bisherige Liste:** Laden Sie künftig diese Datei und löschen Sie die alte. Dann zeigen Nachdrucke und neue PC-Listen dasselbe Bild. Solange neu zugeteilte Bilder nicht gespeichert sind, erinnert die Seite daran – in der Klassenliste, beim Drucken und beim Schließen der Seite (sobald Bildzeichen-Karten eingestellt sind oder eine PC-Liste erstellt wurde).

**Karten drucken**

- Im Bereich „Drucken“ unter **„Was steht auf der Karte?“**: **QR-Code** (wie bisher), **Bildzeichen** (Name, Klasse, großes Bild von etwa 34 mm, „Dein geheimes Bild: …“, Kennung – ohne QR-Code) oder **beides** (QR-Code wie bisher 40 mm, daneben Name, Klasse, Bild von etwa 21 bis 22 mm und Bildname). Hat Ihre Liste Bildzeichen, ist „beides“ voreingestellt, sonst „QR-Code“.
- Format und Druck-Einstellungen bleiben gleich: 85 × 55 mm, 10 Karten pro A4-Blatt (Abschnitt 5). Sehr lange Namen werden kleiner gesetzt und notfalls nach drei Zeilen gekürzt (…), sehr lange Klassen nach zwei – das Bild hat Vorrang.
- Kinder ohne gültiges Bildzeichen bekommen mit „Bildzeichen“ oder „beides“ keine Karte; ein Hinweis über dem Druckbogen sagt, wie viele.
- Die Bilder sind farbig. Schwarzweiß gedruckt bleiben die Formen erkennbar (nur am Bildschirm geprüft, siehe oben).

**Einzelne Karte und Nachdruck**

Im Bereich „Einzelne Karte“ wählen Sie unter **„Bildzeichen“** eines der 50 Bilder aus (oder „Zufällig“); in der Tabelle der Klassenliste geht das je Zeile über das Feld „Bildzeichen“. **Für einen Nachdruck** wählen Sie das Bild, das in der Klassenliste bzw. auf der alten Karte steht – sonst passt die neue Karte nicht zur PC-Liste. Bekommt ein neues Kind ein Bild, tragen Sie es in die Klassenliste ein und erstellen eine neue PC-Liste.

**PC-Liste für Computer ohne Kamera**

- **„PC-Liste für Computer ohne Kamera speichern“** erstellt eine Datei wie `PC-Liste 4a (9CBE).bycsliste` – darin die Klasse (bei mehreren Klassen stattdessen das Datum) und die Schlüssel-Kennung. Sie enthält für jedes Kind Name, Klasse, Kennung, Bildzeichen und seine Karte (Kennung und Passwort) – **alles verschlüsselt mit dem Schul-Schlüssel**. Der Computer braucht deshalb denselben Schul-Schlüssel.
- Nicht in die PC-Liste kommen Zeilen mit Fehler sowie Kinder ohne Namen oder ohne gültiges Bildzeichen; die Seite nennt die Zeilennummern.
- Hat Ihre Liste keine Spalte „Klasse“, können Sie eine **Bezeichnung für die ganze Liste** eintragen (zum Beispiel „4a“). Leer gelassen, stehen die Namen am Computer ohne Gruppen da.
- **Ohne Spalte mit Namen geht es nicht:** Am Computer tippt jedes Kind zuerst auf seinen Namen. Die Seite sagt das und lässt den Knopf gesperrt.
- Die Datei wird auf jedem dieser Computer einmal im Programm „ByCS Karten-Login“ geladen. **Ändert sich etwas** (neues Kind, neues Passwort, anderes Bild), erstellen Sie eine neue PC-Liste und laden sie dort erneut.
- Ob der Download angekommen ist, kann die Seite nicht feststellen – bitte im Download-Ordner nachsehen.

**Wie sicher ist das? Deutlich weniger sicher als die QR-Karte.**

- **Ein Bild aus 50 ist leicht zu erraten:** Wer den Namen eines Kindes antippt, trifft mit jedem Versuch etwa 1 zu 50. Das Programm sperrt nach falschen Bildern – aber **jeder Computer zählt für sich**: Wer an mehreren Computern rät, hat entsprechend mehr Versuche.
- **Der Computer hat die Zugangsdaten der ganzen Liste gespeichert** (verschlüsselt, zusammen mit dem Schul-Schlüssel, den er zum Entschlüsseln braucht). Wer an diesem Computer volle Rechte hat, kann sie im Prinzip alle auslesen. Bei der QR-Karte liegt auf dem Gerät nur der Schlüssel; die Zugangsdaten bringt jedes Kind auf seiner Karte mit.
- **Die Karte verrät das Bild:** Wer eine Bildzeichen-Karte sieht, kennt Name und Bild – an einem eingerichteten Computer genügt das zur Anmeldung. (Das Passwort steht nicht auf der Karte.) Karten deshalb wie bisher einsammeln und verschlossen aufbewahren.
- **PC-Liste:** Wer sie **und** den Schul-Schlüssel hat, kann alle Passwörter darin lesen – behandeln Sie sie wie die Klassenliste.
- Setzen Sie die Bildzeichen deshalb nur dort ein, wo es keine Kamera gibt, und bevorzugen Sie sonst die QR-Karte.

## Was die Verschlüsselung leistet – und was nicht

- Eine gefundene oder abfotografierte Karte zeigt in einer normalen Kamera-App nur Zeichensalat.
- Wer eine Karte **und** den Schul-Schlüssel hat (also auch: wer an einem eingerichteten Schulgerät sitzt), kann sich mit der Karte anmelden. Behandeln Sie die Karten deshalb wie Schlüssel: nach der Stunde einsammeln und verschlossen aufbewahren.

## Für die Technik

- **Ordner:** `webapp/` ist die vollständige Seite (reines HTML, CSS und JavaScript, kein Build-Schritt; läuft auf jedem statischen https-Webserver, auch in einem Unterordner). `server.mjs` ist der kleine Server für den eigenen Computer; er lauscht ausschließlich auf 127.0.0.1 und liefert nur Dateien aus `webapp/`.
- **Start-Datei am Mac:** Sie muss „ausführbar“ sein. Geht dieses Merkmal beim Kopieren verloren (manche Cloud-Speicher entfernen es), stellt `chmod +x "Kartengenerator starten.command"` es wieder her. Ohne die Start-Dateien geht es auch mit `node server.mjs --oeffnen`.
- **Start-Datei unter Windows:** nur gelesen, nie ausgeführt (entwickelt und getestet wurde an einem Mac). Sie ruft `node` mit dem vollen Pfad von `server.mjs` auf und sollte deshalb auch von einem Netzlaufwerk aus funktionieren.
- **Nichts von außen:** keine fremden Skripte, Schriften oder Bilder. Die Seite setzt eine strenge Content-Security-Policy (`default-src 'none'`, `connect-src 'none'`). Bereiche mit Namen, Kennungen, Passwörtern oder dem Schlüssel tragen `translate="no"`, damit die Übersetzungsfunktion des Browsers sie nicht an einen Übersetzungsdienst schickt. Die beiden QR-Bibliotheken liegen in `webapp/vendor/` (qrcode-generator, MIT-Lizenz; jsQR, Apache-2.0-Lizenz, Text liegt bei).
- **Gemeinsames Kartenformat:** `webapp/js/bycs-karte.js` ist eine unveränderte Kopie von `../shared/bycs-karte.js`. Nach einer Änderung am Original: `npm run sync`. Ein Test schlägt fehl, wenn Kopie und Original voneinander abweichen.
- **Bildzeichen und PC-Liste:** Ebenso unveränderte Kopien aus `../shared/` sind `webapp/js/bildzeichen.js`, `webapp/js/bycs-liste.js` und der Ordner `webapp/bildzeichen/` (die 50 Bilder als SVG und `LIZENZ.txt`); `npm run sync` erneuert sie, ein Test vergleicht sie Byte für Byte. Die Bilder stammen aus Twemoji (CC BY 4.0); der Lizenzhinweis liegt im Ordner und steht im Fuß der Seite – geben Sie ihn mit, wenn Sie Karten oder den Ordner weitergeben. Die Bilder werden nur als Bild (`<img>`) eingebunden, nie in die Seite eingefügt; so könnte selbst ein verändertes SVG kein Skript ausführen. Ein Test prüft außerdem, dass die SVG-Dateien keine Skripte und keine Verweise nach außen enthalten.
- **Schlüssel-Datei:** enthält genau die 43 Zeichen des Schlüssels, sonst nichts.
- **Im Browser gespeicherter Schlüssel:** nur bei `127.0.0.1`, `localhost` oder `[::1]` (localStorage gehört zur Adresse samt Anschluss, nicht zum Unterordner). Auf jeder anderen Adresse wird nichts gespeichert, und ein dort vorgefundener Eintrag wird beim Start gelöscht statt geladen. Der Server benutzt immer denselben Anschluss (8642), damit der gespeicherte Schlüssel zur Adresse passt; ist er belegt, nimmt er den nächsten freien und sagt das im Startfenster. Jedes Programm, das später auf diesem Computer unter derselben Adresse antwortet, könnte den Speicher ebenfalls lesen – deshalb „nur auf dem eigenen Gerät“.
- **Nicht einbetten:** Die Seite läuft nur in einem eigenen Fenster oder Tab. Wird sie in eine andere Seite eingebettet (Rahmen, „Frame-Weiterleitung“ mancher Anbieter), startet sie nicht und sagt das auch.
- **Kein Offline-Betrieb:** Auf einen Service Worker wurde bewusst verzichtet; die Seite lädt bei jedem Öffnen ihre Dateien neu und ist dadurch immer auf dem aktuellen Stand.
- **Startet die Seite nicht**, erklärt sie selbst, warum: `webapp/js/startwache.js` ist ein kleines Skript, das auch dann läuft, wenn der Browser die eigentliche App nicht laden kann (als Datei geöffnet, Ordner unvollständig kopiert, Browser zu alt).
- **Tests:** im Ordner `karten` mit `npm test` (vorher einmal `npm install` hier und im Hauptordner des Projekts). Getestet wird mit Chromium und WebKit gegen einen Server, der nur während des Tests auf 127.0.0.1 läuft – auch so, wie eine Schul-Homepage die Seite ausliefern würde (in einem Unterordner, ohne besondere Einstellungen, und unter einer eigenen https-Adresse, deren Antworten der Test selbst liefert). Kein Test spricht mit einem ByCS-Server.
- **Einzeldatei:** `tools/einzeldatei.mjs` bündelt die Module der Web-App mit esbuild (0.28.2, nicht verkleinert, damit man nachlesen kann, was drinsteht) und bettet Stylesheets, jsQR, die 50 Bilder (als `data:`-Adresse, weiterhin nur als `<img>`), die Symbole und das Manifest ein. Der Bau ist deterministisch; `test/statisch.test.mjs` baut die Datei im Speicher und vergleicht sie Byte für Byte mit der abgelegten. Was die Einzeldatei anders macht, steht samt Begründung in `ERSETZUNGEN` am Anfang des Skripts (Bilder und QR-Leser eingebaut; Schlüssel nur bei `http(s)` speichern, nie bei `file://`; eigene Texte ohne Start-Dateien und Ordner) – die Dateien in `webapp/` bleiben unverändert. Ihre Content-Security-Policy erlaubt Skripte und Stile nur über die SHA-256-Prüfsummen genau der eingebetteten Blöcke (kein `'unsafe-inline'`, kein `'unsafe-eval'`), Bilder nur als `data:`/`blob:`, das Manifest nur als `data:`; sonst gelten dieselben Verbote wie in der Web-App. `frame-ancestors` steht absichtlich nicht darin: In einem meta-Tag ignorieren es die Browser (gemessen in beiden Engines, mit Fehlermeldung in der Konsole); vor dem Einbetten schützt die Prüfung der App selbst. Das Manifest hat kein `start_url` und kein `scope` (relative Angaben sind in einer `data:`-Adresse nicht möglich); der Browser nimmt dann die Adresse der Datei bzw. ihren Ordner. In der Datei steht keine Adresse nach außen außer dem Namen des SVG-Formats; die Lizenztexte (Twemoji CC BY 4.0, jsQR Apache 2.0, qrcode-generator MIT – im Kommentar am Anfang und aufklappbar im Fuß) nennen ihre Web-Adressen deshalb ohne „https://“. Browser-Tests: `test/einzeldatei.test.mjs`.
- **Hilfsskripte:** `npm run sync` (Kopien erneuern), `npm run icons` (Symbole neu erzeugen), `npm run beispiel` (Beispiel-Liste neu schreiben), `npm run einzeldatei` (Einzeldatei neu bauen).
