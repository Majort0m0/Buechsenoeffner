// Die Menüleiste – deutsch und bewusst knapp.
//
// Absichtlich NICHT enthalten:
//   - "Neu laden": Ein erneutes Laden direkt nach einer abgelehnten Anmeldung würde die Zugangsdaten
//     ein zweites Mal abschicken (Gefahr einer Kontosperre).
//   - Entwicklerwerkzeuge.

/**
 * @param {object} abh
 * @param {typeof import('electron').Menu} abh.Menu
 * @param {typeof import('electron').BrowserWindow} abh.BrowserWindow
 * @param {string} abh.name Name des Programms
 * @param {string} abh.plattform
 * @param {() => void} abh.abmelden
 * @param {() => void} [abh.lehrkraft] öffnet im Startfenster den Lehrkraft-Bereich (PIN-Abfrage)
 * @param {(fenster: object) => boolean} abh.istByCSFenster
 */
export function erstelleMenue({ Menu, BrowserWindow, name, plattform, abmelden, lehrkraft = () => {}, istByCSFenster }) {
  const mac = plattform === 'darwin';

  const imByCSFenster = (aktion) => () => {
    const fenster = BrowserWindow.getFocusedWindow();
    if (!fenster || fenster.isDestroyed() || !istByCSFenster(fenster)) return;
    const verlauf = fenster.webContents.navigationHistory;
    if (aktion === 'zurueck' && verlauf.canGoBack()) verlauf.goBack();
    if (aktion === 'vor' && verlauf.canGoForward()) verlauf.goForward();
  };

  const vorlage = [
    ...(mac ? [{
      label: name,
      submenu: [
        { role: 'about', label: `Über ${name}` },
        { type: 'separator' },
        { role: 'hide', label: `${name} ausblenden` },
        { role: 'hideOthers', label: 'Andere ausblenden' },
        { role: 'unhide', label: 'Alle einblenden' },
        { type: 'separator' },
        { role: 'quit', label: `${name} beenden` },
      ],
    }] : []),
    {
      label: mac ? 'Ablage' : 'Datei',
      submenu: [
        { label: 'Abmelden / Nächste Karte', accelerator: 'CmdOrCtrl+L', click: () => abmelden() },
        { type: 'separator' },
        { label: 'Lehrkraft-Bereich …', click: () => lehrkraft() },
        { type: 'separator' },
        mac ? { role: 'close', label: 'Fenster schließen' } : { role: 'quit', label: 'Beenden' },
      ],
    },
    {
      label: 'Bearbeiten',
      submenu: [
        { role: 'undo', label: 'Widerrufen' },
        { role: 'redo', label: 'Wiederholen' },
        { type: 'separator' },
        { role: 'cut', label: 'Ausschneiden' },
        { role: 'copy', label: 'Kopieren' },
        { role: 'paste', label: 'Einsetzen' },
        { role: 'selectAll', label: 'Alles auswählen' },
      ],
    },
    {
      label: 'Darstellung',
      submenu: [
        { label: 'Zurück', accelerator: mac ? 'Cmd+[' : 'Alt+Left', click: imByCSFenster('zurueck') },
        { label: 'Vorwärts', accelerator: mac ? 'Cmd+]' : 'Alt+Right', click: imByCSFenster('vor') },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Originalgröße' },
        { role: 'zoomIn', label: 'Vergrößern' },
        { role: 'zoomOut', label: 'Verkleinern' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Vollbild' },
      ],
    },
    {
      label: 'Fenster',
      submenu: [
        { role: 'minimize', label: 'Im Dock ablegen' },
        ...(mac ? [{ role: 'zoom', label: 'Zoomen' }, { type: 'separator' }, { role: 'front', label: 'Alle nach vorne bringen' }] : []),
      ],
    },
  ];
  if (!mac) vorlage[vorlage.length - 1].submenu[0].label = 'Minimieren';

  return Menu.buildFromTemplate(vorlage);
}
