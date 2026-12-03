// EINE echte Probe-Anmeldung über das Desktop-Programm – für die abschließende Prüfung von Hand.
//
// ACHTUNG: Mit --wirklich-einmal-anmelden spricht dieses Skript mit dem ECHTEN ByCS und meldet den
// Testzugang wirklich an. Es gehört NICHT zu den automatischen Tests ("npm test" führt es nie aus).
//
// Was geschieht: Das Programm startet im Prüfbetrieb (unsichtbare Fenster, eigener Datenordner, der
// Schlüsselbund bleibt unberührt) – aber mit echtem Internet. Mit einem Wegwerf-Schlüssel wird eine
// Karte für den Testzugang erzeugt und so gemeldet, als hätte die Kamera sie gelesen. Ab da läuft
// genau der Weg wie im Unterricht: entschlüsseln, ByCS-Fenster öffnen, Anmeldeseite einmal ausfüllen.
// Am Ende wird abgemeldet und alles geschlossen.
//
// Sicherheitsregeln:
//   - Pro Aufruf gibt es genau EINEN Anmeldeversuch (das Programm füllt pro Karte höchstens einmal aus).
//   - War der letzte echte Versuch erfolglos, verweigert das Skript 30 Minuten lang einen weiteren
//     (Schutz vor einer Kontosperre). Nur mit --trotzdem lässt sich das übergehen.
//   - Zugangsdaten, Karte und Schlüssel werden nie ausgegeben.
//
// Aufruf im Ordner desktop/:
//   node test/live-anmeldung.mjs --trockenlauf                          ohne Internet, gegen den Nachbau
//   node test/live-anmeldung.mjs --trockenlauf-abgelehnt                 ohne Internet, Nachbau lehnt ab
//   node test/live-anmeldung.mjs --wirklich-einmal-anmelden              echtes ByCS, Ziel Lernplattform
//   node test/live-anmeldung.mjs --wirklich-einmal-anmelden --portal     echtes ByCS, Ziel Portal
// Zusätze:  --bild=/pfad/bild.png   Bild des ByCS-Fensters nach dem Ergebnis speichern
//           "/pfad/zugang.txt"      Datei mit den Zeilen "Kennung: …" und "Passwort: …"
//                                   (ohne Angabe: "Bycs testzugang.txt" im Projektordner)

import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { neuerSchluessel, schluesselKennung, verschluesseln } from '../../shared/bycs-karte.js';
import { PROJEKT, beendeAlle, pause, starteProgramm } from './hilfe.mjs';

const argumente = process.argv.slice(2);
const ECHT = argumente.includes('--wirklich-einmal-anmelden');
const TROCKEN_ABGELEHNT = argumente.includes('--trockenlauf-abgelehnt');
const TROCKEN = argumente.includes('--trockenlauf') || TROCKEN_ABGELEHNT;
const PORTAL = argumente.includes('--portal');
const TROTZDEM = argumente.includes('--trotzdem');
const BILD = argumente.find((a) => a.startsWith('--bild='))?.slice('--bild='.length);
const ZUGANGSDATEI = argumente.find((a) => !a.startsWith('--')) ?? path.join(PROJEKT, 'Bycs testzugang.txt');

const SPERRZEIT_MS = 30 * 60 * 1000;
const MERKZETTEL = path.join(tmpdir(), 'bycs-desktop-live-anmeldung.json');
const ENDSTAENDE = ['ANGEMELDET', 'ABGELEHNT', 'FEHLER', 'ZWISCHENSCHRITT'];
const sekunden = (ms) => (ms / 1000).toFixed(1).replace('.', ',');

if (ECHT === TROCKEN) {
  console.log('Bitte genau eine Betriebsart angeben:');
  console.log('  --trockenlauf                 ohne Internet, gegen den Nachbau der Anmeldeseite');
  console.log('  --wirklich-einmal-anmelden    EINE echte Anmeldung des Testzugangs bei ByCS');
  process.exit(2);
}

