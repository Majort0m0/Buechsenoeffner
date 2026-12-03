// EINE echte Probe-Anmeldung mit BILDZEICHEN über das Desktop-Programm – für die Prüfung von Hand.
//
// ACHTUNG: Mit --wirklich-einmal-anmelden spricht dieses Skript mit dem ECHTEN ByCS und meldet den
// Testzugang wirklich an. Es gehört NICHT zu den automatischen Tests ("npm test" führt es nie aus).
//
// Geprüft wird der ganze Weg wie in der Schule:
//   1. Klassenliste (CSV) mit dem Testzugang -> Kartengenerator: einlesen, Bildzeichen zuteilen,
//      PC-Liste verschlüsseln (dieselben Funktionen wie im Kartengenerator, Wegwerf-Schlüssel).
//   2. Desktop-Programm ohne Kamera: Schul-Schlüssel einrichten, PC-Liste mit Lehrkraft-PIN laden.
//   3. Klasse, Name und das richtige Bild antippen -> ByCS-Fenster öffnet sich und meldet an.
// Danach wird abgemeldet und alles geschlossen.
//
// Sicherheitsregeln wie bei live-anmeldung.mjs: genau EIN Anmeldeversuch, nach einem erfolglosen
// Versuch 30 Minuten Pause (gemeinsamer Merkzettel), nichts Geheimes in der Ausgabe.
//
// Aufruf im Ordner desktop/:
//   node test/live-bildzeichen.mjs --trockenlauf               ohne Internet, gegen den Nachbau
//   node test/live-bildzeichen.mjs --wirklich-einmal-anmelden  echtes ByCS, Ziel Lernplattform

import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { neuerSchluessel, schluesselKennung } from '../../shared/bycs-karte.js';
import { erstelleListe } from '../../shared/bycs-liste.js';
import { leseListe, baueKarten, teileBildzeichenZu, kinderFuerPcListe, schreibeCsv } from '../../karten/webapp/js/csv.js';
import { PROJEKT, beendeAlle, pause, starteProgramm, warteBis } from './hilfe.mjs';

const argumente = process.argv.slice(2);
const ECHT = argumente.includes('--wirklich-einmal-anmelden');
const TROCKEN = argumente.includes('--trockenlauf');
const TROTZDEM = argumente.includes('--trotzdem');
const ZUGANGSDATEI = argumente.find((a) => !a.startsWith('--')) ?? path.join(PROJEKT, 'Bycs testzugang.txt');

const SPERRZEIT_MS = 30 * 60 * 1000;
const MERKZETTEL = path.join(tmpdir(), 'bycs-desktop-live-anmeldung.json');
const ENDSTAENDE = ['ANGEMELDET', 'ABGELEHNT', 'FEHLER', 'ZWISCHENSCHRITT'];
const sekunden = (ms) => (ms / 1000).toFixed(1).replace('.', ',');

if (ECHT === TROCKEN) {
  console.log('Bitte genau eine Betriebsart angeben: --trockenlauf oder --wirklich-einmal-anmelden');
  process.exit(2);
}

function liesZugang(datei) {
  let text;
  try { text = readFileSync(datei, 'utf8'); } catch { throw new Error('Die Datei mit den Zugangsdaten konnte nicht gelesen werden.'); }
  const u = text.match(/^\s*Kennung\s*:\s*(.+?)\s*$/im)?.[1];
  const p = text.match(/^\s*Passwort\s*:\s*(.+?)\s*$/im)?.[1];
  if (!u || !p) throw new Error('In der Datei mit den Zugangsdaten fehlen die Zeilen "Kennung: …" und "Passwort: …".');
  return { u, p };
}

if (ECHT && !TROTZDEM) {
  let letzter = null;
  try { letzter = JSON.parse(readFileSync(MERKZETTEL, 'utf8')); } catch { /* kein Merkzettel */ }
  const alter = letzter ? Date.now() - Number(letzter.zeit) : Infinity;
  if (letzter && letzter.ergebnis !== 'ANGEMELDET' && alter >= 0 && alter < SPERRZEIT_MS) {
    console.log(`Der letzte echte Versuch vor ${Math.round(alter / 60000)} Minuten endete mit "${String(letzter.ergebnis).slice(0, 30)}".`);
    console.log('Zum Schutz vor einer Kontosperre wird jetzt kein weiterer Versuch gestartet.');
    process.exit(3);
  }
}

