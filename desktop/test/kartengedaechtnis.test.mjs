// Gedächtnis für abgelehnte Karten (src/main/kartengedaechtnis.js) – ohne Electron geprüft.
// Im echten Programm prüft das programm.test.mjs ("eine abgelehnte Karte …").

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { erstelleKartenGedaechtnis } from '../src/main/kartengedaechtnis.js';
import { DESKTOP } from './hilfe.mjs';

const MAX = Object.freeze({ u: 'max.muster', p: 'Geheim-1234' });

test('Eine abgelehnte Karte bleibt gemerkt – auch neu gedruckt; mit geändertem Passwort zählt sie als neue Karte', () => {
  const g = erstelleKartenGedaechtnis();
  const m = g.merkmal(MAX);
  assert.equal(g.istAbgelehnt(m), false);
  g.merkeAbgelehnt(m);
  assert.equal(g.istAbgelehnt(m), true);
  assert.equal(g.istAbgelehnt(g.merkmal({ u: MAX.u, p: MAX.p })), true, 'dieselben Zugangsdaten (z. B. neu gedruckte Karte)');
  assert.equal(g.istAbgelehnt(g.merkmal({ u: MAX.u, p: 'Neues-Passwort-1' })), false, 'neues Passwort = neue Karte');
  assert.equal(g.istAbgelehnt(g.merkmal({ u: 'erika.beispiel', p: MAX.p })), false);
  assert.equal(g.anzahlAbgelehnt(), 1);
});

test('Der Fingerabdruck verrät nichts: kein Klartext, kein einfacher Hash, nach jedem Programmstart ein anderer', () => {
  const g1 = erstelleKartenGedaechtnis();
  const g2 = erstelleKartenGedaechtnis();
  const m1 = g1.merkmal(MAX);
  assert.equal(m1, g1.merkmal(MAX), 'innerhalb einer Programmsitzung gleich');
  assert.notEqual(m1, g2.merkmal(MAX), 'neuer Zufallsschlüssel bei jedem Start');
  assert.ok(!m1.includes(MAX.u) && !m1.includes(MAX.p));
  // Trennung von Kennung und Passwort ist eindeutig
  assert.notEqual(g1.merkmal({ u: 'ab', p: 'c' }), g1.merkmal({ u: 'a', p: 'bc' }));
  // ein neues Gedächtnis (= Programmneustart) kennt die alte Ablehnung nicht
  g1.merkeAbgelehnt(m1);
  assert.equal(g2.istAbgelehnt(g2.merkmal(MAX)), false);
});

test('Das Gedächtnis schreibt nichts auf die Festplatte und gibt nichts aus', () => {
  const quelltext = readFileSync(path.join(DESKTOP, 'src', 'main', 'kartengedaechtnis.js'), 'utf8');
  const code = quelltext.split('\n').filter((z) => !z.trim().startsWith('//')).join('\n');
  assert.deepEqual([...code.matchAll(/^import .* from '([^']+)';$/gm)].map((t) => t[1]), ['node:crypto']);
  assert.ok(!/console\.|process\.std|writeFile|localStorage/.test(code));
  // und es wächst nicht unbegrenzt
  const g = erstelleKartenGedaechtnis();
  for (let i = 0; i < 1100; i++) g.merkeAbgelehnt(g.merkmal({ u: `k${i}`, p: 'x' }));
  assert.equal(g.anzahlAbgelehnt(), 1000);
  assert.equal(g.istAbgelehnt(g.merkmal({ u: 'k1099', p: 'x' })), true, 'die zuletzt abgelehnten bleiben gemerkt');
});
