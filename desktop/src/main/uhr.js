// Wartezeiten (Sperre nach falscher PIN oder falschen Bildzeichen), die sich nicht einfach durch
// Verstellen der Computer-Uhr oder durch einen Neustart des Programms abkürzen lassen.
//
//   - Solange das Programm läuft, zählt nur die gleichmäßig laufende Uhr des Programms
//     (performance.now). Sie kümmert sich nicht um die Uhrzeit des Computers: Wer die Uhr vorstellt,
//     verkürzt damit keine laufende Wartezeit.
//   - Für einen Neustart wird die RESTZEIT gespeichert (nicht ein Endzeitpunkt) und dazu die
//     Uhrzeit des Speicherns. Beim nächsten Start wird die seitdem vergangene Zeit abgezogen – aber
//     nur, wenn die Uhr des Computers vorwärts gelaufen ist. Wurde sie zurückgestellt, zählt die
//     Pause gar nicht; die Wartezeit wird dadurch nie kürzer.
//
// Grenze (ehrlich): Wer das Programm beendet, die Computer-Uhr VORstellt und das Programm neu
// startet, verkürzt eine Wartezeit. Unter Windows und macOS braucht man zum Verstellen der Uhr
// normalerweise Administrator-Rechte. Die dauerhafte Sperre nach zu vielen Fehlversuchen hängt
// ohnehin nicht an der Uhr.

/**
 * @param {{ mono?: () => number, wand?: () => number }} [quellen] nur für Prüfungen austauschbar
 */
export function erstelleUhr({ mono = () => performance.now(), wand = () => Date.now() } = {}) {
  return {
    /** Gleichmäßig laufende Zeit dieses Programmlaufs in Millisekunden. */
    jetzt: () => mono(),

    /** Wie lange bis `ende` (gleichmäßige Zeit) noch zu warten ist – 0, wenn vorbei. */
    restMs: (ende) => (Number.isFinite(ende) && ende > 0 ? Math.max(0, Math.ceil(ende - mono())) : 0),

    /** Ende einer Wartezeit, die jetzt beginnt. */
    endeIn: (ms) => mono() + Math.max(0, ms),

    /** Speicherbare Form einer laufenden Wartezeit – oder null, wenn sie vorbei ist. */
    alsSpeicher(ende) {
      const rest = Number.isFinite(ende) && ende > 0 ? Math.ceil(ende - mono()) : 0;
      return rest > 0 ? { restMs: rest, um: wand() } : null;
    },

    /**
     * Ende (gleichmäßige Zeit) einer gespeicherten Wartezeit. Nie länger als `hoechstensMs`
     * (so kann auch eine veränderte Datei keine ewige Wartezeit erzeugen).
     */
    ausSpeicher(gespeichert, hoechstensMs) {
      if (!gespeichert || typeof gespeichert !== 'object') return 0;
      const rest = Number(gespeichert.restMs);
      const um = Number(gespeichert.um);
      if (!Number.isFinite(rest) || rest <= 0 || !Number.isFinite(um)) return 0;
      let vergangen = wand() - um;
      if (!(vergangen > 0)) vergangen = 0; // Uhr zurückgestellt: die Pause zählt nicht
      const bleibt = Math.min(rest, hoechstensMs) - vergangen;
      return bleibt > 0 ? mono() + bleibt : 0;
    },
  };
}

/** "noch 4 Minuten" / "noch 1 Minute" / "noch 30 Sekunden" */
export function restText(ms) {
  const sekunden = Math.max(1, Math.ceil(ms / 1000));
  if (sekunden === 1) return 'noch 1 Sekunde';
  if (sekunden < 60) return `noch ${sekunden} Sekunden`;
  const minuten = Math.ceil(sekunden / 60);
  return minuten === 1 ? 'noch 1 Minute' : `noch ${minuten} Minuten`;
}
