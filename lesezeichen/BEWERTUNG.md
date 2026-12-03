# Anmelden mit Karte über ein Lesezeichen – Bewertung

**Urteil: nicht empfohlen** für Schülerrechner, Computerräume und Leihgeräte.
Technisch klappt es heute. Aber der Schul-Schlüssel steht lesbar im Lesezeichen, und eine kleine Änderung auf der ByCS-Seite kann es jederzeit lahmlegen. Besser ist das Desktop-Programm.

## Worum es geht

Die Idee: ein Lesezeichen im Browser, das man anklickt, während die ByCS-Anmeldeseite offen ist. Dann erscheint auf der Seite ein Kamerafenster. Das Lesezeichen liest die Karte, entschlüsselt sie, trägt Kennung und Passwort ein und schickt die Anmeldung einmal ab. Installieren muss man dafür nichts.

**Das funktioniert, aber nur unter heutigen Bedingungen.** Der Prototyp wurde automatisch getestet, und zwar mit der Technik von Chrome (Chromium) und von Safari (WebKit). Dabei kamen ein Nachbau der Anmeldeseite und eine Kamera-Attrappe zum Einsatz, ByCS selbst wurde nicht angesprochen. Möglich ist das Ganze nur, weil die Anmeldeseite heute weder fremde Skripte noch die Kamera sperrt.

## Die Gründe dagegen

1. **Der Schul-Schlüssel steht lesbar im Lesezeichen.** Rechtsklick und „Bearbeiten“ genügen, um ihn herauszukopieren. Wird der Browser mit einem Google-, Microsoft-, Apple- oder Firefox-Konto abgeglichen, wandert der Schlüssel mit in dieses Konto. Mit dem Schlüssel und dem Foto irgendeiner Karte lässt sich das Passwort eines Kindes im Klartext lesen, auch zu Hause. Damit ist der Schutz durch die Verschlüsselung weg. Zum Vergleich: Das Desktop-Programm speichert den Schlüssel verschlüsselt (Schlüsselbund bzw. Windows-Benutzerkonto) und zeigt ihn nirgends an.
2. **ByCS kann das Lesezeichen jederzeit stilllegen, auch ohne Absicht.** Dafür reicht eine übliche Sicherheitseinstellung auf der Anmeldeseite. Die Kamera-Sperre („Permissions-Policy: camera=()“) wurde im Test nachgestellt: Die Kamera bleibt dann zu. Eine Skript-Regel („script-src“) würde das Lesezeichen in Chrome, Edge und Safari voraussichtlich gar nicht mehr starten lassen. Nur Firefox nimmt Lesezeichen davon aus (seit Version 69). Die Schule würde es erst bemerken, wenn es im Unterricht nicht mehr geht.
3. **Ein Lesezeichen läuft auf jeder Seite, und das ist eine Falle.** Der erste Entwurf hätte den Schul-Schlüssel an jede Internetseite verraten, auf der ein Kind das Lesezeichen anklickt (in beiden Browser-Techniken nachgewiesen). Das ist behoben, und ein Test sichert es ab. Es zeigt aber, dass jede spätere Änderung Fachwissen braucht. Außerdem kann auf der echten Anmeldeseite jedes Skript, das ByCS dort lädt, den Schlüssel mitlesen. Bei einem Lesezeichen lässt sich das grundsätzlich nicht verhindern.
4. **Viel Handarbeit an jedem Rechner.** Das Lesezeichen muss in jedem Browser und jedem Benutzerprofil eingerichtet werden. Es ist rund 57.000 Zeichen lang, deshalb geht das nur durch Ziehen von einer Einrichtungsseite. Dazu kommen die Lesezeichenleiste, die eingeblendet sein muss, und die Kamera-Erlaubnis für auth.bycs.de. Wo Profile beim Abmelden zurückgesetzt werden, fängt das jedes Mal von vorn an. Die IT kann die Kamera-Erlaubnis zwar zentral setzen (Edge, Chrome und Firefox bieten dafür Richtlinien). Wenn sie aber schon etwas verteilt, kann sie genauso gut das Programm verteilen.
5. **Der QR-Leser muss im Lesezeichen stecken.** Einen eingebauten QR-Leser haben nur Chrome und Edge auf dem Mac (und ChromeOS). Unter Windows sowie in Firefox und Safari fehlt er. Darum trägt das Lesezeichen einen eigenen Leser mit sich, daher die Länge. Firefox speichert höchstens 65.536 Zeichen, viel Luft bleibt also nicht.

**Kein Ausweg: den Leser vom Schul-Server nachladen.** Ein kurzes Lesezeichen könnte den QR-Leser von der Schul-Homepage holen, und die Anmeldeseite würde das heute zulassen. Dann liefe aber Code vom Schul-Server mitten in der ByCS-Anmeldung und hätte Zugriff auf alles, was dort eingegeben wird. Wird der Server gehackt oder die Datei versehentlich verändert, gehen die Passwörter aller Kinder, die sich anmelden, an Fremde. Außerdem steht dann jede Anmeldung im Protokoll des Schul-Servers. Der Prototyp lädt deshalb nichts nach.

## Was gut gelöst ist (im Test nachgewiesen)

