/*
 * Enrich the MySQL catalog from the curated catalog in public/js/catalog.js.
 *
 * Usage:
 *   node scripts/enrich-catalog.js            # dry run, prints what would change
 *   node scripts/enrich-catalog.js --apply    # write the changes
 *   node scripts/enrich-catalog.js --apply --add-missing
 *
 * The script only fills empty fields (rating / overview / genres / backdrop /
 * title_en / poster) and fixes obviously wrong years for exact title matches.
 * Existing user-entered data is never overwritten. --add-missing inserts
 * curated titles that do not exist yet as "coming soon" so anime/cartoon
 * sections are populated with real, searchable database rows.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

try { process.loadEnvFile(path.join(__dirname, "..", ".env")); } catch {}
const mysql = require("mysql2/promise");

const APPLY = process.argv.includes("--apply");
const ADD_MISSING = process.argv.includes("--add-missing");

function loadCatalog() {
  const file = path.join(__dirname, "..", "public", "js", "catalog.js");
  const code = fs.readFileSync(file, "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox, { filename: file });
  return Array.isArray(sandbox.window.MZ_CATALOG) ? sandbox.window.MZ_CATALOG : [];
}

function norm(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/\bthe\b/g, " ")
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, "");
}

function clean(value, max) {
  return String(value == null ? "" : value).trim().slice(0, max || 5000);
}

async function main() {
  const catalog = loadCatalog();
  if (!catalog.length) throw new Error("The curated catalog is empty.");

  const db = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "movizone",
    charset: "utf8mb4",
  });

  const [works] = await db.query(
    `SELECT id, title, title_en, type, category, year, overview, poster, rating,
            backdrop, genres, lang, coming_soon
       FROM works`
  );

  const exact = new Map();
  for (const w of works) {
    for (const key of [norm(w.title), norm(w.title_en)]) {
      if (key && !exact.has(key)) exact.set(key, w);
    }
  }

  const changes = [];
  const matchedIds = new Set();
  const unmatched = [];

  for (const c of catalog) {
    const keys = [norm(c.en), norm(c.ar)].filter(Boolean);
    let work = null;
    for (const key of keys) {
      if (exact.has(key)) { work = exact.get(key); break; }
    }
    if (!work) {
      // A very conservative loose pass: one title must contain the other AND
      // the years must match, so "The Dark Knight Rises" never matches
      // "The Dark Knight" from a different year.
      for (const w of works) {
        if (matchedIds.has(w.id)) continue;
        const a = norm(w.title), b = norm(w.title_en);
        const ck = keys;
        const yearOk = !c.year || !w.year || String(c.year) === String(w.year);
        if (!yearOk) continue;
        if (ck.some((k) => k.length >= 5 && ((a && (a.includes(k) || k.includes(a))) || (b && (b.includes(k) || k.includes(b)))))) {
          work = w;
          break;
        }
      }
    }

    if (!work) { unmatched.push(c); continue; }
    matchedIds.add(work.id);

    const patch = {};
    if (c.rating && (!Number(work.rating) || Number(work.rating) <= 0)) patch.rating = Number(c.rating);
    if (c.overview && !clean(work.overview)) patch.overview = clean(c.overview, 5000);
    if (c.genres && !clean(work.genres)) patch.genres = clean(c.genres, 255);
    if (c.en && !clean(work.title_en)) patch.title_en = clean(c.en, 255);
    if (c.backdrop && !clean(work.backdrop)) patch.backdrop = clean(c.backdrop, 500);
    if (c.poster && !clean(work.poster)) patch.poster = clean(c.poster, 500);
    if (c.lang && !clean(work.lang)) patch.lang = c.lang;
    if (c.year && String(work.year || "") !== String(c.year)) patch.year = String(c.year);
    if (c.type && !clean(work.category)) patch.category = c.type === "movie" ? "فيلم" : c.type;

    if (Object.keys(patch).length) changes.push({ work, catalog: c, patch });
  }

  console.log(`Curated titles: ${catalog.length} | matched: ${matchedIds.size} | unmatched: ${unmatched.length}`);
  console.log(`Rows that would be enriched: ${changes.length}`);
  for (const c of changes.slice(0, 80)) {
    console.log(`  #${c.work.id} ${c.work.title} -> ${Object.keys(c.patch).join(", ")}`);
  }
  if (changes.length > 80) console.log(`  ... and ${changes.length - 80} more`);

  const missingToAdd = unmatched.filter((c) => !works.some((w) => {
    const a = norm(w.title), b = norm(w.title_en);
    const keys = [norm(c.en), norm(c.ar)].filter(Boolean);
    const yearOk = !c.year || !w.year || String(c.year) === String(w.year);
    return yearOk && keys.some((k) => k.length >= 5 && ((a && (a.includes(k) || k.includes(a))) || (b && (b.includes(k) || k.includes(b)))));
  }));

  console.log(`Unmatched curated titles that could be added as "coming soon": ${missingToAdd.length}`);
  for (const c of missingToAdd) console.log(`  + ${c.type}: ${c.ar || c.en} (${c.en}, ${c.year})`);

  if (!APPLY) {
    console.log("\nDry run only. Re-run with --apply (and optionally --add-missing) to write changes.");
    await db.end();
    return;
  }

  await db.beginTransaction();
  try {
    for (const { work, patch } of changes) {
      const sets = [], params = [];
      for (const [key, value] of Object.entries(patch)) {
        sets.push(`\`${key}\` = ?`);
        params.push(value);
      }
      params.push(work.id);
      await db.query(`UPDATE works SET ${sets.join(", ")} WHERE id = ?`, params);
    }

    let added = 0;
    if (ADD_MISSING) {
      for (const c of missingToAdd) {
        const title = clean(c.ar || c.en, 255);
        const titleEn = clean(c.en, 255) || null;
        const type = ["movie", "series", "anime", "cartoon"].includes(c.type) ? c.type : "movie";
        const category = type === "movie" ? "فيلم" : type;
        // Give seeded classics an old created_at so they do not push the real
        // latest additions out of the "أحدث الأفلام" row.
        const yearNumber = Number(c.year);
        const created = yearNumber >= 1900 && yearNumber <= 2100 ? `${yearNumber}-01-01 00:00:00` : null;
        const [r] = await db.query(
          `INSERT INTO works
             (title, title_en, type, category, year, overview, poster, rating, backdrop, genres, lang, coming_soon, release_date, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, COALESCE(?, NOW()))`,
          [title, titleEn, type, category, String(c.year || "") || null, clean(c.overview, 5000) || null,
           clean(c.poster, 500) || null, Number(c.rating) || null, clean(c.backdrop, 500) || null,
           clean(c.genres, 255) || null, c.lang || (type === "anime" ? "ja" : "en"), String(c.year || "") || null, created]
        );
        if (r.insertId) added++;
      }
    }
    await db.commit();
    console.log(`\nApplied: ${changes.length} rows enriched, ${added} coming-soon titles added.`);
  } catch (err) {
    await db.rollback();
    throw err;
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
