// Einstieg des Kartengenerators: prüft die Voraussetzungen, verbindet die fünf Bereiche der Seite
// (Schul-Schlüssel, Einzelne Karte, Klassenliste, Drucken, Karte prüfen) und schaltet zwischen ihnen um.
//
// Hier wird nichts gespeichert, gesendet oder protokolliert.

import { $, $$ } from './hilfen.js';
import { ladeGespeichertenSchluessel } from './schluessel.js';
import * as uiSchluessel from './ui-schluessel.js';
import * as uiEinzel from './ui-einzel.js';
import * as uiListe from './ui-liste.js';
import * as uiDruck from './ui-druck.js';
import * as uiPruefen from './ui-pruefen.js';

/** Muss zur Angabe in package.json passen (ein Test vergleicht beide). */
export const VERSION = '1.0.0';

const BEREICHE = ['schluessel', 'einzeln', 'liste', 'drucken', 'pruefen'];

/** Zu einem Bereich wechseln. */
function geheZu(name, { fokus = false, nachOben = true } = {}) {
  if (!BEREICHE.includes(name)) return;
  for (const bereich of BEREICHE) {
    const aktiv = bereich === name;
    const reiter = $(`#reiter-${bereich}`);
    reiter.setAttribute('aria-selected', String(aktiv));
    reiter.tabIndex = aktiv ? 0 : -1;
    $(`#tab-${bereich}`).hidden = !aktiv;
  }
  document.body.dataset.tab = name;
  // Der Bereich steht (ohne jeden Inhalt) hinter dem # in der Adresse – so landet man nach dem Neuladen wieder dort.
  try { history.replaceState(null, '', `#${name}`); } catch { /* nicht überall erlaubt, nicht wichtig */ }
  if (fokus) $(`#reiter-${name}`).focus();
  if (nachOben) window.scrollTo(0, 0);
  document.dispatchEvent(new CustomEvent('reiterwechsel', { detail: name }));
}

function verbindeReiter() {
  const leiste = $('.reiter');
  for (const bereich of BEREICHE) {
    $(`#reiter-${bereich}`).addEventListener('click', () => geheZu(bereich, { nachOben: false }));
  }
  // Pfeiltasten wechseln zwischen den Reitern (übliche Bedienung für Tastatur und Vorlese-Programme)
  leiste.addEventListener('keydown', (e) => {
    const aktuell = BEREICHE.indexOf(document.body.dataset.tab);
    let ziel = -1;
    if (e.key === 'ArrowRight') ziel = (aktuell + 1) % BEREICHE.length;
    else if (e.key === 'ArrowLeft') ziel = (aktuell - 1 + BEREICHE.length) % BEREICHE.length;
    else if (e.key === 'Home') ziel = 0;
    else if (e.key === 'End') ziel = BEREICHE.length - 1;
    if (ziel === -1) return;
    e.preventDefault();
    geheZu(BEREICHE[ziel], { fokus: true, nachOben: false });
  });
  // Verweise im Text: <button data-gehe-zu="liste">
  for (const knopf of $$('[data-gehe-zu]')) {
    knopf.addEventListener('click', () => geheZu(knopf.dataset.geheZu));
  }
}

/** Die Meldung "startet nicht" mit einem passenden Text sofort zeigen. */
function zeigeStartproblem(titel, absaetze) {
  const kasten = $('#startmeldung');
  if (!kasten) return;
  const kopf = document.createElement('h1');
  kopf.textContent = titel;
  kasten.replaceChildren(kopf, ...absaetze.map((text) => {
    const p = document.createElement('p');
    p.textContent = text;
    return p;
  }));
  kasten.classList.add('sofort');
  document.documentElement.dataset.app = 'gesperrt';
}

async function starte() {
  // Nicht eingebettet in einer fremden Seite laufen: Dort könnte man der Lehrkraft Klicks unterschieben.
  // (Der mitgelieferte Server verbietet das Einbetten ohnehin; auf anderen Webservern sorgt diese Prüfung dafür.)
  if (window.top !== window.self) {
    zeigeStartproblem('Bitte in einem eigenen Fenster öffnen', [
      'Der Kartengenerator läuft aus Sicherheitsgründen nicht, wenn er in eine andere Seite eingebettet ist.',
      'So geht es: Öffnen Sie die Adresse des Kartengenerators direkt in einem eigenen Fenster oder Tab des Browsers.',
    ]);
    return;
  }

  // Verschlüsseln kann der Browser nur in einer "sicheren Umgebung": https://, oder dieser Computer selbst (127.0.0.1).
  if (!globalThis.isSecureContext || !globalThis.crypto || !globalThis.crypto.subtle) {
    zeigeStartproblem('Diese Adresse ist nicht geschützt', [
      'Der Kartengenerator verschlüsselt Zugangsdaten. Das erlaubt der Browser nur, wenn die Adresse oben mit https:// beginnt – oder wenn die Seite auf diesem Computer selbst läuft.',
      'So geht es: Starten Sie den Kartengenerator am Mac mit „Kartengenerator starten.command“ oder unter Windows mit „Kartengenerator starten.bat“. Oder bitten Sie die Person, die den Webserver betreut, die Seite über https:// bereitzustellen.',
    ]);
    return;
  }

  verbindeReiter();
  uiSchluessel.init({ geheZu });
  uiEinzel.init({ geheZu, fuegeZurListeHinzu: uiListe.fuegeKarteHinzu });
  uiListe.init({ geheZu });
  uiDruck.init();
  uiPruefen.init();

  // Einen früher ausdrücklich im Browser abgelegten Schul-Schlüssel wieder laden (nur auf dem eigenen Computer) –
  // und deutlich sagen, welcher es ist, damit ein untergeschobener Schlüssel auffällt.
  if (await ladeGespeichertenSchluessel()) uiSchluessel.meldeAusBrowserGeladen();

  const version = $('#app-version');
  if (version) version.textContent = `· Version ${VERSION}`;

  // Bereich aus der Adresse (#drucken …); sonst geht es beim Schul-Schlüssel los.
  const gewuenscht = location.hash.slice(1);
  geheZu(BEREICHE.includes(gewuenscht) ? gewuenscht : 'schluessel');

  $('#startmeldung')?.remove();
  document.documentElement.dataset.app = 'bereit';
}

starte().catch(() => {
  // Bewusst ohne Einzelheiten: In einer Fehlermeldung könnten sonst Inhalte landen, die niemand sehen soll.
  zeigeStartproblem('Der Kartengenerator konnte nicht starten', [
    'Bitte laden Sie die Seite neu. Hilft das nicht, verwenden Sie einen aktuellen Browser (Safari, Chrome, Edge oder Firefox).',
  ]);
});
