# ByCS Karten-Login – das Anmeldeprogramm für Mac und Windows

Mit diesem Programm melden sich Schülerinnen und Schüler an der ByCS-Lernplattform an, indem sie ihre gedruckte QR-Karte vor die Webcam halten – ohne Kennung und Passwort zu tippen. Die Karten erstellen Sie vorher mit dem Kartengenerator (Ordner `karten`). Für Computer ohne Webcam gibt es eine Anmeldung mit Bildzeichen (Abschnitt 3) – sie ist deutlich weniger sicher als die Karte.

> Ein Schulprojekt – kein offizielles Angebot von ByCS.

## 1. So läuft es im Unterricht

1. Programm öffnen und auf **„Karte scannen“** klicken.
2. Die Karte mit dem QR-Code ruhig vor die Kamera halten.
3. Es öffnet sich ein eigenes **ByCS-Fenster**. Das Programm trägt Kennung und Passwort ein und meldet an.
4. Zum Schluss im Startfenster auf **„Abmelden / Nächste Karte“** klicken. Das ByCS-Fenster schließt sich, alle Daten dieser Anmeldung werden vom Computer gelöscht, und die Kamera ist bereit für die nächste Karte. Die eben abgemeldete Karte liest sie dabei nicht gleich wieder ein – auch wenn sie noch vor der Kamera liegt. (Wer sich mit derselben Karte bewusst noch einmal anmelden will: „Abbrechen“ und dann „Karte scannen“.)

Gut zu wissen:

- **Ein Versuch pro Scan – und eine abgelehnte Karte wird nicht noch einmal benutzt.** Bei jedem Scan schickt das Programm die Anmeldung höchstens einmal ab und versucht es **nicht** von selbst noch einmal. Nimmt ByCS die Anmeldung nicht an (zum Beispiel, weil das Passwort inzwischen geändert wurde), steht der Grund im Startfenster, der Knopf heißt dann **„ByCS-Fenster schließen“**, und die Kamera bleibt danach aus. Dieselbe Karte nimmt das Programm danach nicht mehr an – auch nicht neu gedruckt –, bis es **beendet und neu gestartet** wird. Nur ein Neustart des Programms setzt das zurück. Eine neue Karte mit dem richtigen Passwort funktioniert sofort. Das Programm merkt sich dafür nur einen Fingerabdruck der Zugangsdaten im Arbeitsspeicher, nie auf der Festplatte. Das senkt die Gefahr einer Kontosperre deutlich. Ob und wann ByCS ein Konto sperrt, entscheidet allerdings ByCS – das konnte nicht ausprobiert werden.
- **Abmelden nicht vergessen.** Wer nicht abmeldet, lässt das ByCS-Konto für das nächste Kind offen. Auch das Schließen des ByCS-Fensters meldet ab. Ein automatisches Abmelden nach längerer Untätigkeit gibt es nicht.
- **Andere QR-Codes** (Speisekarte, WLAN …) ergeben nur einen freundlichen Hinweis.
- **Nichts bleibt zurück.** Jede Karte bekommt eine frische Sitzung, die nur im Arbeitsspeicher lebt. Vom vorigen Kind ist beim nächsten nichts mehr da.
- **Das ByCS-Fenster bleibt bei ByCS** (Adressen, die auf `.bycs.de` enden). Links nach draußen öffnet der normale Browser des Computers.
- **Kamera und Mikrofon** bekommt nur das Startfenster zum Scannen – ByCS-Seiten im ByCS-Fenster nicht. Für Videokonferenzen bitte den normalen Browser benutzen.
- Unten im Startfenster stellen Sie ein, ob nach dem Anmelden die **Lernplattform** oder das **ByCS-Portal** geöffnet wird. Hat der Computer mehrere Kameras, erscheint beim Scannen eine Auswahl.

## 2. Einrichten (einmal pro Computer und Benutzerkonto)

**Wichtig bei persönlichen Anmeldungen:** Schul-Schlüssel und Einstellungen gelten nur für das Benutzerkonto des Computers, unter dem sie eingerichtet wurden. Melden sich die Kinder am Computer mit eigenen Konten oder einem Klassenkonto an, richten Sie das Programm **unter genau dem Konto ein, das die Kinder benutzen** – bei mehreren Konten in jedem davon. Unter Windows gilt das auch für das Programm selbst: Die Installationsdatei richtet es nur für das gerade angemeldete Konto ein. Für alle Konten eines Computers siehe „Installation durch die Systembetreuung“ in Abschnitt 6.

### Programm starten

