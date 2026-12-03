// Einstieg der Einzeldatei (ByCS-Kartengenerator.html): dieselbe App wie im Ordner webapp/, nur in einer Datei.
// Gebaut mit "npm run einzeldatei" (tools/einzeldatei.mjs). Die Reihenfolge der beiden Zeilen ist wichtig:
// Zuerst steht der QR-Leser bereit, dann startet die App – sie findet ihn so schon vor und lädt nichts nach.

import './qr-leser.js';
import '../../webapp/js/main.js';
