/* Home page: hero slider + server-driven rows + curated fallback. */
(function () {
  "use strict";
  MZ.init("home");
  var el = MZ.el, ICONS = MZ.ICONS;

  /* ---------- category pills ---------- */
  var CATS = [
    ["🎬", "أفلام أجنبية", "/movies/english"], ["🎭", "أفلام عربية", "/movies/arabic"], ["📺", "مسلسلات", "/series"],
    ["✨", "أنمي", "/anime"], ["🧸", "كرتون", "/cartoons"], ["🔥", "أفلام مشهورة", "#popular"], ["⭐", "أعلى تقييم", "#top"]
  ];
  var bar = document.getElementById("catBar");
  CATS.forEach(function (c) {
    bar.append(el("a", { class: "cat", href: c[2] }, [el("span", { class: "ic", text: c[0] }), document.createTextNode(c[1])]));
  });

  /* ---------- hero ---------- */
  var stage = document.getElementById("hero");
  var heroSection = stage.closest(".hero");
  function buildHero(items) {
    stage.textContent = "";
    if (!items.length) { if (heroSection) heroSection.remove(); return; }
    var slides = items.map(function (it, i) {
      var bg = it.backdrop || it.poster;
      var s = el("div", { class: "slide" + (i === 0 ? " on" : "") });
      var bgEl = el("div", { class: "slide-bg" });
      var bgUrl = bg ? MZ.thumb(bg, it.backdrop ? 1280 : 780) : "";
      if (bgUrl) bgEl.style.backgroundImage = "url('" + bgUrl + "')";
      else bgEl.style.background = "linear-gradient(135deg, hsl(" + MZ.hue(it.title) + " 50% 24%), #0b0916)";
      var actions = el("div", { class: "actions" });
      if (it.href) actions.append(el("a", { class: "btn btn-primary", href: it.href, html: ICONS.play.replace("<svg", '<svg width="16" height="16"') + " شاهد الآن" }));
      actions.append(el("button", { class: "btn", type: "button", text: "التفاصيل", onclick: function () { MZ.openQuick(it); } }));
      actions.append(el("a", { class: "btn btn-ghost", href: "/random", title: "اختار عمل عشوائي للمشاهدة", text: "🎲 مفاجأة" }));
      s.append(bgEl, el("div", { class: "slide-body" }, [
        el("div", { class: "badges" }, [
          el("span", { class: "pill gold", html: "★ " + MZ.rating(it.rating) }),
          it.year ? el("span", { class: "pill", text: it.year }) : null,
          el("span", { class: "pill", text: MZ.TYPE_LABEL[it.type] || "" }),
          it.genres ? el("span", { class: "pill dim", text: it.genres }) : null
        ]),
        el("h1", { dir: "auto", text: it.title }),
        el("p", { text: it.overview || "أضف هذا العمل لقائمتك وابدأ المشاهدة الآن بجودة عالية." }),
        actions
      ]));
      stage.append(s);
      return s;
    });
    var dots = el("div", { class: "hero-dots" });
    var cur = 0, timer;
    var dotEls = slides.map(function (_, i) {
      var d = el("button", { type: "button", "aria-label": "شريحة " + (i + 1), class: i === 0 ? "on" : "", onclick: function () { go(i, true); } });
      dots.append(d); return d;
    });
    function go(n, user) {
      slides[cur].classList.remove("on"); dotEls[cur].classList.remove("on");
      cur = (n + slides.length) % slides.length;
      slides[cur].classList.add("on"); dotEls[cur].classList.add("on");
      if (user) restart();
    }
    function restart() { clearInterval(timer); timer = setInterval(function () { if (!document.hidden) go(cur + 1); }, 6500); }
    var rtl = getComputedStyle(document.documentElement).direction === "rtl";
    var prev = el("button", { class: "hero-arrow prev", type: "button", "aria-label": "السابق", html: rtl ? ICONS.right : ICONS.left, onclick: function () { go(cur - 1, true); } });
    var next = el("button", { class: "hero-arrow next", type: "button", "aria-label": "التالي", html: rtl ? ICONS.left : ICONS.right, onclick: function () { go(cur + 1, true); } });
    stage.append(prev, next, dots);
    stage.addEventListener("mouseenter", function () { clearInterval(timer); });
    stage.addEventListener("mouseleave", restart);
    var sx = null;
    stage.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; }, { passive: true });
    stage.addEventListener("touchend", function (e) {
      if (sx == null) return;
      var dx = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(dx) > 40) go(cur + (dx < 0 ? 1 : -1) * (rtl ? -1 : 1), true);
    }, { passive: true });
    restart();
  }

  /* ---------- rows ---------- */
  var rows = document.getElementById("rows");
  var DEFS = [
    { id: "continue", title: "كمّل المشاهدة", sub: "ارجع من حيث ما وقفت", href: "/profile" },
    { id: "favorites", title: "قائمتي", sub: "الأعمال اللي حفظتها", href: "/profile#favorites" },
    { id: "latest", title: "أحدث الأفلام", sub: "آخر ما أضفناه للمشاهدة" },
    { id: "coming", title: "قريبًا على MovixZone", sub: "أعمال هنضيفها للمشاهدة قريبًا", href: "/search" },
    { id: "popular", title: "أفلام مشهورة", sub: "أعمال شهيرة تستحق المشاهدة", href: "/movies/english" },
    { id: "top", title: "⭐ الأعلى تقييمًا", sub: "الأفضل حسب التقييم", href: "/search?sort=top" },
    { id: "mostViewed", title: "🔥 الأكثر مشاهدة", sub: "الأكثر مشاهدة على MovixZone", href: "/search?sort=views" },
    { id: "english", title: "أفلام أجنبية", sub: "اختيارات من هوليوود والعالم", href: "/movies/english" },
    { id: "arabic", title: "أفلام عربية", sub: "من السينما العربية", href: "/movies/arabic" },
    { id: "series", title: "مسلسلات", sub: "قصص تستحق المتابعة", href: "/series" },
    { id: "anime", title: "أنمي", sub: "أشهر الأنميات وأحدثها", href: "/anime" },
    { id: "cartoon", title: "كرتون وأنيميشن", sub: "للكبار والصغار", href: "/cartoons" }
  ];
  var secs = {};
  DEFS.forEach(function (d) { secs[d.id] = MZ.section(d); rows.append(secs[d.id]); });

  var POPULAR = ["darkknight", "inception", "interstellar", "endgame", "joker", "spiderman", "oppenheimer", "dune2", "batman", "matrix", "gladiator", "forrestgump", "pulpfiction", "johnwick4", "avatar2", "topgun", "fightclub", "parasite"];

  function byRating(a, b) { return (b.rating || 0) - (a.rating || 0); }
  function playable(list) { return list.filter(function (x) { return !!x.href; }); }
  function dbRow(list) { return (list || []).map(MZ.fromDb); }
  function progressRow(r) {
    var it = MZ.fromDb(r);
    var dur = Number(r.duration_seconds) || 0;
    var pos = Number(r.position_seconds) || 0;
    it.progress = dur > 0 ? Math.min(1, pos / dur) : 0;
    if (r.season_number || r.episode_number) {
      it.href = "/watch/" + r.id + "?s=" + (r.season_number || 1) + "&e=" + (r.episode_number || 1);
    }
    return it;
  }

  function render(d, lib) {
    var cat = MZ.catalog(lib);
    var by = function (fn) { return cat.filter(fn); };
    var dbBy = function (fn) { return lib.filter(fn); };
    var playableDb = function (fn) { return lib.filter(function (x) { return !x.coming_soon; }).filter(fn); };
    var uniq = function (dbList, catList) { return MZ.mergeUnique(dbList, catList || []); };
    d = d || {};

    /* hero: best backdrops from the server, then rated titles, then curated picks */
    var hero = dbRow(d.hero).filter(function (x) { return x.backdrop; });
    if (hero.length < 3) hero = uniq(hero, playableDb(function (x) { return x.backdrop && x.rating > 0; })).slice(0, 6);
    if (hero.length < 3) {
      var heroCat = (window.MZ_HERO_KEYS || []).map(function (k) {
        return cat.filter(function (c) { return c.key === k; })[0];
      }).filter(Boolean);
      hero = uniq(hero, heroCat).slice(0, 6);
    }
    buildHero(hero);

    /* continue watching */
    var cw = (d.continueWatching || []).map(progressRow);
    secs.continue.setItems(cw.slice(0, 14));
    secs.favorites.setItems(dbRow(d.favorites).slice(0, 14));

    var latest = playableDb(function (x) { return x.type === "movie"; }).slice(0, 20);
    if (!latest.length) latest = dbRow(d.latest).filter(function (x) { return !x.coming_soon; }).slice(0, 20);
    secs.latest.setItems(latest);
    var latestIds = {};
    latest.forEach(function (x) { latestIds[x.id] = 1; });

    /* coming soon: database rows first, then curated entries that have no DB row */
    var coming = uniq(dbRow(d.comingSoon).filter(function (x) { return x.coming_soon; }),
      by(function (c) { return c.coming_soon; })).slice(0, 24);
    if (!coming.length) coming = lib.filter(function (x) { return x.coming_soon; }).slice(0, 24);
    secs.coming.setItems(coming);

    /* popular: real, rated database movies first, then playable curated picks */
    var popCat = POPULAR.map(function (k) { return cat.filter(function (c) { return c.key === k; })[0]; })
      .filter(function (c) { return c && c.type === "movie"; });
    var popular = uniq(playableDb(function (x) { return x.type === "movie" && x.rating > 0; }).sort(byRating), playable(popCat)).slice(0, 20);
    secs.popular.setItems(popular);
    var popularIds = {};
    popular.forEach(function (x) { popularIds[x.id] = 1; });

    /* top rated: only titles you can actually watch, so the rating is real */
    var top = uniq(playableDb(function (x) { return x.rating > 0; }).sort(byRating), playable(by(function (c) { return c.rating > 0; }))).sort(byRating).slice(0, 20);
    secs.top.setItems(top);

    /* most viewed: use the real database counter; keep a small fallback
       ordering by rating for installations that have no views yet. */
    var mostViewed = dbRow(d.mostViewed).filter(function (x) { return !x.coming_soon && x.href; });
    mostViewed.sort(function (a, b) {
      return (Number(b.views_count) || 0) - (Number(a.views_count) || 0) || byRating(a, b);
    });
    secs.mostViewed.setItems(mostViewed.slice(0, 20));

    /* English / Arabic: use the full library and skip what the rows above
       already showed, so the page does not repeat the same posters twice. */
    var movies = playableDb(function (x) { return x.type === "movie"; });
    var englishPool = movies.filter(function (x) { return x.lang === "en"; }).sort(byRating);
    var arabicPool = movies.filter(function (x) { return x.lang === "ar"; }).sort(function (a, b) { return (b.id || 0) - (a.id || 0); });
    var english = englishPool.filter(function (x) { return !popularIds[x.id]; }).slice(0, 20);
    if (english.length < 20) english = english.concat(englishPool.filter(function (x) { return popularIds[x.id]; }).slice(0, 20 - english.length));
    secs.english.setItems(english);

    var arabic = arabicPool.filter(function (x) { return !latestIds[x.id]; }).slice(0, 20);
    if (arabic.length < 20) arabic = arabic.concat(arabicPool.filter(function (x) { return latestIds[x.id]; }).slice(0, 20 - arabic.length));
    secs.arabic.setItems(arabic);

    var series = uniq(playableDb(function (x) { return x.type === "series"; }), playable(by(function (c) { return c.type === "series"; }))).slice(0, 20);
    secs.series.setItems(series);

    /* anime / cartoon now have real database rows (coming soon until links exist) */
    var anime = uniq(playableDb(function (x) { return x.type === "anime"; }), playable(by(function (c) { return c.type === "anime"; }))).slice(0, 20);
    if (!anime.length) anime = uniq(dbRow(d.anime), by(function (c) { return c.type === "anime"; })).slice(0, 20);
    secs.anime.setItems(anime);
    var cartoon = uniq(playableDb(function (x) { return x.type === "cartoon"; }), playable(by(function (c) { return c.type === "cartoon"; }))).slice(0, 20);
    if (!cartoon.length) cartoon = uniq(dbRow(d.cartoon), by(function (c) { return c.type === "cartoon"; })).slice(0, 20);
    secs.cartoon.setItems(cartoon);

    /* smooth scroll to #popular / #top from the category pills */
    if (location.hash) {
      var t = document.getElementById(location.hash.slice(1));
      if (t) setTimeout(function () { t.scrollIntoView({ behavior: "smooth", block: "start" }); }, 300);
    }
  }

  fetch("/api/home", { credentials: "same-origin" })
    .then(function (r) { if (!r.ok) throw new Error("home request failed"); return r.json(); })
    .then(function (d) {
      var lib = (d.library || []).map(MZ.fromDb);
      render(d, lib);
    })
    .catch(function () {
      MZ.loadDb().then(function (lib) { render(null, lib); });
    });
})();
