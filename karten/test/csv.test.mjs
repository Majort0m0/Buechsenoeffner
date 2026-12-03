// Tests für das Einlesen von Klassenlisten (webapp/js/csv.js) – reine Logik, ohne Browser.
// Alle Namen und Zugangsdaten sind erfunden.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  dekodiere, zerlege, erkenneTrennzeichen, normalisiere, rolleVonUeberschrift, ordneZu, baueKarten,
  leseListe, beschreibeSpalten, pruefeZuordnung, schreibeCsv, beispielDatei, ListenFehler, hinweiseZurListe, istStartpasswortTitel,
  BEISPIEL_ZEILEN, BEISPIEL_VERDECKT, MAX_BYTES, MAX_ZEILEN,
  neueListe, teileName, istBeispielKennung, dateinameListe, listeAlsCsv, SPALTEN_TITEL, NEUE_LISTE_ROLLEN, BEISPIEL_TEXT,
} from '../webapp/js/csv.js';
import { MAX_ZUGANGSDATEN_BYTES } from '../webapp/js/pruefung.js';

const utf8 = (text) => new TextEncoder().encode(text);
const mitBom = (text) => Uint8Array.from([0xEF, 0xBB, 0xBF, ...utf8(text)]);
const latin1 = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0)); // jedes Zeichen = ein Byte (wie Windows-1252 für ä ö ü ß)
// alte Mac-Kodierung (Mac Roman, Excel am Mac: "CSV"): Tabelle Zeichen -> Byte aus dem Dekoder selbst gewonnen
const MAC_ROMAN = new Map(Array.from({ length: 128 }, (_, i) => [new TextDecoder('macintosh').decode(Uint8Array.of(0x80 + i)), 0x80 + i]));
const macRoman = (text) => Uint8Array.from(Array.from(text, (c) => (c.charCodeAt(0) < 0x80 ? c.charCodeAt(0) : MAC_ROMAN.get(c))));
const utf16le = (text, bom = true) => {
  const bytes = bom ? [0xFF, 0xFE] : [];
  for (const c of text) { const n = c.charCodeAt(0); bytes.push(n & 0xFF, n >> 8); }
  return Uint8Array.from(bytes);
};
const fehlerCode = (fn) => { try { fn(); } catch (e) { return e instanceof ListenFehler ? e.code : `anderer Fehler: ${e.message}`; } return 'kein Fehler'; };

/** Liste einlesen und gleich Karten bauen – so, wie es die Seite tut, wenn die Erkennung sicher war. */
function karten(eingabe) {
  const liste = leseListe(eingabe);
  return { liste, karten: baueKarten(liste.zeilen, liste.kopfIndex, liste.zuordnung) };
}
const kurz = (k) => `${k.zeile}|${k.name}|${k.klasse}|${k.kennung}|${k.passwort}`;

// ---------------------------------------------------------------------------------------------
// Zeichensatz
// ---------------------------------------------------------------------------------------------

test('Zeichensatz: UTF-8 ohne und mit Kennzeichen (BOM)', () => {
  assert.deepEqual(dekodiere(utf8('Jürgen;Müßig;€')), { text: 'Jürgen;Müßig;€', kodierung: 'UTF-8' });
  assert.deepEqual(dekodiere(mitBom('Jürgen;Müßig')), { text: 'Jürgen;Müßig', kodierung: 'UTF-8' });
  assert.deepEqual(dekodiere(utf8('Jürgen').buffer), { text: 'Jürgen', kodierung: 'UTF-8' }, 'auch ein ArrayBuffer wird angenommen');
});

test('Zeichensatz: Windows-1252, wenn die Bytes kein gültiges UTF-8 sind (Excel: "CSV (Trennzeichen-getrennt)")', () => {
  // ü = FC, ö = F6, ä = E4, ß = DF, Ö = D6; nur in Windows-1252 (nicht in Latin-1): € = 80, „ = 84, “ = 93, – = 96
  const bytes = Uint8Array.from([...latin1('J\xFCrgen;M\xFC\xDFig;K\xF6hler;\xD6zlem;B\xE4r;'), 0x80, 0x3B, 0x84, 0x93, 0x96]);
  assert.deepEqual(dekodiere(bytes), { text: 'Jürgen;Müßig;Köhler;Özlem;Bär;€;„“–', kodierung: 'Windows-1252' });
  // reines ASCII ist in beiden Zeichensätzen gleich und gilt als UTF-8
  assert.equal(dekodiere(latin1('Max;Muster')).kodierung, 'UTF-8');
});

test('Zeichensatz: alte Mac-Kodierung (Excel am Mac: "CSV") wird erkannt und nicht als Windows-1252 verlesen', () => {
  const text = 'Vorname;Kennung;Passwort\r\nJürgen Müßig;j.m;Löwe=Brücke8\r\nÄnne Öztürk;a.o;Übermut-5\r\n';
  const bytes = macRoman(text);
  assert.equal(bytes.length, text.length, 'jedes Zeichen ist ein Byte');
  assert.throws(() => new TextDecoder('utf-8', { fatal: true }).decode(bytes), 'kein gültiges UTF-8 – sonst wäre der Test sinnlos');
  assert.deepEqual(dekodiere(bytes), { text, kodierung: 'Mac Roman' });
  // ganze Liste: Name und Passwort kommen richtig an
  const { liste, karten: k } = karten(bytes);
  assert.equal(liste.kodierung, 'Mac Roman');
  assert.deepEqual(k.map(kurz), ['2|Jürgen Müßig||j.m|Löwe=Brücke8', '3|Änne Öztürk||a.o|Übermut-5']);
  // andere Buchstaben mit Akzent, die in Namen vorkommen
  assert.equal(dekodiere(macRoman('Name;Kennung\r\nRené Façade;r.f\r\nJosé Peña;j.p\r\n')).text, 'Name;Kennung\r\nRené Façade;r.f\r\nJosé Peña;j.p\r\n');
});

