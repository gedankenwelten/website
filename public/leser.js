/* Der Leser — Zeitleiste, Vorschaubilder, Begleiter-Player.
   Bewusst ohne Framework: das hier ist Verhalten am fertigen Dokument,
   keine Zustandsverwaltung. */

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const rail = document.getElementById("rail");
const anker = [...document.querySelectorAll("[data-t]")];

/* ── Zeitleiste ──
   Die Marken sitzen auf ihrer Position IM GESPRÄCH, nicht im Text. Beim
   Scrollen springt der Zeiger — und macht sichtbar, dass eine Note eine
   Komposition ist und keine Mitschrift. */
/* ── Die Lesestelle ──
   Die Marke, an der das Auge gerade ruht: die nächste an der Lesezeile
   (etwas über der Mitte). Steht keine im Fenster, gilt die letzte, an der
   man schon vorbei ist — man liest ja in ihrem Abschnitt weiter. Zeitleiste,
   Tastenkürzel und ▶-Knopf fragen alle hier nach, damit sie dasselbe meinen. */
function lesestelle() {
  const mitte = innerHeight * 0.42;
  let beste = null, dist = Infinity, zuletzt = null;
  for (const a of anker) {
    const r = a.getBoundingClientRect();
    if (r.top < mitte) zuletzt = a;
    if (r.top > innerHeight || r.bottom < 0) continue;
    const d = Math.abs(r.top - mitte);
    if (d < dist) { dist = d; beste = a; }
  }
  return beste || zuletzt || anker[0] || null;
}

/* Der Hörzeiger in der Zeitleiste — gesetzt vom Begleiter, gezeichnet hier,
   wo die Leiste ihre Maße kennt. Ohne Leiste (Telefon) tut er nichts. */
let hoerzeigerSetzen = () => {};

if (rail && anker.length) {
  const DAUER = Number(rail.dataset.dauer) || 1;
  const oben = 88, unten = 88;
  const haupt = document.getElementById("begleiter")?.dataset.video;
  const vid = (a) => a.dataset.v || haupt;

  /* Zitiert eine Note mehrere Videos, bekommt jedes seinen Abschnitt auf
     der Leiste — in der Reihenfolge, in der der Text sie aufschlägt. Auf
     *einer* Skala landeten die Marken eines kurzen Zweitvideos (0:46) oben
     beim Anfang des Hauptvideos, und der Zeiger sprang am Ende der Note
     zurück an den Anfang. Die Länge eines Abschnitts ist die späteste
     zitierte Stelle; ein kurzer bekommt eine Mindesthöhe, damit man ihn
     sieht. */
  const videos = [...new Set(anker.map(vid))];
  const laenge = new Map(videos.map((v) => [v, videos.length === 1 ? DAUER
    : Math.max(60, ...anker.filter((a) => vid(a) === v).map((a) => +a.dataset.t)) * 1.02]));
  const NAHT = videos.length > 1 ? 0.03 : 0;
  const summe = [...laenge.values()].reduce((x, y) => x + y, 0);
  const roh = videos.map((v) => Math.max(laenge.get(v) / summe, 0.07));
  const platz = 1 - NAHT * (videos.length - 1);
  const anteil = new Map(videos.map((v, i) => [v, roh[i] / roh.reduce((x, y) => x + y, 0) * platz]));
  const beginn = new Map();
  videos.reduce((pos, v) => { beginn.set(v, pos); return pos + anteil.get(v) + NAHT; }, 0);

  const yVon = (t, v = videos[0]) => {
    const f = (beginn.get(v) ?? 0) + (anteil.get(v) ?? 1) * Math.min(1, t / (laenge.get(v) || DAUER));
    return `calc(${oben}px + (100% - ${oben + unten}px) * ${f})`;
  };
  const marken = new Map();
  const schluessel = (t, v) => `${v}|${t}`;

  // Die Nähte: ein Strich quer über die Leiste, wo das nächste Video beginnt.
  videos.slice(1).forEach((v, i) => {
    const n = document.createElement("div");
    n.className = "rail__naht";
    n.style.top = `calc(${oben}px + (100% - ${oben + unten}px) * ${beginn.get(v) - NAHT / 2})`;
    n.title = `${i + 2}. Video`;
    rail.appendChild(n);
  });
  if (videos.length > 1) {
    const kappe = rail.querySelector(".rail__cap--unten");
    if (kappe) kappe.textContent = `${videos.length} Videos`;
  }

  const gesehen = new Set();
  anker.forEach((a) => {
    const t = +a.dataset.t, v = vid(a), k = schluessel(t, v);
    if (gesehen.has(k)) return;
    gesehen.add(k);
    const m = document.createElement("div");
    m.className = "mark";
    m.style.top = yVon(t, v);
    m.title = mmss(t);
    m.onclick = () => a.scrollIntoView({ block: "center" });
    rail.appendChild(m);
    marken.set(k, m);
  });

  const zeiger = document.createElement("div");
  zeiger.className = "zeiger";
  zeiger.innerHTML = '<span class="zeiger__zeit"></span>';
  zeiger.style.top = yVon(+anker[0].dataset.t, vid(anker[0]));
  rail.appendChild(zeiger);
  const zeigerZeit = zeiger.querySelector(".zeiger__zeit");

  let aktiv = null;
  const verfolgen = () => {
    const beste = lesestelle();
    if (!beste || beste === aktiv) return;
    aktiv = beste;
    const t = +beste.dataset.t, v = vid(beste);
    marken.forEach((m) => m.classList.remove("ist"));
    marken.get(schluessel(t, v))?.classList.add("ist");
    zeiger.style.top = yVon(t, v);
    zeigerZeit.textContent = mmss(t);
  };
  addEventListener("scroll", verfolgen, { passive: true });
  verfolgen();

  /* Zwei Zeiger, zwei Fragen: der volle zeigt, wo man *liest*, der hohle,
     wo man *hört*. Laufen sie auseinander, sieht man es, ohne dass die
     Seite einem das Lesen aus der Hand nimmt. */
  const hz = document.createElement("div");
  hz.className = "hoerzeiger";
  hz.title = "Hier läuft das Gespräch gerade";
  rail.appendChild(hz);
  hoerzeigerSetzen = (t, v) => {
    const da = t != null && beginn.has(v);
    hz.classList.toggle("da", da);
    if (da) hz.style.top = yVon(t, v);
  };
}

/* ── Zeitstempel: Überfahren lädt die API, Klick spielt ──
   Bis 07.11.2026 zeigte das Überfahren ein Vorschaubild mit Zeit. Standbilder
   gab es aber nur für das Beckert-Video (der Entwurf vom August); überall sonst
   lief jede Berührung in ein 404 und die Vorschau blieb leer. Frames fremder
   Videos massenhaft selbst zu hosten, wollten wir nicht. Also ganz weg, Bild
   und Zeitschild (Andreas). */
const videoId = document.getElementById("begleiter")?.dataset.video;

document.querySelectorAll(".ts").forEach((ts) => {
  // Die API schon beim Überfahren holen, nicht erst beim Klick. Safari
  // lässt die Nutzergeste über ein `await` hinweg verfallen — wenn die API
  // beim Klick bereitliegt, bleibt das Gestenfenster intakt.
  ts.addEventListener("mouseenter", () => { if (videoId) apiLaden().catch(() => {}); });
  ts.addEventListener("click", () => {
    if (klingtSchon(ts)) { schliessen(); return; }
    spielen(+ts.dataset.t, ts, null, ts.dataset.v);
  });
});

/* ── Die Zeitmarken für Tastatur und Vorlesestimme ──
   Vorgelesen hieß „13:11“ bisher „13 Uhr 11“, mitten im Satz, und mit der
   Tastatur kam man nicht hin. Wo die Marke etwas abspielt, wird sie ein
   Knopf mit einem Namen, der sagt, was er tut. Wo sie nichts tut (kein
   Video, oder sie steht in einer Überschrift, deren Name sie sonst
   verlängerte), schweigt sie (05.11.2026). */
