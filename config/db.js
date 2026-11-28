const mysql = require("mysql2/promise");
const fs = require("fs");
const path = require("path");

const config = {
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
};
const dbName = process.env.DB_NAME || "movixzone";
let pool = null;

async function initDb() {
  const conn = await mysql.createConnection({ ...config, multipleStatements: true });
  const safeDb = dbName.replace(/`/g, "``");

  await conn.query(
    `CREATE DATABASE IF NOT EXISTS \`${safeDb}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await conn.end();

  pool = mysql.createPool({
    ...config,
    database: dbName,
    multipleStatements: true,
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_POOL_SIZE) || 10,
    decimalNumbers: true,
    charset: "utf8mb4",
  });

  // IMPORTANT: all schema/media statements that use LAST_INSERT_ID()/@wid
  // must run on ONE connection. Running them through pool.query() can move
  // SET @wid / INSERT episodes to another connection and causes
  // ER_NO_REFERENCED_ROW_2.
  const db = await pool.getConnection();
  try {
    await db.query("SET NAMES utf8mb4");
    await db.query("SET FOREIGN_KEY_CHECKS=0");

    const schema = fs.readFileSync(path.join(__dirname, "..", "database", "schema.sql"), "utf8");
    await db.query(schema);

    await ensureWorkColumns(db);
    // Existing Waifly databases may have `rating` as DECIMAL from an older
    // schema. The imported media SQL can contain legacy text values such as
    // "**". Convert the existing column to VARCHAR before any data cleanup so
    // strict MySQL/MariaDB mode can never fail startup on those old rows.
    await ensureRatingIsText(db);
    await ensureUserColumns(db);
    await ensureSessionTable(db);
    await ensureWorkIndexes(db);
    await ensureViewsTable(db);

    const [[{ n }]] = await db.query("SELECT COUNT(*) AS n FROM works");
    let [[{ seriesCount }]] = await db.query("SELECT COUNT(*) AS seriesCount FROM works WHERE type = 'series'");
    let [[{ movieCount }]] = await db.query("SELECT COUNT(*) AS movieCount FROM works WHERE type = 'movie'");
    // Do not use a loose Latin-character test here: Arabic titles often contain
    // tags such as "HD", which would falsely make the database look like it
    // already has foreign movies/series and skip the foreign seeds.
    let [[{ foreignSeriesCount }]] = await db.query("SELECT COUNT(*) AS foreignSeriesCount FROM works WHERE type = 'series' AND (lang = 'en' OR (title REGEXP '[A-Za-z]{2,}' AND title NOT REGEXP '[ء-ي]'))");
    let [[{ foreignMovieCount }]] = await db.query("SELECT COUNT(*) AS foreignMovieCount FROM works WHERE type = 'movie' AND (lang = 'en' OR (title REGEXP '[A-Za-z]{2,}' AND title NOT REGEXP '[ء-ي]'))");

    if (n === 0) {
      const mediaSql = fs.readFileSync(path.join(__dirname, "..", "database", "my_list.sql"), "utf8");
      await db.query(mediaSql);
      console.log("Imported complete my_list.sql.");
    } else {
      if (Number(seriesCount) === 0) {
        const seriesSql = fs.readFileSync(path.join(__dirname, "..", "database", "seed_series.sql"), "utf8");
        await db.query(seriesSql);
        console.log("Imported missing series seed.");
      }
      if (Number(movieCount) === 0) {
        const movieSql = fs.readFileSync(path.join(__dirname, "..", "database", "seed_movies.sql"), "utf8");
        await db.query(movieSql);
        console.log("Imported missing movie seed.");
      }
    }

    // IMPORTANT: an existing database may already contain Arabic items, so
    // the old "works count > 0" check must not prevent foreign catalog data
    // from being imported. Add the foreign movies/series independently.
    const [[{ movieSentinel }]] = await db.query(
      "SELECT COUNT(*) AS movieSentinel FROM works WHERE type='movie' AND title IN ('Avatar: The Way of Water','Top Gun Maverick','The Menu')"
    );
    const [[{ seriesSentinel }]] = await db.query(
      "SELECT COUNT(*) AS seriesSentinel FROM works WHERE type='series' AND title IN ('Breaking Bad','Ahsoka','Obi - Wan Kenobi')"
    );
    if (Number(movieSentinel) === 0) {
      const sql = fs.readFileSync(path.join(__dirname, "..", "database", "seed_foreign_movies.sql"), "utf8");
      await db.query(sql);
      console.log("Imported foreign movies seed (sentinel missing).");
    }
    if (Number(seriesSentinel) === 0) {
      const sql = fs.readFileSync(path.join(__dirname, "..", "database", "seed_foreign_series.sql"), "utf8");
      await db.query(sql);
      console.log("Imported foreign series seed (sentinel missing).");
    }

    // Preserve the source language where available. For older exports whose
    // language column is empty, classify titles containing Latin characters as
    // foreign instead of incorrectly marking every work as Arabic.
    await db.query(`
      UPDATE works
      SET lang = CASE
        WHEN title REGEXP '[ء-ي]' THEN 'ar'
        WHEN LOWER(COALESCE(language,'')) REGEXP '^(en|english|foreign)' THEN 'en'
        WHEN title REGEXP '[A-Za-z]{2,}' THEN 'en'
        WHEN LOWER(COALESCE(language,'')) REGEXP '^(ar|arabic)' THEN 'ar'
        WHEN lang IS NULL OR lang='' THEN 'ar'
        ELSE lang
      END
    `);

    // Never classify an Arabic-titled movie as foreign just because it contains tags such as HD.
    await db.query(`
      UPDATE works
      SET lang = 'ar', language = 'ar'
      WHERE type = 'movie' AND title REGEXP '[ء-ي]'
    `);

    // Normalize Arabic movie titles to the actual movie name only.
    // Examples: "فيلم بحبك 2022 مترجم كامل HD" -> "بحبك".
    await db.query(`
      UPDATE works
      SET title = TRIM(
        REGEXP_REPLACE(
          REGEXP_REPLACE(
            REGEXP_REPLACE(
              REGEXP_REPLACE(title, '^[[:space:]]*فيلم[[:space:]]+', ''),
              '[[:space:]]+(مترجم|مدبلج|كامل|HD|WEB-DL|WEBRip|1080p|720p)([[:space:]]+|$)', ' '
            ),
            '[[:space:]]+20[0-9]{2}([[:space:]]+|$)', ' '
          ),
          '[[:space:]]+', ' '
        )
      )
      WHERE type = 'movie'
        AND title REGEXP '[ء-ي]'
    `);

    // Legacy imports may contain non-numeric rating values (for example "**").
    // Keep rating as text so one malformed legacy value can never crash startup
    // under MySQL/MariaDB strict SQL mode.
    await db.query(`
      UPDATE works
      SET rating = NULL
      WHERE rating IS NOT NULL
        AND TRIM(rating) = ''
    `);

    // Some old exports store the language in the legacy column. Sync it too.
    await db.query(`
      UPDATE works
      SET language = CASE WHEN lang='en' THEN 'en' ELSE COALESCE(NULLIF(language,''),'ar') END
      WHERE language IS NULL OR language=''
    `);

    const [[{ finalCount }]] = await db.query("SELECT COUNT(*) AS finalCount FROM works");
    const [[{ finalMovies }]] = await db.query("SELECT COUNT(*) AS finalMovies FROM works WHERE type='movie'");
    const [[{ finalSeries }]] = await db.query("SELECT COUNT(*) AS finalSeries FROM works WHERE type='series'");
    const [[{ foreignMovies }]] = await db.query("SELECT COUNT(*) AS foreignMovies FROM works WHERE type='movie' AND lang='en'");
    const [[{ foreignSeries }]] = await db.query("SELECT COUNT(*) AS foreignSeries FROM works WHERE type='series' AND lang='en'");
    console.log(`Database ready: ${finalCount} works | movies=${finalMovies} | series=${finalSeries} | foreign movies=${foreignMovies} | foreign series=${foreignSeries}`);
  } finally {
    try { await db.query("SET FOREIGN_KEY_CHECKS=1"); } catch (_) {}
    db.release();
  }

  return pool;
}


// Extra columns used by the redesigned site (rating, backdrop, genres, cast...).
// Added only when missing, so existing databases keep all their data.
const EXTRA_WORK_COLUMNS = [
  ["rating", "VARCHAR(30) DEFAULT NULL"],
  ["backdrop", "VARCHAR(500) DEFAULT NULL"],
  ["genres", "VARCHAR(255) DEFAULT NULL"],
  ["lang", "VARCHAR(8) DEFAULT NULL"],
  ["cast_json", "MEDIUMTEXT DEFAULT NULL"],
  ["tmdb_id", "INT DEFAULT NULL"],
  ["title_en", "VARCHAR(255) DEFAULT NULL"],
  ["coming_soon", "TINYINT(1) NOT NULL DEFAULT 0"],
  ["trailer_url", "VARCHAR(1000) DEFAULT NULL"],
  // Legacy columns used by the exported media SQL. They are harmless and keep
  // older catalog exports importable without changing the app's main fields.
  ["language", "VARCHAR(100) DEFAULT NULL"],
  ["trailer", "VARCHAR(500) DEFAULT NULL"],
  ["link_status", "VARCHAR(100) DEFAULT NULL"],
];
async function ensureWorkColumns(db) {
  const [cols] = await db.query(
    "SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'works'"
  );
  const have = new Set(cols.map((c) => String(c.name).toLowerCase()));
  for (const [name, def] of EXTRA_WORK_COLUMNS) {
    if (!have.has(name)) await db.query(`ALTER TABLE works ADD COLUMN \`${name}\` ${def}`);
  }
}