test('Zeichensatz: Windows-1252 bleibt Windows-1252 – auch mit €, Gedankenstrich, tschechischem Namen oder nur französischen Akzenten', () => {
  for (const text of [
    'Vorname;Kennung;Passwort\r\nJürgen Müßig;j.m;Löwe=Brücke8\r\nÄnne Öztürk;a.o;Übermut-5\r\n',
    'Name;Kennung;Passwort\r\nRené Façade;r.f;Café-12\r\nJosé Peña;j.p;Señor-3\r\n',
    'Name;Kennung;Passwort\r\nMax Muster;m.m;Preis-5€\r\nMia Müller;m.f;Kurz–Lang-7\r\n',
    'Name;Kennung;Passwort\r\nMax Muster;m.m;Preis-5€\r\n', // ganz ohne Buchstaben mit Akzent
    'Name;Kennung;Passwort\r\nŠimon Müller;s.m;Grüße-1\r\n', // tschechischer Name, dazu Umlaute
  ]) {
    // Latin-1-Zeichen sind in Windows-1252 dasselbe Byte; dazu die Zeichen, die nur Windows-1252 hat
    const nurWindows = { '€': 0x80, '–': 0x96, 'Š': 0x8A };
    const bytes = Uint8Array.from(Array.from(text, (c) => nurWindows[c] ?? c.charCodeAt(0)));
    assert.deepEqual(dekodiere(bytes), { text, kodierung: 'Windows-1252' }, text);
  }
});

test('Zeichensatz: Wurde er geraten, gibt es immer einen Hinweis zum Prüfen der Umlaute – bei UTF-8 nicht', () => {
  for (const bytes of [macRoman('Kennung;Passwort\r\nmüller;Geheim-1\r\n'), latin1('Kennung;Passwort\r\nm\xFCller;Geheim-1\r\n')]) {
    const liste = leseListe(bytes);
    assert.equal(liste.sicher, true, 'die Spalten-Erkennung selbst ist sicher …');
    assert.equal(liste.hinweise.length, 1, '… aber es gibt einen Hinweis');
    assert.match(liste.hinweise[0], /Zeichensatz geraten/);
    assert.match(liste.hinweise[0], /Umlaute in den Namen/);
    assert.match(liste.hinweise[0], /CSV UTF-8/);
    assert.ok(!liste.hinweise[0].includes('Geheim-1') && !liste.hinweise[0].includes('ller'), 'der Hinweis nennt keine Inhalte');
  }
  assert.deepEqual(leseListe(utf8('Kennung;Passwort\r\nmüller;Geheim-1\r\n')).hinweise, []);
  assert.deepEqual(leseListe(mitBom('Kennung;Passwort\r\nmüller;Geheim-1\r\n')).hinweise, []);
  assert.deepEqual(leseListe('Kennung;Passwort\r\nmüller;Geheim-1\r\n').hinweise, [], 'eingefügter Text hat keinen Zeichensatz zum Raten');
});

test('Zeichensatz: UTF-16 (Excel: "Unicode-Text") mit und ohne Kennzeichen', () => {
  const text = 'Vorname\tKennung\tPasswort\r\nJürgen\tjuergen.m\tGeheim-1234\r\n';
  assert.deepEqual(dekodiere(utf16le(text)), { text, kodierung: 'UTF-16' });
  assert.deepEqual(dekodiere(utf16le(text, false)), { text, kodierung: 'UTF-16' });
  const be = Uint8Array.from([0xFE, 0xFF, ...Array.from(text, (c) => [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 0xFF]).flat()]);
  assert.deepEqual(dekodiere(be), { text, kodierung: 'UTF-16' });
});

test('Zeichensatz: Dateien, die keine Tabelle in Textform sind, werden mit klarer Meldung abgelehnt', () => {
  assert.equal(fehlerCode(() => dekodiere(Uint8Array.from([0x50, 0x4B, 0x03, 0x04, 1, 2, 3]))), 'TABELLENDATEI', 'xlsx / numbers (ZIP)');
  assert.equal(fehlerCode(() => dekodiere(Uint8Array.from([0xD0, 0xCF, 0x11, 0xE0, 1, 2, 3]))), 'TABELLENDATEI', 'altes xls');
  assert.equal(fehlerCode(() => dekodiere(utf8('%PDF-1.7 ...'))), 'PDF');
  assert.equal(fehlerCode(() => dekodiere(Uint8Array.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 73, 72, 68, 82, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30]))), 'KEIN_TEXT', 'ein Bild');
  assert.equal(fehlerCode(() => dekodiere(new Uint8Array(MAX_BYTES + 1))), 'ZU_GROSS');
});

// ---------------------------------------------------------------------------------------------
// Zerlegen in Zeilen und Felder
// ---------------------------------------------------------------------------------------------

test('Zerlegen: Semikolon, Komma, Tabulator; alle Zeilenenden; kein zusätzlicher Datensatz am Dateiende', () => {
  assert.deepEqual(zerlege('a;b;c\r\n1;2;3\r\n', ';'), [['a', 'b', 'c'], ['1', '2', '3']]);
  assert.deepEqual(zerlege('a,b,c\n1,2,3', ','), [['a', 'b', 'c'], ['1', '2', '3']]);
  assert.deepEqual(zerlege('a\tb\rc\td\r', '\t'), [['a', 'b'], ['c', 'd']]);
  assert.deepEqual(zerlege('a;b\n\nc;d\n', ';'), [['a', 'b'], [''], ['c', 'd']], 'leere Zeilen bleiben erhalten, damit die Zeilennummern stimmen');
  assert.deepEqual(zerlege('a;;c;\n', ';'), [['a', '', 'c', '']], 'leere Felder, auch am Zeilenende');
  assert.deepEqual(zerlege('', ';'), []);
});

