// حطه جنب server.js وشغّل:  node diagnose.js
try { process.loadEnvFile(require("path").join(__dirname, ".env")); } catch {}
const mysql = require("mysql2/promise");

(async () => {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "movixzone",
  });

  const run = async (name, sql, params = []) => {
    try {
      const [rows] = await db.query(sql, params);
      console.log("OK   ", name, Array.isArray(rows) ? `(${rows.length} rows)` : "");
    } catch (e) {
      console.log("FAIL ", name, "->", e.code, "|", e.sqlMessage || e.message);
    }
  };

  const [v] = await db.query("SELECT VERSION() AS v");
  console.log("DB version:", v[0].v, "\n");

  for (const t of ["users", "works", "episodes", "episode_servers", "sessions", "favorites", "watch_progress"])
    await run("table " + t, `SELECT 1 FROM \`${t}\` LIMIT 1`);

  const cols = "w.id,w.title,w.title_en,w.type,COALESCE(w.lang,'ar') AS lang,w.year,COALESCE(w.rating,0) AS rating,w.poster AS poster_url,w.backdrop,w.genres,w.overview AS description,w.coming_soon";
  const arW = "(w.lang = 'ar' OR w.lang IS NULL OR w.lang = '')";
  const enW = "(w.lang = 'en' OR ((w.lang IS NULL OR w.lang = '') AND w.title REGEXP '[A-Za-z]'))";
  const q = (name, where, order, limit) =>
    run("home: " + name, `SELECT ${cols} FROM works w WHERE ${where} ORDER BY ${order} LIMIT ?`, [limit]);

  await q("latest", "w.type='movie' AND w.coming_soon=0", "w.created_at DESC, w.id DESC", 20);
  await q("top", "COALESCE(w.rating,0)>0 AND w.coming_soon=0", "COALESCE(w.rating,0) DESC, w.id DESC", 20);
  await q("english", `w.type='movie' AND w.coming_soon=0 AND ${enW}`, "COALESCE(w.rating,0) DESC, w.id DESC", 20);
  await q("arabic", `w.type='movie' AND w.coming_soon=0 AND ${arW}`, "w.created_at DESC, w.id DESC", 20);
  await q("series", "w.type='series' AND w.coming_soon=0", "w.created_at DESC, w.id DESC", 20);
  await q("anime", "w.type='anime' AND w.coming_soon=0", "COALESCE(w.rating,0) DESC, w.id DESC", 20);
  await q("cartoon", "w.type='cartoon' AND w.coming_soon=0", "COALESCE(w.rating,0) DESC, w.id DESC", 20);
  await q("comingSoon", "w.coming_soon=1", "COALESCE(w.rating,0) DESC, w.id DESC", 24);
  await q("hero", "w.coming_soon=0 AND w.backdrop IS NOT NULL AND (w.backdrop LIKE 'http://%' OR w.backdrop LIKE 'https://%' OR w.backdrop LIKE '/%')", "COALESCE(w.rating,0) DESC, w.id DESC", 6);
  await q("library", "1=1", "w.id DESC", 800);

  await run("search FULLTEXT", "SELECT w.id FROM works w WHERE MATCH(w.title,w.title_en,w.genres) AGAINST('test' IN BOOLEAN MODE) LIMIT 1");
  await run("watch_progress join", "SELECT p.work_id FROM watch_progress p JOIN works w ON w.id=p.work_id LIMIT 1");
  await run("favorites join", "SELECT f.work_id FROM favorites f JOIN works w ON w.id=f.work_id ORDER BY f.created_at DESC LIMIT 1");

  await db.end();
})().catch((e) => console.log("Could not run:", e.code || e.message));
