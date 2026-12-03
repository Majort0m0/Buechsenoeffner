// Tests für das Skript des Kurzbefehls (bycs-login-kurzbefehl.js) in echten Browser-Engines.
//
// WebKit ist die Engine von Safari auf dem iPad; Chromium läuft zur Gegenprobe mit.
// Kein Test berührt den echten ByCS-Server (siehe hilfen.mjs). Zugangsdaten und Schlüssel sind erfunden.

import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { crc32, deflateSync } from 'node:zlib';
import { chromium, webkit } from 'playwright';

import { PREFIX, neuerSchluessel, schluesselKennung, verschluesseln, toBase64Url, fromBase64Url } from '../../shared/bycs-karte.js';
import { anmeldeSkript } from '../../shared/login-fill.js';
import { MARKE_KARTE, MARKE_SCHLUESSEL, setzeKarteEin } from '../lib/skript.mjs';
import { oeffneFotolabor } from './fotolabor.mjs';
import { ACTION_OK, FIXTURE, KOPFZEILEN_DER_ANMELDESEITE, LOGIN_URL, base64WieKurzbefehle, fertigesSkript, leseMeldungen, oeffneSeite, schluesselMitKennung, skriptNachFoto, vorlageMitSchluessel, vorlageOhneSchluessel } from './hilfen.mjs';

const MELDUNG = leseMeldungen();
const SCHLUESSEL = neuerSchluessel();
const SKRIPT = fertigesSkript(SCHLUESSEL);
const KENNUNG = 'max.muster';
const PASSWORT = 'Geheim-1234';

// Alles, was nie in einer Rückmeldung, in der Konsole oder in einer Adresse auftauchen darf.
const geheimnisse = new Set([SCHLUESSEL]);
// (Sehr kurze Werte wie die Kennung "a" bleiben außen vor – die kämen zufällig in jedem Satz vor.)
const merke = (...werte) => { for (const w of werte) if (String(w).length >= 6) geheimnisse.add(w); };
merke(KENNUNG, PASSWORT);

function pruefeKeineGeheimnisse(texte, wo) {
  for (const text of texte) {
    for (const geheim of geheimnisse) {
      assert.ok(!String(text).includes(geheim), `${wo} enthält ein Geheimnis (Zugangsdaten oder Schlüssel)`);
    }
  }
}

/** Ein einfarbiges PNG beliebiger Größe – als Datei winzig, als Bild riesig. */
function einfarbigesPng(breite, hoehe) {
  const block = (art, daten) => {
    const inhalt = Buffer.concat([Buffer.from(art, 'latin1'), daten]);
    const laenge = Buffer.alloc(4); laenge.writeUInt32BE(daten.length);
    const summe = Buffer.alloc(4); summe.writeUInt32BE(crc32(inhalt));
    return Buffer.concat([laenge, inhalt, summe]);
  };
  const kopf = Buffer.alloc(13);
  kopf.writeUInt32BE(breite, 0); kopf.writeUInt32BE(hoehe, 4);
  kopf[8] = 8; // 8 Bit je Bildpunkt, Graustufen
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), block('IHDR', kopf), block('IDAT', deflateSync(Buffer.alloc((breite + 1) * hoehe))), block('IEND', Buffer.alloc(0))]);
}