test('Zerlegen: Felder in Anführungszeichen – mit Trennzeichen, Anführungszeichen und Zeilenumbruch darin', () => {
  assert.deepEqual(zerlege('"Muster, Max",5a,"Pass,wort"\n', ','), [['Muster, Max', '5a', 'Pass,wort']]);
  assert.deepEqual(zerlege('"Semi;kolon";"sagt ""Hallo""";x\n', ';'), [['Semi;kolon', 'sagt "Hallo"', 'x']]);
  assert.deepEqual(zerlege('a;"zwei\r\nZeilen";c\r\nd;e;f\r\n', ';'), [['a', 'zwei\r\nZeilen', 'c'], ['d', 'e', 'f']]);
  assert.deepEqual(zerlege('a; "mit Leerzeichen davor" ;c\n', ';'), [['a', 'mit Leerzeichen davor ', 'c']]);
  assert.deepEqual(zerlege('"";"";""\n', ';'), [['', '', '']], 'leere Felder in Anführungszeichen');
  assert.deepEqual(zerlege('"  Rand  ";x\n', ';'), [['  Rand  ', 'x']], 'Leerzeichen innerhalb der Anführungszeichen bleiben');
  // Anführungszeichen mitten im Feld sind normale Zeichen (z. B. in einem Passwort)
  assert.deepEqual(zerlege('max;ab"cd;x\n', ';'), [['max', 'ab"cd', 'x']]);
});

test('Zerlegen: ein nicht geschlossenes Anführungszeichen wird bemerkt', () => {
  const info = {};
  const zeilen = zerlege('a;b\n1;"offen\n2;x\n3;y\n', ';', Infinity, info);
  assert.equal(info.offenesAnfuehrungszeichen, true);
  assert.equal(zeilen.length, 2, 'der Rest der Datei ist in einem Feld verschwunden – genau davor wird gewarnt');
  const ok = {};
  zerlege('a;"b"\n', ';', Infinity, ok);
  assert.equal(ok.offenesAnfuehrungszeichen, false);
  // … und die Lehrkraft erfährt es
  const liste = leseListe('Kennung;Passwort\nmax.muster;"Geheim-1234\nmia.musterfrau;Apfel-Wolke-27\n');
  assert.equal(liste.sicher, false);
  assert.ok(liste.gruende.some((g) => /Anführungszeichen/.test(g) && /Zeilen fehlen/.test(g)));
});

// ---------------------------------------------------------------------------------------------
// Trennzeichen erkennen
// ---------------------------------------------------------------------------------------------

test('Trennzeichen: Semikolon, Komma und Tabulator werden erkannt – auch wenn das jeweils andere Zeichen im Inhalt vorkommt', () => {
  assert.deepEqual(erkenneTrennzeichen('Vorname;Nachname;Kennung;Passwort\nMax;Muster;max.muster;Geheim-1234\n'), { trennzeichen: ';', sicher: true });
  assert.deepEqual(erkenneTrennzeichen('Vorname,Nachname,Kennung,Passwort\nMax,Muster,max.muster,Geheim-1234\n'), { trennzeichen: ',', sicher: true });
  assert.deepEqual(erkenneTrennzeichen('Vorname\tNachname\tKennung\tPasswort\nMax\tMuster\tmax.muster\tGeheim-1234\n'), { trennzeichen: '\t', sicher: true });
  // Semikolon-Datei mit "Nachname, Vorname" in jeder Zeile: Das Komma kommt genauso regelmäßig vor wie das Semikolon
  assert.deepEqual(erkenneTrennzeichen('Name;Klasse;Kennung;Passwort\n"Muster, Max";5a;max.muster;Geheim-1234\n"Musterfrau, Mia";5a;mia.musterfrau;Apfel-Wolke-27\n'), { trennzeichen: ';', sicher: true });
  assert.deepEqual(erkenneTrennzeichen('Name;Klasse;Kennung;Passwort\nMuster, Max;5a;max.muster;Geheim-1234\nMusterfrau, Mia;5a;mia.musterfrau;Apfel-Wolke-27\n'), { trennzeichen: ';', sicher: true });
  // Komma-Datei mit Semikolon in einem Passwort
  assert.deepEqual(erkenneTrennzeichen('Name,Kennung,Passwort\nMax Muster,max.muster,"Semi;kolon"\nMia Musterfrau,mia.musterfrau,Apfel-Wolke-27\n'), { trennzeichen: ',', sicher: true });
});

test('Trennzeichen: unklare Fälle werden als unsicher gemeldet (dann fragt die Seite nach)', () => {
  assert.equal(erkenneTrennzeichen('nur eine spalte\nohne trennzeichen\n').sicher, false);
  // ohne Überschriften, Semikolon und Komma kommen gleich regelmäßig vor
  assert.equal(erkenneTrennzeichen('a,b;c,d\ne,f;g,h\n').sicher, false);
});

test('Trennzeichen: die Zeile "sep=;" (Hinweis für Excel) wird beachtet und nicht als Daten gelesen', () => {
  const { liste, karten: k } = karten('sep=;\r\nKennung;Passwort\r\nmax.muster;Geheim,1234\r\n');
  assert.equal(liste.trennzeichen, ';');
  assert.deepEqual(k.map(kurz), ['2|||max.muster|Geheim,1234']);
});

// ---------------------------------------------------------------------------------------------
// Überschriften
// ---------------------------------------------------------------------------------------------

