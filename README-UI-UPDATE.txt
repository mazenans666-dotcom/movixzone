MovixZone streaming UI update

What changed:
- Redesigned the homepage to match the supplied cinematic streaming reference.
- Added distinct sections for English/international movies, Arabic movies, TV series, anime, and cartoons.
- Added sample poster imagery with image fallbacks; sample cards are demo content and can be replaced by your licensed/catalog images.
- The existing MySQL title API is still used; database titles are prepended to their matching sections.
- Added `series` as a supported title type in server.js and schema.sql.

IMPORTANT: Login and registration HTML/CSS/JS were left untouched. Keep your .env and existing database.

If your database already exists, open phpMyAdmin and run database/migration_add_series.sql once to allow the new `series` type. If you have not created the database yet, use the updated database/schema.sql.

Run from this folder: npm start
Then open http://localhost:3000

Images use remote poster sources and require an internet connection. Some sample posters may fail depending on the upstream image source; the UI falls back to generic category artwork.


CATEGORY NAVIGATION UPDATE
- Clicking Movies opens /movies/english.
- Clicking عربي opens /movies/arabic.
- Clicking Series opens /series.
- Clicking Anime opens /anime.
- Clicking Cartoon opens /cartoons.
Each route shows only that section, rather than stacking every section on one page.
Arabic movie cards include locally stored placeholder poster artwork in public/images; replace these when real content data is added.
