// Kleiner Webserver für den Kartengenerator – nur für diesen Computer.
//
// Er liefert ausschließlich die Dateien aus dem Ordner "webapp" aus und ist nur unter 127.0.0.1
// erreichbar, also nicht aus dem Schulnetz oder dem Internet. Er speichert und protokolliert nichts.
//
// Start von Hand:   node server.mjs            (Adresse wird angezeigt)
//                   node server.mjs --oeffnen  (öffnet zusätzlich den Browser)
//                   node server.mjs --port 9000
// Beenden:          Strg+C oder das Fenster schließen.
//
// Braucht nur Node.js (ab Version 18), keine weiteren Pakete.

import { createServer, get } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { basename, extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

export const HOST = '127.0.0.1';
/** Fester Port: Ein im Browser gespeicherter Schul-Schlüssel gehört zu genau dieser Adresse. */
export const STANDARD_PORT = 8642;
export const WEBAPP_ORDNER = fileURLToPath(new URL('./webapp/', import.meta.url));
const KENNZEICHEN = 'bycs-kartengenerator';

const DATEITYPEN = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
};

/** Dieselben Regeln wie im <meta>-Tag der Seite; frame-ancestors lässt sich nur hier (als Kopfzeile) setzen. */
export const INHALTSREGELN = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; media-src 'none'; "
  + "manifest-src 'self'; worker-src 'none'; connect-src 'none'; font-src 'none'; object-src 'none'; frame-src 'none'; "
  + "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function kopfzeilen(typ, laenge) {
  return {
    'Content-Type': typ,
    'Content-Length': String(laenge),
    'Cache-Control': 'no-store',
    'Content-Security-Policy': INHALTSREGELN,
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), display-capture=()',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Kartengenerator': KENNZEICHEN,
  };
}

function antworte(res, status, text, nurKopf = false) {
  const inhalt = Buffer.from(`${text}\n`, 'utf8');
  res.writeHead(status, kopfzeilen('text/plain; charset=utf-8', inhalt.length));
  res.end(nurKopf ? undefined : inhalt);
}

/** Anfrage-Pfad in einen Dateipfad innerhalb des Ordners übersetzen – oder null, wenn er nicht erlaubt ist. */
export function dateiPfad(wurzel, anfrageUrl) {
  let pfad;
  try {
    pfad = decodeURIComponent(new URL(anfrageUrl, 'http://lokal').pathname);
  } catch {
    return null;
  }
  if (pfad.includes('\0') || pfad.includes('\\')) return null;
  const teile = pfad.split('/').filter((t) => t !== '');
  // keine Ausflüge nach oben, keine versteckten Dateien
  if (teile.some((t) => t === '..' || t.startsWith('.'))) return null;
  if (pfad.endsWith('/') || teile.length === 0) teile.push('index.html');
  if (!(extname(teile[teile.length - 1]).toLowerCase() in DATEITYPEN)) return null;
  const basis = wurzel.endsWith(sep) ? wurzel : wurzel + sep;
  const ziel = join(basis, ...teile);
  return ziel.startsWith(basis) ? ziel : null;
}

function bearbeite(wurzel, erlaubteHosts) {
  return async (req, res) => {
    const nurKopf = req.method === 'HEAD';
    try {
      // Nur Aufrufe, die wirklich an diesen Computer gerichtet sind (Schutz vor umgebogenen Internet-Adressen).
      if (!erlaubteHosts().has(String(req.headers.host ?? '').toLowerCase())) return antworte(res, 403, 'Nicht erlaubt.', nurKopf);
      if (req.method !== 'GET' && !nurKopf) return antworte(res, 405, 'Nicht erlaubt.', nurKopf);
      const pfad = dateiPfad(wurzel, req.url ?? '/');
      if (!pfad) return antworte(res, 404, 'Diese Datei gibt es nicht.', nurKopf);
      let info;
      try { info = await stat(pfad); } catch { info = null; }
      if (!info || !info.isFile()) return antworte(res, 404, 'Diese Datei gibt es nicht.', nurKopf);
      const inhalt = await readFile(pfad);
      res.writeHead(200, kopfzeilen(DATEITYPEN[extname(pfad).toLowerCase()], inhalt.length));
      res.end(nurKopf ? undefined : inhalt);
    } catch {
      if (!res.headersSent) antworte(res, 500, 'Die Datei konnte nicht gelesen werden.', nurKopf);
      else res.end();
    }
  };
}

/**
 * Server starten.
 * @param {{port?:number, wurzel?:string}} [opt] port 0 = irgendein freier Port (für die Tests)
 * @returns {Promise<{port:number, url:string, adresse:string, schliessen:()=>Promise<void>}>}
 */