test('Überschriften: alle üblichen Bezeichnungen werden erkannt – unabhängig von Groß-/Kleinschreibung, Umlauten und Satzzeichen', () => {
  const erwartet = {
    vorname: ['Vorname', 'VORNAME', ' vorname ', 'Rufname', 'First name', 'Vorname(n)'],
    nachname: ['Nachname', 'Familienname', 'Last name', 'Surname', 'NACHNAME'],
    name: ['Name', 'Schüler', 'Schueler', 'Schüler/in', 'Schülername', 'Vollständiger Name', 'Anzeigename', 'Name des Kindes'],
    klasse: ['Klasse', 'klasse', 'Kl.', 'Klassenbezeichnung', 'Lerngruppe', 'Class'],
    kennung: ['Kennung', 'ByCS-Kennung', 'ByCS Kennung', 'BYCS_KENNUNG', 'Benutzername', 'Benutzerkennung', 'Nutzername', 'Login', 'Login-Name', 'Loginname',
      'Username', 'User', 'Anmeldename', 'Account', 'mebis-Kennung', 'Benutzername (Kennung)'],
    passwort: ['Passwort', 'PASSWORT', 'Kennwort', 'Initialpasswort', 'Initial-Passwort', 'Initialkennwort', 'Startpasswort', 'Einmalpasswort', 'Password',
      'Initial password', 'PW', 'Paßwort', 'Passwort (Erstanmeldung)', 'Login-Passwort', 'Benutzerpasswort'],
  };
  for (const [rolle, titel] of Object.entries(erwartet)) {
    for (const t of titel) assert.equal(rolleVonUeberschrift(t).rolle, rolle, `„${t}“ -> ${rolle}`);
  }
  for (const t of ['', '   ', 'E-Mail', 'Geburtsdatum', 'Nr.', 'Bemerkung', 'ID']) assert.equal(rolleVonUeberschrift(t).rolle, null, `„${t}“ hat keine Bedeutung`);
  assert.equal(normalisiere('  Schüler/in  '), 'schulerin');
  assert.equal(normalisiere('Initial-Paßwort'), 'initialpasswort');
});

test('Überschriften: Zuordnung der Spalten, auch bei "Name; Vorname" und bei doppelten Bedeutungen', () => {
  assert.deepEqual(ordneZu(['Vorname', 'Nachname', 'Klasse', 'Kennung', 'Passwort']).zuordnung, { name: -1, vorname: 0, nachname: 1, klasse: 2, kennung: 3, passwort: 4, bild: -1 });
  assert.deepEqual(ordneZu(['Passwort', 'Benutzername', 'Name']).zuordnung, { name: 2, vorname: -1, nachname: -1, klasse: -1, kennung: 1, passwort: 0, bild: -1 }, 'die Reihenfolge der Spalten ist egal');
  // "Name" neben "Vorname" ist der Nachname
  assert.deepEqual(ordneZu(['Name', 'Vorname', 'Kennung', 'Passwort']).zuordnung, { name: -1, vorname: 1, nachname: 0, klasse: -1, kennung: 2, passwort: 3, bild: -1 });
  // zwei Spalten mit derselben Bedeutung: die genaue Bezeichnung gewinnt, und es wird gemeldet
  const doppelt = ordneZu(['Passwort alt', 'Kennung', 'Passwort']);
  assert.equal(doppelt.zuordnung.passwort, 2);
  assert.deepEqual(doppelt.doppelt, ['passwort']);
});

// ---------------------------------------------------------------------------------------------
// Ganze Listen
// ---------------------------------------------------------------------------------------------

test('Liste: Semikolon mit BOM und Umlauten', () => {
  const { liste, karten: k } = karten(mitBom('Vorname;Nachname;Klasse;Kennung;Passwort\r\nJürgen;Müßig;5a;juergen.muessig;Löwe=Brücke8\r\nZoë;Çelik;5a;zoe.celik;Stern#19\r\n'));
  assert.deepEqual({ kodierung: liste.kodierung, trennzeichen: liste.trennzeichen, kopfIndex: liste.kopfIndex, sicher: liste.sicher, gruende: liste.gruende },
    { kodierung: 'UTF-8', trennzeichen: ';', kopfIndex: 0, sicher: true, gruende: [] });
  assert.deepEqual(k.map(kurz), ['2|Jürgen Müßig|5a|juergen.muessig|Löwe=Brücke8', '3|Zoë Çelik|5a|zoe.celik|Stern#19']);
  assert.ok(k.every((x) => x.fehler.length === 0 && x.hinweise.length === 0));
});

test('Liste: Komma, Felder in Anführungszeichen mit Komma, Anführungszeichen und Zeilenumbruch', () => {
  const { liste, karten: k } = karten('Name,Klasse,Benutzername,Kennwort\n"Muster, Max",5b,max.muster,"Pass,wort ""A"" 1"\n"von der Heide, Lena","5b",lena.heide,"zwei\nzeilen"\n');
  assert.equal(liste.trennzeichen, ',');
  assert.equal(liste.sicher, true);
  assert.deepEqual(k.map(kurz), ['2|Max Muster|5b|max.muster|Pass,wort "A" 1', '3|Lena von der Heide|5b|lena.heide|zweizeilen']);
});

test('Liste: Windows-1252 aus Excel', () => {
  const { liste, karten: k } = karten(latin1('Vorname;Nachname;Klasse;Kennung;Passwort\r\nJ\xFCrgen;M\xFC\xDFig;5a;juergen.muessig;Gr\xFC\xDFe-12\r\n\xD6zlem;K\xF6hler;5a;oezlem.koehler;Apfel-7\r\n'));
  assert.equal(liste.kodierung, 'Windows-1252');
  assert.deepEqual(k.map(kurz), ['2|Jürgen Müßig|5a|juergen.muessig|Grüße-12', '3|Özlem Köhler|5a|oezlem.koehler|Apfel-7']);
});

