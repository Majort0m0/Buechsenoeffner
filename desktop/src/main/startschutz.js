// Startschutz für das fertige Programm.
//
// Ein normaler Start (Doppelklick, Startmenü, Dock) übergibt dem Programm keine Zusatz-Schalter.
// Bestimmte Chromium-/Electron-Schalter würden es aber erlauben, das Programm von außen zu
// beobachten oder umzuleiten – etwa einen Debugger anzuschließen und dabei die Anmeldung mitzulesen,
// den Netzverkehr über einen fremden Rechner zu leiten oder Zertifikatsfehler zu übergehen. Wer
// unter demselben Benutzerkonto eine Verknüpfung mit solchen Schaltern anlegt, könnte so die
// Passwörter aller Kinder einsammeln, die danach ihre Karte zeigen.
//
// Deshalb: Ist das Programm fertig gebaut und kommt einer dieser Schalter (oder eine der genannten
// Umgebungsvariablen) vor, beendet es sich sofort – bevor ein Fenster, eine Sitzung oder gar eine
// Karte ins Spiel kommt. Im Projekt (Entwicklung, Tests) gilt das nicht: Dort schließt das
// Testwerkzeug selbst einen Debugger an.
//
// Ohne Electron, damit es sich einzeln testen lässt.

/** Schalter, die das Programm nur mit genau diesem Namen ablehnt. */
const GENAU = new Set([
  'v', 'vmodule', 'debug', 'debug-brk',
  'no-sandbox', 'single-process', 'disable-web-security', 'allow-running-insecure-content',
  'enable-logging', 'log-file', 'log-level',
  'auto-open-devtools-for-tabs', 'custom-devtools-frontend',
  'browser-subprocess-path', 'renderer-cmd-prefix', 'utility-cmd-prefix', 'gpu-launcher',
  'allow-insecure-localhost', 'unsafely-treat-insecure-origin-as-secure', 'user-data-dir',
  'enable-features', 'disable-features', 'enable-blink-features',
]);

/** Schalter, die das Programm ablehnt, wenn ihr Name so beginnt. */
const BEGINNT_MIT = [
  'remote-debugging', 'remote-allow-origins', 'inspect', 'wait-for-debugger',
  'host-rules', 'host-resolver-rules', 'proxy-',
  'ignore-certificate-errors', 'ignore-ssl-errors', 'ssl-key-log', 'log-net-log', 'net-log',
  'js-flags', 'load-extension', 'disable-extensions-except',
  'disable-site-isolation', 'use-fake-', 'use-file-for-fake', 'trace-', 'enable-tracing',
];

/** Diese Namen werden zusätzlich direkt bei Electron nachgefragt. */
const NACHFRAGEN = Object.freeze([
  'remote-debugging-port', 'remote-debugging-pipe', 'remote-debugging-address', 'remote-allow-origins',
  'inspect', 'inspect-brk', 'inspect-port', 'host-rules', 'host-resolver-rules', 'proxy-server', 'proxy-pac-url',
  'ignore-certificate-errors', 'ignore-certificate-errors-spki-list', 'ssl-key-log-file', 'log-net-log',
  'net-log-capture-mode', 'js-flags', 'load-extension', 'disable-extensions-except', 'use-fake-device-for-media-stream',
  'use-fake-ui-for-media-stream', 'use-file-for-fake-video-capture', 'wait-for-debugger', 'auto-open-devtools-for-tabs',
  'renderer-cmd-prefix', 'browser-subprocess-path', 'disable-web-security',
]);

/** Umgebungsvariablen, die Mitschnitte einschalten würden. */
const UMGEBUNG = ['SSLKEYLOGFILE', 'ELECTRON_ENABLE_LOGGING', 'ELECTRON_LOG_FILE', 'ELECTRON_EXTRA_LAUNCH_ARGS'];

/** Ist das ein Schalter, den das fertige Programm nicht annimmt? (Name ohne Striche, beliebige Schreibweise) */
export function istVerbotenerSchalter(name) {
  const n = String(name ?? '').trim().toLowerCase().replace(/_/g, '-');
  if (!n) return false;
  return GENAU.has(n) || BEGINNT_MIT.some((anfang) => n.startsWith(anfang));
}

/**
 * Name eines Schalters in einem Aufruf-Argument, sonst null. Chromium versteht "--name", "-name"
 * und (unter Windows) "/name", jeweils auch mit "=wert".
 */
function schalterName(argument, windows) {
  const text = String(argument ?? '');
  const treffer = text.match(windows ? /^(?:--|-|\/)([^=\s]+)/ : /^(?:--|-)([^=\s]+)/);
  return treffer ? treffer[1] : null;
}

/**
 * Welche unzulässigen Startoptionen liegen vor?
 * @param {{ argumente: string[], hatSchalter?: (name: string) => boolean, umgebung?: Record<string, string|undefined>, windows?: boolean }} a
 *   argumente: die Aufruf-Argumente OHNE das Programm selbst (process.argv.slice(1))
 * @returns {string[]} die Namen (nur Namen, nie Werte) – leer, wenn alles in Ordnung ist
 */
export function unzulaessigeStartoptionen({ argumente = [], hatSchalter = () => false, umgebung = {}, windows = false }) {
  const gefunden = new Set();
  for (const argument of argumente) {
    if (argument === '--') break; // danach folgen keine Schalter mehr
    const name = schalterName(argument, windows);
    if (name && istVerbotenerSchalter(name)) gefunden.add(name.toLowerCase());
  }
  // Zusätzlich: was Electron selbst als Schalter erkannt hat (falls ein Schalter auf anderem Weg
  // hineinkam). Nur Schalter, die Electron beim Start nie von sich aus setzt.
  for (const name of NACHFRAGEN) {
    let da = false;
    try { da = hatSchalter(name) === true; } catch { da = false; }
    if (da) gefunden.add(name);
  }
  for (const name of UMGEBUNG) {
    if (typeof umgebung[name] === 'string' && umgebung[name] !== '') gefunden.add(name);
  }
  return [...gefunden].sort();
}

/** Meldung (deutsch) für den Fall, dass das Programm deshalb nicht startet. Nennt nur Namen. */
export function startschutzText(namen) {
  return `ByCS Karten-Login wurde mit unzulässigen Zusatz-Einstellungen gestartet (${namen.join(', ')}). `
    + 'Zum Schutz der Zugangsdaten startet das Programm so nicht. Bitte das Programm ganz normal öffnen '
    + '(Doppelklick auf das Programm-Symbol) und, falls es eine veränderte Verknüpfung gibt, diese löschen.';
}
