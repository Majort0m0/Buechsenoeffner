// Selbsttest: Aufruf des Programms mit "--selbsttest".
//
// Prüft, ob alle Teile vorhanden sind, zusammenpassen und ob das Startfenster wirklich lädt – vor
// allem im fertig gebauten Programm. Dabei gilt:
//   - Kein Fenster wird sichtbar (das Startfenster wird unsichtbar geladen und wieder geschlossen).
//   - Es wird nichts aus dem Internet geladen und keine ByCS-Seite geöffnet.
//   - Der Schlüsselbund wird nicht berührt, die Kamera nicht eingeschaltet.
//   - Der echte Datenordner bleibt unberührt: Der Selbsttest arbeitet in einem eigenen, leeren Ordner
//     bei den Zwischendateien des Computers. Ein gerade laufendes Programm wird nicht gestört.
//   - Die Ausgabe enthält nur "in Ordnung"/"FEHLT", keine Inhalte.

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  anmeldeSkript, ANZAHL_BILDZEICHEN, BILDZEICHEN_ORDNER, entschluesseln, fuehreListenZusammen, GEMEINSAM_ORDNER, IM_PROGRAMM_ARCHIV, istListenText,
  LOGIN_HOST, neuerSchluessel, oeffneListe, schluesselKennung, verschluesseln,
} from './gemeinsam.js';

import { startDateien } from './oberflaeche.js';
import { istAnmeldeSeite, START_URL, ZIELE } from './regeln.js';

/**
 * Stellt das Programm auf "Selbsttest" um. Muss vor dem Start von Electron ("ready") geschehen.
 * @param {{ app: import('electron').App, umgebung: object }} abh
 */
export function bereiteSelbsttestVor({ app, umgebung }) {
  const VORSILBE = 'bycs-selbsttest-';
  const loesche = (ordner) => { try { rmSync(ordner, { recursive: true, force: true }); } catch { /* dann eben beim nächsten Mal */ } };
  // Reste früherer Selbsttests wegräumen (nur was älter als zehn Minuten ist – ein gerade laufender
  // zweiter Selbsttest bleibt ungestört). Beim Beenden schreibt Electron noch ein paar winzige
  // Dateien in den Ordner; sie verschwinden deshalb erst hier, beim nächsten Selbsttest.
  try {
    for (const name of readdirSync(tmpdir())) {
      if (!name.startsWith(VORSILBE)) continue;
      const alt = path.join(tmpdir(), name);
      if (Date.now() - statSync(alt).mtimeMs > 10 * 60 * 1000) loesche(alt);
    }
  } catch { /* nicht wichtig */ }
  const ordner = mkdtempSync(path.join(tmpdir(), VORSILBE));
  app.setPath('userData', ordner);
  process.on('exit', () => loesche(ordner));
  app.dock?.hide();

  umgebung.selbsttest = true;
  umgebung.fensterZeigen = false;
  umgebung.sichererSpeicher = null; // der Schlüsselbund wird nicht angefasst
  umgebung.oeffneExtern = async () => {};
  umgebung.kameraErlaubnis = async () => 'denied';
  umgebung.startfensterNachVorn = () => {};
}

const frist = (ms, wert) => new Promise((fertig) => { setTimeout(() => fertig(wert), ms); });

/** Fragt im (unsichtbaren) Startfenster nach, ob die Oberfläche vollständig gestartet ist. */
async function befrageStartfenster(fenster) {
  const skript = `new Promise((fertig) => {
    const beginn = Date.now();
    const sieh = () => {
      const ansicht = (document.body && document.body.dataset.ansicht) || '';
      if ((ansicht && ansicht !== 'laden') || Date.now() - beginn > 10000) {
        fertig({
          adresse: location.href,
          ansicht,
          bruecke: typeof window.bycs,
          leser: typeof window.jsQR,
          knopf: !!document.getElementById('knopf-scannen'),
          node: [typeof window.require, typeof window.process, typeof window.module].join(','),
        });
      } else {
        setTimeout(sieh, 50);
      }
    };
    sieh();
  })`;
  try {
    const wc = fenster.webContents;
    if (wc.isLoading()) await Promise.race([new Promise((fertig) => { wc.once('did-finish-load', fertig); }), frist(15_000)]);
    return (await Promise.race([wc.executeJavaScript(skript), frist(20_000, null)])) ?? {};
  } catch {
    return {};
  }
}

/**
 * @param {{ app: import('electron').App, startFenster?: import('electron').BrowserWindow }} abh
 * @returns {Promise<number>} 0 = alles in Ordnung
 */
