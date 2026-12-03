# ByCS-Anmeldung mit der QR-Karte auf dem iPad

Diese Anleitung ist für Lehrkräfte. Sie brauchen dafür keine Programmierkenntnisse.

**Worum geht es?** Auf dem iPad melden sich die Kinder an der ByCS-Lernplattform an, indem sie ihre
gedruckte Karte vor die Kamera halten – ohne Kennung und Passwort zu tippen. Dafür sorgt ein
sogenannter *Kurzbefehl* mit dem Namen **„ByCS-Anmeldung“**, den Sie einmal auf jedes iPad laden.

## Kurzfassung

Das Wichtigste auf einen Blick. Alles Weitere steht ausführlich in den Abschnitten darunter.

**A. Einmal am Mac: den Kurzbefehl bauen** (Abschnitt 1.1)

1. Im Ordner `kurzbefehl` doppelt auf **„Kurzbefehl bauen.command“** klicken.
2. Die Schlüssel-Datei aus dem Kartengenerator in das Fenster ziehen und die Eingabetaste drücken.
   Auf die Frage „Jetzt signieren?“ **`ja` eintippen** und die Eingabetaste drücken.
3. Im Ordner `dist` liegt danach die Datei **`ByCS-Anmeldung.shortcut`**.

**B. Einmal auf jedem iPad: einrichten** (Abschnitte 1.2 bis 1.4)

1. Die Datei per AirDrop auf das iPad schicken und dort **„Kurzbefehl hinzufügen“** antippen.
2. **Einstellungen → Apps → Kurzbefehle → Erweitert → „Ausführen von Skripten erlauben“** einschalten.
3. Probelauf mit einem QR-Code, der **keine** Anmeldekarte ist. Fragen für `auth.bycs.de` mit
   **„Immer erlauben“** beantworten, Fragen für andere Seiten mit **„Nicht erlauben“**.

**C. Jedes Mal: so melden sich die Kinder an** (Abschnitt 2)

1. Safari öffnen und `lernplattform.bycs.de` aufrufen.
2. Auf „Teilen“ tippen (das Quadrat mit dem Pfeil nach oben).
3. „ByCS-Anmeldung“ antippen.
4. Die Karte vor die Kamera halten.

**Am Ende jeder Stunde:** in der Lernplattform abmelden und die Karten einsammeln.

**Bitte beachten**

- **Erst mit einem einzigen iPad testen.** Eine Lehrkraft hat den Kurzbefehl auf einem echten iPad
  ausprobiert. Andere Modelle und iPadOS-Versionen sind **nicht** geprüft (Abschnitt 7).
- **Die Datei enthält den Schul-Schlüssel.** Bitte nicht per E-Mail verschicken und nicht ins Internet stellen.
- **Erscheint ein Hinweis mit Text?** Was er bedeutet und was zu tun ist, steht in Abschnitt 4.
- **Kein Mac zur Hand, oder das Signieren klappt nicht?** Dann hilft die Notlösung in Abschnitt 3.

---

**Inhalt**