async function ensureRatingIsText(db) {
  const [rows] = await db.query(
    "SELECT DATA_TYPE AS dataType FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'works' AND COLUMN_NAME = 'rating' LIMIT 1"
  );
  if (!rows.length) return;
  const type = String(rows[0].dataType || '').toLowerCase();
  const numericTypes = new Set(['decimal','numeric','float','double','real','int','bigint','smallint','mediumint','tinyint']);
  if (numericTypes.has(type)) {
    await db.query("ALTER TABLE works MODIFY COLUMN rating VARCHAR(30) DEFAULT NULL");
    console.log(`Migrated works.rating from ${type} to VARCHAR(30) without deleting existing data.`);
  }
}

function getPool() {
  if (!pool) throw new Error("Database is not initialised yet.");
  return pool;
}

async function ensureViewsTable(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS work_views (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      work_id INT NOT NULL,
      viewer_key VARCHAR(128) NOT NULL,
      viewed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_work_views_work_time (work_id, viewed_at),
      INDEX idx_work_views_viewer_time (viewer_key, viewed_at),
      CONSTRAINT fk_work_views_work FOREIGN KEY (work_id) REFERENCES works(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

module.exports = { initDb, getPool };


async function ensureUserColumns(db) {
  const [cols] = await db.query(
    "SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'"
  );
  const have = new Set(cols.map((c) => String(c.name).toLowerCase()));
  if (!have.has("avatar_url")) await db.query("ALTER TABLE users ADD COLUMN avatar_url VARCHAR(500) DEFAULT NULL");
}


async function ensureSessionTable(db) {
  // `schema.sql` creates this table for new databases. This guard also repairs
  // databases created by an earlier build where the sessions table was absent.
  await db.query(`
    CREATE TABLE IF NOT EXISTS sessions (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      token_hash CHAR(64) NOT NULL UNIQUE,
      user_id INT NOT NULL,
      expires_at DATETIME NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_sessions_expiry (expires_at),
      INDEX idx_sessions_user (user_id),
      CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const [cols] = await db.query(
    "SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sessions'"
  );
  const have = new Set(cols.map((c) => String(c.name).toLowerCase()));
  // If a partially-created table exists, add the missing columns. Existing
  // session data is left untouched.
  if (!have.has('token_hash')) await db.query("ALTER TABLE sessions ADD COLUMN token_hash CHAR(64) NULL UNIQUE");
  if (!have.has('user_id')) await db.query("ALTER TABLE sessions ADD COLUMN user_id INT NULL");
  if (!have.has('expires_at')) await db.query("ALTER TABLE sessions ADD COLUMN expires_at DATETIME NULL");
  if (!have.has('created_at')) await db.query("ALTER TABLE sessions ADD COLUMN created_at DATETIME NULL DEFAULT CURRENT_TIMESTAMP");
}


async function ensureWorkIndexes(db) {
  const [rows] = await db.query(
    "SELECT INDEX_NAME AS name FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='works'"
  );
  const have = new Set(rows.map((r) => String(r.name).toLowerCase()));
  const statements = [
    ["idx_works_lang_type", "CREATE INDEX idx_works_lang_type ON works(lang,type)"],
    ["idx_works_type_lang_created", "CREATE INDEX idx_works_type_lang_created ON works(type,lang,created_at,id)"],
    ["idx_works_coming", "CREATE INDEX idx_works_coming ON works(coming_soon)"],
    ["ft_works_search", "CREATE FULLTEXT INDEX ft_works_search ON works(title,title_en,genres)"]
  ];
  for (const [name, sql] of statements) {
    if (!have.has(name.toLowerCase())) {
      try { await db.query(sql); } catch (e) { console.warn("Index setup skipped:", name, e.message); }
    }
  }
}
