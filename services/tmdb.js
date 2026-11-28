"use strict";
/*
 * Optional TMDB enrichment.
 * Put TMDB_API_KEY=xxxx (a free v3 API key from themoviedb.org) in .env and use the
 * "Improve data from TMDB" button in /admin/manage. It fills: rating, high-quality poster,
 * backdrop, genres, overview (when empty), language and cast (names + photos).
 * Nothing breaks when no key is set: the site simply shows what is already in the database.
 */

const API = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p";

function hasKey() { return Boolean(process.env.TMDB_API_KEY); }

async function tmdb(pathname, params = {}) {
  const url = new URL(API + pathname);
  url.searchParams.set("api_key", process.env.TMDB_API_KEY);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, v);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { accept: "application/json" } });
    if (res.status === 401) throw new Error("TMDB_API_KEY غير صحيح.");
    if (!res.ok) return null;
    return await res.json();
  } finally { clearTimeout(timer); }
}

/* "فيلم برشامة 2026 كامل HD"  ->  { name: "برشامة", year: "2026" } */
function cleanTitle(raw) {
  let t = String(raw || "");
  const y = t.match(/\b(19[2-9]\d|20[0-3]\d)\b/);
  t = t.replace(/\b(19[2-9]\d|20[0-3]\d)\b/g, " ")
    .replace(/\b(HD|FHD|4K|1080p|720p|WEB-?DL|BluRay|DVDRip)\b/gi, " ")
    .replace(/(فيلم|مسلسل|انمي|أنمي|كرتون|كامل[ةه]?|مترجم[ةه]?|مدبلج[ةه]?|اون\s?لاين|أون\s?لاين|مشاهدة|بجودة|جودة|عالية|الحلقة|حلقة|موسم)/g, " ")
    .replace(/[()\[\]\-_|:]+/g, " ")
    .replace(/\s+/g, " ").trim();
  return { name: t, year: y ? y[1] : null };
}

function imgUrl(path, size) { return path ? `${IMG}/${size}${path}` : null; }

async function findMatch(name, year, type) {
  const order = type === "movie" ? ["movie", "tv"] : ["tv", "movie"];
  for (const kind of order) {
    for (const language of ["ar", "en-US"]) {
      const params = { query: name, language, include_adult: "false" };
      if (year) params[kind === "movie" ? "year" : "first_air_date_year"] = year;
      let data = await tmdb(`/search/${kind}`, params);
      let list = (data && data.results) || [];
      // a wrong year in the saved title should not block the match
      if (!list.length && year) {
        delete params.year; delete params.first_air_date_year;
        data = await tmdb(`/search/${kind}`, params);
        list = (data && data.results) || [];
      }
      if (list.length) return { kind, id: list[0].id };
    }
  }
  return null;
}

/* Best YouTube trailer from TMDB's video list (official trailer first). */
function pickTrailer(results) {
  const videos = (results || []).filter((v) => v.site === "YouTube" && v.key);
  const t = videos.find((v) => /Trailer/i.test(v.type || "") && v.official !== false)
    || videos.find((v) => /Trailer/i.test(v.type || "")) || videos.find((v) => /Teaser/i.test(v.type || "")) || videos[0] || null;
  return t ? `https://www.youtube.com/watch?v=${t.key}` : null;
}

/* Trailer only, for works that were enriched before trailers worked.
   Saves the link, or '' when TMDB has none (so it is not asked again). */
async function backfillTrailer(pool, work) {
  const order = work.type === "movie" ? ["movie", "tv"] : ["tv", "movie"];
  for (const kind of order) {
    const d = await tmdb(`/${kind}/${work.tmdb_id}`, { language: "en-US", append_to_response: "videos", include_video_language: "en,ar,null" });
    if (!d) continue;
    let trailer = pickTrailer(d.videos && d.videos.results);
    if (!trailer) {
      const ar = await tmdb(`/${kind}/${work.tmdb_id}`, { language: "ar", append_to_response: "videos", include_video_language: "ar,en,null" });
      trailer = pickTrailer(ar && ar.videos && ar.videos.results);
    }
    await pool.query("UPDATE works SET trailer_url = ? WHERE id = ?", [trailer || "", work.id]);
    return true;
  }
  await pool.query("UPDATE works SET trailer_url = '' WHERE id = ?", [work.id]);
  return false;
}