export async function selbsttest({ app, startFenster }) {
  const pruefungen = [];
  const pruefe = async (name, funktion) => {
    let ok = false;
    try { ok = (await funktion()) === true; } catch { ok = false; }
    pruefungen.push({ name, ok });
  };
  const ordner = app.getAppPath();

  await pruefe('Kartenformat (verschlüsseln und entschlüsseln)', async () => {
    const schluessel = neuerSchluessel();
    const karte = await verschluesseln({ u: 'selbst.test', p: 'Nur-zur-Probe-1' }, schluessel);
    const daten = await entschluesseln(karte, schluessel);
    return daten.u === 'selbst.test' && daten.p === 'Nur-zur-Probe-1' && /^[0-9A-F]{4}$/.test(await schluesselKennung(schluessel));
  });
  await pruefe('Ausfüll-Regeln', () => {
    const skript = anmeldeSkript('a', 'b');
    return typeof skript === 'string' && skript.includes(LOGIN_HOST) && istAnmeldeSeite(`https://${LOGIN_HOST}/x`) && !istAnmeldeSeite(ZIELE.lernplattform.url);
  });
  await pruefe('PC-Liste für die Bildzeichen-Anmeldung (Format bekannt)', async () => {
    // Eine Liste ohne den passenden Schlüssel wird abgelehnt – mit dem Code des gemeinsamen Formats.
    let code = '';
    try { await oeffneListe('BYCSLISTE1:AAAA', neuerSchluessel()); } catch (e) { code = e.code; }
    return istListenText('BYCSLISTE1:x') && code === 'BESCHAEDIGT' && fuehreListenZusammen([], []).length === 0;
  });
  const bilder = [];
  for (const [adresse, eintrag] of startDateien(ordner)) {
    if (adresse.startsWith('/bildzeichen/')) bilder.push(eintrag);
    else await pruefe(`Oberfläche ${adresse}`, () => statSync(eintrag.pfad).size > 100);
  }
  await pruefe(`Bildzeichen: ${ANZAHL_BILDZEICHEN} Bilder und der Lizenzhinweis`, () => bilder.length === ANZAHL_BILDZEICHEN + 1
    && bilder.every((b) => path.dirname(b.pfad) === BILDZEICHEN_ORDNER && statSync(b.pfad).size > 100)
    && readFileSync(path.join(BILDZEICHEN_ORDNER, 'LIZENZ.txt'), 'utf8').includes('CC BY 4.0'));
  await pruefe('QR-Leser (jsQR)', () => readFileSync(path.join(ordner, 'node_modules', 'jsqr', 'dist', 'jsQR.js'), 'utf8').includes('jsQR'));
  await pruefe('Vorab-Skript des Startfensters', () => existsSync(path.join(ordner, 'src', 'preload', 'start-preload.cjs')));
  if (app.isPackaged) {
    await pruefe('Prüfbetrieb ist im fertigen Programm nicht enthalten', () => !existsSync(path.join(ordner, 'src', 'main', 'testmodus.js')));
    await pruefe('Kartenformat und Ausfüll-Regeln stammen aus dem geschützten Programm-Archiv', () => IM_PROGRAMM_ARCHIV === true && GEMEINSAM_ORDNER === path.join(ordner, 'shared'));
    await pruefe('Bildzeichen stammen aus dem geschützten Programm-Archiv', () => BILDZEICHEN_ORDNER === path.join(ordner, 'shared', 'bildzeichen'));
  }

  if (startFenster && !startFenster.isDestroyed()) {
    const lage = await befrageStartfenster(startFenster);
    // Im leeren Datenordner des Selbsttests gibt es keinen Schlüssel: Die Oberfläche muss danach fragen.
    await pruefe('Startfenster: Oberfläche ist geladen und gestartet', () => lage.adresse === START_URL && lage.ansicht === 'schluessel' && lage.knopf === true);
    await pruefe('Startfenster: Verbindung zum Hauptprogramm', () => lage.bruecke === 'object');
    await pruefe('Startfenster: QR-Leser ist geladen', () => lage.leser === 'function');
    await pruefe('Startfenster: abgeschottet (kein Zugriff auf Node)', () => {
      const e = startFenster.webContents.getLastWebPreferences();
      return lage.node === 'undefined,undefined,undefined' && e.sandbox === true && e.contextIsolation === true && e.nodeIntegration === false;
    });
    await pruefe('Startfenster: bleibt beim Selbsttest unsichtbar', () => startFenster.isVisible() === false);
  }

  const fehler = pruefungen.filter((p) => !p.ok);
  for (const p of pruefungen) console.log(`${p.ok ? 'in Ordnung' : 'FEHLT     '}  ${p.name}`);
  console.log(fehler.length === 0
    ? `SELBSTTEST BESTANDEN (Version ${app.getVersion()}, ${app.isPackaged ? 'fertig gebautes Programm' : 'Entwicklungsstand'}, ${process.platform}/${process.arch})`
    : `SELBSTTEST FEHLGESCHLAGEN (${fehler.length} von ${pruefungen.length} Prüfungen)`);
  return fehler.length === 0 ? 0 : 1;
}
