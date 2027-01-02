/**
 * Der eigene Feed einer Spur (seit 02.01.2027, `spur-feed: true` im Frontmatter).
 *
 * Eine Spur wächst über Monate. Im Rubrik-Feed ist sie ein einziger Eintrag
 * mit gleichbleibender Kennung, ein Reader zeigt ein Update darum oft nicht
 * als neu. Hier ist jeder datierte Eintrag (`### JJJJ-MM-TT — Titel (…)`)
 * ein eigener.
 *
 * Kennung und Sprungziel kommen aus Spur und Datum, nie aus dem Wortlaut:
 * `#eintrag-2027-01-02`. Wird ein Titel berichtigt oder rutscht der Eintrag in
 * einen anderen Abschnitt, bleibt er für Abonnenten derselbe. Mehrere am selben
 * Tag zählen von unten: Der älteste trägt das nackte Datum, der nächste `-2`.
 * So behält er seine Kennung, wenn oben ein weiterer dazukommt. Nur wer ein
 * Datum ändert oder nachträglich darunter einen zweiten einfügt, verschiebt sie.
 */
import { SITE } from "./site.mjs";

export const hatSpurFeed = (data) => data?.["spur-feed"] === true;
export const spurFeedUrl = (pfad) => `${SITE.url}${pfad}.xml`;

const UEBERSCHRIFT = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/g;
const MARKE = /<span id="eintrag-[\d-]+" class="eintragsmarke"><\/span>/g;
export const ohneMarken = (html) => html.replace(MARKE, "");

/* Was nur die Website braucht: Wörter für die Vorlesestimme und die
   DOI-Nummern sind dort per CSS versteckt. Ein Reader kennt das CSS nicht
   und zeigte „siehe → siehe“ und lange Ziffern. */
const NUR_WEBSITE = /<span\b[^>]*class="(?:vorlesen|beleg__nr)"[^>]*>[^<]*<\/span>/g;
const lesbar = (html) => ohneMarken(html).replace(NUR_WEBSITE, "");

const ZEICHEN = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const text = (html) => lesbar(html)
  .replace(/<[^>]+>/g, "")
  .replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (ganz, hex, dez, name) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : dez ? String.fromCodePoint(+dez) : ZEICHEN[name] ?? ganz)
  .replace(/\s+/g, " ")
  .trim();

/** Die datierten Überschriften, in Dokumentreihenfolge. */
function datierte(html) {
  const alle = [...html.matchAll(UEBERSCHRIFT)].map((m) => ({
    stufe: +m[1], anfang: m.index, ende: m.index + m[0].length, text: text(m[2]),
  }));
  const eintraege = [];
  let abschnitt = "";
  alle.forEach((u, i) => {
    if (u.stufe <= 2) { abschnitt = u.text; return; }
    const datum = /^(\d{4}-\d{2}-\d{2})(?!\d)/.exec(u.text)?.[1];
    // Der Gleichmut-Spiegel datiert seine Absätze genauso, ist aber kein Verlauf.
    if (u.stufe !== 3 || !datum || Number.isNaN(Date.parse(datum)) || /gleichmut/i.test(abschnitt)) return;
    const naechste = alle.slice(i + 1).find((n) => n.stufe <= 3);
    eintraege.push({ ...u, datum, bis: naechste?.anfang ?? html.length });
  });
  const gezaehlt = new Map();
  for (const e of [...eintraege].reverse()) {
    e.nr = (gezaehlt.get(e.datum) ?? 0) + 1;
    gezaehlt.set(e.datum, e.nr);
    e.marke = `eintrag-${e.datum}${e.nr > 1 ? `-${e.nr}` : ""}`;
  }
  return eintraege;
}

/** Setzt in jede datierte Überschrift ihr bleibendes Sprungziel. */
export function mitMarken(html) {
  let aus = "", rest = 0;
  for (const e of datierte(html)) {
    const innen = html.indexOf(">", e.anfang) + 1;
    aus += `${html.slice(rest, innen)}<span id="${e.marke}" class="eintragsmarke"></span>`;
    rest = innen;
  }
  return aus + html.slice(rest);
}

/* „2026-06-19 — Anlage (Konfidenz — → 58 %)“ → „Die Spur beginnt“. Die
   Prozentzahl erklärt sich nur auf der Seite, das Datum trägt der Reader selbst. */
function titelVon(roh) {
  const t = roh
    .replace(/^\d{4}-\d{2}-\d{2}(?:,[^—–]*)?\s*[—–:-]?\s*/, "")
    .replace(/\s*\((?=[^()]*(?:Konfidenz|Einschätzung|%|→))[^()]*\)\s*$/, "")
    .replace(/^(?:Anlage|Eröffnung)(?=$|[:,])/, "Die Spur beginnt")
    .trim();
  return t || "Neuer Eintrag";
}

/* Steht ein Eintrag in einem aufklappbaren Kasten, darf der Schnitt keinen
   halben Kasten mitnehmen. Und liegt der ganze Eintrag in einem („Den Eintrag
   vom … lesen“), fällt der Kasten weg: Im Reader hat man ihn ja schon geöffnet. */
function inhaltVon(stueck) {
  const offen = [];
  let bis = stueck.length;
  for (const m of stueck.matchAll(/<details\b[^>]*>|<\/details>/g)) {
    if (m[0] !== "</details>") offen.push(m.index);
    else if (offen.length) offen.pop();
    else { bis = m.index; break; }
  }
  if (bis === stueck.length && offen.length) bis = offen[0];
  const html = stueck.slice(0, bis).replace(/(?:\s*<hr\s*\/?>)+\s*$/, "").trim();
  const ganz = /^<details\b[^>]*>\s*<summary\b[^>]*>[\s\S]*?<\/summary>([\s\S]*)<\/details>$/.exec(html);
  return (ganz && !/<\/?details\b/.test(ganz[1]) ? ganz[1] : html).trim();
}

/** Interne Sprünge und Bilder als volle Adressen — im Reader gibt es kein „hier“. */
const mitVollenAdressen = (html, seite) => html
  .replace(/(\s(?:href|src)=")#/g, `$1${seite}#`)
  .replace(/(\s(?:href|src)=")\/(?!\/)/g, `$1${SITE.url}/`);

// Die Zeile unter dem Titel in der Liste; „Befund:“ ist das Etikett unserer Werkstatt.
function anriss(html, max = 240) {
  const t = text(html).replace(/^Befund(?: \([^)]*\))?\s*:\s*/, "");
  return t.length <= max ? t : `${t.slice(0, max).replace(/\s+\S*$/, "")} …`;
}

/** Alle Einträge einer Spur, der jüngste zuerst. `pfad` ist ihre Adresse ohne Domain. */
export function spurEintraege(html, pfad) {
  const seite = `${SITE.url}${pfad}`;
  return datierte(html)
    .sort((a, b) => b.datum.localeCompare(a.datum) || b.nr - a.nr)
    .map((e) => {
      const inhalt = mitVollenAdressen(lesbar(inhaltVon(html.slice(e.ende, e.bis))), seite);
      return {
        title: titelVon(e.text),
        link: `${seite}#${e.marke}`,
        // Morgens bei uns, nachts um drei in New York: überall derselbe Kalendertag.
        // Ein zweiter Eintrag am Tag liegt eine Minute später und steht so darüber.
        pubDate: new Date(Date.parse(`${e.datum}T08:00:00Z`) + (e.nr - 1) * 60_000),
        description: anriss(inhalt),
        content: inhalt,
      };
    });
}
