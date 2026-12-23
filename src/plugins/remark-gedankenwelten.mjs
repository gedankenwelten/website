/**
 * Obsidian-Markdown → Gedankenwelten-Form.
 *
 * Vier Umbauten in einem Durchgang, in Dokumentreihenfolge (die Reihenfolge
 * zählt: der O-Ton erbt den Zeitstempel des Absatzes, der ihn einleitet):
 *
 *   1. Zeitstempel  [▶ 3:34](…&t=214)   → Randanker, aus dem Satz in die Marge
 *   2. Wikilinks    [[Ziel|Text]]        → aufgelöster Link
 *      Einbettungen ![[…/bild.jpg|1200]] → Bild
 *   3. Callouts     > [!abstract] Titel  → gestaltete Blöcke statt Kästen
 *   4. O-Ton        > „…"                → hörbares Zitat
 *
 * Statt roher HTML-Knoten setzen wir `data.hName`/`data.hProperties` — dann
 * bleibt der Baum ein Baum und rehype macht daraus sauberes Markup.
 */
import { visit, SKIP } from "unist-util-visit";
import GithubSlugger, { slug } from "github-slugger";
import { findeNote } from "../lib/notizen.mjs";
import { zitatSchluessel } from "../lib/text.mjs";
import ZITAT_ENDEN from "../data/zitat-enden.json" with { type: "json" };

const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Nackter Text eines Teilbaums — für Überschriften-Vergleiche. */
function text(node) {
  let s = "";
  visit(node, (n) => { if (n.type === "text" || n.type === "inlineCode") s += n.value; });
  return s;
}

/* ── Zeitmarken, die der Satz braucht ─────────────────────────────────
   Eine Marke gehört in den Rand, solange der Satz ohne sie auskommt. Manche
   Sätze brauchen die Zeit: „Wer wenig Zeit hat, steigt bei [▶ 43:21] ein“ las
   sich als „steigt bei ein“, „(Beleg: ▶ bis ▶, ebd.)“ als „(Beleg: bis , ebd.)“
   (Andreas, 23.12.2026, an der Bach-Note). Solche Marken bleiben im Satz stehen,
   anklickbar wie die am Rand. */
const istMarke = (n) => n?.data?.hProperties?.className?.includes?.("ts") ?? false;
const NUR_BINDUNG = /^\s*(?:bis|und|sowie|[–—,;·/-]|,\s*und)\s*$/;

