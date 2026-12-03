// Liefert die eigene Oberfläche (das Startfenster) aus – über die programmeigene Adresse
// bycs-app://start/… . Ausgeliefert wird ausschließlich eine feste Liste von Dateien aus dem
// Programm selbst; aus dem Internet wird für die Oberfläche nichts geladen. Dazu gehören die 50
// Bildzeichen (SVG, aus shared/bildzeichen/ – im fertigen Programm aus dem Programm-Archiv) samt
// ihrem Lizenzhinweis; das Startfenster zeigt sie nur als Bild (<img>).

import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { BILDZEICHEN, BILDZEICHEN_ORDNER } from './gemeinsam.js';
import { START_HOST, START_SCHEMA } from './regeln.js';

/**
 * Was die Oberfläche darf: eigene Skripte und Gestaltung, sonst nichts – insbesondere keine
 * Verbindungen ins Netz, keine eingebetteten Seiten, kein nachgeladener oder eingefügter Code.
 */
export const INHALTS_RICHTLINIE = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "media-src 'self' mediastream:",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** Die feste Liste: Adresse in der Oberfläche -> Datei im Programm. */
export function startDateien(appOrdner) {
  const datei = (...teile) => path.join(appOrdner, ...teile);
  return new Map([
    ['/index.html', { pfad: datei('src', 'renderer', 'index.html'), typ: 'text/html; charset=utf-8' }],
    ['/start.css', { pfad: datei('src', 'renderer', 'start.css'), typ: 'text/css; charset=utf-8' }],
    ['/start.js', { pfad: datei('src', 'renderer', 'start.js'), typ: 'text/javascript; charset=utf-8' }],
    ['/qr-leser.js', { pfad: datei('src', 'renderer', 'qr-leser.js'), typ: 'text/javascript; charset=utf-8' }],
    // QR-Leser "jsQR" (Apache-2.0), mit npm installiert und unverändert mitgeliefert
    ['/vendor/jsQR.js', { pfad: datei('node_modules', 'jsqr', 'dist', 'jsQR.js'), typ: 'text/javascript; charset=utf-8' }],
    // die 50 Bildzeichen (Twemoji, CC BY 4.0) und der Lizenzhinweis dazu
    ...BILDZEICHEN.map((b) => [`/bildzeichen/${b.datei}`, { pfad: path.join(BILDZEICHEN_ORDNER, b.datei), typ: 'image/svg+xml' }]),
    ['/bildzeichen/LIZENZ.txt', { pfad: path.join(BILDZEICHEN_ORDNER, 'LIZENZ.txt'), typ: 'text/plain; charset=utf-8' }],
  ]);
}

/** Meldet das Schema an. Muss VOR dem Start von Electron ("ready") aufgerufen werden. */
export function meldeStartSchemaAn(protocol) {
  protocol.registerSchemesAsPrivileged([
    { scheme: START_SCHEMA, privileges: { standard: true, secure: true } },
  ]);
}

/** Beantwortet Anfragen an bycs-app://start/… aus der festen Liste. */
export function bedieneStartSchema(ses, appOrdner) {
  const dateien = startDateien(appOrdner);
  const nichtGefunden = () => new Response('Nicht gefunden', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });

  ses.protocol.handle(START_SCHEMA, async (request) => {
    let url;
    try { url = new URL(request.url); } catch { return nichtGefunden(); }
    if (request.method !== 'GET' || url.host !== START_HOST) return nichtGefunden();
    const eintrag = dateien.get(url.pathname);
    if (!eintrag) return nichtGefunden();
    try {
      const inhalt = await readFile(eintrag.pfad);
      return new Response(inhalt, {
        status: 200,
        headers: {
          'content-type': eintrag.typ,
          'content-security-policy': INHALTS_RICHTLINIE,
          'x-content-type-options': 'nosniff',
          'cache-control': 'no-store',
        },
      });
    } catch {
      return nichtGefunden();
    }
  });
}