async function fetchDetails(kind, id) {
  // TMDB's detail endpoint often returns the same poster_path regardless of
  // language. Use the dedicated images endpoint to choose a poster whose
  // artwork language matches the section, instead of trusting detail.poster_path.
  const [ar, en, images] = await Promise.all([
    tmdb(`/${kind}/${id}`, { language: "ar", append_to_response: "credits,videos", include_video_language: "ar,en,null" }),
    tmdb(`/${kind}/${id}`, { language: "en-US", append_to_response: "videos", include_video_language: "en,ar,null" }),
    tmdb(`/${kind}/${id}/images`, { include_image_language: "en,null,ar" }),
  ]);
  if (!ar && !en) return null;
  const base = en || ar;
  const isArabic = base.original_language === "ar";
  const display = isArabic ? (ar || en) : (en || ar);
  const titleEn = !isArabic ? (en?.title || en?.name || en?.original_title || en?.original_name || base.title || base.name || null) : null;
  const overview = (isArabic ? ar?.overview : en?.overview) || ar?.overview || en?.overview || null;
  const videoResults = [
    ...((en?.videos?.results) || []),
    ...((ar?.videos?.results) || []),
  ];
  const trailerUrl = pickTrailer(videoResults);
  const cast = (((ar && ar.credits && ar.credits.cast) || (en && en.credits && en.credits.cast) || [])).slice(0, 14).map((c) => ({
    name: c.name, role: c.character || "", photo: imgUrl(c.profile_path, "w185"),
  }));

  const posters = (images && images.posters) || [];
  const backdrops = (images && images.backdrops) || [];
  function bestImage(list, preferredLanguages) {
    for (const lang of preferredLanguages) {
      const found = list.find((item) => item.iso_639_1 === lang && item.file_path);
      if (found) return found.file_path;
    }
    return null;
  }
  // English-language artwork first for non-Arabic titles; Arabic artwork first
  // for Arabic titles. Null-language posters are usually artwork without text.
  const posterPath = isArabic
    ? (bestImage(posters, ["ar", null, "en"]) || display.poster_path || base.poster_path)
    : (bestImage(posters, ["en", null]) || en?.poster_path || display.poster_path || base.poster_path || bestImage(posters, ["ar"]));
  const backdropPath = isArabic
    ? (bestImage(backdrops, ["ar", null, "en"]) || display.backdrop_path || base.backdrop_path)
    : (bestImage(backdrops, ["en", null]) || en?.backdrop_path || display.backdrop_path || base.backdrop_path || bestImage(backdrops, ["ar"]));

  return {
    tmdb_id: base.id,
    rating: base.vote_average ? Math.round(base.vote_average * 10) / 10 : null,
    poster: imgUrl(posterPath, "w780"),
    backdrop: imgUrl(backdropPath, "w1280"),
    genres: (display.genres || base.genres || []).map((g) => g.name).slice(0, 4).join(isArabic ? "، " : ", ") || null,
    overview,
    lang: isArabic ? "ar" : "en",
    title_en: titleEn,
    cast: cast.length ? cast : null,
    trailer_url: trailerUrl,
  };
}

/* Enrich one `works` row. Returns true when TMDB had a match. */
async function enrichWork(pool, work) {
  const { name, year } = cleanTitle(work.title);
  const y = year || (work.year && /^\d{4}$/.test(String(work.year)) ? String(work.year) : null);
  if (!name) { await pool.query("UPDATE works SET tmdb_id = 0 WHERE id = ?", [work.id]); return false; }
  const match = await findMatch(name, y, work.type);
  if (!match) { await pool.query("UPDATE works SET tmdb_id = 0 WHERE id = ?", [work.id]); return false; }
  const d = await fetchDetails(match.kind, match.id);
  if (!d) { await pool.query("UPDATE works SET tmdb_id = 0 WHERE id = ?", [work.id]); return false; }
  await pool.query(
    `UPDATE works SET tmdb_id = ?, title = COALESCE(?, title), rating = ?, poster = COALESCE(?, poster), backdrop = COALESCE(?, backdrop),
       genres = COALESCE(?, genres), overview = IF(overview IS NULL OR overview = '', ?, overview),
       lang = COALESCE(lang, ?), cast_json = COALESCE(?, cast_json), trailer_url = COALESCE(?, trailer_url) WHERE id = ?`,
    [d.tmdb_id, d.title_en, d.rating, d.poster, d.backdrop, d.genres, d.overview, d.lang, d.cast ? JSON.stringify(d.cast) : null, d.trailer_url, work.id]
  );
  return true;
}

/* "ok" | "invalid" | "network" */
async function testKey(key) {
  try {
    const res = await fetch(`${API}/configuration?api_key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(9000) });
    if (res.status === 401) return "invalid";
    return res.ok ? "ok" : "network";
  } catch { return "network"; }
}

module.exports = { hasKey, cleanTitle, enrichWork, testKey, backfillTrailer };