1. [Einmalige Einrichtung](#1-einmalige-einrichtung)
2. [So melden sich die Kinder an (4 Schritte)](#2-so-melden-sich-die-kinder-an-4-schritte)
3. [Notlösung: den Kurzbefehl von Hand bauen](#3-notlösung-den-kurzbefehl-von-hand-bauen)
4. [Wenn etwas nicht klappt](#4-wenn-etwas-nicht-klappt)
5. [Passwort geändert, Karte verloren, iPad weg](#5-passwort-geändert-karte-verloren-ipad-weg)
6. [Was die Verschlüsselung schützt – und was nicht](#6-was-die-verschlüsselung-schützt--und-was-nicht)
7. [Für Neugierige und die Systembetreuung](#7-für-neugierige-und-die-systembetreuung)
8. [Anhang: das Skript zum Kopieren](#8-anhang-das-skript-zum-kopieren)

**Das brauchen Sie**

- iPads mit iPadOS 15 oder neuer und der App **Kurzbefehle** (sie ist vorinstalliert; wurde sie
  gelöscht, lässt sie sich kostenlos aus dem App Store laden)
- den Browser **Safari** auf den iPads (mit Chrome, Firefox oder Edge funktioniert es nicht)
- die **Schlüssel-Datei** aus dem Kartengenerator, zum Beispiel `schul-schluessel-AB12.txt`
- einen **Mac** mit Internetverbindung, auf dem jemand bei iCloud angemeldet ist und auf dem
  Node.js installiert ist (nur für Schritt 1.1)
- die gedruckten Karten der Kinder

---

## 1. Einmalige Einrichtung

### 1.1 Den Kurzbefehl am Mac bauen

Der Kurzbefehl muss den Schul-Schlüssel kennen, sonst kann er die Karten nicht lesen. Deshalb wird
er für Ihre Schule eigens gebaut.

**Woher kommt der Ordner `kurzbefehl`?** Auf der GitHub-Seite des Projekts unter **Releases** die
Datei `ByCS-Kurzbefehl-bauen.zip` herunterladen und per Doppelklick entpacken. Darin liegen der
Ordner `kurzbefehl` und eine kurze `LIESMICH.txt`. Meldet macOS beim Doppelklick auf die
`.command`-Datei, dass sie nicht geöffnet werden kann: **Systemeinstellungen → Datenschutz &
Sicherheit**, ganz nach unten scrollen, bei „Kurzbefehl bauen.command“ auf **„Dennoch öffnen“**
klicken und noch einmal doppelt klicken.

1. Öffnen Sie am Mac im Finder den Ordner `kurzbefehl` und klicken Sie doppelt auf
   **„Kurzbefehl bauen.command“**. Es öffnet sich ein Textfenster.
2. Ziehen Sie die Schlüssel-Datei (zum Beispiel `schul-schluessel-AB12.txt`) aus dem Finder in
   dieses Fenster und drücken Sie die Eingabetaste.

   Bitte immer die **Datei** hineinziehen – nie den Schlüssel selbst eintippen.
3. Das Programm fragt, ob es den Kurzbefehl signieren soll („Jetzt signieren?“). Tippen Sie `ja`
   und drücken Sie die Eingabetaste. **Nur die Eingabetaste – oder jede andere Antwort – heißt
   „nicht signieren“.** Was Sie vor dem Erscheinen der Frage getippt haben (zum Beispiel ein zweites
   Drücken der Eingabetaste), zählt nicht als Antwort. Was „signieren“ bedeutet, steht gleich unter
   „Was heißt ‚signiert‘?“.

Lässt der Mac den Doppelklick nicht zu, geht es genauso über das Programm **Terminal**: `cd `
tippen (mit Leerzeichen dahinter), den Ordner `kurzbefehl` aus dem Finder in das Fenster ziehen
und die Eingabetaste drücken. Dann `node build-kurzbefehl.mjs ` tippen (wieder mit Leerzeichen
dahinter), die Schlüssel-Datei hineinziehen und die Eingabetaste drücken. Auch hier kommt die
Frage „Jetzt signieren?“, die Sie mit `ja` beantworten. Das sieht dann ungefähr so aus:

```
node build-kurzbefehl.mjs /Users/ich/Documents/schul-schluessel-AB12.txt
```

Nach einigen Sekunden meldet das Programm „Fertig und signiert“. Im Ordner `kurzbefehl/dist` liegen
dann drei Dateien (nach dem Doppelklick öffnet sich dieser Ordner von selbst):

| Datei | Wofür |
|---|---|
| `ByCS-Anmeldung.shortcut` | **Das ist der fertige Kurzbefehl.** Diese Datei kommt auf die iPads. |
| `ByCS-Anmeldung-Skript.txt` | Nur für die Notlösung in Abschnitt 3. |
| `unsigniert/ByCS-Anmeldung.shortcut` | Zwischenstand vor dem Signieren. iPads nehmen ihn nicht an. |

Das Programm nennt außerdem die **Schlüssel-Kennung** (vier Zeichen, zum Beispiel `AB12`). Sie steht
auch im Kartengenerator und oben im fertigen Kurzbefehl. Stimmen die Kennungen überein, passen
Karten und Kurzbefehl zusammen.

**Wichtig:** Alle drei Dateien enthalten den Schul-Schlüssel. Bitte nicht per E-Mail verschicken,
nicht ins Internet stellen und nach dem Einrichten wieder löschen oder sicher verwahren.

**Was heißt „signiert“?** iPads laden nur Kurzbefehle, die mit einer Art digitalem Siegel von Apple
versehen sind. Der Mac holt dieses Siegel beim Bauen automatisch. Dafür braucht er Internet, und es
muss jemand bei iCloud angemeldet sein. In der fertigen Datei steckt danach ein Zertifikat von Apple
mit einer Kennnummer, die zu diesem iCloud-Konto gehört – aber weder Name noch E-Mail-Adresse.

**Gut zu wissen:** Für das Siegel schickt der Mac eine Kopie des Kurzbefehls an Apple; dort wird sie
geprüft und signiert. In dieser Kopie steckt auch der Schul-Schlüssel (aber keine Kennung und kein
Passwort – die stehen nur auf den Karten). Deshalb fragt das Programm vorher nach und signiert nur,
wenn Sie ausdrücklich `ja` eintippen. Wenn Sie das nicht möchten, drücken Sie auf die Frage nur die
Eingabetaste (im Terminal geht auch der Zusatz `--ohne-signatur`) und richten die iPads nach
Abschnitt 3 von Hand ein. Wird das Programm nicht in einem Terminal-Fenster gestartet, sondern von
einem anderen Programm, kann es nicht nachfragen – dann signiert es nur mit dem Zusatz `--signieren`.

**Wenn das Signieren nicht klappt**, sagt das Programm das deutlich und nennt die üblichen Ursachen
(kein Internet, nicht bei iCloud angemeldet, Dienst von Apple antwortet gerade nicht). Versuchen
Sie es später einfach noch einmal mit demselben Befehl. Klappt es gar nicht, hilft Abschnitt 3.

Liegt der Ordner auf einem **zweiten Laufwerk** (unter `/Volumes`, zum Beispiel einer externen
Festplatte), darf macOS dort beim Signieren nichts speichern. Das Programm signiert deshalb in einem
privaten Zwischenordner im Benutzerbereich und kopiert die fertige Datei danach in `dist`. Der
Zwischenordner wird sofort wieder gelöscht. Erscheint trotzdem „… couldn’t be saved in the folder
…“, den Ordner in den eigenen Benutzerordner kopieren (zum Beispiel nach „Dokumente“) und dort
noch einmal starten.

### 1.2 Den Kurzbefehl auf die iPads bringen

Wählen Sie den Weg, der zu Ihrer Schule passt. Auf dem iPad endet jeder Weg gleich: Es öffnet sich
die App Kurzbefehle, und Sie tippen auf **„Kurzbefehl hinzufügen“**.

**Weg A – AirDrop (einfach, gut für wenige iPads)**

1. Auf dem iPad AirDrop einschalten: Kontrollzentrum öffnen, lange auf das Feld mit WLAN und
   Bluetooth drücken, „AirDrop“ antippen und „Jeder für 10 Minuten“ wählen.
2. Am Mac im Finder mit der rechten Maustaste auf `ByCS-Anmeldung.shortcut` klicken, dann
   „Teilen …“ → „AirDrop“ und das iPad auswählen.
3. Auf dem iPad „Kurzbefehl hinzufügen“ antippen.

**Weg B – über die App „Dateien“**

Legen Sie `ByCS-Anmeldung.shortcut` an einen Ort, den die iPads in der App „Dateien“ sehen (zum
Beispiel einen USB-Stick oder einen Ordner, auf den nur Lehrkräfte Zugriff haben). Auf dem iPad die
Datei antippen, dann „Kurzbefehl hinzufügen“. Die Datei danach wieder vom gemeinsamen Ort löschen.

**Weg C – Geräteverwaltung (MDM) oder die App „Classroom“**

Nach unserem Kenntnisstand kann eine Geräteverwaltung einen Kurzbefehl nicht selbst installieren.
Sie kann aber die Datei `ByCS-Anmeldung.shortcut` an die iPads verteilen; das Hinzufügen ist dann
auf jedem iPad ein Fingertipp wie bei Weg B. Bitte sprechen Sie das mit Ihrer Systembetreuung ab.
Auch die Einstellung aus Schritt 1.3 muss – soweit wir wissen – auf jedem iPad von Hand gesetzt
werden. Beides konnten wir nicht selbst ausprobieren.

**Weg D – iCloud-Link (nur mit Bedacht)**

Ist der Kurzbefehl schon auf einem Gerät, lässt er sich dort über „Teilen“ → „iCloud-Link kopieren“
als Link weitergeben. Davon raten wir ab: **Jeder, der diesen Link bekommt, kann den Kurzbefehl
samt Schul-Schlüssel laden.** Wenn Sie den Weg trotzdem nutzen, geben Sie den Link nicht aus der
Hand (kein Aushang, keine Lernplattform, keine E-Mail an Klassen) und beenden Sie das Teilen
wieder, sobald alle iPads eingerichtet sind. Der Link wird dann gelöscht.

### 1.3 Auf jedem iPad einmal: Skripte erlauben

Der Kurzbefehl trägt Kennung und Passwort mit einem kleinen Skript in die Anmeldeseite ein. Das
iPad erlaubt so etwas erst, wenn Sie einen Schalter umlegen:

> **Einstellungen → Apps → Kurzbefehle → Erweitert → „Ausführen von Skripten erlauben“** einschalten

Hinweise dazu:

- So ist der Weg auf aktuellen iPads: Seit iPadOS 18 stehen die Einstellungen der einzelnen Apps
  unter „Apps“. Auf iPads mit iPadOS 17 oder älter gibt es den Zwischenschritt „Apps“ nicht. Dort
  heißt der Weg: Einstellungen → Kurzbefehle → Erweitert. So steht er auch im Handbuch von Apple.
- Am schnellsten geht es mit der Suche: in den Einstellungen ganz oben in das Suchfeld
  „Kurzbefehle“ tippen.
- Die Bezeichnungen können sich von Version zu Version leicht unterscheiden. Gemeint ist immer der
  Schalter, der Kurzbefehlen das Ausführen von Skripten erlaubt.
- Eventuell fragt das iPad nach und verlangt den Gerätecode.

Ohne diesen Schalter erscheint später die Meldung, der Kurzbefehl könne nicht ausgeführt werden,
weil es sich um eine „Skriptaktion“ handelt (siehe Abschnitt 4).

### 1.4 Auf jedem iPad einmal: Probelauf

Machen Sie auf jedem iPad einen Probelauf wie in Abschnitt 2, aber **mit einem QR-Code, der keine
Anmeldekarte ist** (zum Beispiel ein beliebiger QR-Code aus einem Prospekt). Der Kurzbefehl durchläuft
dabei dieselben Schritte, meldet am Ende „Das ist keine ByCS-Anmeldekarte“ und meldet niemanden an.
So ist danach auf keinem iPad ein Probe-Konto angemeldet. Ob die Fragen des iPads bei diesem Probelauf
genauso erscheinen wie mit einer echten Karte, ließ sich ohne iPad nicht prüfen. Machen Sie deshalb
auf **einem** iPad zusätzlich eine echte Anmeldung mit einer Karte und melden Sie sich danach in der
Lernplattform wieder ab.

Beim ersten Mal stellt das iPad einige Fragen. Bitte jeweils erlauben – wenn angeboten mit
**„Immer erlauben“** (nicht „Einmal erlauben“):

- ob „Kurzbefehle“ auf die **Kamera** zugreifen darf,
- ob „ByCS-Anmeldung“ **JavaScript** mit dem gescannten Text **ausführen** darf
  (ungefähr: „Darf ‚ByCS-Anmeldung‘ JavaScript mit … ausführen?“),
- ob der Kurzbefehl auf die **Webseite** zugreifen darf (ungefähr: „JavaScript-Zugriff auf diese
  Webseite erlauben?“ oder „Darf ‚ByCS-Anmeldung‘ auf ‚auth.bycs.de‘ zugreifen?“).

Bei der letzten Frage weist das iPad darauf hin, dass der Kurzbefehl auf der Seite auch Passwörter
lesen kann. Das ist hier gewollt: Der Kurzbefehl trägt das Passwort ja selbst ein.

**Nur für `auth.bycs.de` erlauben.** Fragt das iPad nach dem Zugriff auf eine **andere Seite** als
`auth.bycs.de`, bitte **„Nicht erlauben“** wählen. Dann wurde der Kurzbefehl auf einer fremden Seite
gestartet, und dort hat er nichts zu suchen (siehe Abschnitt 6).

Welche dieser Fragen genau kommen und wie sie lauten, hängt von der iPadOS-Version ab. Nach dem
ersten Mal sollten sie nicht mehr erscheinen.

**Tipp:** Im Teilen-Menü steht „ByCS-Anmeldung“ in der Liste unter den App-Symbolen, eventuell erst
nach etwas Scrollen. Ganz unten in dieser Liste können Sie über „Aktionen bearbeiten …“ den
Kurzbefehl zu den Favoriten hinzufügen. Dann steht er immer ganz oben.

**Tipp für iPads, die sich mehrere Kinder teilen:** Bietet Safari nach der Anmeldung an, das
Passwort zu sichern, bitte „Nicht jetzt“ oder „Nie für diese Website“ wählen. Und am Ende der
Stunde in der Lernplattform abmelden.

### 1.5 Auf Wunsch: auf den Home-Bildschirm legen

Der Kurzbefehl kann auch auf dem Home-Bildschirm liegen: in der App Kurzbefehle die Details des
Kurzbefehls öffnen (ⓘ) und **„Zum Home-Bildschirm“** antippen (je nach Version steht das unter „Teilen“).

**Was passiert beim Antippen?** Der Kurzbefehl öffnet die Lernplattform in Safari und zeigt die Mitteilung
„Tippe jetzt in Safari auf „Teilen“ und dann auf „ByCS-Anmeldung“.“ Danach geht es weiter wie in
Abschnitt 2, ab Schritt 2. Es spart also nur das Eintippen der Adresse.

Ganz ohne „Teilen“ geht es leider nicht: Apple erlaubt einem Kurzbefehl nur dann, eine Webseite
auszufüllen, wenn er aus dem Teilen-Menü von Safari gestartet wurde.

Beim ersten Mal fragt das iPad eventuell, ob der Kurzbefehl `lernplattform.bycs.de` öffnen und ob
„Kurzbefehle“ **Mitteilungen** senden darf. Bitte beides erlauben.

---

## 2. So melden sich die Kinder an (4 Schritte)

Diese vier Schritte können Sie der Klasse zeigen:

1. **Safari öffnen** und die Lernplattform aufrufen: `lernplattform.bycs.de`
   Es erscheint die Seite, auf der man sonst Kennung und Passwort eintippt.
2. **Auf „Teilen“ tippen.** Das ist das Quadrat mit dem Pfeil nach oben.
3. **„ByCS-Anmeldung“ antippen.** Die Kamera geht an.
4. **Die Karte vor die Kamera halten.** Kurz warten – die Lernplattform öffnet sich. Fertig!

**Am Ende der Stunde:** in der Lernplattform abmelden und die Karten einsammeln. Sonst landet das
nächste Kind an diesem iPad im Konto seines Vorgängers.

Damit es gut klappt: Karte ruhig halten, nicht zu nah, bei gutem Licht und ohne Spiegelung. Der
QR-Code sollte ganz im Bild sein.

Gescannt wird immer mit der Kamera auf der **Rückseite**. Eine Auswahl der Kamera bietet Apple beim Scannen
nicht an.

Erscheint stattdessen ein Hinweis mit Text, steht in Abschnitt 4, was er bedeutet. Fragt das iPad
nach dem Zugriff auf eine andere Seite als `auth.bycs.de`, bitte **„Nicht erlauben“** wählen.

---

## 3. Notlösung: den Kurzbefehl von Hand bauen

Diese Notlösung brauchen Sie nur, wenn das Signieren am Mac nicht klappt, wenn kein Mac zur Hand
ist oder wenn Sie den Kurzbefehl nicht von Apple signieren lassen möchten. Sie bauen den Kurzbefehl
dann direkt auf einem iPad nach. Das dauert etwa zehn Minuten.

Die Namen der Aktionen stammen aus der deutschen Kurzbefehle-App und können je nach iPadOS-Version
leicht abweichen. Im Zweifel hilft die Suche nach dem jeweils **fett** gedruckten Stichwort.

### Das Skript auf das iPad holen

Sie brauchen den Text des Skripts in der Zwischenablage des iPads. Es gibt zwei Möglichkeiten:

- **Mit Mac (empfohlen):** Die Datei `dist/ByCS-Anmeldung-Skript.txt` aus Schritt 1.1 auf das iPad
  bringen (zum Beispiel per AirDrop), dort öffnen, alles markieren und kopieren. In dieser Fassung
  ist Ihr Schul-Schlüssel schon eingetragen.
- **Ohne Mac:** Den Text aus dem [Anhang](#8-anhang-das-skript-zum-kopieren) kopieren. In dieser
  Fassung fehlt der Schlüssel noch. Sie tragen ihn in Schritt 6 selbst ein.

### Die Schritte

1. **Neuen Kurzbefehl anlegen.** App Kurzbefehle öffnen, oben auf **+** tippen. Oben auf den Namen
   tippen, „Umbenennen“ wählen und `ByCS-Anmeldung` eintragen.

2. **Ins Teilen-Menü aufnehmen.** Auf das **ⓘ** (Details) tippen und **„Im Share-Sheet anzeigen“**
   einschalten. Im Kurzbefehl erscheint dadurch ganz oben ein Kasten, der auf „… von Share-Sheet
   erhalten“ endet. Dort auf die blau geschriebenen Eingabearten tippen, alle abwählen und nur
   **„Safari-Webseiten“** angehakt lassen. Der Kasten lautet danach „Safari-Webseiten von
   Share-Sheet erhalten“.

3. **Karte scannen.** Aktion **„QR- oder Strichcode scannen“** hinzufügen (Suche: `QR`). Auf
   neueren iPads lässt sich in dieser Aktion ein Modus wählen: Dort muss **„Scannen“** stehen
   (die Kamera liest die Karte) – nicht die andere Möglichkeit, die einen Code aus einem Bild liest.

4. **Text.** Aktion **„Text“** hinzufügen. In das Textfeld tippen und über der Tastatur die
   Variable **„QR-/Strichcode“** auswählen. Sonst nichts hineinschreiben. (Dieser Schritt sorgt
   dafür, dass die Karte als Text weitergereicht wird und nicht als Bild.)

5. **Sicherheits-Schritt.** Aktion **„Base64-Codieren“** hinzufügen (Suche: `Base64`). Sie zeigt
   „Text mit Base64 codieren“. Auf den kleinen Pfeil in der Aktion tippen und bei
   **„Zeilenumbrüche“** die Einstellung **„Ohne“** wählen.

6. **Skript.** Aktion **„JavaScript auf Webseite ausführen“** hinzufügen (Suche: `JavaScript`).
   - Oben in der Aktion muss „JavaScript für **Kurzbefehleingabe** ausführen“ stehen. Steht dort
     etwas anderes (zum Beispiel „Webseite“ oder „Base64-Codiert“), darauf tippen und
     „Kurzbefehleingabe“ wählen.
   - Den Beispieltext im großen Textfeld vollständig löschen und das kopierte Skript einfügen.
   - Nur bei der Fassung aus dem Anhang: Im Skript das Wort `SCHUL_SCHLUESSEL_HIER_EINSETZEN`
     suchen (es steht weit oben) und durch die 43 Zeichen Ihres Schul-Schlüssels ersetzen. Die
     beiden einfachen Anführungszeichen davor und dahinter bleiben stehen. Bitte den Schlüssel
     aus der Schlüssel-Datei kopieren und einsetzen, nicht abtippen: Beim Tippen macht das iPad
     zum Beispiel aus zwei Bindestrichen einen langen Strich, und dann stimmt der Schlüssel nicht
     mehr.
   - Im Skript das Wort `KARTE_HIER_EINSETZEN` suchen (es steht ebenfalls weit oben). Doppelt
     darauf tippen, sodass es markiert ist, und über der Tastatur die Variable
     **„Base64-Codiert“** auswählen. Die beiden schrägen Anführungszeichen davor und dahinter
     müssen stehen bleiben.

   **Ganz wichtig:** An diese Stelle gehört nur „Base64-Codiert“ – niemals „QR-/Strichcode“ oder
   „Text“. Sonst könnte ein böswillig gestalteter QR-Code eigene Befehle in die Anmeldeseite
   einschleusen.

7. **Noch einmal Text.** Wieder eine Aktion **„Text“** hinzufügen. In das Textfeld tippen und über
   der Tastatur die Variable **„JavaScript-Ergebnis“** auswählen. Sonst nichts hineinschreiben.
   (Dieser Schritt macht aus der Rückmeldung des Skripts einen Text, den „Wenn“ vergleichen kann.)

8. **Wenn.** Direkt danach die Aktion **„Wenn“** hinzufügen. Sie übernimmt von selbst das Ergebnis
   der Aktion darüber und zeigt „Wenn **Text** …“. Als Bedingung **„ist nicht“** wählen und als
   Text `OK` eintragen (zwei Großbuchstaben). Steht hinter „Wenn“ etwas anderes als „Text“: darauf
   tippen, „Variable auswählen“ wählen und auf das Ergebnis der „Text“-Aktion direkt darüber tippen.

9. **Hinweis.** Aktion **„Hinweis anzeigen“** hinzufügen und direkt unter „Wenn“ ziehen (also vor
   „Sonst“). Den vorgegebenen Text löschen und stattdessen die Variable **„JavaScript-Ergebnis“**
   einsetzen. Auf den kleinen Pfeil tippen, als Titel `ByCS-Anmeldung` eintragen und
   „Taste „Abbrechen“ anzeigen“ ausschalten. Unter „Sonst“ bleibt alles leer.

10. **Nur für den Home-Bildschirm (auf Wunsch).** Diese Aktionen ganz nach oben ziehen, vor „QR- oder
    Strichcode scannen“:
    - **„Wenn“**: als Variable „Kurzbefehleingabe“ wählen, als Bedingung **„hat keinen Wert“**.
    - Darunter, vor „Sonst“: **„URLs öffnen“** mit `https://lernplattform.bycs.de/`, dann **„Mitteilung
      anzeigen“** mit dem Text `Tippe jetzt in Safari auf „Teilen“ und dann auf „ByCS-Anmeldung“.`, dann
      **„Kurzbefehl stoppen“**.
    - Im Kasten ganz oben muss bei „Wenn es keine Eingabe gibt“ **„Fortfahren“** stehen.

11. **Fertig.** Jetzt weiter mit Schritt 1.3 und 1.4.

Zum Vergleich – so sieht der fertige Kurzbefehl aus:

```
Safari-Webseiten von Share-Sheet erhalten     (keine Eingabe: Fortfahren)
Wenn [Kurzbefehleingabe] hat keinen Wert       (nur mit Schritt 10)
    https://lernplattform.bycs.de/ öffnen
    Mitteilung „Tippe jetzt in Safari …“ anzeigen
    Kurzbefehl stoppen
Ende von „Wenn“
QR- oder Strichcode scannen
Text:  [QR-/Strichcode]
[Text] mit Base64 codieren          (Zeilenumbrüche: Ohne)
JavaScript für [Kurzbefehleingabe] ausführen
Text:  [JavaScript-Ergebnis]
Wenn [Text] ist nicht OK
    Hinweis [JavaScript-Ergebnis] anzeigen
Sonst
Ende von „Wenn“
```

Im Kurzbefehl, den das Programm am Mac baut, heißen die beiden „Text“-Ergebnisse zur besseren
Unterscheidung „Kartentext“ und „Meldung“. Sonst ist er genauso aufgebaut.

**Weitere iPads:** Der von Hand gebaute Kurzbefehl lässt sich von diesem iPad an andere iPads
weitergeben: in der App Kurzbefehle lange auf den Kurzbefehl drücken → „Teilen“ → AirDrop. Das iPad
versieht ihn dabei selbst mit dem nötigen Siegel. Lehnt das andere iPad ihn ab („… von einer Person
geteilt wurde, die sich nicht in deinen Kontakten befindet“), wählen Sie beim Teilen unter
„Optionen“ die Einstellung „Jede Person“. Diesen Weg konnten wir nicht ausprobieren; notfalls
bauen Sie den Kurzbefehl auf jedem iPad von Hand.

---

## 4. Wenn etwas nicht klappt

### Meldungen des Kurzbefehls

Diese Texte zeigt der Kurzbefehl selbst an. Er zeigt nie Kennung, Passwort oder Schlüssel.

| Meldung | Was sie bedeutet | Was tun |
|---|---|---|
| „Das ist nicht die ByCS-Anmeldeseite. Öffne die Lernplattform in Safari und starte den Kurzbefehl noch einmal. Siehst du schon Kurse? Dann ist schon jemand angemeldet. Sind es nicht deine, melde dich zuerst ab.“ | Der Kurzbefehl wurde auf einer anderen Seite gestartet. Er arbeitet nur auf der Anmeldeseite von ByCS (auth.bycs.de). | `lernplattform.bycs.de` öffnen, bis die Anmeldeseite zu sehen ist, dann noch einmal starten. Sind schon Kurse zu sehen, ist an diesem iPad bereits jemand angemeldet. Gehören sie nicht dem Kind, zuerst abmelden. |
| „Das ist keine ByCS-Anmeldekarte. Bitte halte deine Anmeldekarte vor die Kamera.“ | Gescannt wurde ein anderer QR-Code (zum Beispiel aus einem Schulbuch). | Die eigene Anmeldekarte scannen. |
| „Diese Karte passt nicht zu diesem iPad: Sie wurde mit einem anderen Schul-Schlüssel erstellt. Bitte sag deiner Lehrkraft Bescheid.“ | Karte und Kurzbefehl gehören zu verschiedenen Schul-Schlüsseln. | Schlüssel-Kennung vergleichen: Sie steht im Kartengenerator und oben im Kurzbefehl. Entweder die Karte mit dem richtigen Schlüssel neu drucken oder den Kurzbefehl mit dem richtigen Schlüssel neu bauen. |
| „Die Karte konnte nicht gelesen werden. Bitte scanne sie noch einmal. Klappt es wieder nicht, brauchst du eine neue Karte.“ | Der Code wurde unvollständig gelesen, oder die Karte ist beschädigt (Knick, Fleck, Kratzer). | Noch einmal scannen, ruhig und bei gutem Licht. Hilft das nicht: Karte neu drucken. |
| „Auf der Karte stehen keine gültigen Zugangsdaten. Bitte sag deiner Lehrkraft Bescheid.“ | Die Karte ließ sich entschlüsseln, enthält aber keine Kennung oder kein Passwort. Das kommt bei Karten aus dem Kartengenerator nicht vor. | Karte im Kartengenerator neu erstellen. |
| „Es wurde kein QR-Code erkannt. Bitte versuche es noch einmal.“ | Vom Scan ist kein Text angekommen. | Noch einmal versuchen. |
| „Die Seite zeigt schon eine Fehlermeldung. Damit dein Zugang nicht gesperrt wird, wurde nichts abgeschickt. Bitte sag deiner Lehrkraft Bescheid.“ | Die Anmeldeseite zeigt bereits einen Fehler – meist, weil ein Versuch davor mit falschem Passwort abgelehnt wurde. Der Kurzbefehl versucht es dann absichtlich nicht noch einmal: Zu viele Fehlversuche können den Zugang sperren. | Die rote Meldung auf der Seite lesen. Stimmt das Passwort auf der Karte nicht mehr, eine neue Karte drucken (Abschnitt 5). Für einen neuen Versuch die Lernplattform neu aufrufen. |
| „Die Anmeldung wurde gerade schon abgeschickt. Bitte warte einen Moment. Passiert nichts, lade die Seite neu.“ | Der Kurzbefehl wurde auf derselben Seite zweimal gestartet. Er schickt die Anmeldung nur einmal ab. | Kurz warten. Tut sich nichts, die Seite neu laden und noch einmal starten. |
| „Auf dieser Seite fehlt das Anmeldeformular. Lade die Seite neu und versuche es noch einmal.“ | Die Seite gehört zu ByCS, zeigt aber gerade nicht die Felder für Kennung und Passwort (zum Beispiel eine Zwischenseite). | Seite neu laden. Kommt die Meldung immer, hat ByCS die Anmeldeseite vermutlich umgebaut – dann braucht der Kurzbefehl eine neue Fassung. |
| „Der Login-Knopf lässt sich gerade nicht drücken. Lade die Seite neu und versuche es noch einmal.“ | Der Knopf „Login“ ist auf der Seite gesperrt. | Seite neu laden und noch einmal starten. |
| „Das Anmeldeformular sieht anders aus als erwartet. Zur Sicherheit wurde nichts eingetragen. Bitte sag deiner Lehrkraft Bescheid.“ | Das Formular würde die Daten nicht an den Anmeldedienst von ByCS schicken, oder es ist anders aufgebaut als bekannt. Zur Sicherheit trägt der Kurzbefehl dann nichts ein. | Seite schließen und die Lernplattform neu aufrufen. Kommt die Meldung immer, hat ByCS die Seite vermutlich umgebaut – dann braucht der Kurzbefehl eine neue Fassung. |
| „In diesem Kurzbefehl fehlt der Schul-Schlüssel. Bitte sag deiner Lehrkraft Bescheid.“ | Im Skript steht kein gültiger Schlüssel. Das passiert nur beim Bau von Hand. | Abschnitt 3, Schritt 6: Der Schlüssel muss genau 43 Zeichen haben und zwischen den einfachen Anführungszeichen stehen. |
| „Der Kurzbefehl ist nicht richtig eingerichtet: Die gescannte Karte kommt nicht im Skript an. Bitte sag deiner Lehrkraft Bescheid.“ | Im Skript steht an der Stelle für die Karte nicht die Variable „Base64-Codiert“. Das passiert nur beim Bau von Hand. | Abschnitt 3, Schritt 5 und 6 prüfen: Die Aktion „Base64-Codieren“ muss vorhanden sein, und im Skript muss zwischen den schrägen Anführungszeichen die Variable „Base64-Codiert“ stehen. |
| „Dieses Gerät kann die Karte auf dieser Seite nicht entschlüsseln. Bitte sag deiner Lehrkraft Bescheid.“ | Dem Browser fehlt die nötige Verschlüsselungs-Funktion. Das ist bei aktuellen iPads nicht zu erwarten. | iPadOS aktualisieren. |
| „Unerwarteter Fehler im Kurzbefehl. Bitte sag deiner Lehrkraft Bescheid.“ (eventuell mit einem Wort in Klammern dahinter) | Im Skript ist etwas Unvorhergesehenes passiert. | Seite neu laden und noch einmal versuchen. Bleibt es dabei, bitte das Wort in Klammern notieren und weitergeben. |
| „Tippe jetzt in Safari auf „Teilen“ und dann auf „ByCS-Anmeldung“.“ (als Mitteilung) | Kein Fehler: Der Kurzbefehl wurde vom Home-Bildschirm, in der App Kurzbefehle oder mit Siri gestartet und hat die Lernplattform geöffnet. | Wie angezeigt weitermachen (Abschnitt 1.5). |

### Meldungen des iPads

Diese Texte kommen nicht vom Kurzbefehl, sondern vom iPad selbst. Der genaue Wortlaut kann je nach
iPadOS-Version etwas anders sein.

| Was Sie sehen | Was tun |
|---|---|
| Der Kurzbefehl könne nicht ausgeführt werden, weil „JavaScript auf Webseite ausführen“ eine **Skriptaktion** ist und die Sicherheitseinstellungen das nicht erlauben | Schritt 1.3 nachholen: „Ausführen von Skripten erlauben“ einschalten. |
| „ByCS-Anmeldung“ fehlt im Teilen-Menü | In der Liste nach unten scrollen. Prüfen, ob wirklich Safari benutzt wird und ob der Kurzbefehl in der App Kurzbefehle vorhanden ist. Dort in den Details muss „Im Share-Sheet anzeigen“ eingeschaltet sein. |
| „Kurzbefehl kann nicht geöffnet werden“ oder „Kurzbefehl kann nicht importiert werden“ beim Hinzufügen – oft mit dem Hinweis, das Importieren von nicht signierten Kurzbefehldateien werde nicht unterstützt | Vermutlich wurde die Datei aus dem Ordner `unsigniert` verwendet. Bitte `dist/ByCS-Anmeldung.shortcut` nehmen. Hilft das nicht, den Kurzbefehl am Mac neu bauen. |
| Im Kurzbefehl steht bei einer Aktion „Diese Aktion konnte nicht gefunden werden“ | Dieses iPad kennt eine der Aktionen nicht – vermutlich ist iPadOS zu alt. Bitte die dort genannte „ID der fehlenden Aktion“ notieren und weitergeben. Als Ausweg den Kurzbefehl nach Abschnitt 3 von Hand bauen. |
| Die Kamera bleibt schwarz oder geht nicht an – oder das iPad meldet, „Kurzbefehle“ benötige Zugriff auf die Kamera | Einstellungen → Datenschutz & Sicherheit → Kamera: „Kurzbefehle“ muss eingeschaltet sein. Steht „Kurzbefehle“ dort noch nicht in der Liste, hat das iPad noch nie nach der Kamera gefragt: den Kurzbefehl noch einmal aus Safari starten und die Frage nach der Kamera erlauben. |
| Nach dem Antippen erscheint „In der App ‚Kurzbefehle‘ fortsetzen“, oder das iPad wechselt von selbst in die App Kurzbefehle | Dann kann dieses iPad die Karte nicht direkt aus dem Teilen-Menü heraus scannen. Nach dem Wechsel fehlt dem Kurzbefehl die Verbindung zur Safari-Seite; die Anmeldung klappt so nicht. Bitte diese Beobachtung zusammen mit der iPadOS-Version weitergeben (siehe Abschnitt 7, „Nicht geprüft“). |
| Der Kurzbefehl erfordere „Datenschutzberechtigungen, die in dieser Umgebung nicht gewährt werden können“ | Eine der Erlaubnis-Fragen aus Schritt 1.4 konnte nicht gestellt werden. In der App Kurzbefehle die Details des Kurzbefehls öffnen (ⓘ) und unter „Datenschutz“ nachsehen, ob sich die Erlaubnis dort erteilen lässt. (Das konnten wir nicht ausprobieren.) |
| „JavaScript-Zeitüberschreitung“ – das Skript habe zu lange gebraucht | Das Skript konnte nicht rechtzeitig antworten, zum Beispiel weil die Seite noch geladen hat. Seite neu laden, warten, bis sie fertig aufgebaut ist, und noch einmal starten. |
| „JavaScript auf Webseite ausführen“ sei fehlgeschlagen, weil **keine Webseite als Eingabe** übergeben wurde – oder: Safari-Webseitenobjekte seien nur verfügbar, wenn der Kurzbefehl in Safari als Aktionserweiterung läuft | Der Kurzbefehl wurde nicht aus dem Teilen-Menü von Safari gestartet. Bitte wie in Abschnitt 2 starten. Kommt die Meldung auch dann – etwa weil das iPad zum Scannen in die App Kurzbefehle wechselt –, funktioniert dieser Weg auf dieser iPadOS-Version leider nicht (siehe Abschnitt 7, „Nicht geprüft“). |
| „Ungültiges JavaScript“ oder eine englische Meldung mit „SyntaxError“ | Das Skript wurde beim Bau von Hand verändert. Aktion „JavaScript auf Webseite ausführen“ leeren und das Skript neu einfügen (Abschnitt 3, Schritt 6). Häufigste Ursache: Ein schräges Anführungszeichen wurde mitgelöscht. |
| Vom Home-Bildschirm gestartet, öffnet sich Safari, aber die Mitteilung fehlt | Einstellungen → Mitteilungen → Kurzbefehle: „Mitteilungen erlauben“ einschalten. Ein Fokus wie „Nicht stören“ unterdrückt sie ebenfalls. Weiter geht es auch ohne: in Safari auf „Teilen“ und dann auf „ByCS-Anmeldung“ tippen. |
| Das iPad fragt bei jedem Start erneut um Erlaubnis | „Immer erlauben“ wählen statt „Einmal erlauben“. |
| Nach dem Scannen erscheint wieder die Anmeldeseite, jetzt mit roter Fehlermeldung | ByCS hat Kennung oder Passwort abgelehnt – die Karte ist veraltet. Bitte **nicht** wiederholt versuchen, sondern eine neue Karte drucken (Abschnitt 5). |

---

## 5. Passwort geändert, Karte verloren, iPad weg

**Ein Kind hat ein neues Passwort.**
Die alte Karte funktioniert dann nicht mehr. Drucken Sie im Kartengenerator eine neue Karte mit dem
neuen Passwort und vernichten Sie die alte. Am Kurzbefehl und an den iPads ändert sich nichts.

**Eine Karte ist verloren gegangen.**
Behandeln Sie das wie ein verlorenes Passwort: Wer die Karte findet und an ein eingerichtetes iPad
kommt, kann sich damit anmelden. Lassen Sie deshalb das Passwort des Kindes ändern (so, wie Ihre
Schule das bei einem vergessenen Passwort auch macht) und drucken Sie eine neue Karte. Die
verlorene Karte ist danach wertlos. Der Schul-Schlüssel muss dafür nicht geändert werden.

**Ein eingerichtetes iPad ist verloren gegangen oder wird ausgemustert.**
Im Kurzbefehl auf dem iPad steckt der Schul-Schlüssel. Bei einem ausgemusterten iPad löschen Sie
den Kurzbefehl (in der App Kurzbefehle lange darauf drücken → „Löschen“) oder setzen das iPad
zurück. Ist ein iPad abhandengekommen, sollten Sie den Schul-Schlüssel wechseln (nächster Punkt).

**Der Schul-Schlüssel ist bekannt geworden – oder Sie wollen ihn wechseln.**
1. Im Kartengenerator einen neuen Schul-Schlüssel erzeugen und die Schlüssel-Datei sichern.
2. Alle Karten neu drucken, die alten einsammeln und vernichten.
3. Den Kurzbefehl mit dem neuen Schlüssel neu bauen (Schritt 1.1) und auf allen iPads ersetzen:
   den alten Kurzbefehl löschen, den neuen hinzufügen. Die Einstellung aus Schritt 1.3 bleibt.
4. Besteht der Verdacht, dass alte Karten fotografiert wurden, zusätzlich die Passwörter ändern.

**Auch die Programme für Mac und Windows benutzen den Schul-Schlüssel.** Wechseln Sie ihn, müssen
Sie ihn dort ebenfalls neu eintragen.

---

## 6. Was die Verschlüsselung schützt – und was nicht

Auf der Karte stehen Kennung und Passwort nicht lesbar, sondern verschlüsselt. Lesen kann sie nur,
wer den Schul-Schlüssel hat. Ehrlich betrachtet heißt das:

**Davor schützt die Verschlüsselung**

- Wer eine Karte findet oder fotografiert und sie mit einer normalen Kamera-App scannt, sieht nur
  eine sinnlose Zeichenfolge – kein Passwort.
- Eine gefälschte oder veränderte Karte wird erkannt und abgelehnt.
- Der Kurzbefehl trägt die Zugangsdaten nur auf der echten Anmeldeseite von ByCS ein. Auf einer
  nachgemachten Seite tut er nichts.

**Davor schützt sie nicht**

- **Die Karte ist wie ein Schlüssel.** Wer eine Karte in der Hand hat – oder ein Foto davon – und
  an ein eingerichtetes iPad kommt, kann sich als dieses Kind anmelden. Eine PIN oder Ähnliches
  gibt es nicht.
- **Der Schul-Schlüssel steckt lesbar im Kurzbefehl.** Wer ein eingerichtetes iPad bedienen darf,
  kann in der App Kurzbefehle den Kurzbefehl öffnen und den Schlüssel dort ablesen oder den ganzen
  Kurzbefehl weitergeben. Mit Schlüssel und einem Foto einer Karte lassen sich Kennung und
  Passwort im Klartext herausfinden. Der Schlüssel ist also nur so geheim, wie die iPads
  beaufsichtigt sind.
- **Ein Schlüssel für alle Karten.** Wird der Schul-Schlüssel bekannt, sind alle damit gedruckten
  Karten nicht mehr geschützt (siehe Abschnitt 5).
- **Den Kurzbefehl nur auf der Anmeldeseite von ByCS starten.** Auf fremden Seiten trägt er nichts
  ein. Das Skript mit dem Schul-Schlüssel wird aber auch dort für einen Moment geladen. Ob eine
  eigens dafür gebaute, böswillige Webseite den Schlüssel dabei mitlesen könnte, ließ sich ohne iPad
  nicht abschließend klären (siehe Abschnitt 7, „Nicht geprüft“).
- **Beim Signieren sieht Apple den Kurzbefehl.** Für das Siegel wird eine Kopie des Kurzbefehls –
  und damit der Schul-Schlüssel – an Apple übertragen (siehe Schritt 1.1). Dasselbe gilt, wenn Sie
  einen iCloud-Link erzeugen. Zugangsdaten der Kinder sind darin nicht enthalten.
- Die Verschlüsselung ersetzt keine Aufsicht: Karten sollten eingesammelt oder sicher verwahrt und
  nicht fotografiert werden.

Kurz gesagt: Die Karten sind deutlich besser als Passwörter auf Zetteln, aber kein Tresor. Für die
Anmeldung von Kindern an der Lernplattform ist das ein vernünftiger Kompromiss – für besonders
schützenswerte Zugänge (zum Beispiel von Lehrkräften) sind die Karten nicht gedacht.

---

## 7. Für Neugierige und die Systembetreuung

### So arbeitet der Kurzbefehl

Ohne Safari-Seite gestartet (Home-Bildschirm, App Kurzbefehle, Siri), öffnet der Kurzbefehl nur die
Lernplattform, zeigt die Mitteilung und hört auf. Aus dem Teilen-Menü gestartet:

1. „QR- oder Strichcode scannen“ liest die Karte. Ihr Text beginnt mit `BYCS1:`.
2. „Text“ und „Base64-Codieren“ verpacken diesen Text so, dass nur noch Buchstaben, Ziffern und die
   Zeichen `+ / =` übrig bleiben.
3. „JavaScript auf Webseite ausführen“ startet das Skript in der geöffneten Safari-Seite. Das
   Skript prüft zuerst, ob die Seite wirklich `https://auth.bycs.de` ist, entschlüsselt dann die
   Karte mit dem Schul-Schlüssel (AES-256-GCM), trägt Kennung und Passwort ein und drückt genau
   einmal auf „Login“.
4. Eine zweite „Text“-Aktion hält die Rückmeldung des Skripts als Text fest. Lautet sie anders als
   „OK“, zeigt „Hinweis anzeigen“ diesen Text.

Der Kurzbefehl speichert nichts und schickt nichts an andere Stellen. Die Zugangsdaten gehen nur –
wie beim Eintippen – an den Anmeldedienst von ByCS.

**Warum der Umweg über Base64?** Die Kurzbefehle-App setzt den Inhalt einer Variable wortwörtlich
in den Text des Skripts ein. Stünde dort der gescannte Text selbst, könnte ein böswillig
gestalteter QR-Code eigene Befehle einschleusen. Base64-Text enthält kein Zeichen, mit dem das
möglich wäre. Automatische Tests spielen das mit vielen feindlichen QR-Codes durch – und zeigen
zur Gegenprobe, dass derselbe Angriff ohne den Base64-Schritt gelingen würde.

### Was geprüft wurde – und was nicht

Stand der Prüfungen: Dezember 2026, an einem Mac mit macOS 27.2.1.

Geprüft durch automatische Tests am Mac (`npm test` im Ordner `kurzbefehl`):

- Das Skript läuft in den Browser-Engines WebKit (die Technik von Safari) und Chromium gegen einen
  Nachbau der Anmeldeseite, der mit denselben Sicherheits-Kopfzeilen ausgeliefert wird wie die echte
  Seite: Karten aus dem Kartengenerator werden entschlüsselt und genau einmal abgeschickt, auch mit
  Umlauten und Sonderzeichen im Passwort. Falscher Schlüssel, beschädigte Karte, fremder QR-Code,
  falsche Seite und eine bereits angezeigte Fehlermeldung führen zur passenden Meldung – ohne dass
  etwas abgeschickt wird.
- Keine Meldung enthält Kennung, Passwort oder Schlüssel. Auch in dem, was die Kurzbefehle-App
  beim Lauf von der Seite mitbekommt (Adresse, Titel und HTML-Text), stehen keine Zugangsdaten.
- Feindliche QR-Codes können keinen Programmcode einschleusen.
- Ohne Safari-Seite gestartet, öffnet der Kurzbefehl nur die Lernplattform, zeigt die Mitteilung und hört auf.
- Die Kurzbefehl-Datei ist formal gültig und enthält die Aktionen in der richtigen Reihenfolge.
- Zur Gegenprobe wurden 18 absichtliche Fehler in das Skript und den Bau eingebaut (zum Beispiel
  „Seite nicht prüfen“ oder „zweimal abschicken“). Die Tests haben jeden davon bemerkt.

Zusätzlich am Mac geprüft:

- Das Kurzbefehle-System des Macs liest die erzeugte Datei und versteht alle Einstellungen so, wie
  sie gemeint sind. (Diese Prüfung läuft auf einem Mac bei `npm test` automatisch mit.)
  Einzige Ausnahme ist die Aktion „QR- oder Strichcode scannen“: Der Mac konnte sie in dieser
  Prüfung nicht laden. Ihr Verhalten ließ sich deshalb nur am Programmcode ablesen, nicht
  ausprobieren.
- Das Kurzbefehle-System des Macs bestätigt außerdem: Ein gescannter Code ergibt als Text genau
  seinen Inhalt, Zeichen für Zeichen. Ohne die Aktion „Text“ würde das System aus dem Scan lieber
  ein Bild machen – deshalb steht diese Aktion im Kurzbefehl. (Läuft ebenfalls bei `npm test` mit.)
- Der Befehl `shortcuts sign` signiert die Datei. Die signierte Datei wurde wieder ausgepackt: Ihre
  Aktionen sind unverändert. (Diese Prüfung braucht Apple und läuft nur auf Wunsch:
  `BYCS_SIGNIER_TEST=1 npm test`.)
- Signieren mit Ausgabe auf einem zweiten Laufwerk (am 3. Dezember 2026 mit einem Wegwerf-Schlüssel
  ausprobiert): Direkt dorthin verweigert macOS das Speichern, über den Zwischenordner klappt es.

**Am echten iPad ausprobiert** hat eine Lehrkraft am 3. Dezember 2026:

- Der Kurzbefehl lässt sich hinzufügen, und aus dem Teilen-Menü von Safari öffnet sich die Kamera zum Scannen.
- Vom Home-Bildschirm gestartet, erscheint die Mitteilung, wie es weitergeht (ausprobiert mit Version 0.3.0,
  dieser Teil ist seitdem unverändert).

**Nicht geprüft:**

- andere iPad-Modelle und iPadOS-Versionen. Wechselt ein iPad zum Scannen in die App Kurzbefehle, verliert
  der Kurzbefehl die Verbindung zur Safari-Seite; dann funktioniert dieser Weg dort nicht,
- welche Erlaubnis-Fragen das iPad stellt und ob „Immer erlauben“ dauerhaft gilt,
- ob das Skript auf dem iPad getrennt von den Skripten der Webseite läuft. Das ist nur eine Annahme:
  Die einzige passende Systemdatei auf dem Mac startet das Skript, sagt aber nichts über eine
  Trennung. Deshalb gilt: den Kurzbefehl nur auf der Anmeldeseite starten und Fragen für andere
  Seiten mit „Nicht erlauben“ beantworten (siehe Abschnitt 6),
- die Verteilung über eine Geräteverwaltung und das Weitergeben von iPad zu iPad.

Deshalb die Bitte vom Anfang: erst mit einem iPad testen.

### Quellen und wie sicher die Angaben sind

Das Dateiformat von Kurzbefehlen ist von Apple nicht öffentlich beschrieben. Die verwendeten
Bezeichner stammen aus diesen Quellen:

- **Das Kurzbefehle-System dieses Macs (macOS 27.2.1)** – es wurde direkt befragt, welche Aktionen
  und Einstellungen es kennt, und es hat die erzeugte Datei gelesen und signiert. Das betrifft die
  Aktionen „Text“, „Base64-Codieren“, „JavaScript auf Webseite ausführen“, „Wenn“, „Hinweis
  anzeigen“ und „Kommentar“, die Verweise auf Variablen sowie die Einstellungen für das
  Teilen-Menü. *Sicherheit: hoch für den Aufbau der Datei. iPadOS verwendet dieselbe Technik,
  konnte aber nicht direkt geprüft werden.*
- **Eine öffentliche Beschreibung des Dateiformats** (von Entwicklern zusammengetragen, nicht von
  Apple): <https://github.com/sebj/iOS-Shortcuts-Reference>. Sie nennt übereinstimmend die Angaben
  für das Teilen-Menü (`ActionExtension`) und für Safari-Webseiten (`WFSafariWebPageContentItem`).
  *Sicherheit: mittel – die Beschreibung ist einige Jahre alt, deckt sich aber mit dem, was der Mac
  heute versteht.*
- **Die Aktion „QR- oder Strichcode scannen“** (`is.workflow.actions.scanbarcode`): Der Bezeichner
  steht samt Beschreibung in den Systembibliotheken dieses Macs und wird übereinstimmend im
  Aktionsverzeichnis von Matthew Cassinelli genannt
  (<https://matthewcassinelli.com/actions/scan-qr-bar-code/>). In neueren Systemversionen hat die
  Aktion zusätzlich einen Modus („Scannen“ oder einen Code aus einem Bild lesen). Die Datei legt
  den Modus nicht fest; sie verlässt sich darauf, dass „Scannen“ die Voreinstellung ist – so wie bei
  allen älteren Kurzbefehlen mit dieser Aktion. *Sicherheit: hoch für den Bezeichner, mittel für
  die Voreinstellung; auf einem iPad öffnet sich wie erwartet die Kamera.* Eine Einstellung für die Kamera
  (Vorder- oder Rückseite) gibt es bei dieser Aktion nicht. Version 0.3.0 benutzte deshalb „Foto aufnehmen“;
  danach war der Scanner wieder gewünscht.
- **Wie das Skript gestartet wird:** Die Datei `ActionExtension.js` in der Kurzbefehle-App dieses
  Macs zeigt, dass das Skript als Rumpf einer Funktion mit dem einen Parameter `completion` läuft.
  Genau so starten es auch die Tests. *Sicherheit: hoch für den Mac; für das iPad sehr
  wahrscheinlich gleich.*
- **Benutzerhandbuch „Kurzbefehle“ von Apple** – zur Einstellung „Ausführen von Skripten erlauben“,
  zum Teilen-Menü und zur Aktion „JavaScript auf Webseite ausführen“ (sie braucht eine geöffnete
  Safari-Seite als Eingabe, der Kurzbefehl muss also aus dem Teilen-Menü gestartet werden, und das
  Skript muss zügig antworten):
  <https://support.apple.com/de-de/guide/shortcuts/apdfeb05586f/ios>,
  <https://support.apple.com/de-de/guide/shortcuts/apdb71a01d93/ios>,
  <https://support.apple.com/de-de/guide/shortcuts/apd218e2187d/ios>
- **Deutsche Bezeichnungen** der Aktionen, Schalter und Meldungen stammen aus den Sprachdateien von
  macOS 27.2.1. Auf dem iPad und in anderen Versionen können sie leicht abweichen.

### Dateien in diesem Ordner

| Datei | Inhalt |
|---|---|
| `bycs-login-kurzbefehl.js` | das Skript in gut lesbarer Form (Vorlage, ohne Schlüssel) |
| `Kurzbefehl bauen.command` | Doppelklick am Mac: fragt nach der Schlüssel-Datei und startet den Bau |
| `build-kurzbefehl.mjs` | baut und signiert den Kurzbefehl |
| `lib/` | Bausteine des Bau-Programms |
| `test/` | die automatischen Tests |
| `dist/` | hier landet der fertige Kurzbefehl – enthält dann den Schul-Schlüssel |

---

## 8. Anhang: das Skript zum Kopieren

Diese Fassung enthält **keinen** Schul-Schlüssel. Sie ist für den Bau von Hand ohne Mac gedacht
(Abschnitt 3). Die Umlaute stehen absichtlich als `ä` und ähnlich im Text; in den Meldungen
auf dem iPad erscheinen sie ganz normal.

<!-- SKRIPT-ANFANG: Dieser Block wird mit „npm run anleitung“ erzeugt – bitte nicht von Hand ändern. -->
```js
// ByCS-Anmeldung mit QR-Karte - Skript fuer die Aktion "JavaScript auf Webseite ausfuehren".
// Vor dem Benutzen muessen zwei Stellen ersetzt werden: der Schul-Schluessel und die Stelle fuer die Karte.
// Wie das geht, steht in ANLEITUNG.md, Abschnitt 3.
(function () {
  'use strict';
  var KARTE_BASE64 = `KARTE_HIER_EINSETZEN`;
  var SCHLUESSEL = 'SCHUL_SCHLUESSEL_HIER_EINSETZEN';
  var OK = 'OK';
  var LOGIN_HOST = 'auth.bycs.de';
  var MELDUNG = {
    FALSCHE_SEITE: 'Das ist nicht die ByCS-Anmeldeseite. \u00d6ffne die Lernplattform in Safari und starte den Kurzbefehl noch einmal. Siehst du schon Kurse? Dann ist schon jemand angemeldet. Sind es nicht deine, melde dich zuerst ab.',
    KEIN_FORMULAR: 'Auf dieser Seite fehlt das Anmeldeformular. Lade die Seite neu und versuche es noch einmal.',
    FORMULAR_FREMD: 'Das Anmeldeformular sieht anders aus als erwartet. Zur Sicherheit wurde nichts eingetragen. Bitte sag deiner Lehrkraft Bescheid.',
    FEHLER_ANGEZEIGT: 'Die Seite zeigt schon eine Fehlermeldung. Damit dein Zugang nicht gesperrt wird, wurde nichts abgeschickt. Bitte sag deiner Lehrkraft Bescheid.',
    SCHON_ABGESCHICKT: 'Die Anmeldung wurde gerade schon abgeschickt. Bitte warte einen Moment. Passiert nichts, lade die Seite neu.',
    KNOPF_GESPERRT: 'Der Login-Knopf l\u00e4sst sich gerade nicht dr\u00fccken. Lade die Seite neu und versuche es noch einmal.',
    KEIN_CODE: 'Es wurde kein QR-Code erkannt. Bitte versuche es noch einmal.',
    KEINE_KARTE: 'Das ist keine ByCS-Anmeldekarte. Bitte halte deine Anmeldekarte vor die Kamera.',
    ANDERER_SCHLUESSEL: 'Diese Karte passt nicht zu diesem iPad: Sie wurde mit einem anderen Schul-Schl\u00fcssel erstellt. Bitte sag deiner Lehrkraft Bescheid.',
    BESCHAEDIGT: 'Die Karte konnte nicht gelesen werden. Bitte scanne sie noch einmal. Klappt es wieder nicht, brauchst du eine neue Karte.',
    INHALT_UNGUELTIG: 'Auf der Karte stehen keine g\u00fcltigen Zugangsdaten. Bitte sag deiner Lehrkraft Bescheid.',
    SCHLUESSEL_UNGUELTIG: 'In diesem Kurzbefehl fehlt der Schul-Schl\u00fcssel. Bitte sag deiner Lehrkraft Bescheid.',
    EINRICHTUNG: 'Der Kurzbefehl ist nicht richtig eingerichtet: Die gescannte Karte kommt nicht im Skript an. Bitte sag deiner Lehrkraft Bescheid.',
    KEIN_WEBCRYPTO: 'Dieses Ger\u00e4t kann die Karte auf dieser Seite nicht entschl\u00fcsseln. Bitte sag deiner Lehrkraft Bescheid.',
    UNERWARTET: 'Unerwarteter Fehler im Kurzbefehl. Bitte sag deiner Lehrkraft Bescheid.'
  };
  var gemeldet = false;
  function melde(text) {
    if (gemeldet) return;
    gemeldet = true;
    if (typeof completion === 'function') completion(text);
  }
  function meldeUnerwartet(fehler) {
    var art = fehler && typeof fehler.name === 'string' && /^[A-Za-z]{1,30}$/.test(fehler.name) ? ' (' + fehler.name + ')' : '';
    melde(MELDUNG.UNERWARTET + art);
  }
  try {
    if (location.protocol !== 'https:' || location.host !== LOGIN_HOST) {
      melde(MELDUNG.FALSCHE_SEITE);
      return;
    }
    var SELEKTOREN = {
      formular: '#kc-form-login',
      kennung: '#input-username',
      passwort: '#input-password',
      knopf: '#button-do-log-in',
      fehler: '[id^="input-error"], .alert-error, #kc-error-message'
    };
    var MERKER = 'data-bycs-karte';
    var PREFIX = 'BYCS1:';
    var AAD = new Uint8Array([66, 89, 67, 83, 49]);
    var KEY_BYTES = 32, NONCE_BYTES = 12, ID_BYTES = 2, TAG_BYTES = 16;
    var zieltAufAnmeldedienst = function (adresse) {
      var ziel;
      try { ziel = new URL(adresse, document.baseURI); } catch (e) { ziel = null; }
      return !!ziel && ziel.protocol === 'https:' && ziel.host === LOGIN_HOST;
    };
    var formularAngabe = function (formular, name) {
      return Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, name).get.call(formular);
    };
    var pruefeSeite = function () {
      if (location.protocol !== 'https:' || location.host !== LOGIN_HOST) return { meldung: MELDUNG.FALSCHE_SEITE };
      var formular = document.querySelector(SELEKTOREN.formular);
      var kennung = document.querySelector(SELEKTOREN.kennung);
      var passwort = document.querySelector(SELEKTOREN.passwort);
      var knopf = document.querySelector(SELEKTOREN.knopf);
      if (!formular || !kennung || !passwort || !knopf) return { meldung: MELDUNG.KEIN_FORMULAR };
      if (!(formular instanceof HTMLFormElement) || !(kennung instanceof HTMLInputElement) || !(passwort instanceof HTMLInputElement)) {
        return { meldung: MELDUNG.KEIN_FORMULAR };
      }
      if (kennung.form !== formular || passwort.form !== formular || knopf.form !== formular) return { meldung: MELDUNG.FORMULAR_FREMD };
      if (!zieltAufAnmeldedienst(formularAngabe(formular, 'action'))) return { meldung: MELDUNG.FORMULAR_FREMD };
      if (knopf.hasAttribute('formaction') && !zieltAufAnmeldedienst(knopf.getAttribute('formaction'))) return { meldung: MELDUNG.FORMULAR_FREMD };
      if (formularAngabe(formular, 'method') !== 'post') return { meldung: MELDUNG.FORMULAR_FREMD };
      if (knopf.hasAttribute('formmethod') && String(knopf.getAttribute('formmethod')).toLowerCase() !== 'post') return { meldung: MELDUNG.FORMULAR_FREMD };
      var fehler = Array.prototype.slice.call(document.querySelectorAll(SELEKTOREN.fehler))
        .map(function (e) { return (e.innerText || e.textContent || '').trim(); })
        .filter(Boolean)[0];
      if (fehler) return { meldung: MELDUNG.FEHLER_ANGEZEIGT };
      if (formular.hasAttribute(MERKER)) return { meldung: MELDUNG.SCHON_ABGESCHICKT };
      if (knopf.disabled) return { meldung: MELDUNG.KNOPF_GESPERRT };
      return { formular: formular, kennung: kennung, passwort: passwort, knopf: knopf };
    };
    var base64ZuBytes = function (b64) {
      var bin = atob(b64);
      var out = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    };
    var base64UrlZuBytes = function (text) {
      if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('kein base64url');
      return base64ZuBytes(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
    };
    var gescannterText = function () {
      var roh = String(KARTE_BASE64).replace(/\s+/g, '');
      if (roh === '') return { meldung: MELDUNG.KEIN_CODE };
      if (!/^[A-Za-z0-9+\/]+={0,2}$/.test(roh)) return { meldung: MELDUNG.EINRICHTUNG };
      var bytes;
      try { bytes = base64ZuBytes(roh); } catch (e) { return { meldung: MELDUNG.EINRICHTUNG }; }
      return { text: new TextDecoder('utf-8').decode(bytes) };
    };
    var entschluesseln = async function (gescannt) {
      var text = String(gescannt).trim();
      if (text.slice(0, PREFIX.length).toUpperCase() !== PREFIX) return { meldung: MELDUNG.KEINE_KARTE };
      var roh;
      try { roh = base64UrlZuBytes(String(SCHLUESSEL).trim()); } catch (e) { roh = null; }
      if (!roh || roh.length !== KEY_BYTES) return { meldung: MELDUNG.SCHLUESSEL_UNGUELTIG };
      var bytes;
      try { bytes = base64UrlZuBytes(text.slice(PREFIX.length)); } catch (e) { bytes = null; }
      if (!bytes || bytes.length < ID_BYTES + NONCE_BYTES + TAG_BYTES + 1) return { meldung: MELDUNG.BESCHAEDIGT };
      var subtle = window.crypto && window.crypto.subtle;
      if (!subtle) return { meldung: MELDUNG.KEIN_WEBCRYPTO };
      var id = new Uint8Array(await subtle.digest('SHA-256', roh)).slice(0, ID_BYTES);
      if (bytes[0] !== id[0] || bytes[1] !== id[1]) return { meldung: MELDUNG.ANDERER_SCHLUESSEL };
      var nonce = bytes.slice(ID_BYTES, ID_BYTES + NONCE_BYTES);
      var chiffrat = bytes.slice(ID_BYTES + NONCE_BYTES);
      var klar;
      try {
        var aes = await subtle.importKey('raw', roh, { name: 'AES-GCM' }, false, ['decrypt']);
        klar = await subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: AAD }, aes, chiffrat);
      } catch (e) {
        return { meldung: MELDUNG.BESCHAEDIGT };
      }
      var daten;
      try { daten = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(klar)); } catch (e) { daten = null; }
      if (!daten || typeof daten.u !== 'string' || typeof daten.p !== 'string' || !daten.u || !daten.p) {
        return { meldung: MELDUNG.INHALT_UNGUELTIG };
      }
      return { u: daten.u, p: daten.p };
    };
    var setze = function (feld, wert) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(feld, wert);
      feld.dispatchEvent(new Event('input', { bubbles: true }));
      feld.dispatchEvent(new Event('change', { bubbles: true }));
    };
    var ablauf = async function () {
      var seite = pruefeSeite();
      if (seite.meldung) return seite.meldung;
      var scan = gescannterText();
      if (scan.meldung) return scan.meldung;
      var karte = await entschluesseln(scan.text);
      if (karte.meldung) return karte.meldung;
      seite = pruefeSeite();
      if (seite.meldung) return seite.meldung;
      seite.formular.setAttribute(MERKER, 'abgeschickt');
      setze(seite.kennung, karte.u);
      setze(seite.passwort, karte.p);
      seite.knopf.click();
      return OK;
    };
    ablauf().then(melde, meldeUnerwartet);
  } catch (fehler) {
    meldeUnerwartet(fehler);
  }
})();
```
<!-- SKRIPT-ENDE -->
