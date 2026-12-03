# Büchsenöffner

Anmeldung an der **ByCS-Lernplattform mit einer gedruckten QR-Karte**: Statt Kennung und Passwort einzutippen, halten Schülerinnen und Schüler ihre Karte vor die Kamera – am iPad oder an der Webcam eines Computers. Für Computer **ohne Webcam** gibt es zusätzlich die Anmeldung mit einem **geheimen Bildzeichen**: Namen antippen, eigenes Bild antippen.

> **Kein offizielles Angebot der BayernCloud Schule.** Die Karten enthalten Zugangsdaten. Bitte klären Sie den Einsatz vorher mit Schulleitung und Datenschutzbeauftragten (siehe [Sicherheit](#sicherheit--bitte-lesen)).

## Die Teile

| Ordner | Wofür | Läuft auf |
|---|---|---|
| [`karten/`](karten/README.md) | **Kartengenerator:** Schul-Schlüssel anlegen, einzelne Karten oder ganze Klassen aus einer CSV-Liste drucken (Visitenkartengröße 85 × 55 mm, 10 Karten pro A4-Seite), Karten mit der Kamera prüfen; Bildzeichen zuteilen und die verschlüsselte PC-Liste für Computer ohne Webcam erzeugen. **Direkt im Browser:** [majort0m0.github.io/Buechsenoeffner](https://majort0m0.github.io/Buechsenoeffner/). Auch als **Einzeldatei ohne Installation**: [`karten/einzeldatei/ByCS-Kartengenerator.html`](karten/einzeldatei/ByCS-Kartengenerator.html) per Doppelklick öffnen | jedem aktuellen Browser |
| [`kurzbefehl/`](kurzbefehl/ANLEITUNG.md) | **iPad:** Kurzbefehl im Teilen-Menü von Safari – Lernplattform öffnen, Karte fotografieren (Rück- oder Frontkamera), angemeldet | iPad mit der App „Kurzbefehle“ |
| [`desktop/`](desktop/README.md) | **Programm für Mac und Windows:** Karte vor die Webcam halten, ein angemeldetes ByCS-Fenster öffnet sich. Ohne Webcam: Klasse, Namen und Bildzeichen antippen | macOS ab 13, Windows 10/11 |
| [`lesezeichen/`](lesezeichen/BEWERTUNG.md) | Prüfung, ob die Anmeldung am Computer auch **ohne Installation** über ein Browser-Lesezeichen geht – mit Bewertung | Browser am Computer |
| `login-test.mjs` | Der erste Test: Anmeldung per Knopfdruck mit einem Testzugang (`Login testen.command`) | Mac mit Node.js |
| `shared/` | Gemeinsamer Kern: verschlüsseltes Kartenformat, die Regeln fürs Ausfüllen der Anmeldeseite, die 50 Bildzeichen und das Format der PC-Liste | – |

## So fangen Sie an

1. **Schul-Schlüssel anlegen:** Kartengenerator öffnen – am einfachsten unter [majort0m0.github.io/Buechsenoeffner](https://majort0m0.github.io/Buechsenoeffner/) oder als heruntergeladene Einzeldatei `ByCS-Kartengenerator.html` per Doppelklick (siehe [`karten/README.md`](karten/README.md)) – einen Schul-Schlüssel erzeugen und als Datei sichern. Bewahren Sie ihn auf wie einen Generalschlüssel. Der Kartengenerator rechnet nur im Browser; Schlüssel und Zugangsdaten verlassen den Computer nicht.
2. **Karten drucken:** einzeln oder als Klassenliste (CSV). Im Druckdialog „Tatsächliche Größe“ bzw. 100 % wählen.
3. **Geräte einrichten:**
   - iPads: Kurzbefehl am Mac mit der Schlüssel-Datei bauen (`ByCS-Kurzbefehl-bauen.zip` unter **Releases**) und verteilen – [`kurzbefehl/ANLEITUNG.md`](kurzbefehl/ANLEITUNG.md).
   - Computer: Programm installieren (siehe [Fertige Programme](#fertige-programme)) und beim ersten Start den Schul-Schlüssel eingeben – [`desktop/README.md`](desktop/README.md).
   - Computer ohne Webcam: zusätzlich im Kartengenerator die PC-Liste speichern und im Programm über den Lehrkraft-Bereich laden (mit Lehrkraft-PIN) – [`desktop/README.md`](desktop/README.md), Abschnitt 3.
4. **Im Unterricht:** Lernplattform öffnen bzw. Programm starten, Karte scannen. **Am Ende der Stunde abmelden und die Karten einsammeln.**

## Fertige Programme

Unter **[Releases](https://github.com/Majort0m0/Buechsenoeffner/releases/latest)** liegen:

- die Programme für **Mac (Apple-Chip und Intel)** und **Windows**,
- die Einzeldatei des Kartengenerators `ByCS-Kartengenerator.html`,
- `ByCS-Kurzbefehl-bauen.zip`: alles, was man am Mac zum Bauen des iPad-Kurzbefehls braucht (dazu Node.js).

Die Programme sind nicht signiert: Beim ersten Start warnen macOS und Windows. Wie Sie die Warnung bestätigen, steht in [`desktop/README.md`](desktop/README.md), Abschnitt 4, und in der Datei „Bitte zuerst lesen.txt“ in der DMG.

## Sicherheit – bitte lesen

- **So schützt die Verschlüsselung:** Die Karte enthält Kennung und Passwort, verschlüsselt mit dem Schul-Schlüssel (AES-256-GCM). Eine normale Handykamera zeigt nur Zeichensalat.
- **Das schützt sie nicht:** Wer eine Karte **und** ein eingerichtetes Gerät hat, kann sich anmelden – auch mit einem Foto der Karte. Karten sind Schlüssel zum Konto: nach der Stunde einsammeln.
- **Der Schul-Schlüssel ist der Generalschlüssel aller Karten.** Gelangt er in falsche Hände, erzeugen Sie einen neuen, drucken alle Karten neu und richten die Geräte neu ein.
- **Passwort geändert?** Dann gilt die alte Karte nicht mehr – neue Karte drucken, alte vernichten. **Karte verloren?** Passwort in der ByCS-Verwaltung ändern.
- **Ein Versuch pro Karte:** Die Programme schicken eine abgelehnte Karte nicht immer wieder ab, damit ein falsches Passwort nicht zur Kontosperre führt.
- **Bildzeichen sind deutlich schwächer als die QR-Karte.** Der Computer hat dafür die (verschlüsselten) Zugangsdaten der ganzen PC-Liste gespeichert, und ein Bild aus 50 ist leicht zu raten. Das Programm sperrt nach Fehlversuchen, aber jeder Computer zählt für sich. Nur dort einsetzen, wo es keine Webcam gibt – Einzelheiten in [`desktop/README.md`](desktop/README.md), Abschnitt 3.
- **Signieren des Kurzbefehls:** Dabei geht eine Kopie des Kurzbefehls samt Schul-Schlüssel an Apple. Die Alternative ohne Signatur steht in der Anleitung.
- Ausgefüllt wird nur auf der echten Anmeldeseite `https://auth.bycs.de`, nur in deren Anmeldeformular und nur, wenn dieses wirklich an den Anmeldedienst sendet.

## Was geprüft ist – und was nicht

**Geprüft am 2. und 3. Dezember 2026**

- Echte Anmeldungen am ByCS-Server mit einem Testzugang: per Knopfdruck (Portal und Lernplattform), über den gemeinsamen Kern (Karte verschlüsseln → entschlüsseln → Anmeldeseite ausfüllen) in der Safari-Engine, mit dem Skript des iPad-Kurzbefehls in der Safari-Engine (aus einem nachgestellten Foto der Karte, Kursübersicht nach 2,5 Sekunden), mit dem Desktop-Programm am Mac (Lernplattform nach 1,9 Sekunden, danach abgemeldet) und mit **Bildzeichen** über das Desktop-Programm – der ganze Weg von der Klassenliste über Kartengenerator und PC-Liste bis zum Antippen von Name und Bild (Lernplattform nach 2,9 Sekunden). Jedes Mal genau ein Anmeldeversuch.
- Automatische Tests in allen Teilen, ohne den echten Server: 699 bestanden, 0 fehlgeschlagen, 2 übersprungen (das echte Signieren bei Apple läuft nur auf Wunsch; ein Lesezeichen-Test braucht einen im Browser eingebauten QR-Leser, den die Safari-Technik nicht hat). Im Einzelnen: Hauptordner 42, Kartengenerator 231, Kurzbefehl 163, Desktop-Programm 197 (davon 26 an den fertig gebauten Mac- und Windows-Programmen und ihren DMG-Dateien), Lesezeichen 66.
- Signieren des Kurzbefehls bei Apple mit einem Wegwerf-Schlüssel, auch mit dem Projekt auf einem zweiten Laufwerk.

**Noch nicht geprüft** – bitte selbst ausprobieren:

- die neue Fassung des iPad-Kurzbefehls (mit Foto und Kamerawechsel, Start vom Home-Bildschirm) auf einem echten iPad. Die vorige Fassung mit Scanner lief dort;
- ein echter Windows-PC und ein Mac mit Intel-Chip;
- eine echte Webcam mit einer gedruckten Karte und ein Ausdruck auf Papier (Maße);
- eine mit dem Kartengenerator gespeicherte CSV in echtem Excel oder Numbers;
- das Aussehen des neu angeordneten DMG-Fensters (die Positionen der Symbole sind per Test geprüft).

## Für Technikinteressierte

- Voraussetzung: [Node.js](https://nodejs.org) ab Version 20.
- Tests: im Hauptordner und in jedem Teil-Ordner `npm install` und danach `npm test`.
- Testzugang für `login-test.mjs`: eine Datei `Bycs testzugang.txt` im Hauptordner mit den Zeilen `Kennung: …` und `Passwort: …`. Sie wird nie ins Repository übernommen (siehe `.gitignore`).