function brauchtMarke(vor, nach) {
  // „bei“, „bis“, „von“ und „gegen“ stehen im ganzen Bestand nur mit Uhrzeit vor einer Marke
  if (/(?:^|[^\p{L}])(?:bei|bis|von|gegen|(?:ab|bei|gegen) (?:etwa|ca\.))\s*$/iu.test(vor)) return true;
  // „▶ bis 31:17“, das Ende ohne eigene Marke
  if (/^\s*(?:bis|–)\s*\d+:\d/.test(nach)) return true;
  // „Göpel, ▶, ordnet …“: ein Einschub zwischen zwei Kommas
  if (/,\s*$/.test(vor) && /^\s*[,.;]/.test(nach)) return true;
  // „ab“ ist oft die Vorsilbe eines Verbs („Toleranz nehmen ab [▶ 48:11].“): dann Rand
  if (/(?:^|[^\p{L}])ab\s+$/iu.test(vor)) {
    if (!/^\s*[.;:!?]/.test(nach)) return true;
    return /(?:^|[.,;:(—·*]\s*)(?:[^\s.,;:]+\s+){0,2}ab\s*$/iu.test(vor);
  }
  return false;
}

function markenImSatz(tree) {
  visit(tree, (eltern) => {
    const kinder = eltern.children;
    if (!kinder?.some(istMarke) || eltern.type === "heading") return;
    const wort = new Set();
    const wert = (k) => (kinder[k]?.type === "text" ? kinder[k].value : null);

    // Marken, die ein „bis“, „und“, Strich oder Komma verbindet, bilden eine Gruppe
    for (let i = 0; i < kinder.length; i++) {
      if (!istMarke(kinder[i])) continue;
      let j = i;
      while (istMarke(kinder[j + 2]) && wert(j + 1) !== null && NUR_BINDUNG.test(wert(j + 1))) j += 2;
      const vor = wert(i - 1) ?? "", nach = wert(j + 1) ?? "";
      // Der ganze Satz davor, auch wenn Kursives dazwischensteht: „(*TED2008*, ▶)“
      const davor = kinder.slice(0, i).map((k) => (istMarke(k) ? "" : text(k))).join("");
      if (j > i && /\(\s*$/.test(vor) && /^\s*\)/.test(nach)) {
        // Die Klammer enthält nur Marken: Sie geht mit ihnen in den Rand. In Callout-Titeln
        // räumt das Schritt 3 auf, der den Titel an der offenen Klammer erkennt.
        if (!/^\s*\[!\w+\][^\n]*$/.test(vor)) {
          kinder[i - 1].value = vor.replace(/\s*\(\s*$/, "");
          for (let k = i + 1; k < j; k += 2) kinder[k].value = "";
          kinder[j + 1].value = nach.replace(/^\s*\)/, "");
        }
      } else if (j > i || brauchtMarke(istMarke(kinder[i - 1]) ? "" : davor, nach)) {
        for (let k = i; k <= j; k += 2) wort.add(kinder[k]);
      } else if (/[:,;·(]\s*$/.test(davor) && /^\s*(?:[),;·]|(?:in|im|und|sowie)[\s,])/.test(nach)) {
        // „(Beleg: ▶)“, „(TED2008, ▶ in …)“: ein Stellennachweis in einer Klammer
        if (davor.lastIndexOf("(") > davor.lastIndexOf(")")) wort.add(kinder[i]);
      }
      i = j;
    }
    for (const m of wort) {
      const h = m.data.hProperties;
      h.className = [...h.className.filter((c) => c !== "ts--im-satz"), "ts--wort"];
      delete h.style;
      delete h["aria-hidden"];
    }
  });

  // Was am Rand bleibt, neu stapeln
  visit(tree, ["paragraph", "heading"], (absatz) => {
    let n = 0;
    visit(absatz, istMarke, (m) => {
      const h = m.data.hProperties;
      if (h.className.includes("ts--wort")) return;
      if (n > 0) h.style = `top:calc(.5em + ${(n * 1.55).toFixed(2)}em)`;
      else delete h.style;
      n++;
    });
  });
}

/** Wie `text`, aber ohne Zeitmarken (`span.ts`) — für den Zitat-Schlüssel. */
function sprechtext(node) {
  if (node.data?.hProperties?.className?.includes?.("ts")) return "";
  if (node.type === "text" || node.type === "inlineCode") return node.value;
  return (node.children ?? []).map(sprechtext).join("");
}

/** Callout-Typ → Gestalt. Kästen gibt es hier keine mehr. */
const CALLOUT = {
  abstract:  ["vorspann"],
  summary:   ["vorspann"],
  info:      ["kopfnote"],
  important: ["kopfnote"],
  tip:       ["kopfnote"],
  question:  ["frage"],
  note:      ["eigen"],
  hilfe:     ["hilfe"],     // Hinweis vor schweren Themen, mit Nummern (seit 01.11.2026)
  success:   ["befund", "befund--ja"],
  warning:   ["befund", "befund--hm"],
  danger:    ["befund", "befund--nein"],
  quote:     ["oton"],
};

const BILD = /\.(jpe?g|png|webp|gif|svg|avif)$/i;

/* Reiner Text einer mdast-Zelle (Links, Betonung usw. durchlaufen). */
function zellenText(node) {
  if (node.type === "text" || node.type === "inlineCode") return node.value;
  return (node.children || []).map(zellenText).join("");
}

export default function remarkGedankenwelten() {
  return (tree, file) => {
    const fm = file.data?.astro?.frontmatter ?? {};
    let letzterT = null, letzterV = null;
    const fehlLinks = [];

    /* Das 🎨-Kästchen unter dem Banner hält den Bild-Prompt fest — für
       uns, nicht für die Suche. Ohne Ausnahme zitierte die Suche ihn als
       Textausschnitt („no realistic faces" bei Hans Maggi, 28.10.2026). */
    visit(tree, "html", (node) => {
      if (node.value.includes("<summary>🎨"))
        node.value = node.value.replace(/<details(?![^>]*data-pagefind-ignore)/, "<details data-pagefind-ignore");
    });

    // Die Video-Kennung muss VOR den Zitaten feststehen — ohne sie lässt sich
    // kein Zitat-Ende nachschlagen.
    visit(tree, "link", (node) => {
      if (fm.video) return;
      const id = /(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})/.exec(node.url ?? "");
      if (id) fm.video = id[1];
    });

    /* ── 1. Zeitstempel in den Rand ─────────────────────────────────
       Auch aus Überschriften, nicht nur aus Absätzen: Im Bestand stehen
       elf verlinkte und einundfünfzig unverlinkte Zeitstempel in einer
       Überschrift. Blieben sie dort, hieße ein Abschnitt „Einleitung und
       Grundsatzkritik [▶ 0:00]" — die Marke gehört in den Rand, auch wenn
       sie neben einer Überschrift steht. */
    visit(tree, ["paragraph", "heading"], (absatz) => {
      let n = 0;
      visit(absatz, "link", (node, i, eltern) => {
        const erstes = node.children?.[0];
        if (erstes?.type !== "text" || !erstes.value.trimStart().startsWith("▶")) return;
        const t = Number(/[?&]t=(\d+)/.exec(node.url ?? "")?.[1]);
        if (!Number.isFinite(t)) return;

        const eigen = { className: ["ts"], "data-t": String(t) };
        // Zeigt die Marke in ein anderes Video als das der Note, nimmt sie
        // dessen Kennung mit — sonst spielte der Begleiter die richtige
        // Sekunde im falschen Video (18 Notes zitieren mehrere Videos).
        const v = /(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})/.exec(node.url ?? "")?.[1];
        if (v && v !== fm.video) eigen["data-v"] = v;
        // Mehrere Zeitstempel im selben Absatz stapeln sich, statt sich zu decken
        if (n > 0) eigen.style = `top:calc(.5em + ${(n * 1.55).toFixed(2)}em)`;
        // Der Knoten hört auf, ein Link zu sein — sonst greift der HTML-Wandler
        // weiter auf `url` zu, und `hName` allein hindert ihn nicht daran.
        node.type = "emphasis";
        node.data = { hName: "span", hProperties: eigen };
        node.children = [{ type: "text", value: erstes.value.replace("▶", "").trim() }];
        delete node.url;
        // Stand die Marke allein in Klammern — „… eine Unwahrheit ([▶ 5:18](…)).“ —,
        // wandert sie in den Rand und ließ „()“ im Satz zurück (603 Stellen in
        // 47 Notes). Die Klammern gehen mit ihr.
        const vor = eltern?.children?.[i - 1], nach = eltern?.children?.[i + 1];
        if (vor?.type === "text" && nach?.type === "text"
            && /\(\s*$/.test(vor.value) && /^\s*\)/.test(nach.value)) {
          vor.value = vor.value.replace(/\s*\(\s*$/, "");
          nach.value = nach.value.replace(/^\s*\)/, "");
          // Auf dem Telefon steht die Marke im Satz statt am Rand — dort braucht
          // sie links etwas Luft, sonst klebt sie am Wort davor.
          eigen.className.push("ts--im-satz");
        }
        n++;
      });
    });

    /* ── 1b. Zeitstempel ohne Ziel ──────────────────────────────────
       Podcast-Notes tragen `[▶ 12:34]` ohne Link. Das ist kein Fehler,
       sondern der Normalfall dort: Die Folge liegt hinter einer
       Steady-Schranke, es gibt keine Adresse, auf die man zeigen könnte —
       `vtt_to_txt.py` schreibt für Podcasts darum nur die Marke.

       Ohne diesen Schritt blieben sie als rohe Klammern mitten im Satz
       stehen (275 Stück in zehn Notes), während ihre verlinkten
       Geschwister in den Rand wandern. Sie bekommen dieselbe Form, nur
       ohne Klick: Wo eine Passage im Gespräch sitzt, ist auch ohne Ziel
       eine Auskunft — und die Zeitleiste am linken Rand lebt davon. */
    const OHNE_ZIEL = /\[▶\s*(\d{1,3}):(\d{2})(?::(\d{2}))?\]/g;
    visit(tree, ["paragraph", "heading"], (absatz) => {
      let n = 0;
      visit(absatz, "text", (node, i, eltern) => {
        if (!eltern || !node.value.includes("▶")) return;
        const teile = [];
        let rest = 0, m;
        OHNE_ZIEL.lastIndex = 0;
        while ((m = OHNE_ZIEL.exec(node.value))) {
          if (m.index > rest) teile.push({ type: "text", value: node.value.slice(rest, m.index) });
          const [, a, b, c] = m;
          // `12:34` sind Minuten und Sekunden, `1:02:03` Stunden dazu.
          const t = c ? +a * 3600 + +b * 60 + +c : +a * 60 + +b;
          // Ohne Ziel führt die Marke nirgends hin. Vorgelesen wäre sie nur
          // „12 Uhr 34“ mitten im Satz, darum schweigt sie für Screenreader.
          const eigen = { className: ["ts", "ts--stumm"], "data-t": String(t), "aria-hidden": "true" };
          if (n > 0) eigen.style = `top:calc(.5em + ${(n * 1.55).toFixed(2)}em)`;
          teile.push({
            type: "emphasis",
            data: { hName: "span", hProperties: eigen },
            children: [{ type: "text", value: m[0].slice(1, -1).replace("▶", "").trim() }],
          });
          n++;
          rest = m.index + m[0].length;
        }
        if (!teile.length) return;
        if (rest < node.value.length) teile.push({ type: "text", value: node.value.slice(rest) });
        eltern.children.splice(i, 1, ...teile);
        return i + teile.length;
      });
    });

    markenImSatz(tree);

    /* ── 2. Wikilinks und Einbettungen ──────────────────────────────── */
    visit(tree, "text", (node, i, eltern) => {
      if (!eltern || !/!?\[\[/.test(node.value)) return;

      const teile = [];
      let rest = 0;
      const muster = /(!?)\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g;
      let m;
      while ((m = muster.exec(node.value))) {
        if (m.index > rest) {
          teile.push({ type: "text", value: node.value.slice(rest, m.index) });
        }
        const [, ruf, ziel, zusatz] = m;
        const eingebettet = ruf === "!";

        if (eingebettet && BILD.test(ziel)) {
          const datei = ziel.split("/").pop();
          /* Obsidians eigene Form: `![[bild.jpg|Beschreibung|700]]`. Die Zahl
             ist die Breite, der Rest die Beschreibung für alle, die das Bild
             nicht sehen — ein Screenreader liest sie vor. Ohne Beschreibung
             bleibt `alt=""`: Das Bild gilt dann als Zierde und wird
             übersprungen (so bei den Bannern, 05.11.2026). */
          const angaben = (zusatz ?? "").split("|").map((s) => s.trim()).filter(Boolean);
          const breite = angaben.find((s) => /^\d+$/.test(s)) ?? null;
          const beschreibung = angaben.filter((s) => !/^\d+$/.test(s)).join(" ");
          teile.push({
            type: "image",
            url: `/assets/${encodeURIComponent(datei)}`,
            alt: beschreibung,
            data: {
              hProperties: {
                loading: "lazy",
                ...(breite ? { width: breite } : {}),
              },
            },
          });
        } else if (ziel.startsWith("#")) {
          /* `[[#Überschrift]]` springt innerhalb derselben Note. Ohne Notenamen
             fand findeNote nichts, und bis zum 10.10.2026 standen solche
             Sprünge als tote Links da (23 Notes). */
          const teil = ziel.slice(1).trim();
          if (teil && !teil.startsWith("^")) {
            teile.push({
              type: "link",
              url: "#" + slug(teil),
              data: { hProperties: { className: ["wikilink"] } },
              children: [{ type: "text", value: zusatz || teil }],
            });
          } else {
            teile.push({ type: "text", value: zusatz || teil.replace(/^\^/, "") });
          }
        } else {
          const note = findeNote(ziel);
          /* `[[Note#Überschrift]]` springt an die Stelle. Obsidian schreibt
             die Überschrift als Text, die Seite trägt sie als Kennung nach
             GitHub-Art („die-schule-der-urteilsfähigkeit") — der Anker muss
             also denselben Weg gehen, sonst landet man am Kopf der Note.
             Bis zum 26.09.2026 stand hier der rohe Text, und keiner der
             Sprünge kam an. Blockverweise (`#^id`) gibt es nicht als
             Kennung; die fallen weg. */
          const teil = ziel.includes("#") ? ziel.split("#")[1].trim() : "";
          const anker = teil && !teil.startsWith("^") ? "#" + slug(teil) : "";
          const text = zusatz || note?.titel || ziel.split("/").pop();
          if (note) {
            teile.push({
              type: "link",
              url: note.url + anker,
              data: {
                hProperties: {
                  className: ["wikilink"],
                  "data-note": note.url,
                },
              },
              children: [{ type: "text", value: text }],
            });
          } else {
            fehlLinks.push(ziel);
            teile.push({
              type: "emphasis",
              data: { hName: "span", hProperties: { className: ["link-tot"], title: `Ziel nicht gefunden: ${ziel}` } },
              children: [{ type: "text", value: text }],
            });
          }
        }
        rest = m.index + m[0].length;
      }
      if (rest < node.value.length) {
        teile.push({ type: "text", value: node.value.slice(rest) });
      }
      eltern.children.splice(i, 1, ...teile);
      return [SKIP, i + teile.length];
    });

    /* ── 2b. Tabellen bekommen einen Rahmen zum Schieben ────────────── */
    /* Eine vierspaltige Tabelle in einer 41-rem-Spalte bricht jede Zelle
       in drei Zeilen um und wird unlesbar. Der Umschlag darf im Notfall
       waagerecht scrollen — und trägt die Gestalt (Kopfzeile, Linien,
       Ziffern) über die CSS-Klasse. */
    visit(tree, "table", (node, i, eltern) => {
      if (!eltern || eltern.type === "tabelle") return;
      /* Eine reine Nummernspalte („#", „1", leer) soll nicht breiter sein
         als ihr Kopf; eine „Titel"-Spalte dagegen braucht den meisten
         Platz. Das entscheidet sich am Kopftext — CSS kann ihn nicht
         lesen, also markieren wir es hier. */
      const kopf = node.children?.[0]?.children?.[0];
      const kopfText = (kopf ? zellenText(kopf) : "").trim();
      const klassen = ["tabelle"];
      if (/^(#|nr\.?|№|\d+)$/i.test(kopfText)) klassen.push("tabelle--nr");
      eltern.children[i] = {
        type: "tabelle",
        data: { hProperties: { className: klassen } },
        children: [node],
      };
      return SKIP;
    });

    /* ── 2c. Quellen-Verzeichnisse bekommen ihr eigenes Register ────── */
    /* Alles zwischen „## (Weiterführende) Quellen" und der nächsten
       Überschrift gleicher Stufe ist ein Verzeichnis, kein Fließtext. */
    {
      const kinder = tree.children;
      for (let i = 0; i < kinder.length; i++) {
        const k = kinder[i];
        if (k.type !== "heading" || k.depth !== 2) continue;
        if (!/quellen/i.test(zellenText(k))) continue;
        let j = i + 1;
        while (j < kinder.length && !(kinder[j].type === "heading" && kinder[j].depth <= 2)
               && kinder[j].type !== "thematicBreak") j++;
        if (j === i + 1) continue;
        const block = {
          type: "quellen",
          data: { hName: "div", hProperties: { className: ["quellen"] } },
          children: kinder.slice(i + 1, j),
        };
        kinder.splice(i + 1, j - i - 1, block);
        i += 1;
      }
    }

    /* ── 3. + 4. Callouts und O-Ton, in Dokumentreihenfolge ─────────── */
    visit(tree, (node) => {
      // Zeitstempel merken, während wir durchlaufen — der O-Ton erbt ihn
      if (node.data?.hProperties?.["data-t"]) {
        letzterT = Number(node.data.hProperties["data-t"]);
        letzterV = node.data.hProperties["data-v"] ?? null;
        return;
      }
      if (node.type !== "blockquote") return;

      // Zeitstempel im Zitat selbst — „> [▶ 18:47](…) — „…““, 298 Zitate in
      // 42 Notes. Der gilt, nicht der letzte davor: Sonst stand unter einem
      // Satz aus Minute 18 „Im Gespräch — 3:09“. Weil der Knoten hier mit
      // SKIP endet, sähe der Lauf die Marken im Inneren sonst nie.
      const innen = [];
      visit(node, (k) => {
        const p = k.data?.hProperties;
        if (k !== node && p?.["data-t"]) innen.push(p);
      });
      const nachher = () => {
        if (!innen.length) return;
        const p = innen[innen.length - 1];
        letzterT = Number(p["data-t"]);
        letzterV = p["data-v"] ?? null;
      };

      const ersterAbsatz = node.children?.[0];
      const ersterText = ersterAbsatz?.children?.[0];
      const roh = ersterText?.type === "text" ? ersterText.value : "";
      const kopf = /^\[!(\w+)\][+-]?\s*(.*)/.exec(roh);

      if (kopf) {
        let [, art, titel] = kopf;
        const klassen = CALLOUT[art.toLowerCase()] ?? ["kopfnote"];
        ersterText.value = roh.slice(kopf[0].length).replace(/^\n/, "");
        /* Zeitmarken im Titel — „> [!warning] Vereinfacht — X ([▶ 1:52](…)–[▶ 2:30](…))“,
           rund 200 Faktencheck-Titel in 17 Notes (seit der Reihe KI-Agenten). Der Titel
           ist nur der Text bis zur ersten Marke; die Marken wandern in den Rand, und
           zurück blieben „(“ im Titel und „–)“ am Anfang des Absatzes (Andreas, 21.11.2026).
           Stehen zwischen den Klammern nur Marken und Satzzeichen, gehen die Klammern
           und Striche mit, wie bei den Klammern im Fließtext (Schritt 1). */
        if (/\(\s*$/.test(titel ?? "") && !ersterText.value.trim()) {
          const kinder = ersterAbsatz.children;
          let ende = -1;
          for (let k = 1; k < kinder.length; k++) {
            const c = kinder[k];
            if (c.data?.hProperties?.className?.includes?.("ts")) continue;
            if (c.type === "text" && /^\s*[–—,;-]?\s*$/.test(c.value)) continue;
            if (c.type === "text" && /^\s*\)/.test(c.value)) ende = k;
            break;
          }
          if (ende > 0) {
            titel = titel.replace(/\s*\(\s*$/, "");
            for (let k = 1; k < ende; k++) if (kinder[k].type === "text") kinder[k].value = "";
            kinder[ende].value = kinder[ende].value.replace(/^\s*\)\s*\n?/, "");
          }
        }
        if (!ersterText.value.trim() && ersterAbsatz.children.length === 1) {
          node.children.shift();
        }
        node.data = { hName: "div", hProperties: { className: klassen } };
        if (titel?.trim()) {
          node.children.unshift({
            type: "paragraph",
            data: { hName: "span", hProperties: { className: ["block-label"] } },
            children: [{ type: "text", value: titel.trim() }],
          });
        }
        nachher();
        return SKIP;
      }

      // Kein Callout → gesprochenes Wort. Hörbar machen.
      if (innen.length) {
        letzterT = Number(innen[0]["data-t"]);
        letzterV = innen[0]["data-v"] ?? null;
      }
      const eigen = { className: ["oton"] };
      if (letzterT != null) eigen["data-t"] = String(letzterT);
      if (letzterT != null && letzterV) eigen["data-v"] = letzterV;

      // Kennen wir das Ende der Passage, spielt das Zitat genau seinen Satz
      // und hält an — dann heißt es „Hören". Kennen wir es nicht, steigt man
      // ins Gespräch ein und es läuft weiter. Die Beschriftung sagt, was
      // wirklich passiert; sie verspricht nie mehr, als sie kann.
      let ende = null;
      if (letzterT != null && fm.video) {
        // Ohne die Randmarken — sie sind keine gesprochenen Worte
        const roh = sprechtext(node).replace(/^\s*/, "");
        ende = ZITAT_ENDEN[zitatSchluessel(letzterV ?? fm.video, letzterT, roh)] ?? null;
        if (ende != null) eigen["data-ende"] = String(ende);
      }

      node.data = { hName: "blockquote", hProperties: eigen };
      if (letzterT != null) {
        node.children.push({
          type: "paragraph",
          data: { hName: "span", hProperties: { className: ["oton__horen"] } },
          children: [{
            type: "text",
            value: ende != null
              ? `Hören — ${mmss(letzterT)}`
              : `Im Gespräch — ${mmss(letzterT)}`,
          }],
        });
      }
      nachher();
      return SKIP;
    });

    /* ── Verbindungen ernten ────────────────────────────────────────
       Der `## Verbindungen`-Abschnitt trägt schon beides: das Ziel und den
       Grund, in ganzen Sätzen. Genau der Stoff für die Rand-Karten — wir
       müssen ihn nur heben, nicht erfinden. */
    fm.verbindungen = [];
    {
      const k = tree.children;
      let i = k.findIndex(
        (n) => n.type === "heading" && n.depth === 2 && text(n).toLowerCase().startsWith("verbindungen"),
      );
      if (i >= 0) {
        for (i++; i < k.length; i++) {
          const n = k[i];
          if (n.type === "heading" && n.depth <= 2) break;
          /* Die zweite Schreibweise: eine Liste, `- [[Ziel]] — Satz`. 161
             Notes führen ihre Verbindungen nur so, 68 gemischt — bei ihnen
             blieb die Randspalte leer oder halb (Cipolla, 20.09.2026). Der
             Link muss den Eintrag eröffnen (davor höchstens `**` oder `→`);
             steht er mitten im Satz, ist er eine Erwähnung, kein Ziel. Tote
             Links sind hier schon `span`, fallen also von selbst heraus. */
          if (n.type === "list") {
            for (const li of n.children) {
              let link = null;
              visit(li, "link", (l) => { link ??= l; });
              if (!link?.url?.startsWith("/")) continue;
              const ganz = text(li).replace(/\s+/g, " ").trim();
              const titel = text(link).trim();
              const vor = ganz.indexOf(titel);
              if (vor < 0 || !/^[→\s]*$/.test(ganz.slice(0, vor))) continue;
              fm.verbindungen.push({
                url: link.url,
                titel,
                warum: ganz.slice(vor + titel.length).replace(/^[\s—–:-]+/, "").trim(),
              });
            }
            continue;
          }
          if (n.type !== "heading" || n.depth !== 3) continue;
          let link = null;
          visit(n, "link", (l) => { link ??= l; });
          const warum = k[i + 1]?.type === "paragraph" ? text(k[i + 1]) : "";
          fm.verbindungen.push({
            url: link?.url ?? null,
            titel: text(n).replace(/^→\s*/, "").trim(),
            warum: warum.replace(/\s+/g, " ").trim(),
          });
        }
      }
    }

    /* ── Nachbesprechung: der Sprung dorthin ────────────────────────
       Manche Notes gehen nach dem Video weiter — `## Nachbesprechung`
       nimmt zwei, drei Themen des Abends noch einmal auf und führt ins
       Panorama (seit 26.09.2026, Münkler als erste). Sie steht weit unten,
       nach Tausenden Wörtern; ohne Sprung findet sie nur, wer bis dahin
       liest. Also nennt die Randspalte ihre Themen, mit Anker.
       Die Kennungen zählen wir hier selbst mit demselben Verfahren, das
       rehype später an die Überschriften schreibt — über *alle*
       Überschriften, damit auch eine doppelte („…-1") richtig ankommt. */
    fm.nachbesprechung = null;
    {
      const zaehler = new GithubSlugger();
      let drin = false;
      for (const n of tree.children) {
        if (n.type !== "heading") continue;
        const t = text(n).trim();
        const id = zaehler.slug(t);
        if (n.depth <= 2) drin = n.depth === 2 && /^nachbesprechung\b/i.test(t);
        if (drin && n.depth === 2) fm.nachbesprechung = { anker: id, themen: [] };
        else if (drin && n.depth === 3) fm.nachbesprechung.themen.push({ titel: t, anker: id });
      }
    }

    /* ── Die eigenen Notes einer Vita ───────────────────────────────
       `## Gedankenwelten-Notes` steht am Ende jeder DenkerVita, nach der
       ganzen Biografie — wer wissen will, was es von dieser Person zu
       lesen gibt, muss erst hinunter (Andreas, 30.10.2026). Also nennt
       die Randspalte die Titel gleich oben. Fette Zwischenzeilen
       („Über sie", „Wo sie mitspricht") bleiben als Gruppen erhalten;
       tote Links sind schon `span` und fallen heraus. */
    fm.eigeneNotes = null;
    {
      const zaehler = new GithubSlugger();
      let drin = false;
      let gruppe = null;
      const gruppen = [];
      for (const n of tree.children) {
        if (n.type === "heading") {
          const t = text(n).trim();
          const id = zaehler.slug(t);
          if (n.depth <= 2) drin = n.depth === 2 && /^gedankenwelten-notes\b/i.test(t);
          if (drin) fm.eigeneNotes = { anker: id, gruppen, zahl: 0 };
          continue;
        }
        if (!drin) continue;
        if (n.type === "paragraph" && n.children.length === 1 && n.children[0].type === "strong") {
          gruppe = { titel: text(n).trim(), notes: [] };
          gruppen.push(gruppe);
          continue;
        }
        if (n.type !== "list") continue;
        for (const li of n.children) {
          let link = null;
          visit(li, "link", (l) => { link ??= l; });
          if (!link?.url?.startsWith("/")) continue;
          if (!gruppe) { gruppe = { titel: null, notes: [] }; gruppen.push(gruppe); }
          gruppe.notes.push({ url: link.url, titel: text(link).trim() });
          fm.eigeneNotes.zahl++;
        }
      }
      if (fm.eigeneNotes) fm.eigeneNotes.gruppen = gruppen.filter((g) => g.notes.length);
      if (!fm.eigeneNotes?.zahl) fm.eigeneNotes = null;
    }

    /* ── Kopf-Elemente aus dem Fließtext ziehen ─────────────────────── */

    // Das <h1> doppelt den Titel — das Layout setzt ihn selbst
    if (tree.children[0]?.type === "heading" && tree.children[0].depth === 1) {
      tree.children.shift();
    }

    // `## Inhalt` ist reines Gerüst und benennt nichts — raus damit
    tree.children = tree.children.filter(
      (n) => !(n.type === "heading" && n.depth === 2 && text(n).trim().toLowerCase() === "inhalt"),
    );

    // Das Banner gehört in den Kopf, nicht in den Text. Es ist das erste
    // allein stehende Bild vor der ersten Überschrift — der Dateiname muss
    // nicht „banner" heißen (die frühen PNG-Banner tun das nicht, 13.09.2026).
    for (let i = 0; i < Math.min(4, tree.children.length); i++) {
      const k = tree.children[i];
      if (k.type === "heading") break;
      const bild = k.type === "paragraph" && k.children?.length === 1 && k.children[0].type === "image"
        ? k.children[0] : (k.type === "image" ? k : null);
      if (bild && /\.(?:jpe?g|png|webp|gif|avif)(?:[?#].*)?$/i.test(bild.url)) {
        fm.banner = bild.url;
        // `![[…-banner.jpg|Beschreibung|1200]]`: Was das Bild zeigt, für die,
        // die es nicht sehen. Ohne Beschreibung bleibt es Zier (05.11.2026).
        fm.bannerAlt = bild.alt ?? "";
        tree.children.splice(i, 1);
        break;
      }
    }

    fm.zeitstempel = [];
    visit(tree, (n) => {
      const t = n.data?.hProperties?.["data-t"];
      if (t && !fm.zeitstempel.includes(Number(t))) fm.zeitstempel.push(Number(t));
    });
    fm.fehlLinks = [...new Set(fehlLinks)];
  };
}