- Auf jeder anderen Seite als https://auth.bycs.de erscheint nur ein Hinweis. Die Kamera wird nicht angefragt, und die Seite erfährt nichts.
- Die Kamera geht nur an, wenn ein echtes Anmeldeformular da ist. Sie geht wieder aus, sobald eine Karte erkannt ist, nach „Abbrechen“ oder nach 60 Sekunden.
- Abgeschickt wird höchstens einmal pro Seite, nie bei einer angezeigten Fehlermeldung und nie an ein fremdes Ziel. Das sind dieselben Regeln wie beim Programm und beim Kurzbefehl.

## Vergleich

| | Lesezeichen | Desktop-Programm | Browser-Erweiterung (nur beschrieben, nicht gebaut) |
|---|---|---|---|
| Installation | keine | nötig | nötig (über den Store oder durch die IT) |
| Schul-Schlüssel | lesbar, wird mit abgeglichen | verschlüsselt gespeichert | im Speicher der Erweiterung, kann von der IT zentral gesetzt werden |
| Skripte der Anmeldeseite sehen den Schlüssel | ja | nein, in die Seite gelangen nur Kennung und Passwort | nein, die Erweiterung läuft abgeschottet von der Seite |
| ByCS verschärft seine Einstellungen | kann sofort ausfallen | nach Bauart nicht betroffen | nach Bauart nicht betroffen |
| Einrichten | in jedem Browser und Profil von Hand | einmal pro Rechner und Benutzerkonto (bei Installation durch die IT für alle Konten) | zentral durch die IT, sonst in jedem Browser |

Eine Erweiterung wäre technisch der sauberste Weg ohne eigenes Programm. Sie muss aber veröffentlicht und gepflegt werden, für Safari zusätzlich als Mac-App. An Schulrechnern muss außerdem die IT zustimmen. Die Angaben zur Erweiterung beruhen auf allgemeinem Wissen und wurden hier nicht ausprobiert.

## Für wen es passt

Höchstens für eine Lehrkraft, die an ihrem **eigenen** Gerät einzelne Kinder anmelden will und dort nichts installieren darf. Voraussetzung: Der Browser wird nicht mit einem Konto abgeglichen, und kein Kind sitzt selbst an der Tastatur. Selbst dann ist das eher ein Notbehelf oder eine Vorführung. Darf auf den Schulrechnern nichts installiert werden, sollten Sie die IT um die Freigabe des Desktop-Programms bitten oder um eine zentral verteilte Erweiterung.

## Was nicht geprüft werden konnte

- Echte Browser auf echten Rechnern: Getestet wurde nur die Technik hinter Chrome und Safari. Echtes Chrome, Edge, Safari und Firefox wurden nicht getestet, Firefox gar nicht, und kein Windows-PC.
- Das tatsächliche Anklicken in der Lesezeichenleiste (im Test ruft die Seite die Lesezeichen-Adresse auf), das Hineinziehen, die Längengrenze von Safari und ob die IT so ein Lesezeichen per Richtlinie verteilen kann.
- Eine echte Kamera, eine gedruckte Karte und die echte Kamera-Abfrage des Browsers.
- Die echte ByCS-Anmeldeseite. Sie wurde bewusst nicht angesprochen.

**Prototyp ausprobieren (für Technik-Interessierte):** Im Ordner `lesezeichen` mit `npm run erzeugen -- --schluessel <Schlüssel-Datei>` die Einrichtungsseite im Ordner `ausgabe` erzeugen. Sie enthält den Schlüssel, also nicht weitergeben. Die Tests starten Sie mit `npm test`.

<details><summary>Quellen</summary>

- QR-Leser im Browser: MDN browser-compat-data, `api/BarcodeDetector.json` (Chrome: „Supported on ChromeOS and macOS only“, Edge: „macOS only“, Firefox: nicht vorhanden, Safari ab 17: nur über einen Entwickler-Schalter). Im Chromium-Quelltext (`services/shape_detection`) gibt es einen Barcode-Leser für macOS, aber keinen für Windows. Eigene Messung: Chromium auf dem Mac hat ihn, WebKit nicht.
- Längengrenzen: Firefox `toolkit/components/places/PlacesUtils.sys.mjs` (`DB_URL_LENGTH_MAX = 65536`, Lesezeichen-Funktionen lehnen Längeres ab), Chromium `url/url_constants.h` (`kMaxURLChars = 2 * 1024 * 1024`). Für Safari keine Quelle gefunden.
- Lesezeichen und Skript-Regeln: W3C Content Security Policy Level 3, Abschnitt 9.1 (Lesezeichen „SHOULD NOT“ behindert werden, eine Empfehlung, keine Pflicht). Mozilla-Fehlereintrag 1478037 (Firefox 69 lässt Lesezeichen trotz Skript-Regel laufen). Für Chrome, Edge und Safari keine entsprechende Ausnahme gefunden.
- Kamera zentral erlauben: Microsoft-Edge-Richtlinie `VideoCaptureAllowedUrls`, Firefox-Richtlinie `Permissions → Camera → Allow`. Lesezeichen verteilen: Chrome-Richtlinie `ManagedBookmarks` (ob `javascript:`-Adressen erlaubt sind, ist dort nicht beschrieben).
</details>
