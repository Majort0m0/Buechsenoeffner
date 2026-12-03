// Startwache: merkt, wenn die App nicht starten kann, und zeigt dann sofort die passende Anleitung.
//
// Das ist absichtlich ein einfaches, "klassisches" Skript (kein Modul, nur alte Sprachmittel):
// Es läuft auch dort, wo der Browser die Bausteine der App nicht lädt – zum Beispiel, wenn die Seite
// direkt als Datei geöffnet wurde (file://) – und auch in Browsern, die für die App zu alt sind.
// Es speichert, sendet und protokolliert nichts.
(function () {
  'use strict';
  var wurzel = document.documentElement;
  // 'datei' = direkt als Datei geöffnet; 'netz' = über einen Webserver geöffnet, aber nicht vollständig geladen
  var art = location.protocol === 'file:' ? 'datei' : 'netz';

  function melde() {
    if (wurzel.getAttribute('data-app')) return; // die App läuft bereits (oder hat selbst etwas gemeldet)
    wurzel.setAttribute('data-start', art);
  }

  // 1. Ein Baustein der App konnte nicht geladen werden (Ereignis am <script>-Element) oder
  // 2. ein Baustein ließ sich nicht ausführen, etwa in einem zu alten Browser (Ereignis am Fenster).
  window.addEventListener('error', function (ereignis) {
    var ziel = ereignis.target;
    if (ziel === window || (ziel && ziel.tagName === 'SCRIPT')) melde();
  }, true);

  // 3. Es passiert gar nichts (Verbindung hängt): nach einer Viertelminute nachfragen.
  setTimeout(melde, 15000);
})();
