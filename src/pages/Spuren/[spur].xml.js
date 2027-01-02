/* Ein Feed je Spur, jeder datierte Eintrag ein eigener (lib/spurfeed.mjs).
   Nur für Spuren mit `spur-feed: true`; die Adresse ist die der Spur mit `.xml`. */
import rss from "@astrojs/rss";
import { getCollection } from "astro:content";
import { SITE } from "../../lib/site.mjs";
import { slugify } from "../../lib/slug.mjs";
import { hatSpurFeed, spurEintraege, spurFeedUrl } from "../../lib/spurfeed.mjs";

export async function getStaticPaths() {
  const spuren = await getCollection("notes", (n) => n.id.startsWith("Spuren/") && hatSpurFeed(n.data));
  return spuren.map((note) => ({ params: { spur: slugify(note.id.slice("Spuren/".length)) }, props: { note } }));
}

export async function GET({ params, props: { note } }) {
  const pfad = `/Spuren/${params.spur}`;
  return rss({
    title: note.data.title ?? params.spur,
    description: note.data.description ?? `Neue Einträge zu einer Spur auf ${SITE.name}`,
    site: `${SITE.url}${pfad}`,
    items: spurEintraege(note.rendered?.html ?? "", pfad),
    xmlns: { atom: "http://www.w3.org/2005/Atom" },
    customData: `<language>de-DE</language><atom:link href="${encodeURI(spurFeedUrl(pfad))}" rel="self" type="application/rss+xml"/>`,
    trailingSlash: false,
  });
}