const tasteWieKlick = (el) => el.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); el.click(); }
});
const gesprocheneZeit = (s) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  if (h) return `${h} ${h === 1 ? "Stunde" : "Stunden"}${m ? ` ${m} ${m === 1 ? "Minute" : "Minuten"}` : ""}`;
  return m ? `Minute ${m}` : `Sekunde ${Math.floor(s % 60)}`;
};
document.querySelectorAll(".ts:not(.ts--stumm)").forEach((ts) => {
  if (!videoId || ts.closest("h1, h2, h3, h4, h5, h6")) {
    // Eine Zeit, die der Satz braucht („steigt bei 43:21 ein“), wird mitgelesen
    if (!ts.classList.contains("ts--wort")) ts.setAttribute("aria-hidden", "true");
    return;
  }
  ts.setAttribute("role", "button");
  ts.tabIndex = 0;
  ts.setAttribute("aria-label", `Video ab ${gesprocheneZeit(+ts.dataset.t)}`);
  tasteWieKlick(ts);
});

document.querySelectorAll(".oton[data-t]").forEach((q) => {
  q.addEventListener("click", () => {
    if (klingtSchon(q)) return schliessen();
    spielen(+q.dataset.t, q, q.dataset.ende ? +q.dataset.ende : null, q.dataset.v);
  });
});

/* Dieselbe Marke noch einmal: dann will man ihn weghaben — der Weg nach
   rechts unten zum „schließen" ist weit, die Marke liegt unter der Hand.
   Ein verklungenes Zitat (am Ende angehalten, nicht mehr `klingt`) spielt
   dagegen wieder von vorn. */
function klingtSchon(el) {
  return begleiter?.classList.contains("offen") && el.classList.contains("klingt");
}

/* ── Begleiter-Player ──
   Lädt erst beim ersten Klick — vorher liegt hier kein YouTube-Byte und kein
   Cookie. Danach echtes seekTo() statt Neuladen, damit der Lesefluss hält.
   Zitiert eine Note mehrere Videos, trägt jede fremde Marke `data-v`; dann
   wechselt der Player das Video, statt im falschen die Sekunde zu suchen. */
const begleiter = document.getElementById("begleiter");
const beiZeit = document.getElementById("beiZeit");
let player = null, bereit = false, wartet = null, laeuft = null;

let apiVersprechen = null;

/* Werbeblocker und strenger Tracking-Schutz sperren `iframe_api` gelegentlich
   ganz. Ohne Frist bliebe das Versprechen für immer offen — der Begleiter
   klappte auf und bliebe leer, ohne Fehler, ohne Hinweis. Also mit Frist. */
function apiLaden() {
  if (apiVersprechen) return apiVersprechen;
  apiVersprechen = new Promise((fertig, scheitern) => {
    if (window.YT?.Player) return fertig();
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => scheitern(new Error("blockiert"));
    const frist = setTimeout(() => scheitern(new Error("Zeitüberschreitung")), 6000);
    window.onYouTubeIframeAPIReady = () => { clearTimeout(frist); fertig(); };
    document.head.appendChild(s);
  });
  return apiVersprechen;
}

/** Wenn der Player nicht kommt: sagen, was los ist, und den Weg offen lassen. */
function ersatzweg(t, v) {
  const buehne = document.getElementById("buehne");
  if (!buehne) return;
  const url = `https://www.youtube.com/watch?v=${v}&t=${t}`;
  buehne.innerHTML =
    '<div class="begleiter__ersatz">Der YouTube-Player wird auf diesem Gerät blockiert ' +
    '— vermutlich durch einen Inhaltsblocker.<br>' +
    `<a href="${url}" target="_blank" rel="noopener">Stelle bei ${mmss(t)} auf YouTube öffnen →</a></div>`;
}

/* Stoppuhr fürs Zitat: Kennen wir das Ende der Passage, hält der Player dort
   an. Das ist der Unterschied zwischen „Hören" (genau dieser Satz) und
   „Im Gespräch" (einsteigen und weiterlaufen lassen). */
let stoppUhr = null;
function bisStoppen(ende) {
  clearInterval(stoppUhr);
  if (ende == null) return;
  stoppUhr = setInterval(() => {
    if (!player?.getCurrentTime) return;
    if (player.getCurrentTime() >= ende) {
      player.pauseVideo();
      clearInterval(stoppUhr);
      stoppUhr = null;
      document.querySelectorAll(".klingt").forEach((e) => e.classList.remove("klingt"));
    }
  }, 200);
}

/* Auf und zu an einer Stelle: Der Begleiter öffnet nicht nur sich selbst,
   die Seite weiß es mit. Auf dem kleinen Schirm liegt er als Blatt über die
   volle Breite, und der Stern-Griff säße mitten auf seiner Leiste — über
   `body.hoert` weicht er aus, solange gehört wird. */
function begleiterStellen(offen) {
  begleiter.classList.toggle("offen", offen);
  document.body.classList.toggle("hoert", offen);
}

/** Ans Ziel: im laufenden Video spulen, in einem anderen erst wechseln. */
function hin(t, v) {
  if (v === laeuft) { player.seekTo(t, true); player.playVideo(); }
  else { player.loadVideoById({ videoId: v, startSeconds: t }); laeuft = v; }
}

async function spielen(t, quelle, ende = null, v = null) {
  if (!begleiter) return;
  pause = null;
  v = v || begleiter.dataset.video;
  begleiterStellen(true);
  beiZeit.textContent = mmss(t);
  document.querySelectorAll(".klingt").forEach((e) => e.classList.remove("klingt"));
  quelle?.classList.add("klingt");
  klingtT = t;
  document.querySelectorAll(`.ts[data-t="${t}"]`).forEach((e) => {
    if ((e.dataset.v || begleiter.dataset.video) === v) e.classList.add("klingt");
  });

  try {
    await apiLaden();
  } catch {
    ersatzweg(t, v);
    return;
  }

  if (!player) {
    wartet = { t, ende, v };
    laeuft = v;
    player = new YT.Player("buehne", {
      videoId: v,
      host: "https://www.youtube-nocookie.com",
      playerVars: { start: t, autoplay: 1, rel: 0, modestbranding: 1 },
      events: {
        onReady: () => {
          bereit = true;
          if (wartet !== null) hin(wartet.t, wartet.v);
          bisStoppen(wartet ? wartet.ende : ende);
          wartet = null;
        },
      },
    });
  } else if (bereit) {
    hin(t, v);
    bisStoppen(ende);
  } else {
    wartet = { t, ende, v };
  }
}

/* Beim Schließen merken, wo man las. Wer danach nicht weitergescrollt hat,
   will beim Wiederöffnen weiterhören, wo er angehalten hat — nicht an den
   Anfang des Abschnitts zurück. Wer weitergelesen hat, will dort hören. */
let pause = null;

function schliessen() {
  if (!begleiter) return;
  if (begleiter.classList.contains("offen") && bereit) pause = { stelle: lesestelle() };
  begleiterStellen(false);
  player?.pauseVideo?.();
  clearInterval(stoppUhr);
  document.querySelectorAll(".klingt").forEach((el) => el.classList.remove("klingt"));
  hoerzeigerSetzen(null);
}

/* Auf, wo man gerade liest — nicht am Anfang des Gesprächs. Wer auf halber
   Strecke hören will, meint diese Stelle, nicht die erste Marke.
   Steht man aber noch vor der ersten Marke (Kopf, Aufmacher, erster Absatz),
   hat man noch nichts gelesen, das zu einer Stelle gehört: dann von vorn,
   bei 0:00. Wer in eine Note einsteigt, will oft auch ins Gespräch von
   Anfang an (Andreas, 17.11.2026). */