test('Liste: aus der Tabellenkalkulation kopierter Text (Tabulator) und UTF-16-Datei', () => {
  const text = 'Vorname\tNachname\tKlasse\tKennung\tPasswort\nMax\tMuster\t5a\tmax.muster\tGeheim-1234\n';
  assert.deepEqual(karten(text).karten.map(kurz), ['2|Max Muster|5a|max.muster|Geheim-1234']);
  assert.equal(karten(text).liste.kodierung, 'eingefügter Text');
  assert.deepEqual(karten(utf16le(text)).karten.map(kurz), ['2|Max Muster|5a|max.muster|Geheim-1234']);
});

test('Liste: Titelzeile und Leerzeilen über den Überschriften stören nicht; Zeilennummern wie in der Tabelle', () => {
  const { liste, karten: k } = karten('Klassenliste 5a;;;\r\n;;;\r\nName;Klasse;Kennung;Passwort\r\nMax Muster;5a;max.muster;Geheim-1234\r\n;;;\r\nMia Musterfrau;5a;mia.musterfrau;Apfel-Wolke-27\r\n');
  assert.equal(liste.kopfIndex, 2);
  assert.equal(liste.sicher, true);
  assert.deepEqual(k.map(kurz), ['4|Max Muster|5a|max.muster|Geheim-1234', '6|Mia Musterfrau|5a|mia.musterfrau|Apfel-Wolke-27']);
});

test('Liste: fehlende Spalten werden benannt; ohne erkennbare Überschriften wird nachgefragt', () => {
  const ohnePasswort = leseListe('Vorname;Nachname;Klasse;Kennung\r\nMax;Muster;5a;max.muster\r\n');
  assert.equal(ohnePasswort.sicher, false);
  assert.deepEqual(ohnePasswort.gruende, ['Es wurde keine Spalte für das Passwort erkannt.']);
  assert.equal(ohnePasswort.zuordnung.kennung, 3);
  assert.deepEqual(pruefeZuordnung(ohnePasswort.zuordnung), ['Bitte wählen Sie die Spalte mit dem Passwort.']);

  const ohneKennung = leseListe('Name;Passwort\r\nMax Muster;Geheim-1234\r\n');
  assert.deepEqual(ohneKennung.gruende, ['Es wurde keine Spalte für die ByCS-Kennung erkannt.']);

  const ohneKopf = leseListe('Max Muster;5a;max.muster;Geheim-1234\r\nMia Musterfrau;5a;mia.musterfrau;Apfel-Wolke-27\r\n');
  assert.equal(ohneKopf.kopfIndex, -1);
  assert.equal(ohneKopf.sicher, false);
  assert.match(ohneKopf.gruende[0], /keine bekannten Überschriften/);
  assert.deepEqual(pruefeZuordnung(ohneKopf.zuordnung), ['Bitte wählen Sie die Spalte mit der ByCS-Kennung.', 'Bitte wählen Sie die Spalte mit dem Passwort.']);
  // von Hand zugeordnet -> alle Zeilen sind Kinder
  const k = baueKarten(ohneKopf.zeilen, -1, { name: 0, vorname: -1, nachname: -1, klasse: 1, kennung: 2, passwort: 3 });
  assert.deepEqual(k.map(kurz), ['1|Max Muster|5a|max.muster|Geheim-1234', '2|Mia Musterfrau|5a|mia.musterfrau|Apfel-Wolke-27']);

  assert.deepEqual(pruefeZuordnung({ name: 0, vorname: -1, nachname: -1, klasse: -1, kennung: 0, passwort: 1 }), ['Spalte 1 ist zweimal vergeben (Name (Vor- und Nachname) und ByCS-Kennung).']);
  assert.deepEqual(pruefeZuordnung({ name: -1, vorname: -1, nachname: -1, klasse: -1, kennung: 0, passwort: 1 }), []);
});

test('Liste: leer, nur Leerzeilen, zu viele Zeilen', () => {
  assert.equal(fehlerCode(() => leseListe('')), 'LEER');
  assert.equal(fehlerCode(() => leseListe(' \r\n\r\n')), 'LEER');
  assert.equal(fehlerCode(() => leseListe(';;;\r\n;;;\r\n')), 'LEER');
  assert.equal(fehlerCode(() => leseListe(utf8(''))), 'LEER');
  const viele = 'Kennung;Passwort\n' + Array.from({ length: MAX_ZEILEN + 1 }, (_, i) => `k${i};p${i}`).join('\n');
  assert.equal(fehlerCode(() => leseListe(viele)), 'ZU_VIELE_ZEILEN');
});

test('Fehlermeldungen enthalten nie Inhalte der Datei', () => {
  const geheim = 'StrengGeheim-9911';
  for (const eingabe of [
    Uint8Array.from([0x50, 0x4B, 0x03, 0x04, ...utf8(geheim)]),
    utf8(`%PDF-${geheim}`),
    Uint8Array.from([...utf8(geheim), 0, 1, 2]),
    `Kennung;Passwort\n${Array.from({ length: MAX_ZEILEN + 1 }, () => `k;${geheim}`).join('\n')}`,
  ]) {
    try { leseListe(eingabe); assert.fail('hätte scheitern müssen'); } catch (e) {
      assert.ok(e instanceof ListenFehler);
      assert.ok(!e.message.includes(geheim));
    }
  }
});

// ---------------------------------------------------------------------------------------------
// Zeilen prüfen
// ---------------------------------------------------------------------------------------------