/** Gleiche Schreibweise wie in login-test.mjs: Zeilen "Kennung: …" und "Passwort: …". */
function liesZugang(datei) {
  let text;
  try { text = readFileSync(datei, 'utf8'); } catch { throw new Error('Die Datei mit den Zugangsdaten konnte nicht gelesen werden.'); }
  const u = text.match(/^\s*Kennung\s*:\s*(.+?)\s*$/im)?.[1];
  const p = text.match(/^\s*Passwort\s*:\s*(.+?)\s*$/im)?.[1];
  if (!u || !p) throw new Error('In der Datei mit den Zugangsdaten fehlen die Zeilen "Kennung: …" und "Passwort: …".');
  return { u, p };
}

function letzterVersuch() {
  try { return JSON.parse(readFileSync(MERKZETTEL, 'utf8')); } catch { return null; }
}

if (ECHT && !TROTZDEM) {
  const letzter = letzterVersuch();
  const alter = letzter ? Date.now() - Number(letzter.zeit) : Infinity;
  if (letzter && letzter.ergebnis !== 'ANGEMELDET' && alter >= 0 && alter < SPERRZEIT_MS) {
    console.log(`Der letzte echte Versuch vor ${Math.round(alter / 60000)} Minuten endete mit "${String(letzter.ergebnis).slice(0, 30)}".`);
    console.log('Zum Schutz vor einer Kontosperre wird jetzt kein weiterer Versuch gestartet.');
    console.log('Bitte erst die Ursache klären. (Übergehen nur bewusst mit dem Zusatz --trotzdem.)');
    process.exit(3);
  }
}

/** Nichts Geheimes in Meldungen – auch nicht in unerwarteten Fehlertexten. */
const geheim = [];
const entschaerfe = (text) => geheim.reduce((t, wert) => (wert ? t.split(wert).join('***') : t), String(text));