function amLesenOeffnen() {
  const a = lesestelle();
  if (pause && pause.stelle === a && player?.playVideo) {
    pause = null;
    begleiterStellen(true);
    klingtT = null;          // das Mitlesen setzt die Marke gleich wieder
    player.playVideo();
    return;
  }
  if (anker.length && anker[0].getBoundingClientRect().top > innerHeight * 0.42) {
    spielen(0, null, null, begleiter.dataset.video || anker[0].dataset.v);
    return;
  }
  if (a) spielen(+a.dataset.t, a, null, a.dataset.v);
}

begleiter?.addEventListener("click", () => {
  if (!begleiter.classList.contains("offen")) amLesenOeffnen();
});
document.getElementById("zu")?.addEventListener("click", (e) => {
  e.stopPropagation();
  schliessen();
});
// Knopf und „schließen“ sind keine <button> (die Bühne liegt darüber), also
// bringen wir ihnen Enter und Leertaste selbst bei.
[begleiter?.querySelector(".begleiter__knopf"), document.getElementById("zu")]
  .forEach((el) => el && tasteWieKlick(el));

/* ── Das Tastenkürzel ──
   Eine Taste auf, dieselbe Taste zu. Auf geht es an der Lesestelle — dort,
   wo der Zeiger in der Zeitleiste gerade steht. Esc schließt auch, aber nur,
   wenn nichts anderes offen ist, das Esc für sich meint (Vorschau, Stern). */
if (begleiter && anker.length) {
  const TASTE = begleiter.dataset.taste || "p";
  const tippt = (el) => el?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable=false])");
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.defaultPrevented || tippt(e.target)) return;
    if (e.key.toLowerCase() === TASTE) {
      e.preventDefault();
      begleiter.classList.contains("offen") ? schliessen() : amLesenOeffnen();
    } else if (e.key === "Escape" && begleiter.classList.contains("offen")) {
      const schau = document.getElementById("schau");
      const anderes = (schau && !schau.hidden)
        || document.querySelector(".stern-buehne.offen, #rubrikwahl[data-offen], #anzeige[data-offen], dialog[open]");
      if (!anderes) schliessen();
    }
  });
}

/* ── Mitlesen ──
   Läuft das Video, wandert die Hervorhebung mit: Die Marke am Rand, deren
   Zeit gerade dran ist, leuchtet — und in der Zeitleiste gleitet der
   Hörzeiger. Von selbst gescrollt wird nur, wer es verlangt hat: „mitlaufen"
   unten im Player. Ohne den Schalter bleibt die Seite stehen — wer liest,
   soll nicht geschoben werden; wer einmal hinterherwill, klickt auf die Zeit. */
let klingtT = null;
function markeZuZeit(jetzt, v) {
  let beste = null;
  for (const a of anker) {
    if (!a.matches(".ts, .oton") || (a.dataset.v || begleiter.dataset.video) !== v) continue;
    const t = +a.dataset.t;
    if (t <= jetzt + 0.5 && (!beste || t > +beste.dataset.t)) beste = a;
  }
  return beste;
}
if (begleiter) {
  setInterval(() => {
    if (!bereit || !begleiter.classList.contains("offen") || player.getPlayerState?.() !== 1) return;
    const jetzt = player.getCurrentTime();
    beiZeit.textContent = mmss(jetzt);
    hoerzeigerSetzen(jetzt, laeuft);
    // Ein Zitat mit Ende behält seine Hervorhebung, bis es verklungen ist.
    if (stoppUhr) return;
    const m = markeZuZeit(jetzt, laeuft);
    if (!m || +m.dataset.t === klingtT) return;
    klingtT = +m.dataset.t;
    document.querySelectorAll(".klingt").forEach((e) => e.classList.remove("klingt"));
    document.querySelectorAll(`.ts[data-t="${klingtT}"]`).forEach((e) => {
      if ((e.dataset.v || begleiter.dataset.video) === laeuft) e.classList.add("klingt");
    });
    nachziehen();
  }, 500);

  /* ── Mitlaufen ──
     Der Schalter, der aus dem Mitlesen ein Mitgehen macht: Die Seite zieht
     zur Stelle nach, die gerade klingt. Aus ist der Anfang — eine Seite, die
     von selbst wandert, soll niemand vorfinden, der sie nicht verlangt hat.
     Wer sich aber einmal dafür entschieden hat, behält sie: die Wahl liegt
     im Browser und gilt auf der nächsten Note weiter.

     Zwei Regeln halten das Nachziehen höflich. Erstens rückt die Seite nur,
     wenn die klingende Stelle aus dem Lesefeld gelaufen ist — sonst spränge
     der Satz alle zwanzig Sekunden unter der Hand, obwohl man längst mitliest.
     Zweitens gewinnt immer die eigene Hand: Das eigene Scrollen hält an,
     sofort und ohne Rückholung — wer zurückblättert, will lesen, nicht
     weitergeschoben werden.

     Der Knopf ist darum kein Schalter, sondern ein Griff wie an jedem
     Player: Läuft die Seite mit, zeigt er Pause; steht sie, zeigt er Play
     und holt auf Klick die Seite zur klingenden Stelle zurück (Andreas'
     Idee, 20.09.: „für kurzfristiges Entscheiden, und wenn man scrollt, hat
     man es selbst in der Hand"). Gelöscht wird durch das Scrollen nur der
     Zustand, nicht die Entscheidung: Gemerkt bleibt, was am Knopf selbst
     gewählt wurde, und gilt auf der nächsten Note weiter. */
  const folgenKnopf = document.getElementById("folgen");
  let folgt = false;
  const ruhig = matchMedia("(prefers-reduced-motion: reduce)");

  let rufFrist = null;
  function folgenStellen(an, { merken = true, ruft = false } = {}) {
    folgt = an;
    folgenKnopf?.classList.toggle("ist", an);
    folgenKnopf?.setAttribute("aria-pressed", String(an));
    folgenKnopf?.setAttribute("title", an
      ? "Die Seite läuft mit — klicken hält sie an (eigenes Scrollen auch)"
      : "Die Seite mitnehmen — zur Stelle, die gerade klingt");
    // Nach dem eigenen Scrollen leuchtet der Knopf einen Moment auf: Er ist
    // von Pause auf Play gesprungen, und das soll man sehen, ohne dass
    // etwas aufspringt.
    clearTimeout(rufFrist);
    folgenKnopf?.classList.toggle("ruft", ruft);
    if (ruft) rufFrist = setTimeout(() => folgenKnopf?.classList.remove("ruft"), 3200);
    if (!merken) return;
    try { an ? localStorage.setItem("gw-mitlaufen", "1") : localStorage.removeItem("gw-mitlaufen"); } catch {}
  }

  function nachziehen(sofort = false) {
    if (!folgt) return;
    const m = document.querySelector(".oton.klingt, .ts.klingt");
    if (!m) return;
    const r = m.getBoundingClientRect();
    // Steht die Stelle schon bequem im Bild, bleibt die Seite, wo sie ist.
    if (!sofort && r.top > innerHeight * 0.12 && r.bottom < innerHeight * 0.8) return;
    scrollTo({ top: scrollY + r.top - innerHeight * 0.38, behavior: ruhig.matches ? "auto" : "smooth" });
  }

  folgenKnopf?.addEventListener("click", (e) => {
    e.stopPropagation();          // sonst öffnet der Klick den Begleiter mit
    folgenStellen(!folgt);
    if (folgt) nachziehen(true);  // beim Einschalten gleich hingehen
  });
  try { if (localStorage.getItem("gw-mitlaufen")) folgenStellen(true); } catch {}

  /* Die eigene Hand: Rad, Finger, Blättertasten. Ohne `merken`, denn das
     hier ist kein Widerruf der Wahl, nur ihr Anhalten für diesen Moment —
     der Knopf steht danach auf Play und wartet. */
  const selbst = () => { if (folgt) folgenStellen(false, { merken: false, ruft: true }); };
  addEventListener("wheel", selbst, { passive: true });
  addEventListener("touchmove", selbst, { passive: true });
  addEventListener("keydown", (e) => {
    if ([" ", "PageDown", "PageUp", "Home", "End", "ArrowUp", "ArrowDown"].includes(e.key)) selbst();
  });

  /* Die Zeit unten im Player führt zur Stelle im Text, die gerade klingt. */
  beiZeit.closest("span").classList.add("begleiter__hin");
  beiZeit.closest("span").title = "Zur Stelle im Text";
  beiZeit.closest("span").addEventListener("click", (e) => {
    e.stopPropagation();
    document.querySelector(".klingt")?.scrollIntoView({ block: "center", behavior: "smooth" });
  });
}