const geheim = [];
const entschaerfe = (text) => geheim.reduce((t, wert) => (wert ? t.split(wert).join('***') : t), String(text));

let ergebnis = 'ABBRUCH';
let ausgang = 1;
try {
  const zugang = TROCKEN ? { u: 'max.muster', p: 'Geheim-1234' } : liesZugang(ZUGANGSDATEI);
  geheim.push(zugang.u, zugang.p, encodeURIComponent(zugang.u), encodeURIComponent(zugang.p));
  const PIN = '480613';

  console.log(ECHT
    ? 'ECHTE Probe-Anmeldung mit Bildzeichen über das Desktop-Programm – Ziel: ByCS-Lernplattform'
    : 'Trockenlauf mit Bildzeichen über das Desktop-Programm – ohne Internet, gegen den Nachbau');
  console.log('Es gibt genau EINEN Anmeldeversuch. Alle Fenster bleiben unsichtbar.');

  // 1. Kartengenerator: Klassenliste wie von der Lehrkraft (ohne Bildzeichen-Spalte) -> PC-Liste
  const csv = schreibeCsv([
    ['Vorname', 'Nachname', 'Klasse', 'Kennung', 'Passwort'],
    ['Probe', 'Kind', 'Test', zugang.u, zugang.p],
  ]);
  const gelesen = leseListe(new TextEncoder().encode(`\uFEFF${csv}`));
  if (!gelesen.sicher) throw new Error(`Die Liste wurde nicht sicher erkannt: ${gelesen.gruende.join(' ')}`);
  const karten = baueKarten(gelesen.zeilen, gelesen.kopfIndex, gelesen.zuordnung);
  if (karten.length !== 1 || karten[0].fehler.length) throw new Error('Die Zeile mit dem Testzugang hat Fehler.');
  teileBildzeichenZu(karten);
  const { kinder } = kinderFuerPcListe(karten);
  if (kinder.length !== 1) throw new Error('Das Kind kam nicht in die PC-Liste.');
  const bild = kinder[0].bild;
  const schluessel = neuerSchluessel();
  geheim.push(schluessel);
  const liste = await erstelleListe(kinder, schluessel);
  geheim.push(liste);
  console.log(`… PC-Liste wie im Kartengenerator erstellt (1 Kind, Wegwerf-Schlüssel ${await schluesselKennung(schluessel)})`);

  // 2. Programm ohne Kamera, Schlüssel und Liste einrichten
  const lauf = await starteProgramm({ echtesNetz: ECHT, umgebung: { BYCS_TEST_KAMERA_ANZAHL: '0' } });
  const mitNetz = await lauf.haupt(() => globalThis.__bycsTest.echtesNetz === true);
  if (mitNetz !== ECHT) throw new Error('Die Betriebsart des Programms passt nicht zum Aufruf – Abbruch vor jeder Anmeldung.');
  console.log(`… Programm gestartet (${ECHT ? 'mit echtem Internet' : 'ohne Internet'}, ohne Kamera, eigener Datenordner)`);
  await lauf.haupt(({ app }) => {
    globalThis.__bycsLive = { formulare: 0, sonstige: 0 };
    app.on('session-created', (sitzung) => {
      sitzung.webRequest.onBeforeRequest({ urls: ['https://auth.bycs.de/*'] }, (e, weiter) => {
        if (e.method === 'POST') {
          if (e.resourceType === 'mainFrame') globalThis.__bycsLive.formulare += 1;
          else globalThis.__bycsLive.sonstige += 1;
        }
        weiter({});
      });
    });
  });

  const { start } = lauf;
  await lauf.richteSchluesselEin(schluessel);
  const geladen = await start.evaluate(([t, p]) => window.bycs.listeLaden(t, 'ersetzen', p, p), [liste, PIN]);
  if (!geladen?.ok) throw new Error(`Die PC-Liste wurde nicht geladen: ${entschaerfe(geladen?.meldung)}`);
  await start.evaluate(() => window.bycs.lehrkraftAbmelden());
  console.log('… Schlüssel eingerichtet, PC-Liste mit Lehrkraft-PIN geladen');

  // 3. Wie das Kind: Klasse, Name, Bild antippen
  await start.reload();
  await start.waitForFunction(() => document.body.dataset.ansicht && document.body.dataset.ansicht !== 'laden', null, { timeout: 15_000 });
  if (await start.isVisible('#knopf-bildzeichen')) await start.click('#knopf-bildzeichen');
  await warteBis(() => start.evaluate(() => document.body.dataset.ansicht === 'bildzeichen'), { was: 'Bildzeichen-Ansicht' });
  if (await start.evaluate(() => document.body.dataset.bzSchritt === 'klasse')) {
    await start.click('#bz-klassen button[data-wert="Test"]');
  }
  await warteBis(() => start.evaluate(() => document.body.dataset.bzSchritt === 'name'), { was: 'Namensauswahl' });
  await start.locator('#bz-namen').getByRole('button', { name: 'Probe Kind', exact: true }).click();
  await warteBis(() => start.evaluate(() => document.body.dataset.bzSchritt === 'bild'), { was: 'Bildauswahl' });
  const beginn = Date.now();
  await start.click(`#bz-raster button[data-nr="${bild}"]`);
  console.log('… Klasse, Name und Bild angetippt – das ByCS-Fenster lädt');

  let stand;
  for (;;) {
    stand = await lauf.anmeldung();
    if (ENDSTAENDE.includes(stand.phase) || Date.now() - beginn > 90_000) break;
    await pause(200);
  }
  const dauer = Date.now() - beginn;
  if (stand.phase === 'ANGEMELDET') await pause(2500);
  stand = await lauf.anmeldung();
  ergebnis = stand.offen ? stand.phase : 'FENSTER_GESCHLOSSEN';

  const fenster = await lauf.haupt(() => {
    const f = globalThis.__bycsTest.teile.anmeldung.aktuellesFenster();
    if (!f || f.isDestroyed()) return null;
    let ort = '(unbekannt)';
    try { const u = new URL(f.webContents.getURL()); ort = u.host + u.pathname; } catch { /* unbekannt */ }
    return { ort, titel: f.webContents.getTitle() };
  });
  const einblick = await lauf.einblick();
  const { formulare: gezaehlt, sonstige } = await lauf.haupt(() => ({ ...globalThis.__bycsLive }));

  console.log('');
  console.log(`Ergebnis: ${ergebnis}`);
  console.log(`  Meldung im Startfenster: ${entschaerfe(stand.meldung)}`);
  if (fenster) console.log(`  Seite im ByCS-Fenster:   ${fenster.ort}  („${entschaerfe(fenster.titel).slice(0, 80)}“)`);
  console.log(`  Dauer:                   ${sekunden(dauer)} s vom Antippen des Bildes bis zum Ergebnis`);
  console.log(`  Anmeldeformular abgeschickt: ${gezaehlt} Mal${sonstige ? `; sonstige Sendungen: ${sonstige}` : ''}`);
  console.log(`  Zugangsdaten noch im Arbeitsspeicher der Anmeldung: ${einblick?.datenImSpeicher ? 'JA (unerwartet)' : 'nein'}`);

  if ((await lauf.anmeldung()).offen) await lauf.abmelden();
  console.log('… abgemeldet: ByCS-Fenster geschlossen, Daten der Sitzung gelöscht');
  await lauf.beende();

  const sauber = ergebnis === 'ANGEMELDET' && gezaehlt === 1 && !einblick?.datenImSpeicher;
  ausgang = sauber ? 0 : 1;
  console.log('');
  console.log(sauber ? 'PROBE BESTANDEN' : 'PROBE NICHT BESTANDEN – es wird bewusst KEIN zweiter Versuch gestartet.');
} catch (fehler) {
  console.log(`ABBRUCH: ${entschaerfe(String(fehler?.message ?? fehler).split('\n')[0])}`);
  ausgang = 1;
} finally {
  await beendeAlle();
  if (ECHT) {
    try { writeFileSync(MERKZETTEL, JSON.stringify({ zeit: Date.now(), ergebnis })); } catch { /* kein Merkzettel */ }
  }
}
process.exit(ausgang);