let ergebnis = 'ABBRUCH';
let ausgang = 1;
try {
  const zugang = TROCKEN ? { u: 'max.muster', p: 'Geheim-1234' } : liesZugang(ZUGANGSDATEI);
  geheim.push(zugang.u, zugang.p, encodeURIComponent(zugang.u), encodeURIComponent(zugang.p));

  console.log(ECHT
    ? `ECHTE Probe-Anmeldung über das Desktop-Programm – Ziel: ${PORTAL ? 'ByCS-Portal' : 'ByCS-Lernplattform'}`
    : 'Trockenlauf über das Desktop-Programm – ohne Internet, gegen den Nachbau der Anmeldeseite');
  console.log('Es gibt genau EINEN Anmeldeversuch. Alle Fenster bleiben unsichtbar.');

  const lauf = await starteProgramm({ echtesNetz: ECHT });
  const mitNetz = await lauf.haupt(() => globalThis.__bycsTest.echtesNetz === true);
  if (mitNetz !== ECHT) throw new Error('Die Betriebsart des Programms passt nicht zum Aufruf – Abbruch vor jeder Anmeldung.');
  console.log(`… Programm gestartet (${ECHT ? 'mit echtem Internet' : 'ohne Internet'}, eigener Datenordner, Schlüsselbund unberührt)`);

  // Mitzählen, wie oft etwas an den Anmeldedienst abgeschickt wird (nur die Anzahl, keine Inhalte):
  // "formulare" = abgeschickte Formulare (Seitenwechsel), "sonstige" = was die Seite sonst noch sendet.
  await lauf.haupt(({ app }) => {
    globalThis.__bycsLive = { formulare: 0, sonstige: 0 };
    app.on('session-created', (sitzung) => {
      sitzung.webRequest.onBeforeRequest({ urls: ['https://auth.bycs.de/*'] }, (einzelheiten, weiter) => {
        if (einzelheiten.method === 'POST') {
          if (einzelheiten.resourceType === 'mainFrame') globalThis.__bycsLive.formulare += 1;
          else globalThis.__bycsLive.sonstige += 1;
        }
        weiter({});
      });
    });
  });
  if (TROCKEN_ABGELEHNT) await lauf.setzeSzenario({ nachAbsenden: 'FALSCH' });

  const schluessel = neuerSchluessel();
  geheim.push(schluessel);
  await lauf.richteSchluesselEin(schluessel);
  if (PORTAL) {
    const gesetzt = await lauf.start.evaluate(() => window.bycs.zielSetzen('portal'));
    if (!gesetzt?.ok) throw new Error('Das Ziel "Portal" ließ sich nicht einstellen.');
  }
  const karte = await verschluesseln(zugang, schluessel);
  geheim.push(karte);
  console.log(`… Karte erzeugt (Wegwerf-Schlüssel mit der Kennung ${await schluesselKennung(schluessel)}), ${karte.length} Zeichen`);

  const beginn = Date.now();
  const antwort = await lauf.scanne(karte);
  if (antwort?.art !== 'KARTE') throw new Error(`Das Programm hat die Karte nicht angenommen (${String(antwort?.art)}).`);
  console.log('… Karte gemeldet, das ByCS-Fenster lädt');

  let stand;
  for (;;) {
    stand = await lauf.anmeldung();
    if (ENDSTAENDE.includes(stand.phase) || !stand.offen || Date.now() - beginn > 90_000) break;
    await pause(200);
  }
  const dauer = Date.now() - beginn;
  if (stand.phase === 'ANGEMELDET') await pause(2500); // spätere Weiterleitungen abwarten
  stand = await lauf.anmeldung();
  ergebnis = stand.offen ? stand.phase : 'FENSTER_GESCHLOSSEN';

  const fenster = await lauf.haupt(() => {
    const f = globalThis.__bycsTest.teile.anmeldung.aktuellesFenster();
    if (!f || f.isDestroyed()) return null;
    let ort = '(unbekannt)';
    try { const u = new URL(f.webContents.getURL()); ort = u.host + u.pathname; } catch { /* bleibt unbekannt */ }
    return { ort, titel: f.webContents.getTitle() };
  });
  const einblick = await lauf.einblick();
  const { formulare: gezaehlt, sonstige } = await lauf.haupt(() => ({ ...globalThis.__bycsLive }));
  const imNachbau = TROCKEN ? (await lauf.abgeschickt()).length : null;

  console.log('');
  console.log(`Ergebnis: ${ergebnis}`);
  console.log(`  Meldung im Startfenster: ${entschaerfe(stand.meldung)}`);
  if (fenster) console.log(`  Seite im ByCS-Fenster:   ${fenster.ort}  („${entschaerfe(fenster.titel).slice(0, 80)}“)`);
  console.log(`  Dauer:                   ${sekunden(dauer)} s vom Melden der Karte bis zum Ergebnis`);
  console.log(`  Anmeldeformular abgeschickt: ${gezaehlt} Mal${imNachbau === null ? '' : ` (im Nachbau gezählt: ${imNachbau})`}${sonstige ? `; sonstige Sendungen der Seite an den Anmeldedienst: ${sonstige}` : ''}`);
  console.log(`  Zugangsdaten noch im Arbeitsspeicher der Anmeldung: ${einblick?.datenImSpeicher ? 'JA (unerwartet)' : 'nein'}`);
  if (!ENDSTAENDE.includes(ergebnis)) {
    console.log('  Hinweis: Innerhalb von 90 Sekunden wurde kein Endstand erreicht. Ist die Anmeldeseite nicht von');
    console.log('  selbst erschienen, wurde auch nichts ausgefüllt.');
  }

  if (BILD && fenster) {
    const seite = lauf.bycsFenster();
    try {
      await seite.screenshot({ path: BILD, timeout: 15_000 });
      console.log(`  Bild gespeichert:        ${BILD}`);
    } catch {
      console.log('  Das Bild konnte nicht gespeichert werden.');
    }
  }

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
    try { writeFileSync(MERKZETTEL, JSON.stringify({ zeit: Date.now(), ergebnis })); } catch { /* dann gibt es eben keinen Merkzettel */ }
  }
}
process.exit(ausgang);
