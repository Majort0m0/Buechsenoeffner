// Der QR-Leser (jsQR, Apache-Lizenz 2.0) ist in der Einzeldatei eingebaut. Die App (webapp/js/scanner.js) sucht ihn
// unter globalThis.jsQR – genau dort, wo ihn in der Web-App die nachgeladene Datei vendor/jsQR.js ablegt.
// Es wird also nichts nachgeladen.

import jsQR from '../../webapp/vendor/jsQR.js';

globalThis.jsQR = jsQR;