/* ── Pfeiltasten ──
   Bei offenem Player: ← / → spult zehn Sekunden, wie man es von jedem
   Player kennt — die kleine Bewegung, die nichts verrückt. Mit Shift geht
   es eine ganze Marke weiter, in der Reihenfolge des Textes, nicht der
   Zeit (die Note ist eine Komposition, und man geht ihren Weg); dann rollt
   der Text mit. */
if (begleiter && anker.length) {
  const folge = anker.filter((a) => a.matches(".ts, .oton"));
  addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    if (!begleiter.classList.contains("offen") || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    const vor = e.key === "ArrowRight";

    if (!e.shiftKey) {
      if (!bereit || !player?.getCurrentTime) return;
      e.preventDefault();
      const ziel = Math.max(0, player.getCurrentTime() + (vor ? 10 : -10));
      player.seekTo(ziel, true);
      beiZeit.textContent = mmss(ziel);
      // Wer aus einem Zitat herausspult, will weiterhören — nicht am Zitatende angehalten werden.
      clearInterval(stoppUhr); stoppUhr = null;
      return;
    }

    const jetzt = document.querySelector(".oton.klingt, .ts.klingt") || lesestelle();
    let i = folge.indexOf(jetzt);
    if (i < 0) i = folge.indexOf(lesestelle());
    const ziel = folge[i + (vor ? 1 : -1)];
    if (!ziel) return;
    e.preventDefault();
    ziel.scrollIntoView({ block: "center", behavior: "smooth" });
    spielen(+ziel.dataset.t, ziel, ziel.dataset.ende ? +ziel.dataset.ende : null, ziel.dataset.v);
  });
}

/* ── Hell / Dunkel ──
   Das Thema selbst setzt der Vorspann im Kopf, noch vor dem ersten Bild —
   hier steht nur noch, was auf einen Klick hin passiert. */
const knopf = document.getElementById("theme");
if (knopf) {
  const marke = document.getElementById("wortmarke");
  const anschrift = (t) => (knopf.textContent = t === "dunkel" ? "Hell" : "Dunkel");
  anschrift(document.documentElement.dataset.theme);

  knopf.onclick = () => {
    const neu = document.documentElement.dataset.theme === "dunkel" ? "hell" : "dunkel";
    document.documentElement.dataset.theme = neu;
    anschrift(neu);
    localStorage.setItem("gw-theme", neu);
    // Die Wortmarke ist gemalt, nicht gesetzt — sie hat für jedes Thema
    // ein eigenes Bild und kann nicht einfach die Farbe wechseln.
    if (marke) marke.src = `/wortmarke/wordmark-${marke.dataset.stil}-${neu === "dunkel" ? "dark" : "light"}.png`;
  };
}

/* ── Der Schriftgrad ──
   Drei Stufen, gemerkt im Browser. Den Zustand setzt der Vorspann vor dem
   ersten Bild; hier wird nur markiert, was gilt, und umgestellt. */
// Nur die Knöpfe — `[data-schrift]` allein träfe auch <html>, das den
// gewählten Grad trägt: Jeder Klick irgendwo auf der Seite liefe dann als
// „Umschalten" bis dorthin hoch und schriebe Unsinn in den Speicher.
const grade = [...document.querySelectorAll("button[data-schrift]")];
if (grade.length) {
  const zeigen = () => {
    const g = document.documentElement.dataset.schrift || "mittel";
    grade.forEach((b) => b.classList.toggle("ist", b.dataset.schrift === g));
  };
  zeigen();
  grade.forEach((b) => b.addEventListener("click", () => {
    const g = b.dataset.schrift;
    if (g === "mittel") delete document.documentElement.dataset.schrift;
    else document.documentElement.dataset.schrift = g;
    try { g === "mittel" ? localStorage.removeItem("gw-schrift") : localStorage.setItem("gw-schrift", g); } catch {}
    zeigen();
  }));
}

/* ── Die eigene Spur ──
   Der Browser-Zurück-Knopf kann das auch — aber er zeigt nicht, wohin er
   führt. Hier steht der Titel der Station, von der man kam: man muss sich
   nicht erinnern, sondern liest es ab.

   Im sessionStorage, nicht im localStorage: Eine Spur gehört zu einem
   Besuch. Wer morgen wiederkommt, fängt neu an zu gehen. */
{
  const SPUR = "gw-spur";
  try {
    const hier = location.pathname;
    let spur = JSON.parse(sessionStorage.getItem(SPUR) || "[]");

    /* Ist man zurückgegangen, steht die aktuelle Seite schon in der Spur.
       Dann wird sie gekürzt statt verlängert — sonst wüchse sie beim
       Hin und Her endlos und zeigte als „woher" die Seite, die man gerade
       verlassen hat, also den Weg vorwärts. */
    const schon = spur.findIndex((s) => s.url === hier);
    if (schon >= 0) spur = spur.slice(0, schon);

    const vorher = spur[spur.length - 1];
    const pille = document.getElementById("kopfleisteSpur");
    if (pille && vorher) {
      pille.href = vorher.url;
      /* Zur Startseite führt die Wortmarke daneben auch — aber sie sagt
         nicht, dass es ein *Zurück* ist. Und darauf kommt es an: Das Feld
         merkt sich, wo man stand, also kommt man nicht auf eine Startseite,
         sondern an seinen Platz. Der Titel wäre hier keine Auskunft, das
         Wort „zurück" ist eine. */
      pille.textContent = vorher.url === "/" ? "← Zurück ins Feld" : `← ${vorher.titel}`;
      pille.hidden = false;
    }

    const titel = document.querySelector("#text h1, .blatt h1")?.textContent?.trim()
      || document.title.split(" · ")[0];
    spur.push({ url: hier, titel });
    // Fünfundzwanzig reichen für jeden Besuch; die Spur soll den Speicher
    // nicht vollschreiben.
    sessionStorage.setItem(SPUR, JSON.stringify(spur.slice(-25)));
  } catch { /* Privater Modus: dann eben ohne Spur. */ }
}

/* ── Die Vorschau ──
   Die Seite wird geholt und ihr Anfang gezeigt — Kopf, Aufmacher und so
   viel Text, wie man im Vorbeigehen liest. Wer weiterwill, hat unten den
   Weg; wer nicht, hat nichts verloren. Startseite (Griff an der Karte)
   und Note (Klick im Stern) teilen sich das Stück; das Markup steht in
   `components/Schau.astro`, die Gestalt in `styles/schau.css`.

   Zwei Formen: als Kärtchen in der Mitte (Startseite) oder als großes
   Blatt vom unteren Rand (`unten`, aus dem Stern) — und dort mit dem
   Satz darüber, *warum* die beiden Notes verbunden sind (`grund`). */