| Computer | Datei (auf der GitHub-Seite des Projekts unter **Releases**, oder nach dem Bauen im Ordner `release`, siehe Abschnitt 6) |
|---|---|
| Mac mit Apple-Chip (M1 oder neuer) | `ByCS-Karten-Login-0.2.0-Mac-arm64.dmg` |
| Mac mit Intel-Prozessor | `ByCS-Karten-Login-0.2.0-Mac-x64.dmg` |
| Windows 10 / 11 (64 Bit) | `ByCS-Karten-Login-0.2.0-Windows-Installation.exe` |
| Windows ohne Installation | `ByCS-Karten-Login-0.2.0-Windows.zip` entpacken, darin `ByCS Karten-Login.exe` starten |

Die Mac-Programme brauchen macOS 13 oder neuer. Mac: `.dmg` öffnen und das Programm in den Ordner „Programme“ ziehen (daneben liegt „Bitte zuerst lesen.txt“ mit den Schritten für die Warnung beim ersten Start). Windows: Installationsdatei doppelklicken – sie richtet das Programm nur für das angemeldete Benutzerkonto ein und braucht keine Administrator-Rechte. Beim ersten Start warnen Mac und Windows; was dann zu tun ist, steht in Abschnitt 4.

**Nur ausprobieren (Mac):** Doppelklick auf **„ByCS Karten-Login starten.command“** in diesem Ordner. Das startet das Programm direkt aus dem Projekt; es öffnet sich zusätzlich ein Textfenster, das offen bleiben muss. Voraussetzung ist das kostenlose Node.js (https://nodejs.org, Version 20 oder neuer); beim allerersten Mal werden die nötigen Bausteine aus dem Internet geladen. Bei diesem Weg fragt der Mac in der Regel nach der Kamera-Erlaubnis für das Programm „Terminal“, weil das Programm aus dem Textfenster heraus gestartet wird.

### Schul-Schlüssel

Beim ersten Start fragt das Programm nach dem Schul-Schlüssel Ihrer Schule. Laden Sie die Datei aus dem Kartengenerator (sie heißt zum Beispiel `schul-schluessel-9CBE.txt`; Sie können sie auch ins Fenster ziehen) oder fügen Sie die 43 Zeichen ein.

- Danach zeigt das Programm unten die **Kennung** des Schlüssels (vier Zeichen). Sie muss mit der Kennung auf den Karten übereinstimmen.
- Der Schlüssel wird **verschlüsselt** gespeichert – mit dem sicheren Speicher des Betriebssystems (Mac: Schlüsselbund, Windows: Schutz des Benutzerkontos) und nur für das angemeldete Benutzerkonto. Kann ein Computer das nicht, sagt das Programm es deutlich und merkt sich den Schlüssel nur, bis es beendet wird.
- **Die Schlüssel-Datei gehört nicht auf den Schüler-Computer.** Laden Sie sie am besten direkt von Ihrem eigenen USB-Stick. Liegt eine Kopie auf dem Computer (zum Beispiel unter „Downloads“ oder auf dem Schreibtisch), löschen Sie sie nach dem Einrichten und leeren den Papierkorb. Haben Sie die 43 Zeichen eingefügt, kopieren Sie danach irgendein anderes Wort, damit der Schlüssel nicht mehr in der Zwischenablage steht. Bewahren Sie die Datei griffbereit auf – Sie brauchen sie wieder, um den Schlüssel zu ändern.
- **Ändern oder entfernen** – über „Schlüssel ändern“: Das Programm verlangt dann zuerst den **bisherigen** Schul-Schlüssel (Datei laden oder einfügen). Erst danach lässt sich ein neuer Schlüssel laden oder der Schlüssel entfernen. Ein Kind kann den Computer so nicht mit ein paar Klicks „abklemmen“. Ist die bisherige Schlüssel-Datei verloren, löscht die Systembetreuung die Datei `schul-schluessel.verschluesselt.json` im Datenordner (Pfade in Abschnitt 5); danach fragt das Programm wie beim ersten Start nach dem Schlüssel.
- Fragt der Mac, ob „ByCS Karten-Login“ auf den Schlüsselbund zugreifen darf (das kann vor allem nach dem Einspielen einer neuen Programmversion vorkommen): „Immer erlauben“ wählen. Meldet das Programm, der gespeicherte Schlüssel sei nicht lesbar, richten Sie ihn einfach neu ein.

### Kamera

Beim ersten Scannen fragt der Computer, ob das Programm die Kamera benutzen darf – bitte erlauben. Wurde das abgelehnt, lässt es sich nachholen: am Mac unter „Systemeinstellungen → Datenschutz & Sicherheit → Kamera“, unter Windows unter „Einstellungen → Datenschutz und Sicherheit → Kamera“. Das Kamerabild bleibt auf dem Computer und wird nicht gespeichert.

## 3. Computer ohne Webcam: Anmeldung mit Bildzeichen

Hat ein Computer keine Webcam, können sich die Kinder dort mit ihrem **Bildzeichen** anmelden: Klasse antippen, Namen antippen, das eigene Bild antippen. Jedes Kind hat eines von 50 Bildern (Elefant, Apfel, Rakete …); der Kartengenerator legt es fest und druckt es auf die Karte. Die Ansicht ist für Maus und Touchscreen gemacht. **Diese Anmeldung ist deutlich weniger sicher als die QR-Karte** – bitte „Wie sicher ist das?“ unten lesen.

### Einrichten (Lehrkraft, einmal pro Computer)

1. Im Kartengenerator die **PC-Liste** erstellen – eine Datei mit der Endung `.bycsliste`, mit **demselben Schul-Schlüssel**, der auf diesem Computer eingerichtet ist.
2. Im Programm unten auf **„Lehrkraft-Bereich“** klicken (oder im Menü „Ablage“ bzw. „Datei“ → „Lehrkraft-Bereich …“).
3. Beim ersten Mal: eine **Lehrkraft-PIN** festlegen – mindestens 6 Ziffern, zweimal eingeben, nicht so leicht wie 123456 oder 111111.
4. Die PC-Liste laden: „PC-Liste auswählen …“, die Datei ins Fenster ziehen oder ihren Text einfügen (er beginnt mit `BYCSLISTE1:`; auch eine `.txt`-Datei mit diesem Text geht). Passt die Liste nicht zum Schul-Schlüssel dieses Computers, sagt das Programm das und nennt beide Kennungen. Heißen in einer Klasse zwei Kinder gleich, warnt es ebenfalls – die Kinder sähen sonst zwei gleiche Knöpfe.
5. „Fertig“. Ab jetzt gibt es neben „Karte scannen“ den großen Knopf **„Mit Bildzeichen anmelden“**. Findet das Programm beim Start **keine Kamera**, beginnt es gleich mit der Bildzeichen-Anmeldung.

Im Lehrkraft-Bereich (nur mit PIN):

- **Weitere PC-Liste hinzufügen** – zum Beispiel für eine zweite Klasse. Steht ein Kind in mehreren Listen, gilt die zuletzt geladene.
- **PC-Liste laden** ersetzt alle bisherigen Listen; **Entfernen** (zweimal klicken) nimmt eine Liste weg. Die PIN bleibt dabei bestehen.
- **Gesperrte Kinder** einzeln oder alle **entsperren** (siehe unten).
- **Lehrkraft-PIN ändern** – mit der bisherigen PIN.

Die PC-Liste wird **genau so gespeichert, wie sie geladen wurde** – verschlüsselt – und nur im Arbeitsspeicher des Programms geöffnet. Laden Sie sie am besten von Ihrem USB-Stick und lassen Sie keine Kopie auf dem Computer liegen (wie bei der Schlüssel-Datei). Die PIN-Eingabe gilt bis 15 Minuten nach der letzten Aktion im Lehrkraft-Bereich; „Fertig“ schließt ihn sofort.

### So melden sich die Kinder an

1. **Klasse** antippen (nur, wenn auf dem Computer mehr als eine Klasse ist).
2. **Namen** antippen (alphabetisch; mit „Zurück“ geht es einen Schritt zurück).
3. Das eigene **Bild** antippen. Es sind immer alle 50 Bilder in derselben Reihenfolge zu sehen, mit Namen darunter.

- **Richtig:** Das ByCS-Fenster öffnet sich, genau wie nach dem Scannen einer Karte. Zum Schluss **„Abmelden / Nächstes Kind“** – danach kommt wieder die Auswahl für das nächste Kind.
- **Falsch:** „Das war nicht dein Bild.“ – das Kind kann es noch einmal versuchen.
- **Dreimal hintereinander falsch:** Das Kind muss **5 Minuten warten**; die Restzeit wird angezeigt. Die anderen Kinder können sich in der Zeit anmelden.
- **Sechsmal falsch** (seit dem letzten richtigen Bild oder dem letzten Entsperren): Das Kind ist **gesperrt**, bis eine Lehrkraft es entsperrt („Bitte die Lehrkraft fragen.“).
- Wartezeit und Sperre gelten auch nach einem Neustart des Programms. Das richtige Bild setzt die Zähler des Kindes zurück.
- Wird 90 Sekunden lang nichts angetippt, beginnt die Auswahl von vorn.
- **Lehnt ByCS die Anmeldung ab** (zum Beispiel, weil das Passwort geändert wurde), versucht das Programm es für dieses Kind bis zum Neustart nicht noch einmal – wie bei der Karte. Dann braucht es eine neue PC-Liste mit dem neuen Passwort.

### Entsperren

Lehrkraft-Bereich öffnen, PIN eingeben. Unter **„Gesperrte Kinder“** stehen alle Kinder, die gesperrt sind oder gerade warten müssen – mit Klasse und Restzeit. „Entsperren“ hebt das für ein Kind auf, „Alle entsperren“ für alle.

Fehlt die Datei mit den Fehlversuchen oder wurde sie verändert, weiß das Programm nicht, wie oft schon falsch geraten wurde. Dann sind sicherheitshalber **alle Kinder gesperrt**, bis eine Lehrkraft „Alle entsperren“ wählt.

### Lehrkraft-PIN vergessen?

- Nach **5 falschen PIN-Eingaben** muss 5 Minuten gewartet werden – auch nach einem Neustart.
- **PIN vergessen:** Im Lehrkraft-Bereich auf „PIN vergessen?“ klicken, die neue PIN zweimal eingeben und sich mit dem **Schul-Schlüssel dieses Computers** ausweisen (Datei laden oder die 43 Zeichen einfügen). Ein anderer Schlüssel wird abgelehnt.
- Ist auch die Schlüssel-Datei verloren, hilft nur der Weg aus Abschnitt 2 (Schlüssel-Datei im Datenordner löschen und neu einrichten); danach müssen PC-Liste und PIN neu eingerichtet werden.
- Gespeichert wird **nie die PIN selbst**, sondern nur ein langsamer, gesalzener Hash (scrypt), zusätzlich mit dem Schul-Schlüssel verrührt. Eine veränderte PIN-Datei erkennt das Programm; dann geht es nur noch mit „PIN vergessen?“ weiter.

### Schul-Schlüssel ändern oder entfernen

PC-Listen, Lehrkraft-PIN und Fehlversuche gehören zum Schul-Schlüssel. Wird der Schlüssel geändert oder entfernt, **entfernt das Programm sie mit** und sagt das auch. Danach im Lehrkraft-Bereich eine PC-Liste laden, die mit dem neuen Schlüssel erstellt wurde, und eine neue PIN festlegen.

### Wie sicher ist das? (ehrlich)

Die Anmeldung mit Bildzeichen ist **deutlich schwächer als die QR-Karte**. Setzen Sie sie nur dort ein, wo es keine Webcam gibt – eine einfache USB-Webcam ist meist die bessere Lösung.

- **Ein Bild ist kein Passwort.** Wer den Namen eines Kindes kennt und dessen Bild errät, abschaut oder auf der Karte sieht, meldet sich als dieses Kind an. Kinder sehen sich beim Antippen leicht über die Schulter. **Karten einsammeln und wegschließen** – auf ihnen steht auch das Bildzeichen.
- **1 aus 50:** Wer rät, trifft mit den 6 Versuchen bis zur Sperre in etwa **12 von 100 Fällen** (beim dritten Versuch in etwa 6 von 100) – pro Computer.
- **Jeder Computer zählt für sich.** Die Fehlversuche werden nicht zwischen Computern abgeglichen. Wer an fünf Computern mit derselben Liste rät, hat zusammen 30 Versuche – damit trifft er in etwa 60 von 100 Fällen. Laden Sie die Liste deshalb nur auf den Computern, an denen sie gebraucht wird, und nur mit den Kindern, die dort arbeiten.
- **Liste und Schlüssel liegen beide auf dem Computer.** Die PC-Liste enthält die (verschlüsselten) Zugangsdaten aller Kinder darin, der Schul-Schlüssel liegt im sicheren Speicher desselben Benutzerkontos. Wer unter diesem Konto eigene Programme starten kann und sich auskennt (siehe „Schutz gegen Veränderung“ in Abschnitt 6), kann damit die Passwörter **aller Kinder der Liste** lesen – ganz ohne Karten. Bei der QR-Karte bräuchte er dafür zusätzlich die Karten.
- **Die Dateien im Datenordner** (PC-Listen, PIN, Fehlversuche) tragen ein Prüfsiegel, das sich ohne den Schul-Schlüssel nicht fälschen lässt; die Fehlversuche stehen dort ohne Namen und ohne Kennungen. Wer die Datei mit den Fehlversuchen löscht, sperrt alle Kinder. Wer sie aber durch eine **ältere Kopie** ersetzt (zum Beispiel über den Datei-Explorer), setzt die Zähler auf den Stand dieser Kopie zurück – das kann das Programm nicht erkennen.
- **Uhr verstellen:** Während das Programm läuft, misst es Wartezeiten mit einer Uhr, die sich nicht verstellen lässt. Über einen Neustart merkt es sich die Restzeit; eine zurückgestellte Uhr verlängert sie nicht und verkürzt sie nicht. Wer bei **beendetem** Programm die Uhr des Computers **vorstellt**, verkürzt die Wartezeit (dafür braucht man in der Regel Administrator-Rechte). Die Sperre nach sechs Fehlversuchen hängt nicht von der Uhr ab.
- **Abmelden nicht vergessen** – wie bei der Karte.
- Ins Protokoll schreibt das Programm keine Namen, Kennungen, Passwörter oder Bildzeichen.

## 4. Warnungen beim ersten Start

Die Programme sind **nicht mit einem gekauften Hersteller-Zertifikat signiert**. Mac und Windows kennen den Hersteller deshalb nicht und warnen beim ersten Start – vor allem, wenn die Datei aus dem Internet, einer E-Mail oder einer Cloud geladen wurde. Das ist bei selbst gebauten Programmen normal.

### Mac (Gatekeeper)

Diese Schritte stehen auch in der Datei **„Bitte zuerst lesen.txt“**, die beim Öffnen der `.dmg`-Datei neben dem Programm erscheint.

macOS 15 und neuer:

1. Programm doppelklicken. Es erscheint sinngemäß: „‚ByCS Karten-Login‘ wurde nicht geöffnet. Apple konnte nicht überprüfen, ob ‚ByCS Karten-Login‘ frei von Schadsoftware ist …“ – auf **„Fertig“** klicken (nicht auf „In den Papierkorb legen“).
2. **Systemeinstellungen → Datenschutz & Sicherheit** öffnen und nach unten zum Bereich „Sicherheit“ blättern. Dort steht, dass „ByCS Karten-Login“ blockiert wurde. Auf **„Dennoch öffnen“** klicken und mit Passwort oder Touch ID bestätigen.
3. Im nächsten Fenster noch einmal **„Dennoch öffnen“**. Ab jetzt startet das Programm ganz normal.

macOS 13 und 14: Rechtsklick (oder ctrl-Klick) auf das Programm → **„Öffnen“** → im Fenster noch einmal **„Öffnen“**.

- Wurde das Programm auf demselben Mac gebaut oder ohne Umweg über das Internet kopiert, erscheint die Warnung in der Regel gar nicht.
- Für die Systembetreuung: `xattr -dr com.apple.quarantine "/Applications/ByCS Karten-Login.app"` im Terminal entfernt die Markierung „aus dem Internet geladen“ – dann entfällt die Warnung.
- Meldet der Mac, das Programm sei „beschädigt“, wurde die Datei unterwegs verändert. Bitte die `.dmg`-Datei unverändert neu kopieren.
- Auf zentral verwalteten Schul-Macs kann „Dennoch öffnen“ gesperrt sein. Dann hilft nur die Systembetreuung.

Der genaue Wortlaut der Fenster hängt von der macOS-Version ab.

### Windows (SmartScreen)

1. Schon beim Herunterladen kann der Browser warnen (sinngemäß: „… wird häufig nicht heruntergeladen“). Dann **„Behalten“** bzw. **„Beibehalten“** wählen (bei Edge im Menü mit den drei Punkten).
2. Beim Start erscheint ein blaues Fenster **„Der Computer wurde durch Windows geschützt“**. Auf **„Weitere Informationen“** klicken, dann auf **„Trotzdem ausführen“**. Als Herausgeber steht dort „Unbekannter Herausgeber“.

- Tipp: Rechtsklick auf die heruntergeladene Datei → „Eigenschaften“ → unten den Haken bei **„Zulassen“** setzen → „OK“. Danach sollte die Warnung ausbleiben.
- Auf Schul-PCs ist das Installieren fremder Programme oft gesperrt. Dann fehlt „Trotzdem ausführen“, und es hilft nur die Systembetreuung.

Diese Hinweise beschreiben das übliche Verhalten von Windows 10 und 11 bei Programmen ohne Zertifikat. **Ausprobiert werden konnte das nicht** – beim Erstellen stand kein Windows-PC zur Verfügung (siehe Abschnitt 7).

## 5. Sicherheit in Kürze

- Auf der Karte stehen Kennung und Passwort **verschlüsselt**. Lesbar werden sie nur zusammen mit dem Schul-Schlüssel – also auf einem eingerichteten Gerät. Ein eingerichteter Computer plus eine Karte genügen für die Anmeldung: Bitte den Computer nicht unbeaufsichtigt offen stehen lassen und verlorene Karten ersetzen (Passwort des Kindes ändern).
- **Karten sind Schlüssel zum Konto.** Sammeln Sie die Karten nach der Stunde ein und schließen Sie sie weg. Ein **Foto** einer Karte funktioniert an jedem eingerichteten Gerät genauso wie die Karte selbst.
- **Nach jedem Passwortwechsel** muss für das Kind eine neue Karte gedruckt werden – die alte Karte wird von ByCS abgelehnt.
- **Schul-Schlüssel:** Wer die Schlüssel-Datei hat, kann zusammen mit einer Karte oder einem Foto davon das Passwort lesen. Behandeln Sie die Datei wie einen Generalschlüssel (siehe Abschnitt 2).
- Eingetragen wird ausschließlich auf der echten Anmeldeseite `auth.bycs.de` – höchstens einmal pro Scan; eine von ByCS abgelehnte Karte wird bis zum Neustart des Programms nicht noch einmal angenommen. Die Zugangsdaten liegen nur kurz im Arbeitsspeicher und werden direkt nach dem Eintragen verworfen.
- Das Programm schreibt nirgends Kennungen, Passwörter, Karteninhalte oder den Schul-Schlüssel mit.
- Außer den ByCS-Seiten im ByCS-Fenster lädt das Programm nichts aus dem Internet. Es aktualisiert sich nicht selbst.
- Gespeichert werden nur kleine Dateien: der verschlüsselte Schul-Schlüssel und die Einstellung „Lernplattform oder Portal“ – mit Bildzeichen-Anmeldung (Abschnitt 3) zusätzlich `pc-listen.json` (die PC-Listen, verschlüsselt wie geladen), `lehrkraft-pin.json` (nur ein Hash der PIN) und `bildzeichen-zaehler.json` (Fehlversuche, ohne Namen). Mac: `~/Library/Application Support/ByCS Karten-Login/`, Windows: `%APPDATA%\ByCS Karten-Login\`.
- Soll ein Computer die Karten nicht mehr lesen können: im Programm „Schlüssel ändern“ → bisherigen Schlüssel bestätigen → „Schlüssel von diesem Computer entfernen“. PC-Listen, Lehrkraft-PIN und Fehlversuche werden dabei mit entfernt.
- Die Anmeldung mit Bildzeichen ist deutlich schwächer als die Karte – Einzelheiten in Abschnitt 3.

## 6. Für Technik-Interessierte: starten, prüfen, bauen

Im Terminal, in diesem Ordner (`desktop`):

| Befehl | Wirkung |
|---|---|
| `npm install` | einmalig: Bausteine laden (Electron, QR-Leser, Bau-Werkzeug) |
| `npm start` | Programm aus dem Projekt starten |
| `npm test` | alle automatischen Tests – ohne Internet, ohne sichtbare Fenster |
| `npm run selbsttest` | prüft unsichtbar, ob alle Teile da sind und das Startfenster lädt |
| `npm run bauen` | fertige Programme für Mac und Windows bauen (Ordner `release`) |

- **Bauen** funktioniert auf einem Mac für beide Systeme. Beim ersten Mal lädt das Bau-Werkzeug Electron für Mac und Windows (zusammen rund 400 MB) und ein paar Hilfsprogramme aus dem Internet. Nach jeder Änderung am Programm oder am Ordner `shared` neu bauen – `npm test` schlägt fehl, solange in `release` veraltete Programme liegen.
- **Tests:** Das Programm läuft dabei in einem Prüfbetrieb, den es nur im Projekt gibt (im fertigen Programm fehlt er). Statt ByCS antwortet ein Nachbau der Anmeldeseite; der echte ByCS-Server wird nie berührt.
- **Selbsttest des fertigen Programms (Mac):** `"release/mac-arm64/ByCS Karten-Login.app/Contents/MacOS/ByCS Karten-Login" --selbsttest`
- **Startschutz:** Das fertige Programm startet nicht, wenn ihm Schalter mitgegeben werden, mit denen man es beobachten oder umleiten könnte (zum Beispiel `--remote-debugging-port`, `--proxy-server`, `--host-resolver-rules`, `--ignore-certificate-errors`, `--js-flags`, `--load-extension`) oder wenn die Umgebungsvariable `SSLKEYLOGFILE` gesetzt ist. Es meldet dann auf der Konsole, welcher Schalter stört, und beendet sich (Ausgang 78), bevor ein Fenster entsteht. Startet das Programm per Doppelklick gar nicht, kann eine veränderte Verknüpfung die Ursache sein.
- **Eine echte Probe-Anmeldung:** `node test/live-anmeldung.mjs --wirklich-einmal-anmelden` meldet den Testzugang ein einziges Mal wirklich bei ByCS an (unsichtbar, mit eigenem Datenordner) und meldet wieder ab. Bitte sparsam verwenden – jeder Aufruf ist eine echte Anmeldung. Mit `--trockenlauf` läuft dasselbe ohne Internet gegen den Nachbau.
- Das gemeinsame Kartenformat, die Ausfüll-Regeln, das Format der PC-Liste und die 50 Bildzeichen (mit ihrem Lizenzhinweis) liegen im Projektordner `shared` und werden unverändert **in** das Programm-Archiv `app.asar` übernommen; ein Test vergleicht die eingepackten Kopien Byte für Byte mit den Originalen.
- **Bildzeichen:** Die Bilder stammen von Twemoji (Copyright Twitter, Inc. und weitere Mitwirkende, Lizenz CC BY 4.0, unverändert; siehe `shared/bildzeichen/LIZENZ.txt`, im Programm-Archiv unter `shared/bildzeichen/LIZENZ.txt`). Unter dem Bildraster steht der Hinweis auch im Programm. Das Startfenster lädt sie nur aus dem Programm selbst.

### Installation durch die Systembetreuung (empfohlen für Computerräume)

- **Windows, für alle Benutzerkonten und schreibgeschützt:** `ByCS-Karten-Login-0.2.0-Windows.zip` als Administrator nach `C:\Programme\ByCS Karten-Login` entpacken und eine Verknüpfung zu `ByCS Karten-Login.exe` für alle Benutzer anlegen (zum Beispiel im öffentlichen Startmenü). Die Installationsdatei (`…-Windows-Installation.exe`) legt das Programm dagegen im Profil des angemeldeten Kontos ab, wo jede Person mit diesem Konto es verändern kann.
- **Mac:** Das Programm von einem Administrator-Konto aus in „Programme“ ziehen; die Kinder arbeiten mit einem Standard-Konto ohne Administrator-Rechte.
- Den Schul-Schlüssel danach unter dem Konto einrichten, das die Kinder benutzen (Abschnitt 2).
- Beides wurde nicht auf Schul-Computern ausprobiert; die Angaben beschreiben das übliche Verhalten von Windows und macOS.

### Schutz gegen Veränderung – und wo er endet

Was das fertige Programm tut:

- Der Startschutz (siehe oben) verhindert, dass man es per Verknüpfung mit Debugger- oder Umleitungs-Schaltern startet.
- Programm-Code, Kartenformat und Ausfüll-Regeln stecken gemeinsam im Archiv `app.asar`. Dessen Prüfsumme steht im Programm (Mac: `Info.plist`, Windows: in der `.exe`), und Electron prüft beim Laden jede Datei daraus („ASAR-Integrität“). Wird darin auch nur ein Zeichen geändert, startet das Programm nicht. Dateien, die jemand neben das Archiv legt, werden nie geladen. (Auf diesem Mac ausprobiert; unter Windows nicht.)
- Node-Modus, `NODE_OPTIONS` und der Node-Debugger sind im Programm abgeschaltet („Electron Fuses“).

Was jemand, der **unter demselben Benutzerkonto** arbeitet und sich auskennt, trotzdem tun kann – ohne gekauftes Zertifikat und ohne verwaltete Geräte sind die Maßnahmen oben nur Hürden:

- **Das Programm verändern oder austauschen:** Archiv ändern, die Prüfsumme neu eintragen und das Programm selbst neu signieren (am Mac reicht dazu ein Bordmittel), oder eine gleich aussehende Fälschung hinlegen und die Verknüpfung bzw. das Dock-Symbol darauf zeigen lassen. Ein so verändertes Programm könnte die Passwörter **aller** Kinder mitschreiben, die danach ihre Karte zeigen. Weder macOS noch Windows erkennen das bei einem Programm ohne Hersteller-Zertifikat.
- **Den Schul-Schlüssel auslesen:** Unter Windows kann jedes Programm, das unter demselben Konto läuft, den dort gespeicherten Schlüssel entschlüsseln. Am Mac fragt der Schlüsselbund nach, wenn ein anderes Programm ihn lesen will – wer dort „Erlauben“ klickt, gibt ihn heraus. Mit dem Schlüssel lassen sich Karten und Fotos von Karten lesen.
- **Andere Spionage-Programme** einrichten (Bildschirm mitschneiden usw.). Dagegen kann kein einzelnes Programm etwas ausrichten.
- Der Startschutz kennt die heute bekannten gefährlichen Schalter; neue Schalter künftiger Electron-Versionen deckt er nicht automatisch ab.

Wirksam dagegen hilft vor allem: Kinder arbeiten mit Standard-Konten **ohne** Administrator-Rechte, das Programm liegt an einem schreibgeschützten Ort (siehe oben), und die Schlüssel-Datei liegt nicht auf den Schüler-Computern. Vollständigen Schutz gäbe es erst mit einem Hersteller-Zertifikat (Mac: Apple Developer ID, Windows: Code-Signing-Zertifikat) und zentral verwalteten Geräten.

## 7. Was geprüft wurde – und was nicht

Geprüft (Dezember 2026, auf einem Mac mit Apple-Chip, mit Electron 45):

- Die automatischen Tests laufen im echten Programm gegen den Nachbau der Anmeldeseite: höchstens ein Ausfüllen pro Scan, kein zweiter Versuch bei falschem Passwort, eine abgelehnte Karte wird auch beim nächsten Scan nicht abgeschickt (auch nicht, wenn sie vor der Kamera liegen bleibt), kein Ausfüllen auf anderen Seiten, frische Sitzung pro Karte, Abmelden löscht die Daten, Navigations- und Kamera-Regeln, Schlüssel einrichten, ersetzen und entfernen nur mit dem bisherigen Schlüssel, keine Zugangsdaten und kein Schlüssel in der Ausgabe. Die Kamera wurde dabei durch eine Bilddatei mit QR-Code ersetzt.
- **Bildzeichen-Anmeldung** (ebenfalls automatisch, im echten Programm, gegen den Nachbau): Ohne Kamera beginnt das Programm direkt mit den Bildzeichen; Klasse, Name und richtiges Bild führen zu genau einer Anmeldung mit den Daten dieses Kindes; ein falsches Bild schickt nichts ab; nach drei falschen Bildern gibt es eine (im Test verkürzte) Wartezeit, nach sechs eine Sperre bis zum Entsperren – auch über einen Neustart; Lehrkraft-PIN festlegen, prüfen, Wartezeit nach fünf Fehlern (auch über einen Neustart), ändern und „PIN vergessen“ mit dem Schul-Schlüssel; veränderte PIN-Datei und gelöschte Zähler-Datei; eine Liste mit fremdem Schlüssel wird abgelehnt; Schlüssel ändern oder entfernen nimmt Liste, PIN und Zähler mit; eine von ByCS abgelehnte Anmeldung wird für dieses Kind nicht noch einmal abgeschickt; das Startfenster erhält nie Kennung, Passwort, Karte oder das richtige Bild (alle Antworten an das Startfenster wurden mitgeschrieben und durchsucht). Ein Computer ohne Kamera wurde dabei nachgestellt (Chromium meldet keine Videoquelle). Die Ansichten wurden in einem unsichtbaren Fenster bei 1366 × 768 und 1920 × 1080 Bildpunkten abfotografiert und angesehen: Alle 50 Bilder passen ohne Blättern auf den Bildschirm.
- Alle Programme für Mac und Windows wurden gebaut. Das Mac-Programm für Apple-Chips besteht seinen Selbsttest (es startet und lädt sein Startfenster), weigert sich mit Debugger- und Umleitungs-Schaltern zu starten und startet nicht, wenn im Programm-Archiv ein Byte verändert wurde.

Nicht geprüft:

- **Die echte Anmeldung bei ByCS** – sie gehört bewusst nicht zu den automatischen Tests (siehe „Probe-Anmeldung“ in Abschnitt 6).
- **Echte Webcam und gedruckte Karte**, also auch Licht, Abstand und Bildschärfe im Klassenzimmer.
- **Bildzeichen am echten Gerät:** kein echter Touchscreen (in den Tests wurde nur geklickt), kein echter Computer ohne Webcam, keine Erprobung mit Kindern (ob Grundschulkinder Namen und Bilder sicher finden). Die PC-Listen in den Tests wurden mit `shared/bycs-liste.js` erstellt, nicht mit dem fertigen Kartengenerator.
- **Windows:** Das Programm wurde gebaut, aber nie auf einem Windows-PC gestartet. Installation, SmartScreen, Kamera, das Speichern des Schlüssels, der Startschutz und die Prüfung des Programm-Archivs sind dort ungeprüft (geprüft wurde nur, dass Schutzschalter und Prüfsumme in der `.exe` stehen).
- **Mac mit Intel-Prozessor:** gebaut, aber nicht gestartet.
- **Die Fenster des Betriebssystems** (Warnung beim ersten Start, Frage nach Kamera und Schlüsselbund) und das Speichern im echten Schlüsselbund – in den Tests wird ein Nachbau verwendet, damit Ihr Schlüsselbund unberührt bleibt.
