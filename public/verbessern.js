/* Verbessern — einen Abschnitt neu fassen, das Original daneben.

   Ohne dieses Skript ist der Satz unter der Note ein mailto. Mit ihm
   zerlegt es den Text an seinen Überschriften (## und ###) in Abschnitte,
   macht aus jedem lesbaren Klartext (ohne Zeitmarken, ohne Hörknöpfe) und
   öffnet beim Klick ein Blatt: links fest, rechts zum Ändern. Entwürfe
   bleiben bis zum Neuladen im Speicher — wer den Abschnitt wechselt oder
   das Blatt schließt, verliert nichts. */

(async () => {
  const text = document.getElementById("text");
  const box = document.getElementById("verb");
  if (!text || !box) return;

  /* ── Admin-Eingang ── Andreas' Fassungen gehen an den Dienst über das Tailnet; dort setzt
     Caddy einen Schlüssel, den es öffentlich nicht gibt. Auf der Tailnet-Spiegelung (…ts.net)
     ist das dieselbe Herkunft. Auf gedankenwelten.org nur, wenn dieser Browser die Adresse des
     Eingangs kennt — einmal eingeschaltet über #gw-admin=<Adresse>, aus mit #gw-admin=aus.
     Die Adresse steht nur im localStorage, nie im Code. Ohne Tailnet scheitert die Frage
     still, und alles bleibt, wie es für jeden Leser ist. */
  const SPEICHER = "gw-admin";
  // Nur unser eigener Eingang wird angenommen — verglichen über die Prüfsumme der Adresse,
  // damit kein präparierter Link einem Leser einen fremden Eingang unterschiebt.
  const EINGANG_SHA256 = "4c929ec38ef310d5cd627c158ede0b407d034d6d3cd779689728c07387e894f9";
  const istUnserEingang = async (w) => {
    try {
      const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(w));
      return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("") === EINGANG_SHA256;
    } catch { return false; }
  };
  const schalter = location.hash.match(/^#gw-admin=(.+)$/);
  if (schalter) {
    const w = decodeURIComponent(schalter[1]);
    try {
      if (w === "aus") localStorage.removeItem(SPEICHER);
      else if (await istUnserEingang(w)) localStorage.setItem(SPEICHER, w);
    } catch { /* ohne Speicher kein Admin */ }
    // Einmal frisch laden: Der Schalter ist gesetzt, die Adresse aus der Zeile verschwunden.
    location.replace(location.pathname + location.search);
    return;
  }
  const aufSpiegel = /\.ts\.net$/.test(location.hostname);
  let basis = null;                       // null: gar nicht erst fragen
  if (aufSpiegel) basis = "";
  else {
    try { basis = localStorage.getItem(SPEICHER); } catch { basis = null; }
    if (basis !== null && !(await istUnserEingang(basis))) basis = null;
  }
  let admin = false;
  if (basis !== null) {
    try {
      const r = await fetch(basis + "/api/rueckmeldung/vorschlag", { cache: "no-store" });
      admin = !!(await r.json()).admin;
    } catch { admin = false; }
  }
  const ziel = (admin ? basis : "") + "/api/rueckmeldung/vorschlag";
  if (!admin && box.dataset.oeffentlich === "0") return;

  const form = document.getElementById("verbForm");
  const wahl = document.getElementById("verbAbschnitt");
  const original = document.getElementById("verbOriginal");
  const fassung = document.getElementById("verbFassung");
  const warum = document.getElementById("verbWarum");
  const mail = document.getElementById("verbMail");
  const zaehler = document.getElementById("verbZaehler");
  const antwort = document.getElementById("verbAntwort");
  const senden = form.querySelector(".verb__senden");
  const felder = [form.querySelector(".verb__seiten"), warum, mail, form.querySelector(".verb__fuss")];

  /* ── Abschnitte ── */
  const KOPF = "h2[id], h3[id]";
  // Was keine Prosa ist, die man verbessern könnte: die Fragen am Ende und
  // die Verbindungen (die stehen ohnehin in der Randspalte).
  const OHNE = /^(weiterdenken|verbindungen|inhalt)\b/i;
  const WEG = ".ts:not(.ts--wort), .oton__horen, img, svg, button, iframe, video, audio, script, style, .verb-griff";
  const AUSSEN = ".marken-zeile, .verbessern-hinweis, [hidden], hr, script, style, figure, iframe";

  const flach = (el) => {
    const c = el.cloneNode(true);
    c.querySelectorAll(WEG).forEach((n) => n.remove());
    // Wo eine Zeitmarke saß, bliebe sonst ein Leerzeichen vor dem Punkt.
    return c.textContent.replace(/\s+/g, " ").replace(/ ([.,;:!?)“»])/g, "$1").trim();
  };

  function bloecke(el, aus) {
    if (el.matches(WEG) || el.matches(AUSSEN)) return;
    const tag = el.tagName;
    if (tag === "UL" || tag === "OL") {
      [...el.children].forEach((li, i) => {
        const t = flach(li);
        if (t) aus.push((tag === "OL" ? `${i + 1}. ` : "– ") + t);
      });
      return;
    }
    if (tag === "TABLE") {
      for (const tr of el.querySelectorAll("tr")) {
        const t = [...tr.children].map(flach).join(" | ");
        if (t.replace(/[|\s]/g, "")) aus.push(t);
      }
      return;
    }
    if (el.classList.contains("block-label")) {
      const t = flach(el);
      if (t) aus.push(`[${t}]`);
      return;
    }
    // Ein Behälter (Callout, Zitat, aufklappbarer Block) ohne eigenen
    // Fließtext: seine Kinder einzeln, damit Absätze Absätze bleiben.
    const eigenerText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!/^(P|H4|H5|H6|PRE|SUMMARY|DT|DD)$/.test(tag) && el.children.length && !eigenerText) {
      for (const k of el.children) bloecke(k, aus);
      return;
    }
    const t = flach(el);
    if (t) aus.push(t);
  }

  function abschnitteBauen() {
    const liste = [];
    let jetzt = { id: "", titel: "Anfang", kopf: null, teile: [] };
    let draussen = false;   // unter einem ## Weiterdenken/Verbindungen — samt seinen ###
    for (const el of text.children) {
      if (el.matches(KOPF)) {
        liste.push(jetzt);
        const titel = flach(el);
        if (el.tagName === "H2") draussen = OHNE.test(titel);
        jetzt = { id: el.id, titel, kopf: el, teile: [], draussen: draussen || OHNE.test(titel) };
      } else {
        jetzt.teile.push(el);
      }
    }
    liste.push(jetzt);
    return liste
      .filter((a) => !a.draussen && !OHNE.test(a.titel))
      .map((a) => {
        const aus = [];
        a.teile.forEach((el) => bloecke(el, aus));
        // Der Anfang trägt meist den Aufmacher („Worum es geht“) — dann soll er so heißen.
        const titel = !a.kopf && a.teile.some((el) => el.matches?.(".vorspann") || el.querySelector?.(".vorspann"))
          ? "Aufmacher · Worum es geht" : a.titel;
        return { ...a, titel, text: aus.join("\n\n") };
      })
      .filter((a) => a.text.length > 0);
  }

  const abschnitte = abschnitteBauen();
  if (!abschnitte.length) return;

  /* ── Gespräch im Blatt (nur Admin) ── je Abschnitt ein eigener Verlauf. */
  const gespraeche = new Map();
  let gespraechZeigen = () => {};
  let fuerClaudeOderLeer = () => [];

  if (admin) {
    document.documentElement.classList.add("gw-admin");
    // Der Aufhänger im Kopf ist die `description` aus dem Frontmatter — für Andreas ganz oben in der Wahl.
    const kopfzeile = document.querySelector(".standfirst");
    if (kopfzeile && kopfzeile.textContent.trim()) {
      abschnitte.unshift({ id: "description", titel: "Aufhänger · description", kopf: null,
                           teile: [kopfzeile], text: kopfzeile.textContent.replace(/\s+/g, " ").trim() });
    }
    form.querySelector(".verb__hinweis").textContent =
      "Admin: Links das Original, rechts deine Fassung. Sie geht nicht in die Leserpost, sondern liegt für Claude bereit — sag im Chat: „Setz meine Fassungen um.“";
    warum.placeholder = "Was soll Claude dazu wissen? (freiwillig)";
    mail.hidden = true;
    felder.splice(felder.indexOf(mail), 1);
    const klein = form.querySelector(".verb__klein");
    klein.textContent = "Admin-Eingang über das Tailnet. Landet in owner-inbox/Admin-Fassungen.md, nicht im /moin. ";
    const umschalten = document.createElement("a");
    if (aufSpiegel) {
      umschalten.href = "https://gedankenwelten.org" + location.pathname + "#gw-admin=" + encodeURIComponent(location.origin);
      umschalten.textContent = "Auch auf gedankenwelten.org einschalten";
    } else {
      umschalten.href = "#gw-admin=aus";
      umschalten.textContent = "Admin in diesem Browser ausschalten";
      umschalten.addEventListener("click", () => setTimeout(() => location.reload(), 50));
    }
    klein.append(umschalten);
    senden.textContent = "Für Claude vormerken";

    const g = document.createElement("div");
    g.className = "verb__gespraech";
    g.innerHTML = `<div class="verb__verlauf" aria-live="polite" hidden></div>
      <div class="verb__fragezeile">
        <textarea class="verb__frage" rows="2" placeholder="Mit Claude über diesen Abschnitt sprechen … (⌘↵ schickt)"
                  aria-label="Frage an Claude zu diesem Abschnitt"></textarea>
        <button type="button" class="verb__fragen">Fragen</button>
      </div>`;
    warum.before(g);
    felder.push(g);
    const verlaufEl = g.querySelector(".verb__verlauf");
    const frageEl = g.querySelector(".verb__frage");
    const fragenKnopf = g.querySelector(".verb__fragen");
    const absaetzeIn = (el, t) => absaetze(t).forEach((x) => {
      const p = document.createElement("p"); p.textContent = x; el.append(p);
    });
    const blase = (w) => {
      const d = document.createElement("div");
      d.className = `verb__blase verb__blase--${w.rolle}` + (w.fehler ? " verb__blase--fehler" : "");
      const wer = document.createElement("b");
      wer.textContent = w.rolle === "andreas" ? "Du" : "Claude";
      d.append(wer);
      absaetzeIn(d, w.text);
      if (w.fassung) {
        const vor = document.createElement("div");
        vor.className = "verb__vorschlag";
        absaetzeIn(vor, w.fassung);
        const k = document.createElement("button");
        k.type = "button"; k.className = "verb__uebernehmen"; k.textContent = "In meine Fassung übernehmen";
        k.addEventListener("click", () => { fassung.value = w.fassung; vergleichen(); fassung.focus(); });
        d.append(vor, k);
      }
      return d;
    };
    gespraechZeigen = (i) => {
      const liste = gespraeche.get(i) ?? [];
      verlaufEl.replaceChildren(...liste.map(blase));
      verlaufEl.hidden = !liste.length;
      verlaufEl.scrollTop = verlaufEl.scrollHeight;
    };
    // Was Claude als Verlauf zurückbekommt: ohne Fehlermeldungen, Vorschläge im Text.
    const fuerClaude = (liste) => liste.filter((w) => !w.fehler).map((w) => ({
      rolle: w.rolle, text: w.fassung ? `${w.text}\n\n[Vorgeschlagene Fassung]\n${w.fassung}` : w.text,
    }));
    async function fragen() {
      const frage = frageEl.value.trim();
      if (!frage || aktiv < 0 || fragenKnopf.disabled) return;
      const i = aktiv, a = abschnitte[i];
      const liste = gespraeche.get(i) ?? [];
      const bisher = fuerClaude(liste);
      liste.push({ rolle: "andreas", text: frage });
      gespraeche.set(i, liste);
      frageEl.value = "";
      fragenKnopf.disabled = true;
      fragenKnopf.textContent = "Claude denkt …";
      gespraechZeigen(i);
      try {
        const r = await fetch(basis + "/api/rueckmeldung/gespraech", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            note: box.dataset.note, titel: box.dataset.titel, abschnitt_titel: a.titel,
            original: a.text, fassung: aktiv === i ? fassung.value : (entwuerfe.get(i) ?? a.text),
            verlauf: bisher, frage,
          }),
        });
        const d = await r.json().catch(() => ({}));
        liste.push(r.ok && d.ok
          ? { rolle: "claude", text: d.antwort || "", fassung: d.fassung || null }
          : { rolle: "claude", text: d.fehler || "Das hat nicht geklappt.", fehler: true });
      } catch {
        liste.push({ rolle: "claude", text: "Das hat nicht geklappt. Ist das Tailnet erreichbar?", fehler: true });
      }
      fragenKnopf.disabled = false;
      fragenKnopf.textContent = "Fragen";
      if (aktiv === i) gespraechZeigen(i);
    }
    fuerClaudeOderLeer = (i) => fuerClaude(gespraeche.get(i) ?? []);
    fragenKnopf.addEventListener("click", fragen);
    frageEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); fragen(); }
    });
    // Gedanken haben öffentlich keinen Satz unter dem Text — im Admin-Modus schon.
    if (!document.querySelector("[data-verbessern]")) {
      const p = document.createElement("p");
      p.className = "verbessern-hinweis";
      p.setAttribute("data-pagefind-ignore", "");
      const a = document.createElement("a");
      a.href = "#";
      a.setAttribute("data-verbessern", "");
      a.textContent = "Admin: Abschnitt neu fassen";
      p.append(a);
      text.append(p);
    }
  }

  // Doppelte Titel (zweimal „Faktencheck") im Menü unterscheidbar halten.
  const gesehen = {};
  abschnitte.forEach((a, i) => {
    const o = document.createElement("option");
    gesehen[a.titel] = (gesehen[a.titel] ?? 0) + 1;
    o.value = String(i);
    o.textContent = gesehen[a.titel] > 1 ? `${a.titel} (${gesehen[a.titel]})` : a.titel;
    wahl.append(o);
  });

  /* ── Der Griff am Rand ── nur dort, wo eine Maus über Überschriften
     fahren kann; sichtbar erst, wenn sie darauf liegt (verbessern.css). */
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
    abschnitte.forEach((a, i) => {
      if (!a.kopf) return;
      const g = document.createElement("button");
      g.type = "button";
      g.className = "verb-griff" + (a.kopf.querySelector(".ts") ? " verb-griff--tief" : "");
      g.textContent = "anfassen";
      g.setAttribute("aria-label", `Abschnitt „${a.titel}“ neu fassen`);
      g.addEventListener("click", (e) => { e.preventDefault(); oeffnen(i, g); });
      // Der Griff sitzt in der Überschrift. Ohne eigenen Namen hieße sie für
      // die Vorlesestimme „… anfassen“, bei jedem Sprung von Abschnitt zu
      // Abschnitt. Der Knopf bleibt erreichbar, nur nicht als Teil des Titels.
      a.kopf.setAttribute("aria-label", a.titel);
      a.kopf.append(g);
    });
  }

  /* ── Welcher Abschnitt ist gemeint? ── Erst eine Markierung im Text,
     sonst der Abschnitt, der gerade auf Augenhöhe steht. */
  function gemeint() {
    const sel = getSelection();
    const anker = sel && sel.rangeCount && !sel.isCollapsed ? sel.anchorNode : null;
    const hoehe = innerHeight * 0.35;
    let treffer = 0;
    abschnitte.forEach((a, i) => {
      if (anker && a.teile.some((el) => el.contains(anker))) treffer = -1 - i;
    });
    if (treffer < 0) return -1 - treffer;
    abschnitte.forEach((a, i) => {
      const erstes = a.kopf ?? a.teile[0];
      if (erstes && erstes.getBoundingClientRect().top < hoehe) treffer = i;
    });
    return treffer;
  }

  /* ── Das Blatt ── */
  const entwuerfe = new Map();
  let aktiv = -1, seit = 0, zurueck = null;

  const absaetze = (t) => t.split(/\n\s*\n/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);

  function originalZeigen(i) {
    original.replaceChildren(...absaetze(abschnitte[i].text).map((t) => {
      const p = document.createElement("p");
      p.textContent = t;
      return p;
    }));
    original.scrollTop = 0;
  }

  // Links leise markieren, welche Absätze rechts nicht mehr so stehen.
  function vergleichen() {
    const neu = new Set(absaetze(fassung.value));
    let anders = 0;
    for (const p of original.children) {
      const weg = !neu.has(p.textContent);
      p.classList.toggle("anders", weg);
      if (weg) anders++;
    }
    const alt = new Set([...original.children].map((p) => p.textContent));
    const dazu = [...neu].filter((t) => !alt.has(t)).length;
    const n = Math.max(anders, dazu);
    zaehler.textContent = n === 0 ? "" : n === 1 ? "· ein Absatz geändert" : `· ${n} Absätze geändert`;
  }

  function zeigen(i) {
    if (aktiv >= 0) entwuerfe.set(aktiv, fassung.value);
    aktiv = i;
    wahl.value = String(i);
    originalZeigen(i);
    fassung.value = entwuerfe.get(i) ?? abschnitte[i].text;
    fassung.scrollTop = 0;
    vergleichen();
    gespraechZeigen(i);
  }

  const sagen = (was, fehler = false) => {
    antwort.textContent = was;
    antwort.hidden = !was;
    antwort.classList.toggle("ist-fehler", fehler);
  };
  const felderZeigen = (ja) => felder.forEach((el) => { el.hidden = !ja; });

  function oeffnen(i, von) {
    zurueck = von ?? document.activeElement;
    felderZeigen(true);
    sagen("");
    senden.disabled = false;
    box.hidden = false;
    document.documentElement.classList.add("verb-offen");
    zeigen(i);
    seit = seit || Date.now();
    fassung.focus({ preventScroll: true });
    fassung.setSelectionRange(0, 0);
  }

  function schliessen() {
    if (aktiv >= 0) entwuerfe.set(aktiv, fassung.value);
    box.hidden = true;
    document.documentElement.classList.remove("verb-offen");
    zurueck?.focus?.({ preventScroll: true });
  }

  document.querySelectorAll("[data-verbessern]").forEach((el) =>
    el.addEventListener("click", (e) => { e.preventDefault(); oeffnen(gemeint(), el); }));
  box.querySelectorAll("[data-verb-zu]").forEach((el) => el.addEventListener("click", schliessen));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !box.hidden) schliessen();
  });
  wahl.addEventListener("change", () => zeigen(Number(wahl.value)));
  fassung.addEventListener("input", vergleichen);

  // Beide Seiten laufen beim Blättern mit, damit links dieselbe Stelle steht.
  let fuehrt = null;
  const mitlaufen = (von, nach) => () => {
    if (fuehrt && fuehrt !== von) return;
    fuehrt = von;
    const weg = von.scrollHeight - von.clientHeight;
    nach.scrollTop = weg > 0 ? (von.scrollTop / weg) * (nach.scrollHeight - nach.clientHeight) : 0;
    clearTimeout(mitlaufen.t);
    mitlaufen.t = setTimeout(() => { fuehrt = null; }, 120);
  };
  fassung.addEventListener("scroll", mitlaufen(fassung, original));
  original.addEventListener("scroll", mitlaufen(original, fassung));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const a = abschnitte[aktiv];
    const neu = fassung.value.trim();
    if (absaetze(neu).join("\n") === absaetze(a.text).join("\n")) {
      sagen("Noch ist nichts geändert.", true);
      fassung.focus();
      return;
    }
    senden.disabled = true;
    sagen("");
    try {
      const r = await fetch(ziel, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seite: location.pathname,
          note: box.dataset.note,
          abschnitt: a.id,
          titel: a.titel,
          stand: box.dataset.stand,
          original: a.text,
          fassung: neu,
          warum: warum.value.trim(),
          mail: admin ? "" : mail.value.trim(),
          t: Date.now() - seit,
          ...(admin ? { gespraech: fuerClaudeOderLeer(aktiv) } : {}),
          website: form.elements.website?.value ?? "",
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok) {
        const mitAdresse = !!mail.value.trim();
        gespraeche.delete(aktiv);
        entwuerfe.delete(aktiv);
        aktiv = -1;            // das Abgeschickte ist kein Entwurf mehr
        warum.value = "";
        felderZeigen(false);
        if (d.admin) {
          sagen(`Liegt bereit (#${d.id}). Sag im Chat: „Setz meine Fassungen um.“`);
        } else {
          sagen(mitAdresse
            ? "Danke. Wir sehen es uns an, und du bekommst Bescheid — so oder so."
            : "Danke. Wir sehen es uns an.");
          window.umami?.track?.("vorschlag");   // nur die Zahl, nie der Text
        }
        setTimeout(() => { if (!box.hidden) schliessen(); }, 3200);
      } else {
        senden.disabled = false;
        sagen(d.fehler || "Das hat nicht geklappt. Schreib sonst an luc@gedankenwelten.org.", true);
      }
    } catch {
      senden.disabled = false;
      sagen("Das hat nicht geklappt. Schreib sonst an luc@gedankenwelten.org.", true);
    }
  });
})();
