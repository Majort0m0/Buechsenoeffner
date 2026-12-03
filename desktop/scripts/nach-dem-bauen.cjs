// Räumt nach dem Bauen im Ordner release/ auf. Übrig bleiben nur die fertigen Programme und die
// Ordner, aus denen sie gepackt wurden. Entfernt werden:
//   - Hilfsdateien, die nur für automatische Updates gedacht wären (dieses Programm aktualisiert
//     sich nicht selbst): *.blockmap, latest*.yml
//   - Arbeitsdateien des Bau-Werkzeugs: builder-debug.yml (enthält Ordnernamen dieses Computers),
//     builder-effective-config.yaml und die Zwischenordner für das Programm-Symbol (.icon-…)

const { readdir, rm } = require('node:fs/promises');
const path = require('node:path');

const UEBERFLUESSIG = [/\.blockmap$/, /^latest.*\.yml$/, /^builder-debug\.yml$/, /^builder-effective-config\.yaml$/, /^\.icon-[a-z]+$/];

exports.default = async function nachDemBauen(ergebnis) {
  const ordner = ergebnis.outDir;
  for (const name of await readdir(ordner)) {
    if (UEBERFLUESSIG.some((muster) => muster.test(name))) {
      await rm(path.join(ordner, name), { recursive: true, force: true });
    }
  }
  return [];
};
