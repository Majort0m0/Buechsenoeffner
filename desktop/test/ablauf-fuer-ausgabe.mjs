// Hilfsablauf für test/ausgabe.test.mjs – wird dort als eigener Prozess gestartet.
//
// Er spielt einen kompletten Unterrichts-Ablauf im Prüfbetrieb durch (Schlüssel einrichten, anmelden,
// abmelden, abgelehnte Anmeldung, Neustart mit gespeichertem Schlüssel). Der aufrufende Test liest
// ALLES mit, was dabei auf die Konsole geschrieben wird, und sucht darin nach den geheimen Werten.
//
// Aufruf: node ablauf-fuer-ausgabe.mjs <Datei mit den geheimen Werten (JSON)> <Datenordner>

import { readFileSync } from 'node:fs';

import { verschluesseln } from '../../shared/bycs-karte.js';
import { starteProgramm, warteBis } from './hilfe.mjs';

const [, , geheimDatei, datenOrdner] = process.argv;
const { schluessel, daten } = JSON.parse(readFileSync(geheimDatei, 'utf8'));

let lauf;
try {
  // --- erster Start: Schlüssel einrichten, anmelden, abmelden, abgelehnte Anmeldung ---
  lauf = await starteProgramm({ datenOrdner });
  await lauf.start.fill('#eingabe-schluessel', schluessel);
  await lauf.start.click('#knopf-schluessel-ok');
  await lauf.start.waitForFunction(() => document.body.dataset.ansicht === 'bereit');

  await lauf.scanne(await verschluesseln(daten, schluessel));
  await lauf.wartePhase('ANGEMELDET');
  const seite = await warteBis(() => lauf.bycsFenster(), { was: 'ByCS-Fenster' });
  // Erst wenn die Seite nach der Anmeldung wirklich da ist – mitten im Seitenwechsel ginge der Aufruf verloren.
  await seite.waitForSelector('#angekommen');
  await seite.evaluate(() => console.log('Meldung aus der ByCS-Seite'));
  await lauf.abmelden();

  await lauf.setzeSzenario({ nachAbsenden: 'FALSCH' });
  await lauf.scanne(await verschluesseln(daten, schluessel));
  await lauf.wartePhase('ABGELEHNT');
  await lauf.abmelden();
  // dieselbe (abgelehnte) Karte noch einmal: wird bis zum Programmende nicht angenommen
  if ((await lauf.scanne(await verschluesseln(daten, schluessel))).art !== 'GESPERRT') throw new Error('abgelehnte Karte wurde erneut angenommen');

  // eine Karte, die nicht passt, und ein fremder QR-Code
  await lauf.scanne(`${(await verschluesseln(daten, schluessel)).slice(0, -4)}`);
  await lauf.scanne('https://example.org/kein-bycs');
  await lauf.start.evaluate(() => console.log('Meldung aus dem Startfenster'));
  await lauf.beende();

  // --- zweiter Start: der Schlüssel kommt jetzt aus dem Speicher; die Ablehnung von vorhin ist vergessen ---
  lauf = await starteProgramm({ datenOrdner });
  if (!(await lauf.stand()).schluessel.vorhanden) throw new Error('Schlüssel wurde nicht geladen');
  await lauf.setzeSzenario({});
  await lauf.scanne(await verschluesseln(daten, schluessel));
  await lauf.wartePhase('ANGEMELDET');
  await lauf.beende();
  console.log('ABLAUF FERTIG');
} catch (fehler) {
  console.log(`ABLAUF FEHLGESCHLAGEN: ${String(fehler?.message).split('\n')[0]}`);
  await lauf?.beende();
  process.exitCode = 1;
}