test('Prüfung: fehlende Kennung, fehlendes Passwort, doppelte Kennung (auch bei anderer Groß-/Kleinschreibung)', () => {
  const { karten: k } = karten([
    'Vorname;Nachname;Klasse;Kennung;Passwort',
    'Mia;Musterfrau;5a;mia.musterfrau;Apfel-Wolke-27',
    'Ben;Beispiel;5a;;Tinte-Mond-42',
    'Tom;Tester;5a;tom.tester;',
    'Mia;Zweite;5a;MIA.Musterfrau;Anderes-Pw-1',
    'Mia;Dritte;5a;mia.musterfrau;Drittes-Pw-1',
    'Lea;Leer;5a;;',
  ].join('\n'));
  assert.deepEqual(k.map((x) => [x.zeile, x.fehler, x.hinweise]), [
    [2, [], ['Diese Kennung steht noch einmal in Zeile 5', 'Diese Kennung steht noch einmal in Zeile 6']],
    [3, ['Kennung fehlt'], []],
    [4, ['Passwort fehlt'], []],
    [5, ['Kennung doppelt (steht schon in Zeile 2)'], []],
    [6, ['Kennung doppelt (steht schon in Zeile 2)'], []],
    [7, ['Kennung fehlt', 'Passwort fehlt'], []],
  ]);
});

test('Prüfung: Namen werden zusammengesetzt; Hinweise bei Leerzeichen, fehlendem Namen und sehr langen Zugangsdaten', () => {
  const { karten: k } = karten([
    'Vorname;Nachname;Kennung;Passwort',
    ' Max ;  Muster ;max.muster;Geheim-1234',
    'Mia;;mia.musterfrau;Apfel-Wolke-27',
    ';Nurnachname;n.nachname;Pw-1',
    ';;ohne.name;Pw-2',
    'Lea;Leer;lea leer; Rand ',
    `Lang;Lang;${'k'.repeat(60)};${'p'.repeat(60)}`,
  ].join('\n'));
  assert.deepEqual(k.map((x) => x.name), ['Max Muster', 'Mia', 'Nurnachname', '', 'Lea Leer', 'Lang Lang']);
  assert.deepEqual(k[0].hinweise, []);
  assert.deepEqual(k[3].hinweise, ['Kein Name – auf der Karte steht dann kein Name']);
  assert.deepEqual(k[4].hinweise, ['Kennung enthält ein Leerzeichen – bitte prüfen', 'Passwort beginnt oder endet mit einem Leerzeichen – bitte prüfen']);
  assert.equal(k[4].passwort, ' Rand ', 'das Passwort wird nicht verändert');
  assert.match(k[5].hinweise[0], /Sehr lange Zugangsdaten/);
  assert.ok(k.every((x) => x.fehler.length === 0));

  // "Nachname, Vorname" in EINER Spalte wird umgedreht; ein Name ohne Komma bleibt, wie er ist
  const eine = karten('Name;Kennung;Passwort\n"Muster, Max";max.muster;a\nMia Musterfrau;mia.m;b\n"Dr. Meier, Hans, jun.";h.meier;c\n').karten;
  assert.deepEqual(eine.map((x) => x.name), ['Max Muster', 'Mia Musterfrau', 'Dr. Meier, Hans, jun.']);
});

test('Prüfung: Zugangsdaten, die keinen lesbaren QR-Code mehr ergeben, sind ein Fehler – die Zeile wird nicht gedruckt', () => {
  const { karten: k } = karten([
    'Kennung;Passwort',
    `kurz;${'p'.repeat(MAX_ZUGANGSDATEN_BYTES - 4)}`, // genau an der Grenze: noch erlaubt
    `zu.lang;${'p'.repeat(MAX_ZUGANGSDATEN_BYTES)}`,
    `ümlaute;${'ä'.repeat(200)}`, // 207 Zeichen, aber 408 Bytes: gezählt wird, was im QR-Code Platz braucht
  ].join('\n'));
  const ZU_LANG = 'Kennung und Passwort sind zusammen zu lang für einen lesbaren QR-Code';
  assert.deepEqual(k.map((x) => x.fehler), [[], [ZU_LANG], [ZU_LANG]]);
  assert.ok(k[0].hinweise.some((h) => /Sehr lange Zugangsdaten/.test(h)), 'an der Grenze gibt es nur einen Hinweis');
  assert.ok(!k[1].hinweise.some((h) => /Sehr lange/.test(h)), 'Fehler und Hinweis nicht doppelt');
});