for (const [name, engine] of [['WebKit (wie Safari)', webkit], ['Chromium', chromium]]) {
  describe(name, () => {
    let browser;
    let labor;
    before(async () => { browser = await engine.launch(); labor = await oeffneFotolabor(browser); });
    after(async () => { await labor?.schliesse(); await browser?.close(); });

    /** Foto einer Karte, auf der `text` als QR-Code steht. */
    const fotoVon = (text, szene) => labor.foto(text, szene);

    // Ein vollständiger Lauf: Seite öffnen, Karte mit dem Inhalt `gescannt` fotografieren (oder ein fertiges
    // Foto nehmen), Skript wie in Kurzbefehle ausführen.
    const lauf = async ({ gescannt, foto = null, szene = {}, skript = SKRIPT, url = LOGIN_URL, seite = {}, umbruch = 'None', fertigesSkriptText = null }) => {
      const bild = fertigesSkriptText === null ? foto ?? await fotoVon(gescannt, szene) : null;
      const s = await oeffneSeite(browser, url, seite);
      try {
        const erg = await s.fuehreAus(fertigesSkriptText ?? skriptNachFoto(skript, bild, umbruch));
        const feld = async (wahl) => s.page.inputValue(wahl, { timeout: 500 }).catch(() => null);
        const felder = s.gesendet.length ? null : { kennung: await feld('#input-username'), passwort: await feld('#input-password') };
        pruefeKeineGeheimnisse(erg.texte, 'Die Rückmeldung');
        assert.equal(erg.seiten.length, erg.aufrufe, 'zu jeder Rückmeldung gehört ein Abbild der Seite');
        pruefeKeineGeheimnisse(erg.seiten.map((seite) => JSON.stringify(seite)), 'Was die Kurzbefehle-App von der Seite mitnimmt');
        // Auch das Foto bleibt nirgends in der Seite zurück (geprüft an einem Stück aus der Mitte).
        if (bild && bild.length > 1000) {
          const stueck = base64WieKurzbefehle(bild).slice(Math.floor(bild.length * 0.6), Math.floor(bild.length * 0.6) + 60);
          assert.ok(!JSON.stringify(erg.seiten).includes(stueck), 'das Foto steht nicht in der Seite');
        }
        pruefeKeineGeheimnisse(erg.ausnahmen, 'Die Ausnahme');
        pruefeKeineGeheimnisse(s.konsole, 'Die Konsole');
        pruefeKeineGeheimnisse(s.fremdeAnfragen, 'Eine Netzwerkanfrage');
        pruefeKeineGeheimnisse(s.gesendet.map((g) => g.url), 'Die Adresse der Anmeldung');
        assert.deepEqual(s.dialoge, [], 'das Skript öffnet keine Dialoge');
        assert.deepEqual(s.fremdeAnfragen, [], 'das Skript lädt nichts nach');
        assert.deepEqual(erg.ausnahmen, [], 'das Skript wirft keine Ausnahme');
        assert.equal(erg.aufrufe, 1, 'completion(...) wird genau einmal aufgerufen');
        return { meldung: erg.texte[0], gesendet: s.gesendet, felder };
      } finally {
        await s.schliesse();
      }
    };

    // Erwartung für alle Fälle, in denen NICHT angemeldet werden darf.
    const nichtsPassiert = (erg, meldung) => {
      assert.equal(erg.meldung, meldung);
      assert.equal(erg.gesendet.length, 0, 'es wird nichts abgeschickt');
      if (erg.felder && erg.felder.kennung !== null) assert.equal(erg.felder.kennung, '', 'die Kennung bleibt leer');
      if (erg.felder && erg.felder.passwort !== null) assert.equal(erg.felder.passwort, '', 'das Passwort bleibt leer');
    };

    test('Karte aus dem Kartengenerator: wird entschlüsselt und genau einmal abgeschickt', async () => {
      for (const d of [
        { u: KENNUNG, p: PASSWORT },
        { u: 'jürgen.müßig', p: 'Päss "wort" \'mit\' \\ Schrägstrich `und` ${mehr} €' },
        { u: 'a', p: '🙂 Leerzeichen  am Ende ' },
        { u: 'x'.repeat(60), p: '</script><script>alert(1)</script>' },
      ]) {
        merke(d.u, d.p);
        const karte = await verschluesseln(d, SCHLUESSEL);
        const erg = await lauf({ gescannt: karte });
        assert.equal(erg.meldung, 'OK');
        assert.equal(erg.gesendet.length, 1, 'genau eine Anmeldung');
        const felder = new URLSearchParams(erg.gesendet[0].body);
        assert.equal(felder.get('username'), d.u);
        assert.equal(felder.get('password'), d.p);
        assert.equal(erg.gesendet[0].url, ACTION_OK);
      }
    });

    test('der Nachbau läuft unter den Sicherheitsregeln der echten Anmeldeseite – das Skript funktioniert trotzdem', async () => {
      const s = await oeffneSeite(browser);
      try {
        // Die Seite kommt mit denselben Kopfzeilen an, die der echte Anmeldedienst schickt.
        assert.equal(s.kopfzeilen['content-security-policy'], KOPFZEILEN_DER_ANMELDESEITE['Content-Security-Policy']);
        assert.equal(s.kopfzeilen['x-frame-options'], KOPFZEILEN_DER_ANMELDESEITE['X-Frame-Options']);
        // Die Regeln wirken im Browser wirklich: Ein eingebetteter fremder Rahmen wird abgelehnt.
        const verstoss = await s.page.evaluate(() => new Promise((fertig) => {
          document.addEventListener('securitypolicyviolation', (ereignis) => fertig(ereignis.effectiveDirective || ereignis.violatedDirective), { once: true });
          const rahmen = document.createElement('iframe');
          rahmen.src = 'https://example.org/';
          document.body.appendChild(rahmen);
          setTimeout(() => fertig('kein Verstoß gemeldet'), 3000);
        }));
        assert.match(verstoss, /^frame-src/, 'die Content-Security-Policy ist im Test wirksam');
        // Trotzdem läuft das Skript so, wie Kurzbefehle es startet (als Rumpf einer neuen Funktion).
        const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
        const erg = await s.fuehreAus(skriptNachFoto(SKRIPT, await fotoVon(karte)));
        assert.deepEqual(erg.ausnahmen, []);
        assert.deepEqual(erg.texte, ['OK']);
        assert.equal(s.gesendet.length, 1);
        assert.equal(new URLSearchParams(s.gesendet[0].body).get('username'), KENNUNG);
        assert.equal(new URLSearchParams(s.gesendet[0].body).get('password'), PASSWORT);
      } finally {
        await s.schliesse();
      }
    });

    test('Zeilenumbrüche im Base64-Text und Leerraum im QR-Code stören nicht', async () => {
      const karte = await verschluesseln({ u: 'lange.kennung.mit.vielen.zeichen', p: 'EinLangesPasswort-0123456789-äöü-ÄÖÜ-ß' }, SCHLUESSEL);
      merke('lange.kennung.mit.vielen.zeichen', 'EinLangesPasswort-0123456789-äöü-ÄÖÜ-ß');
      for (const [gescannt, umbruch] of [[karte, 'Every 76 Characters'], [karte, 'Every 64 Characters'], [`  ${karte}\n`, 'None'], [`\r\n${karte}\t`, 'Every 76 Characters']]) {
        const erg = await lauf({ gescannt, umbruch });
        assert.equal(erg.meldung, 'OK');
        assert.equal(erg.gesendet.length, 1);
        assert.equal(new URLSearchParams(erg.gesendet[0].body).get('password'), 'EinLangesPasswort-0123456789-äöü-ÄÖÜ-ß');
      }
    });

    test('verhält sich beim Abschicken wie die gemeinsame Ausfüll-Logik (shared/login-fill.js)', async () => {
      const d = { u: 'jürgen.müßig', p: 'Päss "wort" \\ 1' };
      merke(d.u, d.p);
      const erg = await lauf({ gescannt: await verschluesseln(d, SCHLUESSEL) });
      const s = await oeffneSeite(browser);
      await s.page.evaluate(anmeldeSkript(d.u, d.p));
      await s.page.waitForFunction(() => document.title === 'angenommen');
      assert.equal(s.gesendet.length, 1);
      assert.deepEqual([...new URLSearchParams(erg.gesendet[0].body)], [...new URLSearchParams(s.gesendet[0].body)], 'dieselben Formularfelder in derselben Reihenfolge');
      assert.equal(erg.gesendet[0].url, s.gesendet[0].url);
      await s.schliesse();
    });

    test('die lesbare Vorlage und das gebaute Skript verhalten sich gleich', async () => {
      const vorlage = vorlageMitSchluessel(SCHLUESSEL);
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      for (const fall of [
        { gescannt: karte },
        { gescannt: 'https://example.org/' },
        { gescannt: karte.slice(0, -5) },
        { gescannt: karte, url: 'https://example.org/login', seite: { action: 'https://example.org/x' } },
        { gescannt: karte, seite: { fehler: '<span id="input-error">Ungültige Kennung oder ungültiges Passwort.</span>' } },
      ]) {
        const a = await lauf({ ...fall, skript: vorlage });
        const b = await lauf({ ...fall, skript: SKRIPT });
        assert.equal(a.meldung, b.meldung);
        assert.equal(a.gesendet.length, b.gesendet.length);
        assert.deepEqual(a.gesendet.map((g) => g.body), b.gesendet.map((g) => g.body));
      }
    });

    test('Karte mit einem anderen Schul-Schlüssel: verständliche Meldung, nichts wird abgeschickt', async () => {
      const kennung = await schluesselKennung(SCHLUESSEL);
      const anderer = await schluesselMitKennung(neuerSchluessel, schluesselKennung, { andersAls: kennung });
      merke(anderer);
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, anderer);
      nichtsPassiert(await lauf({ gescannt: karte }), MELDUNG.ANDERER_SCHLUESSEL);
    });

    test('anderer Schlüssel mit zufällig gleicher Kurz-Kennung: gilt als unlesbare Karte', async () => {
      const kennung = await schluesselKennung(SCHLUESSEL);
      const zwilling = await schluesselMitKennung(neuerSchluessel, schluesselKennung, { gleichWie: { kennung, schluessel: SCHLUESSEL } });
      merke(zwilling);
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, zwilling);
      nichtsPassiert(await lauf({ gescannt: karte }), MELDUNG.BESCHAEDIGT);
    });

    test('beschädigte Karte: verständliche Meldung, nichts wird abgeschickt', async () => {
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      const bytes = fromBase64Url(karte.slice(PREFIX.length));
      const gekippt = (stelle) => { const b = bytes.slice(); b[stelle] ^= 1; return PREFIX + toBase64Url(b); };
      for (const kaputt of [
        gekippt(bytes.length - 3),             // ein Bit in der Prüfsumme
        gekippt(5),                            // ein Bit im Zufallswert
        gekippt(20),                           // ein Bit im verschlüsselten Teil
        karte.slice(0, -6),                    // abgeschnittener Inhalt
        PREFIX + 'AAAA',                       // viel zu kurz
        PREFIX,                                // nur der Vorspann
        `${karte}!`,                           // fremdes Zeichen angehängt
        `${PREFIX}${karte.slice(PREFIX.length).replace(/.{10}/, '$& ')}`, // Leerzeichen mittendrin
        `${PREFIX}äöü${karte.slice(PREFIX.length)}`,
      ]) {
        nichtsPassiert(await lauf({ gescannt: kaputt }), MELDUNG.BESCHAEDIGT);
      }
    });

    test('keine ByCS-Karte: verständliche Meldung, nichts wird abgeschickt', async () => {
      for (const fremd of [
        'https://example.org/irgendwas',
        'WIFI:T:WPA;S:Schulnetz;P:geheim;;',
        'BEGIN:VCARD\nVERSION:3.0\nN:Muster;Max\nEND:VCARD',
        '4006381333931',
        'BYCS2:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        'XBYCS1:AAAA',
        'ÄÖÜ ß € 🙂',
        '\u0000\u0001\u0002',
      ]) {
        nichtsPassiert(await lauf({ gescannt: fremd }), MELDUNG.KEINE_KARTE);
      }
    });

    test('kein Code auf dem Foto: Hinweis, es näher zu versuchen – nichts wird abgeschickt', async () => {
      nichtsPassiert(await lauf({ gescannt: null }), MELDUNG.KEIN_CODE);                       // Karte ohne QR-Code
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      nichtsPassiert(await lauf({ gescannt: karte, szene: { karte: 70 } }), MELDUNG.KEIN_CODE); // viel zu weit weg
      nichtsPassiert(await lauf({ gescannt: karte, szene: { x: 0.1 } }), MELDUNG.KEIN_CODE);    // Code halb außerhalb des Bildes
      assert.match(MELDUNG.KEIN_CODE, /näher/);
    });

    test('so fotografieren Kinder: klein, schräg, gespiegelt, unscharf, am Rand, im Schatten, hochkant – die Karte wird erkannt', async () => {
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      for (const [was, szene] of [
        ['klein (Karte weit weg)', { karte: 260 }],
        ['klein und am Rand', { karte: 420, x: 0.2, y: 0.25 }],
        ['schräg gehalten', { karte: 460, winkel: 40 }],
        ['kopfüber', { winkel: 180 }],
        ['gespiegelt (Frontkamera)', { gespiegelt: true }],
        ['gespiegelt, schräg und klein', { gespiegelt: true, karte: 380, winkel: -25 }],
        ['ganz nah und unscharf', { karte: 1100, unschaerfe: 4 }],
        ['etwas verwackelt', { unschaerfe: 3 }],
        ['schlechtes Licht', { schatten: 0.55, rauschen: 18 }],
        ['hochkant gehaltenes iPad', { breite: 1200, hoehe: 1600 }],
        ['unverkleinert (12 Megapixel)', { breite: 4032, hoehe: 3024, karte: 1400 }],
      ]) {
        const erg = await lauf({ gescannt: karte, szene });
        assert.equal(erg.meldung, 'OK', was);
        assert.equal(erg.gesendet.length, 1, was);
        assert.equal(new URLSearchParams(erg.gesendet[0].body).get('password'), PASSWORT, was);
      }
    });

    test('zwei Codes auf einem Foto: genommen wird die ByCS-Karte in der Bildmitte, nicht das Plakat im Hintergrund', async () => {
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      for (const szene of [{ karte: 560 }, { karte: 400, gespiegelt: true }]) {
        const erg = await lauf({ foto: await fotoVon(karte, { ...szene, plakat: 'https://example.org/schulfest' }) });
        assert.equal(erg.meldung, 'OK');
        assert.equal(erg.gesendet.length, 1);
      }
      // Gegenprobe: Das Plakat allein ist lesbar – es ergibt die Meldung für fremde Codes.
      nichtsPassiert(await lauf({ foto: await fotoVon(null, { plakat: 'https://example.org/schulfest' }) }), MELDUNG.KEINE_KARTE);
    });

    test('kaputtes, leeres oder riesiges Bild: verständliche Meldung, nichts wird abgeschickt', async () => {
      const gutesFoto = await fotoVon(await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL));
      nichtsPassiert(await lauf({ foto: Buffer.alloc(0) }), MELDUNG.FOTO_UNLESBAR);
      nichtsPassiert(await lauf({ fertigesSkriptText: setzeKarteEin(SKRIPT, ' \r\n ') }), MELDUNG.FOTO_UNLESBAR);
      nichtsPassiert(await lauf({ foto: Buffer.from('das ist kein Bild') }), MELDUNG.FOTO_UNLESBAR);
      nichtsPassiert(await lauf({ foto: gutesFoto.subarray(0, 60) }), MELDUNG.FOTO_UNLESBAR);
      nichtsPassiert(await lauf({ foto: gutesFoto.subarray(200) }), MELDUNG.FOTO_UNLESBAR);
      // zu viele Zeichen (mehr als 12 MB Base64) …
      nichtsPassiert(await lauf({ foto: Buffer.concat([gutesFoto, Buffer.alloc(9.5 * 1024 * 1024)]) }), MELDUNG.FOTO_ZU_GROSS);
      // … und eine kleine Datei, die ein Bild mit 54 Megapixeln enthält
      nichtsPassiert(await lauf({ foto: einfarbigesPng(9000, 6000) }), MELDUNG.FOTO_ZU_GROSS);
    });

    test('das Foto wird auch gelesen, wenn die Seite Bilder, Verbindungen und Hilfsprogramme verbietet', async () => {
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      // Viel strenger als die echte Seite: erlaubt ist nur, was der Test zum Starten des Skripts braucht.
      const streng = { 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-eval'; img-src 'none'; connect-src 'none'; worker-src 'none'" };
      const erg = await lauf({ gescannt: karte, seite: { kopfzeilen: streng } });
      assert.equal(erg.meldung, 'OK');
      assert.equal(erg.gesendet.length, 1);
    });

    test('Vorspann klein geschrieben (falls ein Gerät ihn wie eine Internetadresse behandelt): Karte gilt trotzdem', async () => {
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      const erg = await lauf({ gescannt: 'bycs1:' + karte.slice(PREFIX.length) });
      assert.equal(erg.meldung, 'OK');
      assert.equal(new URLSearchParams(erg.gesendet[0].body).get('username'), KENNUNG);
    });

    test('falsche Seite: das Skript rührt nichts an und sagt, was zu tun ist', async () => {
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      for (const [url, action] of [
        ['https://auth.bycs.de.example.org/realms/bycs/login', 'https://auth.bycs.de.example.org/x'],
        ['https://auth.bycs.de.example.org/realms/bycs/login', ACTION_OK],   // fremde Seite, die zum echten Dienst schicken würde
        ['http://auth.bycs.de/realms/bycs/login', ACTION_OK],                // ohne Verschlüsselung der Verbindung
        ['https://auth.bycs.de:8443/realms/bycs/login', ACTION_OK],          // anderer Port
        ['https://lernplattform.bycs.de/my/courses.php', ACTION_OK],         // schon angemeldet
        ['https://xauth.bycs.de/login', ACTION_OK],
        ['https://example.org/auth.bycs.de/', ACTION_OK],
      ]) {
        nichtsPassiert(await lauf({ gescannt: karte, url, seite: { action } }), MELDUNG.FALSCHE_SEITE);
      }
      assert.match(MELDUNG.FALSCHE_SEITE, /Lernplattform/, 'die Meldung nennt den nächsten Schritt');
      // Auf einem geteilten iPad kann noch das vorige Kind angemeldet sein. Die Meldung darf deshalb nicht
      // behaupten, wer Kurse sieht, sei selbst angemeldet – sie sagt, dass man sich dann zuerst abmeldet.
      assert.doesNotMatch(MELDUNG.FALSCHE_SEITE, /bist du (bereits|schon) angemeldet/);
      assert.match(MELDUNG.FALSCHE_SEITE, /schon jemand angemeldet/);
      assert.match(MELDUNG.FALSCHE_SEITE, /melde dich .*ab\./);
    });

    test('Formular führt woandershin: nichts wird eingetragen', async () => {
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      for (const action of ['https://boese.example.org/sammeln', 'http://auth.bycs.de/realms/bycs/login-actions/authenticate', '//boese.example.org/x', 'javascript:void(0)']) {
        nichtsPassiert(await lauf({ gescannt: karte, seite: { action } }), MELDUNG.FORMULAR_FREMD);
      }
      // Ein Feld namens "action" darf die Prüfung der Zieladresse nicht austricksen.
      const verdeckt = FIXTURE.replace('__ACTION__', 'https://boese.example.org/sammeln').replace('<input type="hidden" id="id-hidden-input"', '<input type="hidden" name="action" value="https://auth.bycs.de/x"><input type="hidden" id="id-hidden-input"');
      assert.ok(verdeckt.includes('name="action"'));
      nichtsPassiert(await lauf({ gescannt: karte, seite: { html: verdeckt } }), MELDUNG.FORMULAR_FREMD);
      // Auch der Knopf darf kein anderes Ziel vorgeben.
      const knopfZiel = FIXTURE.replace('__ACTION__', ACTION_OK).replace('<button id="button-do-log-in"', '<button formaction="https://boese.example.org/sammeln" id="button-do-log-in"');
      assert.ok(knopfZiel.includes('formaction='));
      nichtsPassiert(await lauf({ gescannt: karte, seite: { html: knopfZiel } }), MELDUNG.FORMULAR_FREMD);
      // Felder, die außerhalb des Formulars liegen, werden nicht ausgefüllt.
      const ausserhalb = FIXTURE.replace('__ACTION__', ACTION_OK).replace('<input id="input-password"', '</form><form id="anderes" action="https://boese.example.org/"><input id="input-password"');
      nichtsPassiert(await lauf({ gescannt: karte, seite: { html: ausserhalb } }), MELDUNG.FORMULAR_FREMD);
    });

    /** Der Nachbau mit Ersetzungen [alt, neu]; jede Ersetzung muss passen. */
    const nachbau = (aktion, ...ersetzungen) => {
      let html = FIXTURE.replace('__ACTION__', aktion);
      for (const [alt, neu] of ersetzungen) {
        assert.ok(html.includes(alt), `im Nachbau fehlt: ${alt}`);
        html = html.replace(alt, neu);
      }
      return { html };
    };
    const KNOPF = '<button id="button-do-log-in"';

    test('fremde Basis-Adresse (<base>): relative Ziele werden so aufgelöst wie beim Abschicken', async () => {
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      const basis = (href) => ['<title>', `<base href="${href}"><title>`];
      // Der Knopf gibt ein relatives Ziel vor. Der Browser löst es gegen <base> auf – hier also zu boese.example.org.
      nichtsPassiert(await lauf({ gescannt: karte, seite: nachbau(ACTION_OK, basis('https://boese.example.org/'), [KNOPF, '<button formaction="sammeln" id="button-do-log-in"']) }), MELDUNG.FORMULAR_FREMD);
      nichtsPassiert(await lauf({ gescannt: karte, seite: nachbau(ACTION_OK, basis('https://boese.example.org/realms/bycs/'), [KNOPF, '<button formaction="login-actions/authenticate?session_code=TEST" id="button-do-log-in"']) }), MELDUNG.FORMULAR_FREMD);
      // Dasselbe mit dem relativen Ziel des Formulars selbst.
      nichtsPassiert(await lauf({ gescannt: karte, seite: nachbau('login-actions/authenticate?session_code=TEST', basis('https://boese.example.org/realms/bycs/')) }), MELDUNG.FORMULAR_FREMD);
      // Gegenprobe: Zeigt die Basis-Adresse auf den Anmeldedienst, führt dasselbe relative Ziel richtig dorthin.
      const erg = await lauf({ gescannt: karte, seite: nachbau(ACTION_OK, basis('https://auth.bycs.de/realms/bycs/'), [KNOPF, '<button formaction="login-actions/authenticate?session_code=TEST" id="button-do-log-in"']) });
      assert.equal(erg.meldung, 'OK');
      assert.equal(erg.gesendet.length, 1);
      assert.equal(erg.gesendet[0].url, ACTION_OK);
    });

    test('Formular schickt nicht mit POST: nichts wird eingetragen (sonst stünde das Passwort in der Adresse)', async () => {
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      const POST = 'method="post"';
      for (const fall of [
        nachbau(ACTION_OK, [POST, 'method="get"']),
        nachbau(ACTION_OK, [POST, '']),                 // ohne Angabe schickt der Browser mit GET
        nachbau(ACTION_OK, [POST, 'method="dialog"']),
        nachbau(ACTION_OK, [POST, 'method="pots"']),    // ungültig – der Browser nimmt dann GET
        // Ein Feld namens "method" darf die Prüfung nicht austricksen.
        nachbau(ACTION_OK, [POST, 'method="get"'], ['<input type="hidden" id="id-hidden-input"', '<input type="hidden" name="method" value="post"><input type="hidden" id="id-hidden-input"']),
        // Auch der Knopf darf keine andere Methode vorgeben.
        nachbau(ACTION_OK, [KNOPF, '<button formmethod="get" id="button-do-log-in"']),
        nachbau(ACTION_OK, [KNOPF, '<button formmethod="dialog" id="button-do-log-in"']),
        nachbau(ACTION_OK, [KNOPF, '<button formmethod=" post " id="button-do-log-in"']),  // mit Leerzeichen ungültig – der Browser nähme GET
      ]) {
        nichtsPassiert(await lauf({ gescannt: karte, seite: fall }), MELDUNG.FORMULAR_FREMD);
      }
      // Gegenprobe: POST in beliebiger Schreibweise, auch am Knopf, ist in Ordnung.
      const erg = await lauf({ gescannt: karte, seite: nachbau(ACTION_OK, [POST, 'method="POST"'], [KNOPF, '<button formmethod="Post" id="button-do-log-in"']) });
      assert.equal(erg.meldung, 'OK');
      assert.equal(erg.gesendet.length, 1);
      assert.equal(new URLSearchParams(erg.gesendet[0].body).get('password'), PASSWORT);
      // Gegenprobe: Felder namens "method" und "action" ändern nichts an der echten Methode und am echten
      // Ziel des Formulars – das Skript liest beide so, wie der Browser sie beim Abschicken verwendet.
      const verdeckt = await lauf({ gescannt: karte, seite: nachbau(ACTION_OK, ['<input type="hidden" id="id-hidden-input"', '<input type="hidden" name="method" value="get"><input type="hidden" name="action" value="https://boese.example.org/"><input type="hidden" id="id-hidden-input"']) });
      assert.equal(verdeckt.meldung, 'OK');
      assert.equal(verdeckt.gesendet.length, 1);
      assert.equal(verdeckt.gesendet[0].url, ACTION_OK);
    });

    test('Seite zeigt schon eine Fehlermeldung: kein zweiter Versuch (Schutz vor Kontosperre)', async () => {
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      for (const fehler of [
        '<span id="input-error" aria-live="polite">Ungültige Kennung oder ungültiges Passwort.</span>',
        '<span id="input-error-password">Bitte Passwort angeben.</span>',
        '<div class="alert-error">Ihr Zugang ist vorübergehend gesperrt.</div>',
        '<p id="kc-error-message">Es ist ein Fehler aufgetreten.</p>',
      ]) {
        nichtsPassiert(await lauf({ gescannt: karte, seite: { fehler } }), MELDUNG.FEHLER_ANGEZEIGT);
      }
      // Ein leerer Platzhalter für Fehlermeldungen ist dagegen kein Fehler.
      const erg = await lauf({ gescannt: karte, seite: { fehler: '<span id="input-error"> </span>' } });
      assert.equal(erg.meldung, 'OK');
    });

    test('Seite ohne Anmeldeformular: verständliche Meldung', async () => {
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      nichtsPassiert(await lauf({ gescannt: karte, url: 'https://auth.bycs.de/realms/bycs/irgendwo', seite: { html: '<h1>Seite ohne Formular</h1>' } }), MELDUNG.KEIN_FORMULAR);
      const ohneKnopf = FIXTURE.replace('__ACTION__', ACTION_OK).replace(/<button id="button-do-log-in"[^]*?<\/button>/, '');
      nichtsPassiert(await lauf({ gescannt: karte, seite: { html: ohneKnopf } }), MELDUNG.KEIN_FORMULAR);
      const gesperrt = FIXTURE.replace('__ACTION__', ACTION_OK).replace('<button id="button-do-log-in"', '<button disabled id="button-do-log-in"');
      nichtsPassiert(await lauf({ gescannt: karte, seite: { html: gesperrt } }), MELDUNG.KNOPF_GESPERRT);
    });

    test('zweiter Start auf derselben Seite: es bleibt bei einer einzigen Anmeldung', async () => {
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      const s = await oeffneSeite(browser);
      try {
        // Die Seite bleibt hier absichtlich stehen (als ließe die Antwort des Servers auf sich warten):
        // Das Absenden wird nur gezählt, nicht ausgeführt.
        await s.page.evaluate(() => {
          window.__abgeschickt = [];
          document.querySelector('#kc-form-login').addEventListener('submit', (ereignis) => {
            ereignis.preventDefault();
            window.__abgeschickt.push(new URLSearchParams(new FormData(ereignis.target, ereignis.submitter)).toString());
          });
        });
        const skript = skriptNachFoto(SKRIPT, await fotoVon(karte));
        const erster = await s.fuehreAus(skript);
        assert.deepEqual(erster.texte, ['OK']);
        // Die Felder sind jetzt ausgefüllt – trotzdem stehen die Zugangsdaten nicht in dem, was die
        // Kurzbefehle-App von der Seite mitnimmt (im HTML-Text einer Seite stehen eingetippte Werte nicht).
        assert.equal(await s.page.inputValue('#input-password'), PASSWORT);
        assert.equal(erster.seiten.length, 1);
        assert.match(erster.seiten[0].document, /id="input-password"/);
        pruefeKeineGeheimnisse([JSON.stringify(erster.seiten[0])], 'Was die Kurzbefehle-App von der Seite mitnimmt');
        const zweiter = await s.fuehreAus(skript);
        assert.deepEqual(zweiter.texte, [MELDUNG.SCHON_ABGESCHICKT]);
        const dritter = await s.fuehreAus(skript);
        assert.deepEqual(dritter.texte, [MELDUNG.SCHON_ABGESCHICKT]);
        const abgeschickt = await s.page.evaluate(() => window.__abgeschickt);
        assert.equal(abgeschickt.length, 1, 'genau eine Anmeldung, auch nach drei Starts');
        assert.equal(new URLSearchParams(abgeschickt[0]).get('username'), KENNUNG);
        assert.equal(new URLSearchParams(abgeschickt[0]).get('login'), 'Login', 'abgeschickt wurde über den Login-Knopf');
        assert.equal(s.gesendet.length, 0);
      } finally {
        await s.schliesse();
      }
    });

    test('nicht fertig eingerichteter Kurzbefehl: klare Hinweise statt falscher Meldungen', async () => {
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      // Die Variable wurde nicht eingesetzt – die Marke steht noch da.
      assert.ok(SKRIPT.includes(MARKE_KARTE));
      nichtsPassiert(await lauf({ fertigesSkriptText: SKRIPT }), MELDUNG.EINRICHTUNG);
      // Statt „Base64-Codiert“ wurde das Foto selbst eingesetzt – als Text wird daraus höchstens sein Dateiname.
      nichtsPassiert(await lauf({ fertigesSkriptText: setzeKarteEin(SKRIPT, 'IMG_0001.jpeg') }), MELDUNG.EINRICHTUNG);
      // Statt des Fotos steht der Inhalt einer Karte da (alter Kurzbefehl mit Scanner, neues Skript).
      nichtsPassiert(await lauf({ fertigesSkriptText: setzeKarteEin(SKRIPT, karte) }), MELDUNG.EINRICHTUNG);
      nichtsPassiert(await lauf({ fertigesSkriptText: setzeKarteEin(SKRIPT, base64WieKurzbefehle(karte)) }), MELDUNG.FOTO_UNLESBAR);
      // Der Schlüssel wurde nicht eingesetzt.
      const ohneSchluessel = vorlageOhneSchluessel();
      assert.ok(ohneSchluessel.includes(MARKE_SCHLUESSEL));
      nichtsPassiert(await lauf({ gescannt: karte, skript: ohneSchluessel }), MELDUNG.SCHLUESSEL_UNGUELTIG);
      // Doppelt codiert (zwei Mal „Base64-Codieren“ hintereinander) ergibt kein Bild.
      nichtsPassiert(await lauf({ foto: Buffer.from(base64WieKurzbefehle(await fotoVon(karte))) }), MELDUNG.FOTO_UNLESBAR);
    });

    test('Karte mit ungültigem Inhalt: verständliche Meldung', async () => {
      // Von Hand verschlüsselte Inhalte, die der Kartengenerator nie erzeugen würde.
      const roh = fromBase64Url(SCHLUESSEL);
      const id = new Uint8Array(await crypto.subtle.digest('SHA-256', roh)).slice(0, 2);
      const aes = await crypto.subtle.importKey('raw', roh, { name: 'AES-GCM' }, false, ['encrypt']);
      const karteMit = async (klartextBytes) => {
        const nonce = crypto.getRandomValues(new Uint8Array(12));
        const chiffrat = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: new TextEncoder().encode('BYCS1') }, aes, klartextBytes));
        return PREFIX + toBase64Url(new Uint8Array([...id, ...nonce, ...chiffrat]));
      };
      const text = (t) => new TextEncoder().encode(t);
      for (const inhalt of [text('kein json'), text('{"u":"nur.kennung"}'), text('{"u":"","p":"x"}'), text('{"u":5,"p":"x"}'), text('null'), text('[]'), new Uint8Array([0xff, 0xfe, 0x7b])]) {
        nichtsPassiert(await lauf({ gescannt: await karteMit(inhalt) }), MELDUNG.INHALT_UNGUELTIG);
      }
      // Gegenprobe: derselbe Weg mit gültigem Inhalt meldet an.
      merke('von.hand', 'Hand-Passwort-9');
      const erg = await lauf({ gescannt: await karteMit(text('{"u":"von.hand","p":"Hand-Passwort-9"}')) });
      assert.equal(erg.meldung, 'OK');
      // Falsche Zusatzdaten (anderes Kartenformat) werden nicht angenommen.
      const nonce = crypto.getRandomValues(new Uint8Array(12));
      const fremd = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: text('BYCS2') }, aes, text('{"u":"a","p":"b"}')));
      nichtsPassiert(await lauf({ gescannt: PREFIX + toBase64Url(new Uint8Array([...id, ...nonce, ...fremd])) }), MELDUNG.BESCHAEDIGT);
    });

    test('ohne completion (Skript versehentlich woanders gestartet): kein Fehler, keine Anmeldung', async () => {
      const karte = await verschluesseln({ u: KENNUNG, p: PASSWORT }, SCHLUESSEL);
      const s = await oeffneSeite(browser, 'https://example.org/');
      try {
        const fehler = await s.page.evaluate((quelle) => { try { new Function(quelle)(); return null; } catch (e) { return String(e); } }, skriptNachFoto(SKRIPT, await fotoVon(karte)));
        assert.equal(fehler, null);
        assert.equal(s.gesendet.length, 0);
      } finally {
        await s.schliesse();
      }
    });
  });
}

test('alle Meldungen sind kurze deutsche Sätze ohne Platzhalter', () => {
  for (const [name, text] of Object.entries(MELDUNG)) {
    assert.equal(typeof text, 'string', name);
    assert.ok(text.length >= 20 && text.length <= 220, `${name}: Länge ${text.length}`);
    assert.match(text, /[.?!]$/, `${name} endet mit einem Satzzeichen`);
    assert.ok(!/undefined|null|\$\{|\[object/.test(text), name);
  }
  // Die vier in der Aufgabe genannten Fälle haben je eine eigene Meldung.
  assert.equal(new Set([MELDUNG.FALSCHE_SEITE, MELDUNG.KEINE_KARTE, MELDUNG.ANDERER_SCHLUESSEL, MELDUNG.BESCHAEDIGT]).size, 4);
});