window.gwSchau = (() => {
  const schau = document.getElementById("schau");
  if (!schau) return { oeffnen() {}, schliessen() {} };
  const inhalt = document.getElementById("schauInhalt");
  const weiter = document.getElementById("schauWeiter");
  const grundZeile = document.getElementById("schauGrund");
  const blatt = schau.querySelector(".schau__blatt");
  const geholt = new Map();     // schon geholte Anfänge, je Adresse
  let laeuft = 0;               // gegen überholende Anfragen
  let zuvorFokus = null;

  function schliessen() {
    if (schau.hidden) return;
    schau.hidden = true;
    document.body.style.overflow = "";
    zuvorFokus?.focus?.({ preventScroll: true });
    zuvorFokus = null;
  }

  async function oeffnen(url, { unten = false, grund = null } = {}) {
    const lauf = ++laeuft;
    zuvorFokus = document.activeElement;
    schau.classList.toggle("schau--unten", unten);
    if (grundZeile) {
      grundZeile.classList.remove("ist-offen");
      grundZeile.hidden = !grund;
      grundZeile.querySelector("span").textContent = grund ?? "";
    }
    schau.hidden = false;
    document.body.style.overflow = "hidden";
    weiter.href = url;
    weiter.textContent = unten ? "Zur Note →" : "Ganz lesen →";
    blatt.scrollTop = 0;
    blatt.tabIndex = -1;
    blatt.focus({ preventScroll: true });

    const schluessel = `${unten ? "ganz" : "anfang"}:${url}`;
    if (geholt.has(schluessel)) { inhalt.replaceChildren(geholt.get(schluessel).cloneNode(true)); return; }
    inhalt.innerHTML = '<p class="schau__laedt">wird geholt …</p>';

    let seite;
    try {
      seite = new DOMParser().parseFromString(await (await fetch(url)).text(), "text/html");
    } catch {
      // Ehrlich sagen, dass es nicht ging — ein leeres Fenster sieht aus
      // wie eine Note ohne Inhalt.
      if (lauf === laeuft) inhalt.innerHTML = '<p class="schau__laedt">Der Anfang ließ sich nicht holen.</p>';
      return;
    }
    if (lauf !== laeuft) return;    // inzwischen wurde eine andere geöffnet

    const stueck = document.createElement("div");
    const kopf = seite.querySelector(".blatt > header");
    if (kopf) stueck.append(kopf);
    // Der Text bekommt seinen Umschlag wieder — die Regeln für Links,
    // Absätze und Zitate hängen alle an `.strang`.
    const text = document.createElement("div");
    text.className = "strang";
    stueck.append(text);

    /* Auf der Startseite so viel Text, wie man im Vorbeigehen liest —
       nicht nach Absätzen gezählt, sondern nach Zeichen: ein Aufmacher-
       Callout wiegt so viel wie fünf kurze Zwischenüberschriften. Aus dem
       Stern heraus dagegen **die ganze Note** (Andreas, 05.09.): Man soll
       sie dort lesen können, nur ohne den Bestand — der Stern, aus dem
       man kommt, steht ja schon unter einem. */
    let last = 0;
    const genug = unten ? Infinity : 1600;
    for (const kind of [...(seite.getElementById("text")?.children ?? [])]) {
      if (last > genug) break;
      // Das 🎨-Osterei ist ein Bildnachweis, keine Lektüre.
      if (kind.tagName === "DETAILS" || kind.classList.contains("marken-zeile") || kind.hidden) continue;
      last += kind.textContent.length;
      text.append(kind);
    }

    geholt.set(schluessel, stueck);
    if (lauf === laeuft) inhalt.replaceChildren(stueck.cloneNode(true));
  }

  for (const el of schau.querySelectorAll("[data-schau-zu]")) el.addEventListener("click", schliessen);
  grundZeile?.addEventListener("click", () => grundZeile.classList.toggle("ist-offen"));
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !schau.hidden) { e.stopImmediatePropagation(); schliessen(); } });
  return { oeffnen, schliessen };
})();