test('Spaltenübersicht: kein Zeichen und keine Länge eines Passworts – Beispiele nur für Spalten mit anderer Bedeutung', () => {
  // erkannte Überschriften: Name, Klasse und Kennung als Beispiel lesbar (sie stehen ohnehin in der Prüf-Tabelle), das Passwort nie
  const erkannt = leseListe('Name;Klasse;Kennung;Passwort\nMax Muster;5a;max.muster;Geheim-1234\n');
  assert.deepEqual(erkannt.spalten, [
    { index: 0, titel: 'Name', beispiel: 'Max Muster' },
    { index: 1, titel: 'Klasse', beispiel: '5a' },
    { index: 2, titel: 'Kennung', beispiel: 'max.muster' },
    { index: 3, titel: 'Passwort', beispiel: BEISPIEL_VERDECKT },
  ]);
  // Ein langes und ein kurzes Passwort sehen gleich aus (keine Länge), und kein Zeichen ist zu sehen.
  for (const passwort of ['x', 'Geheim-1234', 'Ein-sehr-langes-Passwort-mit-vielen-Zeichen']) {
    const liste = leseListe(`Kennung;Passwort\nmax.muster;${passwort}\n`);
    assert.equal(liste.spalten[1].beispiel, BEISPIEL_VERDECKT);
  }
  // unbekannte Überschriften: Solange eine Spalte keine Bedeutung hat, könnte darin ein Passwort stehen -> verdeckt
  const unbekannt = leseListe('A;B;C\nMax Muster;max.muster;Geheim-1234\n');
  assert.equal(unbekannt.kopfIndex, -1);
  const ohneBedeutung = beschreibeSpalten(unbekannt.zeilen, 0, unbekannt.zuordnung);
  assert.deepEqual(ohneBedeutung.map((s) => s.beispiel), [BEISPIEL_VERDECKT, BEISPIEL_VERDECKT, BEISPIEL_VERDECKT]);
  // erst nach der Wahl einer Bedeutung (außer Passwort) erscheint das Beispiel; sehr lange Werte gekürzt
  const gewaehlt = beschreibeSpalten(unbekannt.zeilen, 0, { name: 0, vorname: -1, nachname: -1, klasse: -1, kennung: 1, passwort: 2 });
  assert.deepEqual(gewaehlt.map((s) => s.beispiel), ['Max Muster', 'max.muster', BEISPIEL_VERDECKT]);
  const lang = beschreibeSpalten([['Name'], ['Maximilian-Alexander Mustermann-Beispielhaft']], 0, { name: 0, vorname: -1, nachname: -1, klasse: -1, kennung: -1, passwort: -1 });
  assert.equal(lang[0].beispiel, 'Maximilian-Alexander Mu…');
  // Hat die Lehrkraft eine Zeile selbst zur Überschrift erklärt (die Seite fand darin keine), kann das auch das
  // erste Kind sein: Diese "Überschriften" werden wie Beispielwerte behandelt.
  const ohneKopf = leseListe('Max Muster;max.muster;Geheim-1234\nMia Musterfrau;mia.m;Apfel-Wolke-27\n');
  const erzwungen = beschreibeSpalten(ohneKopf.zeilen, 0, { name: 0, vorname: -1, nachname: -1, klasse: -1, kennung: -1, passwort: 2 }, { kopfErkannt: false });
  assert.deepEqual(erzwungen.map((s) => s.titel), ['Max Muster', BEISPIEL_VERDECKT, BEISPIEL_VERDECKT]);
  for (const eingabe of ['A;B;C\nMax Muster;max.muster;Geheim-1234\n', 'Kennung;Passwort\nmax.muster;Geheim-1234\n', 'Max Muster;max.muster;Geheim-1234\n']) {
    const text = JSON.stringify(leseListe(eingabe).spalten);
    assert.ok(!text.includes('Ge') && !text.includes('•'), `nichts vom Passwort: ${text}`);
  }
});

test('Startpasswort: Heißt die Passwort-Spalte "Initialpasswort", "Startpasswort" o. Ä., gibt es einen Hinweis', () => {
  for (const titel of ['Initialpasswort', 'Initial-Kennwort', 'Startpasswort', 'Erstpasswort', 'Einmalpasswort', 'Passwort (Erstanmeldung)', 'Initial password']) {
    assert.equal(istStartpasswortTitel(titel), true, titel);
    const liste = leseListe(`Klasse;Familienname;Rufname;Benutzername;${titel}\n5a;Muster;Max;max.muster;Geheim-1234\n`);
    assert.equal(liste.zuordnung.passwort, 4, `${titel} ist die Passwort-Spalte`);
    assert.equal(liste.hinweise.length, 1, titel);
    assert.match(liste.hinweise[0], /bei der ersten Anmeldung ändern/);
    assert.match(liste.hinweise[0], /endgültiges Passwort/);
    assert.ok(!liste.hinweise[0].includes('Geheim-1234'));
  }
  for (const titel of ['Passwort', 'Kennwort', 'Password', 'PW', 'Startdatum', 'Erstellt am']) assert.equal(istStartpasswortTitel(titel), false, titel);
  assert.deepEqual(leseListe('Kennung;Passwort\nmax.muster;Geheim-1234\n').hinweise, []);
  // Eine selbst zur Überschrift erklärte Datenzeile wird nie in einem Hinweis genannt – dort könnte ein Passwort stehen.
  const zeilen = [['max.muster', 'Startpasswort-1'], ['mia.m', 'Apfel-Wolke-27']];
  const zuordnung = { name: -1, vorname: -1, nachname: -1, klasse: -1, kennung: 0, passwort: 1 };
  assert.equal(hinweiseZurListe({ kodierung: 'UTF-8', zeilen, kopfIndex: 0, zuordnung }).length, 1, 'Gegenprobe: als erkannte Überschrift gäbe es den Hinweis');
  assert.deepEqual(hinweiseZurListe({ kodierung: 'UTF-8', zeilen, kopfIndex: 0, zuordnung, kopfErkannt: false }), []);
});

// ---------------------------------------------------------------------------------------------
// Beispiel-Datei
// ---------------------------------------------------------------------------------------------

test('Beispiel-Datei: lässt sich fehlerfrei wieder einlesen und enthält genau die Beispielzeilen', () => {
  const bytes = beispielDatei();
  assert.deepEqual([...bytes.subarray(0, 3)], [0xEF, 0xBB, 0xBF]);
  const { liste, karten: k } = karten(bytes);
  assert.equal(liste.sicher, true);
  assert.equal(liste.trennzeichen, ';');
  assert.equal(k.length, BEISPIEL_ZEILEN.length - 1);
  assert.ok(k.every((x) => x.fehler.length === 0 && x.hinweise.length === 0));
  for (const [i, [vorname, nachname, klasse, kennung, passwort]] of BEISPIEL_ZEILEN.slice(1).entries()) {
    assert.deepEqual([k[i].name, k[i].klasse, k[i].kennung, k[i].passwort], [`${vorname} ${nachname}`, klasse, kennung, passwort]);
  }
  // die Zeilen sind erkennbar erfunden
  assert.ok(BEISPIEL_ZEILEN.slice(1).some((z) => /Muster|Beispiel|Tester/.test(z[1])));
});

