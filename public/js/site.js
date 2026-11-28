/* MovixZone shared UI: header, footer, search, cards, rails, quick-view, page transitions. */
(function () {
  "use strict";
  var MZ = (window.MZ = {});

  var TYPE_LABEL = { movie: "فيلم", series: "مسلسل", anime: "أنمي", cartoon: "كرتون" };
  var NAV = [
    { id: "home", href: "/", label: "الرئيسية" },
    { id: "english", href: "/movies/english", label: "أفلام أجنبية" },
    { id: "arabic", href: "/movies/arabic", label: "أفلام عربية" },
    { id: "series", href: "/series", label: "مسلسلات" },
    { id: "anime", href: "/anime", label: "أنمي" },
    { id: "cartoon", href: "/cartoons", label: "كرتون" }
  ];
  var ICONS = {
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z"/></svg>',
    left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg>',
    right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>',
    dice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><circle cx="8.5" cy="8.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="8.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="8.5" cy="15.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="15.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/></svg>'
  };
  MZ.ICONS = ICONS;
  MZ.TYPE_LABEL = TYPE_LABEL;

  /* ---------- tiny helpers ---------- */
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === "class") n.className = v;
      else if (k === "html") n.innerHTML = v;
      else if (k === "text") n.textContent = v;
      else if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (c) { if (c) n.append(c); });
    return n;
  }
  MZ.el = el;
  MZ.$ = function (s, r) { return (r || document).querySelector(s); };
  MZ.$$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  MZ.norm = function (s) { return String(s || "").toLowerCase().replace(/[\s\-_:|()\[\].,،!؟?'"’“”&]+/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه"); };
  // colours for title cards / avatars stay inside the brand family (violet to pink)
  function hue(str) { var h = 0; str = String(str || ""); for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 90; return 255 + h; }
  MZ.hue = hue;
  MZ.rating = function (r) { r = Number(r) || 0; return r > 0 ? r.toFixed(1) : "—"; };

  /* TMDB image helpers: same file, different resolutions */
  var TMDB_RE = /(image\.tmdb\.org\/t\/p\/)(w\d+|original)(\/)/;
  MZ.isTmdb = function (u) { return TMDB_RE.test(u || ""); };
  MZ.size = function (u, s) { return MZ.isTmdb(u) ? u.replace(TMDB_RE, "$1" + s + "$3") : u; };

  /*
   * Every remote poster goes through the server image proxy: one cached,
   * resized WebP per width instead of a full-size image per card. Local
   * files are returned untouched. This is what keeps category pages fast.
   */
  MZ.thumb = function (url, w) {
    var s = String(url || "").trim();
    if (!s) return "";
    if (s.charAt(0) === "/" || /^data:/i.test(s)) return s;
    if (!/^https?:\/\//i.test(s)) return "";
    try {
      var u = new URL(s, location.href);
      if (u.origin === location.origin) return u.pathname + u.search;
      if (!/^https?:$/.test(u.protocol)) return "";
    } catch (e) { return ""; }
    return "/img?u=" + encodeURIComponent(s) + "&w=" + (Number(w) || 500);
  };
  function srcset(u) {
    if (!/^https?:\/\//i.test(u || "")) return "";
    return [342, 500, 780].map(function (w) { return MZ.thumb(u, w) + " " + w + "w"; }).join(", ");
  }

  /* Poster element with graceful fallback (never a broken image or a stretched one). */
  MZ.poster = function (item, opts) {
    opts = opts || {};
    var box = el("div", { class: "poster" + (opts.cls ? " " + opts.cls : ""), "data-title": item.title, style: "--h:" + hue(item.title) });
    var raw = item.poster || "";
    if (!raw || !/^(https?:\/\/|\/|data:)/i.test(raw)) { box.classList.add("noimg"); return box; }
    var img = el("img", { alt: item.title, decoding: "async" });
    if (!opts.eager) img.loading = "lazy";
    var ss = srcset(raw);
    if (ss) { img.srcset = ss; img.sizes = opts.sizes || "(max-width:640px) 34vw, 190px"; }
    img.src = MZ.thumb(raw, 500);
    var settled = false;
    var timer = setTimeout(function () {
      // A dead image host must not leave an empty gradient card forever.
      if (!settled) box.classList.add("noimg");
    }, 15000);
    function done() {
      settled = true; clearTimeout(timer);
      // naturalWidth is density-corrected for srcset images, so a 56px
      // thumbnail reports 56 even when the file is 500px wide. Only reject
      // real tracking pixels, never a valid responsive image.
      if (img.naturalWidth && img.naturalWidth < 20) { box.classList.add("noimg"); return; }
      box.classList.remove("noimg");
      img.classList.add("ld");
    }
    function failed() {
      settled = true; clearTimeout(timer);
      box.classList.add("noimg");
    }
    img.addEventListener("load", done);
    img.addEventListener("error", failed);
    box.append(img);
    return box;
  };

  /* Small non-blocking notification used instead of alert() where possible. */
  var toastTimer;
  MZ.toast = function (msg, type) {
    var t = document.getElementById("mzToast");
    if (!t) {
      t = el("div", { id: "mzToast", class: "mz-toast", role: "status", "aria-live": "polite" });
      document.body.append(t);
    }
    t.textContent = msg;
    t.className = "mz-toast show" + (type ? " " + type : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 3400);
  };

  /* ---------- data ---------- */
  function fromDb(r) {
    return {
      id: r.id, db: true, title: r.title, title_en: r.title_en || "", type: r.type, lang: r.lang || "ar", year: r.year || "",
      rating: Number(r.rating) || 0, views_count: Number(r.views_count) || 0, poster: r.poster_url || r.poster || "", backdrop: /^(https?:\/\/|\/)/i.test(r.backdrop || "") ? r.backdrop : "",
      genres: r.genres || "", overview: r.description || r.overview || "", coming_soon: !!r.coming_soon,
      href: r.coming_soon ? "" : "/watch/" + r.id
    };
  }
  MZ.fromDb = fromDb;
  var dbPromise = null;
  MZ.loadDb = function () {
    if (!dbPromise) {
      // /api/home returns the whole library (up to 800 titles) plus the rows.
      dbPromise = fetch("/api/home", { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          var rows = d && Array.isArray(d.library) ? d.library : [];
          return rows.map(fromDb);
        })
        .catch(function () { return []; });
    }
    return dbPromise;
  };
  /* curated catalog items; when a database title matches, the card plays that title */
  MZ.catalog = function (dbItems) {
    var idx = (dbItems || []).map(function (d) {
      return { d: d, n: MZ.norm(d.title), e: MZ.norm(d.title_en || "") };
    });
    return (window.MZ_CATALOG || []).map(function (c) {
      var a = MZ.norm(c.ar), b = MZ.norm(c.en), year = String(c.year || ""), hit = null;
      function find(key, loose) {
        if (!key || key.length < 3) return null;
        for (var i = 0; i < idx.length; i++) {
          var n = idx[i].n, e = idx[i].e, row = idx[i].d;
          if (n === key || (e && e === key)) return row;
          if (loose) {
            var sameYear = !year || !row.year || String(row.year) === year;
            if (sameYear && (n.indexOf(key) === 0 || (e && e.indexOf(key) === 0))) return row;
          }
        }
        return null;
      }
      hit = find(b) || find(a) || find(b, true) || find(a, true);
      var out = Object.assign({}, c);
      out.title = c.ar || c.en;
      out.title_en = c.en;
      if (hit) {
        out.id = hit.id;
        out.href = hit.coming_soon ? "" : "/watch/" + hit.id;
        out.playable = !hit.coming_soon;
        out.coming_soon = !!hit.coming_soon;
      } else out.coming_soon = true;
      return out;
    });
  };
  /* de-duplicate by database id AND by normalised title so a curated card
     never repeats a title that is already in the database. */
  MZ.mergeUnique = function (dbItems, catItems) {
    var seen = {};
    dbItems.forEach(function (d) {
      seen["id:" + d.id] = 1;
      seen["t:" + MZ.norm(d.title)] = 1;
    });
    return dbItems.concat((catItems || []).filter(function (c) {
      var t = "t:" + MZ.norm(c.title || c.ar || "");
      if (c.id && seen["id:" + c.id]) return false;
      if (seen[t]) return false;
      seen[t] = 1;
      return true;
    }));
  };

  /* ---------- cards ---------- */
  MZ.card = function (item, i) {
    var playable = !!item.href;
    var a = el("a", { class: "card", href: playable ? item.href : "#", "aria-label": item.title, "data-hue": hue(item.title) });
    if (i != null) a.style.setProperty("--i", Math.min(i, 24));
    var p = MZ.poster(item);
    p.append(
      el("span", { class: "rate" + (item.rating > 0 ? "" : " none"), title: item.rating > 0 ? "التقييم" : "لا يوجد تقييم بعد", html: "★ " + MZ.rating(item.rating) })
    );
    if (item.coming_soon) p.append(el("span", { class: "tag", text: "قريباً" })); else if (playable && item.type && item.type !== "movie") p.append(el("span", { class: "tag", text: TYPE_LABEL[item.type] }));
    if (item.progress > 0) {
      p.append(el("span", { class: "card-progress", title: "نسبة المشاهدة" }, [
        el("i", { style: "width:" + Math.min(100, Math.max(2, Math.round(item.progress * 100))) + "%" })
      ]));
    }
    p.append(playable ? el("span", { class: "play", html: ICONS.play }) : el("span", { class: "peek", text: "التفاصيل" }));
    a.append(p, el("div", { class: "card-info" }, [
      el("div", { class: "card-title", dir: "auto", text: item.title }),
      el("div", { class: "card-meta" }, [
        el("span", { text: item.year || "" }),
        el("span", { text: TYPE_LABEL[item.type] || "" }),
        item.views_count > 0 ? el("span", { class: "views-count", text: "👁 " + item.views_count }) : null
      ])
    ]));
    if (!playable) a.addEventListener("click", function (e) { e.preventDefault(); MZ.openQuick(item); });
    return a;
  };
  MZ.skeletons = function (n) {
    var f = document.createDocumentFragment();
    for (var i = 0; i < n; i++) f.append(el("div", { class: "card sk" }, [el("div", { class: "poster" }), el("div", { class: "card-info" }, [el("div", { class: "card-title" }), el("div", { class: "card-meta" })])]));
    return f;
  };
  MZ.fillGrid = function (grid, items, start) {
    var f = document.createDocumentFragment();
    items.forEach(function (it, i) { f.append(MZ.card(it, i)); });
    grid.append(f);
  };

  /* horizontal rail section with scroll buttons */
  MZ.section = function (opts) {
    var sec = el("section", { class: "section", id: opts.id || null });
    var head = el("div", { class: "section-head" }, [
      el("div", null, [el("h2", { text: opts.title }), opts.sub ? el("p", { text: opts.sub }) : null])
    ]);
    if (opts.href) head.append(el("a", { class: "see-all", href: opts.href, html: "عرض الكل <span>←</span>" }));
    var rail = el("div", { class: "rail" });
    var wrap = el("div", { class: "rail-wrap" }, [rail]);
    var prev = el("button", { class: "rail-btn prev", "aria-label": "السابق", html: ICONS.right, type: "button" });
    var next = el("button", { class: "rail-btn next", "aria-label": "التالي", html: ICONS.left, type: "button" });
    function step(dir) { rail.scrollBy({ left: dir * rail.clientWidth * 0.85, behavior: "smooth" }); }
    // RTL scrolling: positive direction goes to the "start" side, handled by scrollBy sign
    var rtl = getComputedStyle(document.documentElement).direction === "rtl";
    prev.addEventListener("click", function () { step(rtl ? 1 : -1); });
    next.addEventListener("click", function () { step(rtl ? -1 : 1); });
    wrap.append(prev, next);
    sec.append(head, wrap);
    sec.rail = rail;
    rail.append(MZ.skeletons(8));
    sec.setItems = function (items) {
      rail.textContent = "";
      if (!items.length) { sec.remove(); return; }
      items.forEach(function (it, i) { rail.append(MZ.card(it, i)); });
    };
    return sec;
  };

  /* ---------- quick view modal (for titles with no stream yet) ---------- */
  var modal;
  function buildModal() {
    modal = el("div", { class: "modal", role: "dialog", "aria-modal": "true" }, [
      el("div", { class: "modal-bg" }),
      el("div", { class: "modal-card" })
    ]);
    modal.querySelector(".modal-bg").addEventListener("click", MZ.closeQuick);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") MZ.closeQuick(); });
    document.body.append(modal);
  }
  MZ.openQuick = function (item) {
    if (!modal) buildModal();
    var card = modal.querySelector(".modal-card");
    card.textContent = "";
    var cover = el("div", { class: "modal-cover" });
    var bg = item.backdrop || item.poster;
    if (bg) cover.style.backgroundImage = "url('" + MZ.thumb(bg, item.backdrop ? 1280 : 780) + "')";
    var meta = el("div", { class: "meta" }, [
      el("span", { class: "pill gold", text: "★ " + MZ.rating(item.rating) }),
      item.year ? el("span", { class: "pill", text: item.year }) : null,
      el("span", { class: "pill", text: TYPE_LABEL[item.type] || "" }),
      item.genres ? el("span", { class: "pill dim", text: item.genres }) : null
    ]);
    var actions = el("div", { class: "actions" });
    if (item.href) actions.append(el("a", { class: "btn btn-primary", href: item.href, html: ICONS.play.replace("<svg", '<svg width="16" height="16"') + " شاهد الآن" }));
    else actions.append(el("span", { class: "pill soon", text: "هذا العمل سيتم إضافته للمشاهدة قريباً" }));
    card.append(
      el("button", { class: "modal-x", "aria-label": "إغلاق", html: "&times;", onclick: MZ.closeQuick }),
      cover,
      el("div", { class: "modal-body" }, [
        MZ.poster(item, { eager: true }),
        el("div", null, [
          el("h2", { dir: "auto", text: item.title }),
          item.ar && item.ar !== item.title ? el("div", { class: "pill dim", text: item.ar }) : null,
          el("div", { style: "height:10px" }),
          meta,
          el("p", { text: item.overview || "لا يوجد وصف متاح لهذا العمل حالياً." }),
          actions
        ])
      ])
    );
    modal.classList.add("open");
    document.body.style.overflow = "hidden";
  };
  MZ.closeQuick = function () {
    if (!modal) return;
    modal.classList.remove("open");
    document.body.style.overflow = "";
  };

  /* ---------- header / footer ---------- */
  function addHomeBackButton(page) {
    if (["home", "404", "watch"].indexOf(page) !== -1) return;
    var main = document.querySelector("main.wrap");
    if (!main || main.querySelector(".home-back")) return;
    var head = main.querySelector(".page-head");
    if (!head) return;
    var back = el("div", { class: "home-back-wrap" }, [
      el("a", { class: "home-back", href: "/", html: '<span aria-hidden="true">⌂</span><span>الرئيسية</span>' })
    ]);
    head.insertBefore(back, head.firstChild);
  }

  function buildHeader(active) {
    var links = el("nav", { class: "nav-links", "aria-label": "التصنيفات" });
    NAV.forEach(function (n) { links.append(el("a", { href: n.href, class: n.id === active ? "active" : "", text: n.label })); });

    var input = el("input", { type: "search", id: "mzSearch", placeholder: "ابحث عن فيلم أو مسلسل أو أنمي…", autocomplete: "off", "aria-label": "بحث", enterkeyhint: "search" });
    var box = el("label", { class: "search-box" }, [el("span", { html: ICONS.search, style: "display:flex" }), input, el("kbd", { text: "/" })]);
    var pop = el("div", { class: "search-pop", role: "listbox" });
    var search = el("div", { class: "search" }, [box, pop]);

    var userSlot = el("div", { class: "user-menu" });
    var randomBtn = el("a", { class: "random-btn", href: "/random", title: "عمل عشوائي", "aria-label": "افتح عمل عشوائي", html: ICONS.dice });
    var burger = el("button", { class: "icon-btn", "aria-label": "القائمة", html: ICONS.menu, type: "button" });

    var header = el("header", { class: "site-header" }, [
      el("div", { class: "wrap nav" }, [
        el("a", { class: "brand", href: "/", html: '<span class="brand-icon">▶</span><span>Movix<span class="brand-accent">Zone</span></span>' }),
        links,
        el("div", { class: "nav-end" }, [search, randomBtn, userSlot, burger])
      ])
    ]);

    // mobile drawer
    var dPanel = el("div", { class: "drawer-panel" }, [el("a", { class: "brand", href: "/", html: '<span class="brand-icon">▶</span><span>Movix<span class="brand-accent">Zone</span></span>' })]);
    NAV.forEach(function (n) { dPanel.append(el("a", { href: n.href, class: n.id === active ? "active" : "", text: n.label })); });
    dPanel.append(el("a", { href: "/random", text: "🎲 عمل عشوائي" }));
    var drawer = el("div", { class: "drawer" }, [el("div", { class: "drawer-bg" }), dPanel]);
    burger.addEventListener("click", function () { drawer.classList.add("open"); });
    drawer.querySelector(".drawer-bg").addEventListener("click", function () { drawer.classList.remove("open"); });

    var slot = document.getElementById("mz-header");
    slot.replaceWith(header);
    document.body.append(drawer);

    // Mobile primary navigation: the six core content sections are always
    // one tap away instead of being hidden behind the overflow/menu button.
    var mobileNav = el("nav", { class: "mobile-bottom-nav", "aria-label": "الأقسام الرئيسية" });
    NAV.filter(function (n) { return n.id !== "home"; }).forEach(function (n) {
      mobileNav.append(el("a", {
        href: n.href,
        class: "mobile-nav-item" + (n.id === active ? " active" : ""),
        text: n.label
      }));
    });
    mobileNav.insertBefore(el("a", {
      href: "/",
      class: "mobile-nav-item home-item" + (active === "home" ? " active" : ""),
      text: "الرئيسية"
    }), mobileNav.firstChild);
    document.body.append(mobileNav);

    dPanel.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", function () { drawer.classList.remove("open"); });
    });
    initSearch(search, input, pop, box);
    initUser(userSlot, dPanel);
  }

  function buildFooter() {
    var slot = document.getElementById("mz-footer");
    if (!slot) return;
    var brand = el("a", { class: "brand", href: "/", html: '<span class="brand-icon">▶</span><span>Movix<span class="brand-accent">Zone</span></span>' });
    var browse = el("nav", { class: "footer-links", "aria-label": "تصفح" }, NAV.map(function (n) { return el("a", { href: n.href, text: n.label }); }));
    var info = el("nav", { class: "footer-links", "aria-label": "معلومات" }, [
      el("a", { href: "/about", text: "عن MovixZone" }),
      el("a", { href: "/contact", text: "اتصل بنا" }),
      el("a", { href: "/privacy", text: "سياسة الخصوصية" }),
      el("a", { href: "/terms", text: "شروط الاستخدام" }),
      el("a", { href: "/dmca", text: "حقوق الملكية (DMCA)" })
    ]);
    var account = el("nav", { class: "footer-links", "aria-label": "حسابك" }, [
      el("a", { href: "/profile", text: "حسابي" }),
      el("a", { href: "/profile#favorites", text: "قائمتي" }),
      el("a", { href: "/random", text: "🎲 عمل عشوائي" }),
      el("a", { href: "/auth/login", text: "تسجيل الدخول" })
    ]);
    var f = el("footer", { class: "site-footer" }, [
      el("div", { class: "wrap footer-grid" }, [
        el("div", { class: "footer-brand" }, [
          brand,
          el("p", { text: "وجهتك لأفلام ومسلسلات وأنمي مختارة بعناية، بتجربة سريعة ومرتبة على كل الأجهزة." }),
          el("div", { class: "footer-badges" }, [
            el("span", { text: "🎬 أفلام" }), el("span", { text: "📺 مسلسلات" }), el("span", { text: "✨ أنمي" }), el("span", { text: "🧸 كرتون" })
          ])
        ]),
        el("div", { class: "footer-col" }, [el("h4", { text: "تصفح" }), browse]),
        el("div", { class: "footer-col" }, [el("h4", { text: "معلومات" }), info]),
        el("div", { class: "footer-col" }, [el("h4", { text: "حسابك" }), account])
      ]),
      el("div", { class: "wrap footer-bottom" }, [
        el("small", { text: "© 2026 MovixZone — كل الحقوق محفوظة." }),
        el("small", { html: 'صنع بحب <span class="heart">♥</span> للمشاهد العربي' }),
        el("small", { text: "الموقع لا يستضيف ملفات الفيديو؛ الروابط من مصادر خارجية." })
      ])
    ]);
    slot.replaceWith(f);
  }

  function initUser(slot, drawerPanel) {
    fetch("/api/me").then(function (r) { return r.ok ? r.json() : null; }).then(function (me) {
      if (!me) {
        slot.append(el("a", { class: "btn btn-sm btn-primary", href: "/auth/login", text: "تسجيل الدخول" }));
        drawerPanel.append(el("a", { href: "/auth/login", text: "تسجيل الدخول" }));
        return;
      }
      var pop = el("div", { class: "menu-pop" });
      pop.append(el("a", { href: "/profile", text: "الملف الشخصي" }), el("a", { href: "/profile#settings", text: "إعدادات الحساب" }), el("a", { href: "/profile#favorites", text: "قائمتي" }));
      if (me.role === "admin") {
        pop.append(el("a", { href: "/admin/manage", text: "إدارة الأفلام" }), el("a", { href: "/admin", text: "إضافة عمل جديد" }), el("a", { href: "/admin/reports", text: "البلاغات والرسائل" }));
        drawerPanel.append(el("a", { href: "/admin/manage", text: "إدارة الأفلام" }), el("a", { href: "/admin/reports", text: "البلاغات والرسائل" }));
      }
      pop.append(el("button", { type: "button", text: "تسجيل الخروج", onclick: logout }));
      var chip = el("button", { class: "user-chip", type: "button", "aria-haspopup": "true", title: me.username }, [
        el("span", { class: "nm", text: me.username }), el("span", { class: "av", text: (me.username || "?").charAt(0).toUpperCase() })
      ]);
      chip.addEventListener("click", function (e) { e.stopPropagation(); pop.classList.toggle("open"); });
      document.addEventListener("click", function () { pop.classList.remove("open"); });
      slot.append(chip, pop);
      drawerPanel.append(el("a", { href: "#", text: "تسجيل الخروج", onclick: function (e) { e.preventDefault(); logout(); } }));
    }).catch(function () {});
  }
  function logout() {
    fetch("/api/logout", { method: "POST" }).finally(function () { document.cookie = "guest=; Path=/; Max-Age=0"; location.href = "/auth/login"; });
  }

  /* ---------- live search ---------- */
  function initSearch(root, input, pop, box) {
    var timer, seq = 0, items = [], sel = -1;
    function close() { pop.classList.remove("open"); sel = -1; }
    function render(q, list) {
      pop.textContent = "";
      items = list;
      if (!list.length) { pop.append(el("div", { class: "s-empty", text: "لا توجد نتائج لـ «" + q + "»" })); }
      list.slice(0, 8).forEach(function (it) {
        var a = el("a", { class: "s-item", href: it.href || ("/search?q=" + encodeURIComponent(it.title)), role: "option" }, [
          el("div", { class: "s-thumb" }, [MZ.poster(it, { sizes: "42px" })]),
          el("div", { class: "s-info" }, [
            el("div", { class: "s-title", dir: "auto", text: it.title }),
            el("div", { class: "s-meta" }, [el("span", { class: "pill gold", html: "★ " + MZ.rating(it.rating) }), el("span", { text: [TYPE_LABEL[it.type], it.year].filter(Boolean).join(" · ") }), it.href ? null : el("span", { class: "pill soon", text: "قريباً" })])
          ])
        ]);
        if (!it.href) a.addEventListener("click", function (e) { e.preventDefault(); close(); MZ.openQuick(it); });
        pop.append(a);
      });
      pop.append(el("a", { class: "s-all", href: "/search?q=" + encodeURIComponent(q), text: "عرض كل النتائج ←" }));
      pop.classList.add("open");
    }
    function run() {
      var q = input.value.trim();
      if (q.length < 1) { close(); return; }
      var my = ++seq;
      fetch("/api/titles?q=" + encodeURIComponent(q) + "&limit=8&page=1&sort=top")
        .then(function (r) { return r.ok ? r.json() : { rows: [] }; })
        .then(function (data) {
          if (my !== seq) return;
          render(q, (data.rows || []).map(function (r) {
            return { id:r.id, db:true, title:r.title, type:r.type, lang:r.lang||"ar", year:r.year||"", rating:Number(r.rating)||0, poster:r.poster_url||"", href:r.coming_soon ? "" : "/watch/"+r.id, coming_soon:!!r.coming_soon };
          }));
        }).catch(function () { if (my === seq) render(q, []); });
    }
    input.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(run, 140); });
    input.addEventListener("focus", function () { if (input.value.trim()) run(); });
    input.addEventListener("keydown", function (e) {
      var rows = MZ.$$(".s-item", pop);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!rows.length) return;
        sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
        rows.forEach(function (r, i) { r.classList.toggle("sel", i === sel); });
        rows[sel].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (sel > -1 && rows[sel]) rows[sel].click();
        else if (input.value.trim()) location.href = "/search?q=" + encodeURIComponent(input.value.trim());
      } else if (e.key === "Escape") { close(); input.blur(); root.classList.remove("open"); }
    });
    document.addEventListener("click", function (e) { if (!root.contains(e.target)) { close(); root.classList.remove("open"); } });
    document.addEventListener("keydown", function (e) {
      if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName)) { e.preventDefault(); root.classList.add("open"); input.focus(); }
    });
    box.addEventListener("click", function () {
      if (window.innerWidth <= 880 && !root.classList.contains("open")) { root.classList.add("open"); setTimeout(function () { input.focus(); }, 30); }
    });
    var pre = new URLSearchParams(location.search).get("q");
    if (pre && /^\/search/.test(location.pathname)) input.value = pre;
  }

  /* ---------- smooth page transitions ---------- */
  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
    var href = a.getAttribute("href");
    if (!href || href.charAt(0) === "#" || /^(javascript:|mailto:|tel:)/i.test(href)) return;
    var u; try { u = new URL(a.href, location.href); } catch (err) { return; }
    if (u.origin !== location.origin || (u.pathname === location.pathname && u.search === location.search)) return;
    e.preventDefault();
    document.body.classList.add("leaving");
    setTimeout(function () { location.href = u.href; }, 170);
  });
  window.addEventListener("pageshow", function (e) { if (e.persisted) document.body.classList.remove("leaving"); });

  MZ.mood = function () {};

  /* ---------- global chrome: skip link, scroll progress, back-to-top ---------- */
  function initChrome() {
    var main = document.querySelector("main");
    if (main && !main.id) main.id = "main";
    if (!document.querySelector(".skip-link")) {
      var skip = el("a", { class: "skip-link", href: "#main", text: "تخطي إلى المحتوى" });
      document.body.insertBefore(skip, document.body.firstChild);
    }
    if (!document.querySelector(".scroll-progress")) {
      var progress = el("div", { class: "scroll-progress", "aria-hidden": "true" });
      document.body.append(progress);
    }
    var top = document.querySelector(".back-top");
    if (!top) {
      top = el("button", { class: "back-top", type: "button", "aria-label": "الرجوع لأعلى", title: "الرجوع لأعلى", html: "↑" });
      top.addEventListener("click", function () { window.scrollTo({ top: 0, behavior: "smooth" }); });
      document.body.append(top);
    }
    var bar = document.querySelector(".scroll-progress");
    function onScroll() {
      var doc = document.documentElement;
      var max = Math.max(1, doc.scrollHeight - window.innerHeight);
      var pct = Math.min(1, Math.max(0, window.scrollY / max));
      if (bar) bar.style.transform = "scaleX(" + pct + ")";
      top.classList.toggle("show", window.scrollY > 520);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    onScroll();
  }

  /* ---------- init ---------- */
  function addSeo() {
    var head = document.head;
    if (!head.querySelector('link[rel="manifest"]')) head.append(el("link", { rel: "manifest", href: "/manifest.webmanifest" }));
    if (!head.querySelector('link[rel="icon"]')) head.append(el("link", { rel: "icon", href: "/icon.svg", type: "image/svg+xml" }));
    var desc = head.querySelector('meta[name="description"]');
    if (!desc) {
      desc = el("meta", { name: "description", content: "MovixZone — شاهد أحدث الأفلام والمسلسلات والأنمي بجودة عالية في مكان واحد." });
      head.append(desc);
    }
    function meta(prop, val) {
      if (!head.querySelector('meta[property="' + prop + '"]')) head.append(el("meta", { property: prop, content: val }));
    }
    meta("og:site_name", "MovixZone");
    meta("og:title", document.title || "MovixZone");
    meta("og:description", desc.getAttribute("content") || "");
    meta("og:type", "website");
  }
  MZ.init = function (page) {
    buildHeader(page);
    buildFooter();
    addHomeBackButton(page);
    addSeo();
    initChrome();
  };
})();