/* ── Der Stern als Griff ──
   Der Stern steht am Fuß, und der Fuß liegt bei langen Notes 30.000 px
   tief. Darum ein Griff am unteren Rand, sobald man zu lesen begonnen
   hat: Er hebt eine Bühne mit *demselben* Stern hoch — ein Klon des
   Sternbilds vom Fuß, gebaut, bevor das Stern-Skript (ein Modul, läuft
   nach diesem hier) seine Berührungen verdrahtet: So hört der Klon
   genauso zu wie das Original, und die Kopplung mit dem Kasten rechts
   kennt beide.

   Kommt man unten beim echten Stern an, geht die Bühne von selbst zu und
   der Griff verschwindet. Dann sitzt der Stern in der Seite, wie gehabt —
   die Bühne war nur der Vorgriff darauf. (Andreas, 05.09.) */
{
  const original = document.querySelector("section.stern");
  if (original && !document.body.classList.contains("ist-start")) {
    const zahl = original.querySelectorAll("a.knoten").length;
    const zeichen = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="1.9" fill="currentColor"/><circle cx="2.6" cy="4" r="1.3" fill="currentColor" opacity=".55"/><circle cx="13.4" cy="5" r="1.3" fill="currentColor" opacity=".55"/><circle cx="4" cy="13" r="1.3" fill="currentColor" opacity=".55"/><circle cx="12.6" cy="12.4" r="1.3" fill="currentColor" opacity=".55"/><g stroke="currentColor" stroke-width=".9" opacity=".4"><path d="M8 8 L2.6 4M8 8 L13.4 5M8 8 L4 13M8 8 L12.6 12.4"/></g></svg>`;

    const buehne = document.createElement("div");
    buehne.className = "stern-buehne";
    buehne.id = "sternBuehne";
    buehne.innerHTML = `<div class="stern-buehne__schleier"></div>
      <div class="stern-buehne__blatt" role="dialog" aria-label="Im Bestand" aria-modal="false">
        <div class="stern-buehne__leiste"><b>Im Bestand</b><i>${zahl}</i>
          <button class="stern-buehne__zu" type="button">schließen</button></div>
      </div>`;
    const klon = original.cloneNode(true);
    klon.removeAttribute("id");
    const blatt = buehne.querySelector(".stern-buehne__blatt");
    blatt.tabIndex = -1;
    blatt.append(klon);

    const griff = document.createElement("button");
    griff.type = "button";
    griff.className = "stern-griff weg";
    griff.id = "sternGriff";
    griff.setAttribute("aria-expanded", "false");
    griff.setAttribute("aria-controls", "sternBuehne");
    griff.title = "Was um diese Note herum liegt";
    griff.innerHTML = `${zeichen}<span>Im Bestand</span><i>${zahl}</i>`;

    document.body.append(buehne, griff);

    let offen = false, unten = false;
    const bewegt = !matchMedia("(prefers-reduced-motion: reduce)").matches;

    /* Ankunft auf der Bühne: erst hebt sich das Blatt, dann treten die
       Knoten aus der Mitte — dieselbe Bewegung wie unten beim
       Hereinscrollen, nur ausgelöst vom Griff. Beim Schließen wird sie
       zurückgenommen, damit sie beim nächsten Öffnen wieder da ist. */
    const ankommen = () => {
      if (!bewegt) return;
      klon.classList.remove("da");
      setTimeout(() => klon.classList.add("da"), 160);
    };
    const griffZeigen = () => {
      const zeigen = !offen && !unten && scrollY > 480;
      griff.classList.toggle("weg", !zeigen);
    };
    const auf = () => {
      if (offen) return;
      offen = true;
      buehne.classList.add("offen");
      griff.setAttribute("aria-expanded", "true");
      griffZeigen();
      ankommen();
      // Das Blatt bekommt den Fokus — von dort geht es mit Tab in den Stern.
      // Nicht der Schließen-Knopf: Der bekäme vom Browser den Tastatur-Ring,
      // obwohl niemand eine Taste gedrückt hat.
      blatt.focus({ preventScroll: true });
    };
    const zu = ({ fokus = true } = {}) => {
      if (!offen) return;
      offen = false;
      buehne.classList.remove("offen");
      griff.setAttribute("aria-expanded", "false");
      if (bewegt) setTimeout(() => klon.classList.remove("da"), 600);
      griffZeigen();
      if (fokus && !unten) griff.focus({ preventScroll: true });
    };

    griff.addEventListener("click", auf);
    buehne.querySelector(".stern-buehne__zu").addEventListener("click", () => zu());
    buehne.querySelector(".stern-buehne__schleier").addEventListener("click", () => zu());
    addEventListener("keydown", (e) => { if (e.key === "Escape" && offen) zu(); });
    addEventListener("scroll", griffZeigen, { passive: true });

    /* Wenn der echte Stern ins Bild kommt, hat die Bühne ihren Dienst
       getan: Sie geht zu, der Griff verschwindet, der Stern gehört der
       Seite. Etwas Vorlauf (Rand unten), damit die Bühne schon weicht,
       während der Stern heraufkommt — die eine Bewegung geht in die
       andere über. */
    new IntersectionObserver(([e]) => {
      unten = e.isIntersecting;
      if (unten) zu({ fokus: false });
      griffZeigen();
    }, { rootMargin: "0px 0px 18% 0px" }).observe(original);

    griffZeigen();
  }
}

/* ── Stern und Nachbarschaft sind zwei Ansichten derselben Sache ──
   Der Stern zeigt das Netz, der Kasten rechts die geschriebenen Gründe.
   Bisher standen sie unverbunden nebeneinander: Wer im Sternbild einen
   Namen fand, musste ihn im Kasten von Hand suchen.

   Jetzt zeigt das Berühren des einen auf das andere — und der Kasten
   rollt die passende Stelle heran. Nur berühren, nicht klicken: Ein
   Sternknoten ist ein Link, und der soll weiterhin dorthin führen, wohin
   er zeigt.

   Nicht jeder Knoten hat einen Eintrag. Der Stern kennt auch Nähen, die
   nie jemand aufgeschrieben hat (geteilte Quellen) — für die gibt es
   keinen Grund im Kasten, und dann passiert eben nichts. */
{
  const halt = document.querySelector(".verwandt__halt");
  const knoten = [...document.querySelectorAll(".stern a.knoten")];

  // Auch ohne Stern: Die Lesezeile unten braucht nur den Kasten.
  if (halt) {
    const weg = (u) => { try { return new URL(u, location.href).pathname.replace(/\/$/, ""); } catch { return null; } };

    const eintraege = new Map();
    for (const li of halt.querySelectorAll(".verwandt__liste li")) {
      const a = li.querySelector("a[href]");
      const p = a && weg(a.getAttribute("href"));
      if (p) eintraege.set(p, li);
    }
    // Je Pfad *alle* Knoten — der Stern steht zweimal (am Fuß und auf
    // der Bühne), und beide sollen aufleuchten.
    const sterne = new Map();
    for (const k of knoten) {
      const p = weg(k.getAttribute("href"));
      if (!p) continue;
      if (!sterne.has(p)) sterne.set(p, []);
      sterne.get(p).push(k);
    }

    const kopfHoehe = halt.querySelector(".verwandt__kopf")?.offsetHeight ?? 0;
    let gemerkt = null;

    function zeigenAuf(pfad, { rollen = true } = {}) {
      if (pfad === gemerkt) return;
      gemerkt = pfad;
      for (const li of eintraege.values()) li.classList.remove("ist-nah");
      for (const ks of sterne.values()) for (const k of ks) k.classList.remove("ist-nah");
      if (!pfad) return;

      eintraege.get(pfad)?.classList.add("ist-nah");
      for (const k of sterne.get(pfad) ?? []) k.classList.add("ist-nah");

      const li = eintraege.get(pfad);
      if (!li || !rollen) return;
      /* Von Hand gerollt statt `scrollIntoView`: Das würde bei Bedarf auch
         die ganze Seite verschieben, und dann wandert einem der Stern unter
         dem Zeiger weg. Hier rollt nur der Kasten.
         Gemessen wird, wo der Eintrag *ankommt*, nicht wo er gerade steht:
         Der vorige liegt beim Lesen meist darüber und ist noch offen. Klappt
         er zu, rückt alles darunter um seine Begründung nach oben — und
         der Titel des neuen verschwand unter dem Kopf. Darum die offenen
         Begründungen davor abziehen; sie gehen alle auf null. */
      let zu = 0;
      for (const l of eintraege.values()) {
        if (l === li) break;
        zu += l.querySelector(".verwandt__warum")?.offsetHeight ?? 0;
      }
      halt.scrollTo({ top: Math.max(0, li.offsetTop - zu - kopfHoehe - 12), behavior: "smooth" });
    }

    /* ── Der Text zeigt auch ──
       Die dritte Quelle für „nah", und die einzige, die ohne Maus
       auskommt: Wo der Text gerade auf eine der Nachbarn verweist, geht
       drüben ihr Eintrag auf. Gemessen wird an der Lesezeile — etwas
       über der Mitte des Fensters, dort ruht das Auge beim Lesen —, und
       es gilt der Verweis, der ihr am nächsten liegt, solange er im
       Fenster steht. Kein Verweis im Fenster: nichts offen. So sieht
       man beim Lesen, dass der Kasten *mitliest*, statt nur dazustehen.

       Die Maus hat Vorrang: Solange sie über Stern oder Kasten liegt,
       schweigt die Lesezeile, und wenn sie geht, übernimmt die Lesezeile
       wieder — statt auf „nichts" zurückzufallen. */
    const verweise = [...document.querySelectorAll("#text .wikilink[data-note]")]
      .map((a) => ({ a, p: weg(a.dataset.note) }))
      .filter(({ p }) => p && eintraege.has(p));
    let ausText = null, schwebt = false, angefragt = false;

    function lesezeileMessen() {
      angefragt = false;
      const oben = kopfHoehe + 40, unten = innerHeight * .88;
      const zeile = innerHeight * .4;
      let best = null, abstand = Infinity;
      for (const { a, p } of verweise) {
        const r = a.getBoundingClientRect();
        if (r.bottom < oben || r.top > unten) continue;
        const d = Math.abs((r.top + r.bottom) / 2 - zeile);
        if (d < abstand) { abstand = d; best = p; }
      }
      ausText = best;
      if (!schwebt) zeigenAuf(ausText);
    }
    if (verweise.length) {
      const anstossen = () => { if (!angefragt) { angefragt = true; requestAnimationFrame(lesezeileMessen); } };
      addEventListener("scroll", anstossen, { passive: true });
      addEventListener("resize", anstossen, { passive: true });
      lesezeileMessen();
      // Der Verweis im Text selbst berührt: derselbe Griff wie am Stern.
      for (const { a, p } of verweise) {
        a.addEventListener("pointerenter", () => { schwebt = true; zeigenAuf(p); });
        a.addEventListener("pointerleave", () => { schwebt = false; zeigenAuf(ausText); });
      }
    }

    for (const k of knoten) {
      const p = weg(k.getAttribute("href"));
      k.addEventListener("pointerenter", () => { schwebt = true; zeigenAuf(p); });
    }
    for (const st of document.querySelectorAll(".stern"))
      st.addEventListener("pointerleave", () => { schwebt = false; zeigenAuf(ausText); });

    // Andersherum genauso: Wer im Kasten liest, sieht im Bild, wo es steht.
    for (const [p, li] of eintraege) {
      li.addEventListener("pointerenter", () => {
        schwebt = true;
        zeigenAuf(p, { rollen: false });   // ohne Rollen — man ist ja schon da
      });
    }
    halt.addEventListener("pointerleave", () => { schwebt = false; zeigenAuf(ausText); });
  }
}

/* ── Die Rubrikwahl ──
   Ein Klappmenü und nicht zehn Reiter nebeneinander: Zehn Rubriken im
   Kopf wären eine zweite Zeile, und die Kopfleiste soll eine bleiben. */
{
  const wahl = document.getElementById("rubrikwahl");
  const knopf = wahl?.querySelector(".rubrikwahl__knopf");
  const liste = document.getElementById("rubrikwahlListe");

  if (wahl && knopf && liste) {
    const stellen = (offen) => {
      liste.hidden = !offen;
      knopf.setAttribute("aria-expanded", String(offen));
      wahl.toggleAttribute("data-offen", offen);
    };

    knopf.addEventListener("click", (e) => {
      e.stopPropagation();       // sonst schließt der Klick sofort wieder
      stellen(liste.hidden);
    });

    // Wer danebenklickt, will weg — das muss man nicht erst lernen.
    addEventListener("click", (e) => { if (!wahl.contains(e.target)) stellen(false); });
    addEventListener("keydown", (e) => { if (e.key === "Escape") stellen(false); });
  }
}

/* ── Schrift und Licht auf dem Telefon ──
   Dort liegen Schriftgrad und Hell/Dunkel hinter einem „Aa". Offen bleibt
   es, solange man darin tippt — man soll sehen, was die Wahl bewirkt. Auf
   dem Desktop ist der Knopf unsichtbar und das hier tut nichts. */
{
  const anzeige = document.getElementById("anzeige");
  const knopf = anzeige?.querySelector(".anzeige__knopf");

  if (anzeige && knopf) {
    const stellen = (offen) => {
      anzeige.toggleAttribute("data-offen", offen);
      knopf.setAttribute("aria-expanded", String(offen));
    };
    knopf.addEventListener("click", (e) => {
      e.stopPropagation();
      stellen(!anzeige.hasAttribute("data-offen"));
    });
    addEventListener("click", (e) => { if (!anzeige.contains(e.target)) stellen(false); });
    addEventListener("keydown", (e) => { if (e.key === "Escape") stellen(false); });
  }
}

/* ── Die Marke fliegt in die Kopfleiste ──
   Nur auf der Startseite. Oben steht der Name einmal, gemalt; die Kopfleiste
   schweigt. Beim Scrollen fliegt das Bild im Takt der Hand nach oben und
   setzt sich klein an den Platz des Wortes — die Marke des Tages geht mit,
   solange man auf der Startseite ist. Zurückscrollen holt sie wieder heraus
   (Andreas' Idee, 16.09.2026). Wer weniger Bewegung eingestellt hat, sieht
   beides wie bisher: oben das Bild, in der Kopfleiste das Wort. */
{
  const bild = document.getElementById("wortmarke");
  const marke = bild?.closest(".wortmarke");
  const wort = document.querySelector(".kopfleiste__marke-wort");
  const ruhig = matchMedia("(prefers-reduced-motion: reduce)");

  if (bild && marke && wort && !ruhig.matches) {
    let A = null, B = null, D = 1, geplant = false, angedockt = false;
    const glatt = (x) => x * x * (3 - 2 * x);

    // Angekommen, steht die Marke wirklich fest (position: fixed) und wird
    // nicht mehr bei jedem Scrollschritt nachgerechnet. Mit transform allein
    // lief sie auf dem iPhone ständig hinterher — Safari meldet das Scrollen
    // verzögert —, und es kostete bei jedem Bild Rechenzeit (Andreas, 16.09.).
    const andocken = (ja) => {
      if (ja === angedockt) return;
      angedockt = ja;
      const st = bild.style;
      if (ja) {
        st.transform = "";
        st.position = "fixed";
        st.left = `${B.x}px`;
        st.top = `${B.mitte - B.s * A.h / 2}px`;
        st.width = `${A.w * B.s}px`;
        st.height = `${A.h * B.s}px`;
      } else {
        st.position = st.left = st.top = st.width = st.height = "";
      }
    };

    // Start (Bild bei scrollY 0, in Seitenkoordinaten) und Ziel (das Wort
    // in der festen Kopfleiste, in Fensterkoordinaten) einmal ausmessen.
    const messen = () => {
      if (!marke.classList.contains("hat-bild")) return;
      marke.classList.add("fliegt");
      andocken(false);
      bild.style.transform = "";
      const a = bild.getBoundingClientRect(), b = wort.getBoundingClientRect();
      const kopf = document.getElementById("kopfleiste").getBoundingClientRect();
      A = { x: a.left, y: a.top + scrollY, w: a.width, h: a.height };
      // Ziel: so hoch, wie die Kopfleiste Luft lässt (die Pinselschriften
      // tragen Rand um das Wort), aber nie breiter als der Platz des Wortes
      // bis zur Rubrikwahl.
      const ende = Math.min(kopf.height * .8 / a.height, (b.width + 4) / a.width);
      B = { x: b.left, mitte: kopf.top + kopf.height / 2, s: ende };
      wort.style.opacity = "0";
      // Der Flug dauert anderthalb Mal den Weg nach oben: Die Marke bleibt
      // erst einen Moment stehen, dann gleitet sie — nicht nur mitgerissen.
      D = Math.max(1, (A.y - kopf.top) * 1.5);
      zeichnen();
    };

    const zeichnen = () => {
      geplant = false;
      if (!A || !A.w) return;
      const p = Math.min(1, scrollY / D);
      if (p >= 1) { andocken(true); return; }
      andocken(false);
      const e = glatt(Math.max(0, p));
      const s = 1 + (B.s - 1) * e;
      const links = A.x + (B.x - A.x) * e;
      const mitte = (A.y + A.h / 2) + (B.mitte - A.y - A.h / 2) * e;
      const dx = links - A.x;
      const dy = mitte - s * A.h / 2 - (A.y - scrollY);
      bild.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${s.toFixed(4)})`;
    };
    const bitte = () => { if (!geplant) { geplant = true; requestAnimationFrame(zeichnen); } };

    addEventListener("scroll", bitte, { passive: true });
    addEventListener("resize", messen);
    // Das Bild kommt nach diesem Skript oder wechselt mit dem Thema die Quelle.
    bild.addEventListener("load", () => requestAnimationFrame(messen));
    if (bild.complete && bild.naturalWidth) requestAnimationFrame(messen);
    document.fonts?.ready.then(messen);
  }
}