test('CSV schreiben: Felder mit Trennzeichen, Anführungszeichen, Zeilenumbruch oder Rand-Leerzeichen kommen in Anführungszeichen', () => {
  const zeilen = [['a', 'b;c', 'sagt "x"', ' rand ', 'zwei\nzeilen', '']];
  assert.equal(schreibeCsv(zeilen), 'a;"b;c";"sagt ""x""";" rand ";"zwei\nzeilen";\r\n');
  assert.deepEqual(zerlege(schreibeCsv(zeilen), ';'), zeilen, 'hin und zurück');
});

// ---------------------------------------------------------------------------------------------
// Liste in der Seite bearbeiten oder selbst eintragen
// ---------------------------------------------------------------------------------------------

test('Neue Liste: Überschriften Vorname bis Bildzeichen, Semikolon – und die Seite erkennt sie selbst wieder', () => {
  const neu = neueListe();
  assert.deepEqual(neu.zeilen, [['Vorname', 'Nachname', 'Klasse', 'Kennung', 'Passwort', 'Bildzeichen']]);
  assert.equal(neu.trennzeichen, ';');
  assert.equal(neu.kopfIndex, 0);
  assert.deepEqual(neu.zuordnung, { name: -1, vorname: 0, nachname: 1, klasse: 2, kennung: 3, passwort: 4, bild: 5 });
  assert.deepEqual(neu.zeilen[0], NEUE_LISTE_ROLLEN.map((r) => SPALTEN_TITEL[r]));
  // gespeichert und wieder geladen: dieselbe Zuordnung, sicher erkannt
  const zeilen = [...neu.zeilen, ['Zoë', 'Çelik', '5a', 'zoe.celik', 'Grün;"7"', '']];
  const wieder = leseListe(listeAlsCsv({ zeilen, trennzeichen: ';' }));
  assert.equal(wieder.sicher, true);
  assert.equal(wieder.kodierung, 'UTF-8');
  assert.deepEqual(wieder.zuordnung, neu.zuordnung);
  assert.deepEqual(wieder.zeilen, zeilen);
  // zwei Aufrufe teilen nichts
  neueListe().zeilen[0][0] = 'verändert';
  assert.equal(neueListe().zeilen[0][0], 'Vorname');
});

test('Liste als CSV: UTF-8 mit BOM, Zeilenende CR LF, Trennzeichen wie angegeben; alle Spalten und Zeilen unverändert', () => {
  const zeilen = [['Name', 'Notiz', 'Kennung', 'Passwort'], ['Muster, Max', 'sagt "hallo"', 'max.muster', ' Rand '], [''], ['Mia', '', 'mia.m', 'zwei\nzeilen']];
  const bytes = listeAlsCsv({ zeilen, trennzeichen: ',' });
  assert.deepEqual([...bytes.subarray(0, 3)], [0xEF, 0xBB, 0xBF]);
  const text = new TextDecoder().decode(bytes.subarray(3));
  assert.equal(text, 'Name,Notiz,Kennung,Passwort\r\n"Muster, Max","sagt ""hallo""",max.muster," Rand "\r\n\r\nMia,,mia.m,"zwei\nzeilen"\r\n');
  assert.deepEqual(zerlege(text, ','), zeilen, 'hin und zurück');
});

test('Name verteilen: erstes Wort Vorname, Rest Nachname; zusammengesetzt wieder derselbe Name', () => {
  assert.deepEqual(teileName('Lena von der Heide'), { vorname: 'Lena', nachname: 'von der Heide' });
  assert.deepEqual(teileName('  Max   Muster '), { vorname: 'Max', nachname: 'Muster' });
  assert.deepEqual(teileName('Cher'), { vorname: 'Cher', nachname: '' });
  assert.deepEqual(teileName(''), { vorname: '', nachname: '' });
  assert.deepEqual(teileName(null), { vorname: '', nachname: '' });
  for (const name of ['Lena von der Heide', 'Zoë Çelik-Weiß', 'Jürgen Müßig, Jr.']) {
    const { vorname, nachname } = teileName(name);
    const k = baueKarten([['Vorname', 'Nachname', 'Kennung', 'Passwort'], [vorname, nachname, 'k.k', 'Pw-1']], 0, { name: -1, vorname: 0, nachname: 1, klasse: -1, kennung: 2, passwort: 3, bild: -1 });
    assert.equal(k[0].name, name);
  }
});

test('Beispiel-Konten: alle Kennungen der Beispiel-Datei werden erkannt (auch anders geschrieben), andere nicht', () => {
  for (const zeile of BEISPIEL_ZEILEN.slice(1)) {
    assert.equal(istBeispielKennung(zeile[3]), true, zeile[3]);
    assert.equal(istBeispielKennung(` ${zeile[3].toUpperCase()} `), true);
  }
  for (const andere of ['max.muster', 'mia.musterfrau2', 'tom', '', null, undefined]) assert.equal(istBeispielKennung(andere), false, String(andere));
  assert.match(BEISPIEL_TEXT, /erfundene Beispiel-Konten/);
  assert.match(BEISPIEL_TEXT, /anmelden kann man sich damit nicht/);
});

test('Dateiname der gespeicherten Liste: wie die geladene Datei (Endung klein), sonst "Klassenliste.csv"', () => {
  assert.equal(dateinameListe('5a.CSV'), '5a.csv');
  assert.equal(dateinameListe('Klasse 4a.csv'), 'Klasse 4a.csv');
  assert.equal(dateinameListe('export.txt'), 'export.txt');
  assert.equal(dateinameListe('liste'), 'liste.csv');
  assert.equal(dateinameListe('a/b:c.csv'), 'a-b-c.csv');
  assert.equal(dateinameListe(null), 'Klassenliste.csv');
  assert.equal(dateinameListe(''), 'Klassenliste.csv');
  assert.equal(dateinameListe('.csv'), 'Klassenliste.csv');
});
