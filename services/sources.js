"use strict";
/*
 * Builds the list of servers shown on the watch page.
 *
 * Why this exists: many movies have the SAME embed URL twice - once in `episodes.link`
 * (titled after the film, e.g. "فيلم X 2022 مترجم HD كامل") and once in `episode_servers`
 * (named "Server 1"). The film-named copy is hidden, but it used to "claim" the URL first,
 * so the real embed was dropped as a duplicate and only the AhwakTV page was left (1 server,
 * often not playable). Here named servers win over film-named copies, real embeds come first
 * and AhwakTV watch pages come last.
 */

function isAhwak(u) {
  try { return /(^|\.)ahwaktv\.net$/i.test(new URL(u).hostname); } catch { return false; }
}

function pickSources(links, work, isMovie, isFilmNamed) {
  const ranked = links
    .map((l, i) => ({ l, i, film: isMovie && isFilmNamed(l.name, work) ? 1 : 0, ahwak: isAhwak(l.url) ? 1 : 0 }))
    .sort((a, b) => a.film - b.film || a.ahwak - b.ahwak || a.i - b.i)
    .map((x) => x.l);

  const seen = new Set();
  let candidates = ranked.filter((l) => (seen.has(l.url) ? false : (seen.add(l.url), true)));
  if (isMovie) {
    const good = candidates.filter((c) => !isFilmNamed(c.name, work));
    // a movie that only has the film-named link keeps ONE server (renamed) so it can still play
    candidates = good.length ? good : candidates.slice(0, 1).map((c) => ({ ...c, name: "" }));
  }

  return candidates.map((c, i) => {
    const custom = (isMovie || !c.fromEpisodes) && c.name && !isFilmNamed(c.name, work);
    return { name: custom ? String(c.name).trim().slice(0, 100) : `Server ${i + 1}`, url: c.url };
  });
}

/* After AhwakTV pages were resolved to their real player URL: drop duplicates and give every
   button a unique, readable label (Server 1, Server 2, ...). */
function finalizeSources(sources) {
  const seen = new Set();
  const list = sources.filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true)));
  const used = new Set();
  let n = 0;
  return list.map((s) => {
    let name = s.name;
    if (/^Server\s+\d+$/i.test(name)) { do { name = `Server ${++n}`; } while (used.has(name.toLowerCase())); }
    else if (used.has(name.toLowerCase())) { let k = 2; while (used.has(`${name} (${k})`.toLowerCase())) k++; name = `${name} (${k})`; }
    used.add(name.toLowerCase());
    return { name, url: s.url };
  });
}

module.exports = { pickSources, finalizeSources };