/* ── Die Lenkung bleibt stehen ──
   Startseite, großer Schirm (start.css). Hier nur zwei Handgriffe: die Höhe
   der Lenkung als --lenkung für die Sprungziele, und die Frage, ob sie gerade
   ansteht — dann verliert die Kopfleiste ihre Kante, und beide sind eine
   Fläche. Der Satz über die Notes geht auf den ersten 140 Pixeln aus. */
{
  const lenkung = document.getElementById("lenkung");
  const satz = document.querySelector(".start__satz");
  const kopfleiste = document.getElementById("kopfleiste");
  const gross = matchMedia("(min-width: 1180px)");

  if (lenkung && kopfleiste) {
    const hoehe = () => document.documentElement.style.setProperty("--lenkung", `${lenkung.offsetHeight}px`);
    new ResizeObserver(hoehe).observe(lenkung);
    hoehe();

    let geplant = false;
    const stand = () => {
      geplant = false;
      const steht = gross.matches && lenkung.getBoundingClientRect().top <= kopfleiste.offsetHeight + 1;
      document.body.classList.toggle("lenkung-steht", steht);
      if (satz) satz.style.opacity = gross.matches ? String(Math.max(0, 1 - scrollY / 140)) : "";
    };
    addEventListener("scroll", () => { if (!geplant) { geplant = true; requestAnimationFrame(stand); } }, { passive: true });
    addEventListener("resize", stand);
    stand();
  }
}

