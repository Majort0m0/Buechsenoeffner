// Prüft, dass die ANLEITUNG.md zum Programm passt: Jede Meldung, die der Kurzbefehl zeigen kann, ist
// dort erklärt, Skript-Vorlage.txt enthält das aktuelle Skript – und nirgends im Ordner steht ein Schlüssel.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { istSchluesselGueltig, neuerSchluessel } from '../../shared/bycs-karte.js';
import { ANLEITUNG_DATEI, SKRIPT_VORLAGE, SKRIPT_VORLAGE_DATEI, skriptVorlage } from '../lib/anleitung-skript.mjs';
import { HINWEIS_OHNE_WEBSEITE, NAME_DES_KURZBEFEHLS } from '../lib/kurzbefehl.mjs';
import { MARKE_KARTE, MARKE_SCHLUESSEL, fertigesSkript, skriptOhneSchluessel } from '../lib/skript.mjs';
import { leseMeldungen } from './hilfen.mjs';

const ORDNER = fileURLToPath(new URL('..', import.meta.url));
const ANLEITUNG = readFileSync(ANLEITUNG_DATEI, 'utf8');
const MELDUNG = leseMeldungen();

test('Anleitung: alle sechs verlangten Teile sind da', () => {
  for (const ueberschrift of [
    /^## 1\. Einmalige Einrichtung$/m,
    /^## 2\. So melden sich die Kinder an \(4 Schritte\)$/m,
    /^## 3\. Notlösung: den Kurzbefehl von Hand bauen$/m,
    /^## 4\. Wenn etwas nicht klappt$/m,
    /^## 5\. Passwort geändert, Karte verloren, iPad weg$/m,
    /^## 6\. Was die Verschlüsselung schützt – und was nicht$/m,
  ]) assert.match(ANLEITUNG, ueberschrift);
  // Die Einstellung, ohne die nichts geht – mit beiden Wegen dorthin
  assert.match(ANLEITUNG, /Einstellungen → Apps → Kurzbefehle → Erweitert → „Ausführen von Skripten erlauben“/);
  assert.match(ANLEITUNG, /Einstellungen → Kurzbefehle → Erweitert/);
  assert.match(ANLEITUNG, /Bezeichnungen können sich von Version zu Version leicht unterscheiden/);
  // Wege auf die iPads
  for (const weg of ['AirDrop', 'iCloud-Link', 'Geräteverwaltung']) assert.ok(ANLEITUNG.includes(weg), weg);
  // Genau vier Schritte für die Kinder
  const schritte = /## 2\. So melden[\s\S]*?\n---/.exec(ANLEITUNG)[0].match(/^\d\. \*\*/gm);
  assert.equal(schritte.length, 4);
  // Der ehrliche Hinweis
  assert.match(ANLEITUNG, /an ein eingerichtetes iPad kommt, kann sich als dieses Kind anmelden/);
  assert.match(ANLEITUNG, /nicht\*\* ausprobiert werden/);
  // Ebenfalls ehrlich benannt: Beim Signieren geht eine Kopie (mit dem Schlüssel) an Apple …
  assert.match(ANLEITUNG, /schickt der Mac eine Kopie des Kurzbefehls an Apple/);
  assert.match(ANLEITUNG, /--ohne-signatur/);
  // Start vom Home-Bildschirm und Kamerawechsel (Wünsche einer Lehrkraft nach dem ersten Versuch am iPad)
  assert.match(ANLEITUNG, /^### 1\.5 Auf Wunsch: auf den Home-Bildschirm legen$/m);
  assert.match(ANLEITUNG, /Dann nimmt das iPad die Frontkamera/);
  // … und der wichtigste Punkt, der ohne iPad nicht geprüft werden konnte.
  assert.match(ANLEITUNG, /\*\*Der wichtigste Punkt:\*\* ob „Foto aufnehmen“ aus dem Teilen-Menü von Safari heraus die Kamera öffnet/);
  assert.ok(ANLEITUNG.includes(NAME_DES_KURZBEFEHLS));
});

test('Anleitung: beginnt mit einer Kurzfassung, die auf eine Bildschirmseite passt', () => {
  const zeilen = ANLEITUNG.split('\n');
  const anfang = zeilen.indexOf('## Kurzfassung');
  assert.ok(anfang > 0 && anfang <= 10, 'die Kurzfassung steht ganz oben, gleich nach der Einleitung');
  const ende = zeilen.indexOf('---', anfang);
  assert.ok(ende > anfang, 'die Kurzfassung endet mit einer Trennlinie');
  assert.ok(ende < zeilen.indexOf('**Inhalt**') && ende < zeilen.findIndex((z) => z.startsWith('## 1. ')), 'sie steht vor dem Inhaltsverzeichnis und vor Abschnitt 1');
  const kurz = zeilen.slice(anfang, ende);
  const text = kurz.join('\n');
  // Eine Bildschirmseite: wenige Zeilen, keine überlangen Zeilen, kein Programmtext, keine Tabelle.
  assert.ok(kurz.length <= 36, `höchstens 36 Zeilen (es sind ${kurz.length})`);
  assert.ok(text.length <= 2200, `höchstens 2200 Zeichen (es sind ${text.length})`);
  assert.ok(!text.includes('```') && !/^\|/m.test(text));
  // Die drei Teile: am Mac bauen (3 Schritte), iPad einrichten (3 Schritte), Kinder melden sich an (4 Schritte).
  assert.deepEqual(text.match(/^\d\. /gm), ['1. ', '2. ', '3. ', '1. ', '2. ', '3. ', '1. ', '2. ', '3. ', '4. ']);
  for (const stichwort of [
    'Kurzbefehl bauen.command', `${NAME_DES_KURZBEFEHLS}.shortcut`, 'Kurzbefehl hinzufügen',
    'Einstellungen → Apps → Kurzbefehle → Erweitert → „Ausführen von Skripten erlauben“', 'Immer erlauben',
    'lernplattform.bycs.de', 'Teilen', 'Karte vor die Kamera',
    'Erst mit einem einzigen iPad testen', 'enthält den Schul-Schlüssel',
  ]) assert.ok(text.includes(stichwort), `in der Kurzfassung fehlt: ${stichwort}`);
  // Sie verweist auf die ausführlichen Abschnitte, statt sie zu wiederholen.
  for (const verweis of ['Abschnitt 1.1', 'Abschnitte 1.2 bis 1.4', 'Abschnitt 2', 'Abschnitt 3', 'Abschnitt 4', 'Abschnitt 7']) assert.ok(text.includes(verweis), verweis);
});

test('Anleitung: jede Meldung des Kurzbefehls ist wortgleich aufgeführt und erklärt', () => {
  const tabelle = /### Meldungen des Kurzbefehls([\s\S]*?)### Meldungen des iPads/.exec(ANLEITUNG)[1];
  const zeilen = tabelle.split('\n').filter((z) => z.startsWith('| „'));
  for (const [name, text] of [...Object.entries(MELDUNG), ['HINWEIS_OHNE_WEBSEITE', HINWEIS_OHNE_WEBSEITE]]) {
    const zeile = zeilen.find((z) => z.startsWith(`| „${text}“`));
    assert.ok(zeile, `Die Meldung ${name} fehlt in der Anleitung (oder ihr Wortlaut weicht ab).`);
    const spalten = zeile.split(' | ');
    assert.equal(spalten.length, 3, `Zeile zu ${name} hat drei Spalten`);
    assert.ok(spalten[1].length > 20 && spalten[2].length > 10, `Zu ${name} stehen Bedeutung und Abhilfe da.`);
  }
  assert.equal(zeilen.length, Object.keys(MELDUNG).length + 1, 'in der Tabelle steht keine Meldung, die es nicht (mehr) gibt');
});

test('Anleitung: das Bau-Programm verweist auf den richtigen Abschnitt', () => {
  const bau = readFileSync(path.join(ORDNER, 'build-kurzbefehl.mjs'), 'utf8');
  assert.match(bau, /ANLEITUNG\.md, Abschnitt 3/);
  assert.match(ANLEITUNG, /^## 3\. Notlösung/m);
  // Die Namen der Dateien in der Anleitung sind die, die das Bau-Programm wirklich erzeugt.
  for (const name of [`${NAME_DES_KURZBEFEHLS}.shortcut`, `${NAME_DES_KURZBEFEHLS}-Skript.txt`, `unsigniert/${NAME_DES_KURZBEFEHLS}.shortcut`]) assert.ok(ANLEITUNG.includes(name), name);
  // Die Marken, nach denen die Anleitung suchen lässt, gibt es im Skript wirklich.
  for (const marke of [MARKE_KARTE, MARKE_SCHLUESSEL]) assert.ok(ANLEITUNG.includes(`\`${marke}\``), marke);
});

test('Skript-Vorlage.txt enthält das aktuelle Skript ohne Schlüssel (sonst: npm run anleitung), und die Anleitung verweist darauf', () => {
  assert.equal(readFileSync(SKRIPT_VORLAGE_DATEI, 'utf8'), skriptVorlage(), 'Skript-Vorlage.txt ist veraltet. Bitte „npm run anleitung“ im Ordner kurzbefehl ausführen.');
  assert.ok(ANLEITUNG.includes(`[\`${SKRIPT_VORLAGE}\`](${SKRIPT_VORLAGE})`));

  const ohne = skriptOhneSchluessel();
  assert.ok(!/[^\x00-\x7f]/.test(ohne), 'nur ASCII');
  assert.equal(ohne.split(MARKE_KARTE).length - 1, 1);
  assert.equal(ohne.split(MARKE_SCHLUESSEL).length - 1, 1);
  assert.doesNotThrow(() => new Function('completion', ohne));
  // Wer den Schlüssel von Hand einsetzt, bekommt dasselbe Programm wie beim Bau am Mac (bis auf die Kopfzeilen).
  const schluessel = neuerSchluessel();
  const ohneKopf = (text) => text.split('\n').filter((zeile) => !zeile.startsWith('//')).join('\n');
  assert.equal(ohneKopf(ohne.replace(MARKE_SCHLUESSEL, schluessel)), ohneKopf(fertigesSkript(schluessel)));
});

test('im ganzen Ordner steht nirgends ein Schul-Schlüssel (außer in dist/, das nie weitergegeben wird)', () => {
  const funde = [];
  const besuche = (ordner) => {
    for (const name of readdirSync(ordner)) {
      if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
      const pfad = path.join(ordner, name);
      if (statSync(pfad).isDirectory()) { besuche(pfad); continue; }
      if (!/\.(mjs|js|md|json|txt|command)$/.test(name)) continue;
      // Die Prüfsummen der Entwickler-Pakete in package-lock.json sehen stückweise wie Schlüssel aus.
      const text = name === 'package-lock.json' ? readFileSync(pfad, 'utf8').replace(/^\s*"integrity": "sha512-[A-Za-z0-9+/=]+",?$/gm, '') : readFileSync(pfad, 'utf8');
      for (const kandidat of text.match(/(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g) ?? []) {
        // Wörter aus Buchstaben und Unterstrichen (Namen im Programm) sind keine Schlüssel.
        if (istSchluesselGueltig(kandidat) && /[0-9]/.test(kandidat) && /[a-z]/.test(kandidat) && /[A-Z]/.test(kandidat)) funde.push(path.relative(ORDNER, pfad));
      }
    }
  };
  besuche(ORDNER);
  assert.deepEqual(funde, []);
  // .gitignore hält die fertigen Dateien aus einem Repository heraus.
  const ignoriert = readFileSync(path.join(ORDNER, '.gitignore'), 'utf8');
  assert.match(ignoriert, /^dist\/\*$/m);
  assert.match(ignoriert, /^\*\.shortcut$/m);
});
