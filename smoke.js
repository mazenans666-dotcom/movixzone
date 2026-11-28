// السيرفر لازم يكون شغال. حط الملف جنب server.js وشغّل:  node smoke.js
const BASE = "http://localhost:3000";
const q = encodeURIComponent;

const paths = [
  "/api/health",
  "/api/home",
  "/api/titles?limit=5",
  "/api/titles?type=series&limit=5",
  "/api/titles?type=movie&lang=en&limit=5",
  "/api/titles?type=movie&lang=ar&limit=5",
  "/api/titles?sort=top&limit=5",
  "/api/titles?q=ab",
  "/api/titles?q=" + q("مسلسل"),
  "/api/titles?q=" + q("breaking bad"),
  "/api/titles?category=" + q("دراما") + "&limit=5",
  "/api/titles/73",
  "/api/titles/122",
  "/api/random",
  "/",
  "/search",
  "/movies/english",
  "/movies/arabic",
  "/series",
  "/anime",
  "/cartoons",
  "/watch/73",
  "/watch/122",
  "/watch/191",
  "/auth/login",
  "/sitemap.xml",
];

(async () => {
  let bad = 0;
  for (const p of paths) {
    try {
      const r = await fetch(BASE + p, { redirect: "manual" });
      const text = await r.text();
      const ok = r.status < 400;
      if (!ok) bad++;
      console.log((ok ? "OK   " : "FAIL ") + r.status + "  " + decodeURIComponent(p));
      if (!ok) console.log("       -> " + text.slice(0, 160).replace(/\s+/g, " "));
    } catch (e) {
      bad++;
      console.log("DOWN  " + p + "  ->  " + e.message);
    }
  }
  console.log("\n" + (bad ? bad + " endpoint(s) فاشلين. بص في نافذة السيرفر على سطر Error: لكل واحد منهم." : "كله شغال."));
})();