/* ── Die Kopfleiste bekommt ihren Grund ──
   Oben liegt sie ohne Kante im Papier. Sobald Text unter ihr durchläuft,
   braucht sie einen Untergrund, sonst liefe der Satz durch die Marke. */
{
  const stand = () => document.body.classList.toggle("ist-gescrollt", scrollY > 12);
  stand();
  addEventListener("scroll", stand, { passive: true });
}

/* ── Die Malerhand unter dem Bild ──
   Im Markdown steht der 🎨-Block direkt unter dem Banner-Embed: die
   Künstlerhand, für die sich `gedankenart` entschieden hat, samt Prompt.
   Das Layout zieht das Bild aber in den Kopf — und ließ das Osterei
   allein zwischen Titel und Quelle zurück, wo es nichts erklärt.
   Hier geht es dorthin zurück, wo es hingehört: als Bildnachweis unter
   das Bild. Ohne Javascript bleibt es im Text stehen, wo es lesbar ist,
   nur eben unbegleitet. */
{
  const unterbild = document.querySelector(".blatt > header .unterbild");
  const osterei = [...document.querySelectorAll("#text > details")]
    .find((d) => (d.querySelector("summary")?.textContent ?? "").includes("🎨"));
  if (unterbild && osterei) {
    osterei.classList.add("malerhand");
    // Rechts neben die Tür zum Gedankenraum, direkt unter das Bild.
    unterbild.append(osterei);
  }
  // Daneben die Schreibhand (✒️, seit 20.10.2026): in wessen Tonlage die Note
  // erzählt ist. Gebaut von stimmen.py aus dem Frontmatter, nie von Hand.
  const feder = [...document.querySelectorAll("#text > details")]
    .find((d) => (d.querySelector("summary")?.textContent ?? "").includes("\u2712"));
  if (unterbild && feder) {
    feder.classList.add("malerhand", "schreibhand");
    unterbild.append(feder);
  }
}

/* ── Ein Sprung in Eingeklapptes klappt es auf ──
   Ältere Einträge einer Spur liegen in <details>. Wer über einen Link oder aus
   dem Feed-Reader genau dorthin springt (`#eintrag-2026-12-03`), soll den Text
   sehen und nicht eine zugeklappte Zeile. Zwei Fälle: Das Ziel liegt in einem
   Kasten, oder der Kasten folgt direkt auf die Überschrift, auf die gezeigt wird. */
{
  const aufklappen = () => {
    let ziel = null;
    try { ziel = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch {}
    if (!ziel || !ziel.closest("#text")) return;
    let zu = false;
    const auf = (d) => { if (d && !d.open) { d.open = true; zu = true; } };
    for (let d = ziel.closest("details"); d; d = d.parentElement?.closest("details")) auf(d);
    const danach = ziel.closest("h2, h3, h4")?.nextElementSibling;
    if (danach?.matches("details")) auf(danach);
    if (zu) ziel.scrollIntoView();
  };
  aufklappen();
  addEventListener("hashchange", aufklappen);
}

/* ── Ein Klick im Stern schaut erst hinein ──
   Ein Knoten ist ein Link, und das bleibt er: Rechtsklick, mittlere
   Taste, ⌘-Klick führen weiterhin auf die Seite. Der einfache Klick aber
   hebt die Vorschau vom unteren Rand — man ist im Stern, um zu sehen,
   was da draußen liegt, nicht um sofort wegzugehen. (Andreas, 05.09.)

   Der Satz darüber kommt aus dem Bestand: erst aus dem Kasten rechts
   (die geschriebene Begründung), sonst aus der Kante selbst („beide
   zitieren …") — was der Stern beim Berühren auch sagt. */
{
  const sterne = [...document.querySelectorAll("section.stern")];
  if (sterne.length && window.gwSchau) {
    const weg = (u) => { try { return new URL(u, location.href).pathname.replace(/\/$/, ""); } catch { return null; } };
    const gruende = new Map();
    for (const a of document.querySelectorAll(".verwandt__liste li a[href]")) {
      const p = weg(a.getAttribute("href"));
      const w = a.querySelector(".verwandt__warum")?.textContent.trim();
      if (p && w) gruende.set(p, w);
    }
    for (const stern of sterne) {
      const mitte = stern.querySelector(".knoten--mitte")?.dataset.id;
      stern.addEventListener("click", (e) => {
        const k = e.target.closest("a.knoten");
        if (!k || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        const href = k.getAttribute("href");
        let grund = gruende.get(weg(href)) ?? null;
        if (!grund && mitte) {
          const id = k.dataset.id;
          const kante = [...stern.querySelectorAll(".kante:not(.kante--rand)")]
            .find((x) => (x.dataset.a === id && x.dataset.b === mitte) || (x.dataset.b === id && x.dataset.a === mitte));
          const w = kante?.dataset.warum ?? "";
          // „Titel · beide zitieren …" — nur der Teil nach dem Titel trägt hier.
          grund = w.includes(" · ") ? w.slice(w.indexOf(" · ") + 3) : (w || null);
          if (grund === "verweisen aufeinander") grund = null;
        }
        gwSchau.oeffnen(href, { unten: true, grund });
      });
    }
  }
}

/* ── Der Stern auf dem kleinen Schirm ──
   Dort ist er breiter als das Fenster und lässt sich schieben. Beim
   Aufschlagen soll die Mitte in der Mitte stehen — sonst sieht man erst
   den linken Rand des Sternbilds und den Kern gar nicht. */
if (matchMedia("(max-width: 1179px)").matches) {
  for (const st of document.querySelectorAll(".stern")) {
    const mittig = () => { st.scrollLeft = Math.max(0, (st.scrollWidth - st.clientWidth) / 2); };
    mittig();
    addEventListener("resize", mittig, { passive: true });
  }
}

/* ── Teilen ──
   Auf dem Telefon öffnet `navigator.share` das Teilen-Menü des Geräts;
   wo es fehlt (die meisten Rechner), kommt die Adresse in die
   Zwischenablage. Geteilt wird immer die saubere Adresse aus dem
   Canonical — ohne `.html`, ohne `?nicht-zaehlen`, ohne Anker —, damit
   der Empfänger gezählt wird und die Vorschaukarte trägt. Gemessen wird
   nur, dass geteilt wurde und von wo; nie, mit wem. */
(() => {
  const knoepfe = document.querySelectorAll("[data-teilen]");
  if (!knoepfe.length) return;

  const url = document.querySelector('link[rel="canonical"]')?.href
    ?? location.origin + location.pathname.replace(/\.html$/, "");
  const titel = document.querySelector('meta[property="og:title"]')?.content ?? document.title;

  let hinweis = null, frist = null;
  const zeigen = (text) => {
    if (!hinweis) {
      hinweis = document.createElement("div");
      hinweis.className = "teilen-hinweis";
      hinweis.setAttribute("role", "status");
      document.body.appendChild(hinweis);
    }
    hinweis.textContent = text;
    hinweis.classList.add("da");
    clearTimeout(frist);
    frist = setTimeout(() => hinweis.classList.remove("da"), 2200);
  };
  const zaehlen = (ort, weg) => { try { window.umami?.track("teilen", { ort, weg }); } catch {} };

  knoepfe.forEach((k) => k.addEventListener("click", async () => {
    const ort = k.dataset.teilen;
    if (navigator.share) {
      try {
        await navigator.share({ title: titel, url });
        zaehlen(ort, "menue");
      } catch (e) {
        // Abbrechen im Menü ist kein Fehler — nur still bleiben.
        if (e?.name !== "AbortError") kopieren(ort);
      }
      return;
    }
    kopieren(ort);
  }));

  async function kopieren(ort) {
    try {
      await navigator.clipboard.writeText(url);
      zeigen("Link kopiert");
      zaehlen(ort, "kopie");
    } catch {
      // Ohne Zwischenablage (unsicherer Kontext, alter Browser): die
      // Adresse wenigstens zeigen, damit man sie von Hand nehmen kann.
      zeigen(url);
    }
  }
})();