export function starteServer({ port = STANDARD_PORT, wurzel = WEBAPP_ORDNER } = {}) {
  return new Promise((fertig, gescheitert) => {
    let hosts = new Set();
    const server = createServer(bearbeite(wurzel, () => hosts));
    server.once('error', gescheitert);
    server.listen({ port, host: HOST, exclusive: true }, () => {
      server.off('error', gescheitert);
      const { port: echterPort, address } = server.address();
      hosts = new Set([`${HOST}:${echterPort}`, `localhost:${echterPort}`]);
      fertig({
        port: echterPort,
        adresse: address,
        url: `http://${HOST}:${echterPort}/`,
        schliessen: () => new Promise((zu) => {
          server.close(() => zu());
          if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
        }),
      });
    });
  });
}

/** Läuft unter diesem Port schon ein Kartengenerator (z. B. nach einem zweiten Doppelklick)? */
function laeuftSchon(port) {
  return new Promise((antwort) => {
    const anfrage = get({ host: HOST, port, path: '/', timeout: 1500 }, (res) => {
      res.resume();
      antwort(res.headers['x-kartengenerator'] === KENNZEICHEN);
    });
    anfrage.on('timeout', () => { anfrage.destroy(); antwort(false); });
    anfrage.on('error', () => antwort(false));
  });
}

function oeffneBrowser(url) {
  const [befehl, argumente] = process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
      : ['xdg-open', [url]];
  try {
    const kind = spawn(befehl, argumente, { stdio: 'ignore', detached: true, windowsHide: true });
    kind.on('error', () => {});
    kind.unref();
  } catch { /* dann eben von Hand öffnen – die Adresse steht im Fenster */ }
}

async function hauptprogramm(argumente) {
  const oeffnen = argumente.includes('--oeffnen');
  const portAngabe = argumente.indexOf('--port');
  const wunschPort = portAngabe === -1 ? STANDARD_PORT : Number(argumente[portAngabe + 1]);
  if (!Number.isInteger(wunschPort) || wunschPort < 1024 || wunschPort > 65535) {
    console.error('Bitte nach --port eine Zahl zwischen 1024 und 65535 angeben.');
    return 2;
  }

  let laufend = null;
  for (let port = wunschPort; port < wunschPort + 10 && !laufend; port++) {
    try {
      laufend = await starteServer({ port });
    } catch (fehler) {
      if (!fehler || fehler.code !== 'EADDRINUSE') {
        console.error('Der Kartengenerator konnte nicht gestartet werden.');
        return 1;
      }
      if (await laeuftSchon(port)) {
        const url = `http://${HOST}:${port}/`;
        console.log(`Der Kartengenerator läuft bereits: ${url}`);
        if (oeffnen) oeffneBrowser(url);
        return 0;
      }
    }
  }
  if (!laufend) {
    console.error(`Es wurde kein freier Anschluss gefunden (versucht: ${wunschPort} bis ${wunschPort + 9}).`);
    return 1;
  }

  console.log('');
  console.log('  Der Kartengenerator läuft.');
  console.log('');
  console.log(`  Adresse:  ${laufend.url}`);
  console.log('');
  console.log('  Die Seite ist nur auf diesem Computer erreichbar – nicht aus dem Schulnetz oder dem Internet.');
  if (laufend.port !== wunschPort) {
    console.log(`  Hinweis: Der übliche Anschluss ${wunschPort} war belegt. Ein im Browser gespeicherter Schul-Schlüssel`);
    console.log('  gehört zur üblichen Adresse und muss hier bei Bedarf neu geladen werden.');
  }
  console.log('  Zum Beenden: dieses Fenster schließen (oder Strg+C drücken).');
  console.log('');
  if (oeffnen) oeffneBrowser(laufend.url);

  const beende = () => { laufend.schliessen().then(() => process.exit(0)); };
  process.on('SIGINT', beende);
  process.on('SIGTERM', beende);
  return null; // läuft weiter
}

// Nur wenn diese Datei selbst gestartet wurde (nicht, wenn ein Test sie einbindet)
const selbstGestartet = (() => {
  const gestartet = process.argv[1];
  if (!gestartet) return false;
  try {
    if (realpathSync(gestartet) === realpathSync(fileURLToPath(import.meta.url))) return true;
  } catch { /* weiter mit dem Sicherheitsnetz */ }
  // Sicherheitsnetz für ungewöhnliche Pfade (Netzlaufwerke, Verknüpfungen, andere Schreibweise des Laufwerks):
  // Lässt sich der Pfad nicht sicher vergleichen, genügt der Dateiname. Sonst würde ein Doppelklick auf die
  // Start-Datei nichts tun und das Fenster sich kommentarlos schließen.
  return basename(gestartet).toLowerCase() === 'server.mjs';
})();
if (selbstGestartet) {
  hauptprogramm(process.argv.slice(2)).then((code) => { if (code !== null) process.exit(code); });
}
