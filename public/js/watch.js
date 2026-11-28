/* Watch page: player + server switching, info, cast, seasons/episodes, related titles. */
(function () {
  "use strict";
  MZ.init("watch");
  var D = window.__WATCH__;
  if (!D) return;
  var el = MZ.el, W = D.work;
  document.title = W.title + " | MovixZone";

  var stageEl = document.getElementById("stage"), loading = document.getElementById("loading");
  var statusEl = document.getElementById("status"), serversEl = document.getElementById("servers");
  var currentVideo = null, resumeAt = 0, savedAt = 0, lastSavedPos = 0;

  function authFetch(url, opts) {
    return fetch(url, opts || {}).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
    });
  }

  function loadFavorite() {
    var b = document.getElementById("favBtn"); if (!b) return;
    authFetch("/api/favorites/" + W.id).then(function (x) {
      if (x.ok) { b.textContent = x.data.favorite ? "♥ في قائمتي" : "♡ أضف لقائمتي"; b.dataset.on = x.data.favorite ? "1" : "0"; }
    });
    b.onclick = function () {
      var on = b.dataset.on === "1", opts = { method: on ? "DELETE" : "POST" };
      authFetch("/api/favorites/" + W.id, opts).then(function (x) {
        if (x.ok) {
          b.dataset.on = on ? "0" : "1";
          b.textContent = on ? "♡ أضف لقائمتي" : "♥ في قائمتي";
          MZ.toast(on ? "تم الحذف من قائمتك" : "تمت الإضافة إلى قائمتك", "ok");
        } else MZ.toast(x.data.error || "تعذر تحديث قائمتك", "error");
      });
    };
  }

  function openReportDialog() {
    return new Promise(function (resolve) {
      var modal = el("div", { class: "report-modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "reportTitle" });
      var bg = el("div", { class: "report-bg" });
      var card = el("form", { class: "report-card" });
      var reasons = el("div", { class: "report-reasons" });
      var ta = el("textarea", { maxlength: "500", placeholder: "اكتب وصفًا مختصرًا للمشكلة…" });
      var submit = el("button", { class: "btn btn-primary", type: "submit", text: "إرسال البلاغ" });
      var cancel = el("button", { class: "btn", type: "button", text: "إلغاء" });
      var x = el("button", { class: "report-x", type: "button", "aria-label": "إغلاق", html: "&times;" });
      var done = false;
      function finish(value) {
        if (done) return;
        done = true;
        modal.classList.remove("open");
        document.removeEventListener("keydown", onKey);
        setTimeout(function () { modal.remove(); }, 250);
        resolve(value);
      }
      function onKey(e) { if (e.key === "Escape") finish(null); }
      ["الرابط لا يعمل", "السيرفر بطيء", "الحلقة غلط", "الجودة سيئة"].forEach(function (r) {
        var b = el("button", { type: "button", text: r });
        b.addEventListener("click", function () {
          ta.value = r + " — ";
          MZ.$$("button", reasons).forEach(function (n) { n.classList.toggle("on", n === b); });
          ta.focus();
        });
        reasons.append(b);
      });
      card.append(
        x,
        el("h2", { id: "reportTitle", text: "الإبلاغ عن مشكلة" }),
        el("p", { text: "اختار سبب سريع أو اكتب التفاصيل، وهنراجع البلاغ في أقرب وقت." }),
        reasons,
        ta,
        el("div", { class: "report-actions" }, [cancel, submit])
      );
      bg.addEventListener("click", function () { finish(null); });
      x.addEventListener("click", function () { finish(null); });
      cancel.addEventListener("click", function () { finish(null); });
      card.addEventListener("submit", function (e) {
        e.preventDefault();
        var message = ta.value.trim();
        if (!message) { MZ.toast("اكتب وصفًا مختصرًا للمشكلة الأول", "error"); ta.focus(); return; }
        finish(message);
      });
      document.addEventListener("keydown", onKey);
      modal.append(bg, card);
      document.body.append(modal);
      requestAnimationFrame(function () { modal.classList.add("open"); ta.focus(); });
    });
  }

  function reportCurrent() {
    var src = D.sources[cur]; if (!src) return;
    openReportDialog().then(function (msg) {
      if (msg === null) return;
      authFetch("/api/reports", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          work_id: W.id, server_name: src.name, server_url: src.url,
          episode_id: D.current.episode_id || null, season_number: D.current.season,
          episode_number: D.current.episode, message: msg
        })
      }).then(function (x) {
        if (x.ok) MZ.toast("تم إرسال البلاغ، شكرًا لك.", "ok");
        else if (x.data.error && /sign in|401/i.test(x.data.error)) MZ.toast("سجّل الدخول الأول عشان تقدر ترسل بلاغ.", "error");
        else MZ.toast(x.data.error || "تعذر إرسال البلاغ.", "error");
      });
    });
  }

  function saveProgress(node, force) {
    if (!node || node.tagName !== "VIDEO" || !isFinite(node.currentTime)) return;
    var now = Date.now();
    if (!force && (now - savedAt < 8000 || Math.abs(node.currentTime - lastSavedPos) < 3)) return;
    savedAt = now; lastSavedPos = node.currentTime; resumeAt = node.currentTime;
    fetch("/api/continue-watching", {
      method: "POST", headers: { "Content-Type": "application/json" }, keepalive: !!force,
      body: JSON.stringify({
        work_id: W.id, season_number: D.current.season || 1, episode_number: D.current.episode || 1,
        position_seconds: node.currentTime, duration_seconds: isFinite(node.duration) ? node.duration : 0
      })
    }).catch(function () {});
  }

  function applyResume(node) {
    if (!node || !isFinite(resumeAt) || resumeAt < 5) return;
    if (node.duration && resumeAt >= node.duration - 5) return;
    try { node.currentTime = resumeAt; } catch (e) {}
  }

  document.getElementById("reportBtn").addEventListener("click", reportCurrent);
  loadFavorite();

  // Count a genuine watch-page visit. The server applies a 30-minute
  // per-viewer cooldown so refreshes do not inflate the public counter.
  fetch("/api/views/" + encodeURIComponent(W.id), {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: "{}",
    keepalive: true
  }).catch(function () {});

  /* share button next to favorite/report */
  var favBtn = document.getElementById("favBtn");
  if (favBtn && favBtn.parentNode) {
    favBtn.parentNode.append(el("button", {
      class: "btn btn-sm", type: "button", text: "🔗 مشاركة",
      onclick: function () {
        var url = location.href;
        if (navigator.share) { navigator.share({ title: W.title, url: url }).catch(function () {}); return; }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(function () { MZ.toast("تم نسخ رابط الصفحة", "ok"); })
            .catch(function () { prompt("انسخ الرابط:", url); });
        } else prompt("انسخ الرابط:", url);
      }
    }));
  }

  /* ---- background + breadcrumbs ---- */
  var bgUrl = W.backdrop || W.poster;
  if (bgUrl) document.getElementById("wbg").style.backgroundImage = "url('" + MZ.thumb(bgUrl, W.backdrop ? 1280 : 780) + "')";
  var SECTION = { movie: [W.lang === "en" ? "أفلام أجنبية" : "أفلام عربية", W.lang === "en" ? "/movies/english" : "/movies/arabic"], series: ["مسلسلات", "/series"], anime: ["أنمي", "/anime"], cartoon: ["كرتون", "/cartoons"] }[W.type] || ["الرئيسية", "/"];
  var crumbs = document.getElementById("crumbs");
  crumbs.append(el("a", { href: "/", text: "الرئيسية" }), el("span", { text: "›" }), el("a", { href: SECTION[1], text: SECTION[0] }), el("span", { text: "›" }), el("span", { text: W.title, style: "color:#fff" }));

  /* ---- restore progress for this exact episode ---- */
  fetch("/api/continue-watching", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : { rows: [] }; }).then(function (d) {
    var row = (d.rows || []).find(function (x) {
      return Number(x.id) === Number(W.id) &&
        Number(x.season_number || 1) === Number(D.current.season || 1) &&
        Number(x.episode_number || 1) === Number(D.current.episode || 1);
    });
    if (row && Number(row.position_seconds) > 5) {
      resumeAt = Number(row.position_seconds);
      if (currentVideo) applyResume(currentVideo);
    }
  }).catch(function () {});

  /* ---- player ---- */
  var isDirect = function (u) { try { var x = new URL(u); return /\.(mp4|webm|ogg|m3u8)(?:$|[?#])/i.test(x.pathname + x.search + x.hash); } catch (e) { return false; } };
  var cur = 0;
  function play(i) {
    var s = D.sources[i]; if (!s) return;
    cur = i; statusEl.classList.remove("show");
    MZ.$$(".server-btn", serversEl).forEach(function (b, k) { b.classList.toggle("active", k === i); b.setAttribute("aria-pressed", String(k === i)); });
    if (currentVideo) { saveProgress(currentVideo, true); currentVideo = null; }
    MZ.$$(".player", stageEl).forEach(function (n) { n.remove(); });
    loading.classList.remove("done");
    var node;
    if (isDirect(s.url)) {
      node = el("video", { class: "player", controls: true, playsinline: true, preload: "metadata" });
      if (W.poster) node.poster = MZ.thumb(W.poster, 500);
      node.src = s.url;
      currentVideo = node;
      node.addEventListener("loadedmetadata", function () { applyResume(node); });
      node.addEventListener("loadeddata", function () { loading.classList.add("done"); });
      node.addEventListener("timeupdate", function () { saveProgress(node); });
      node.addEventListener("pause", function () { saveProgress(node, true); });
      node.addEventListener("seeked", function () { saveProgress(node, true); });
      node.addEventListener("ended", function () {
        fetch("/api/continue-watching/" + W.id, { method: "DELETE" }).catch(function () {});
        resumeAt = 0;
      });
      node.addEventListener("error", function () { loading.classList.add("done"); statusEl.classList.add("show"); }, { once: true });
    } else {
      node = el("iframe", { class: "player", title: W.title, allow: "autoplay; fullscreen; picture-in-picture; encrypted-media", allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin" });
      var loaded = false;
      node.addEventListener("load", function () { loaded = true; loading.classList.add("done"); statusEl.classList.remove("show"); });
      node.src = s.url;
      // If the host blocks embedding, do not leave a blank stage forever.
      setTimeout(function () {
        if (!loaded) { loading.classList.add("done"); statusEl.classList.add("show"); }
      }, 9000);
    }
    stageEl.insertBefore(node, loading);
  }
  D.sources.forEach(function (s, i) {
    serversEl.append(el("button", { class: "server-btn" + (i === 0 ? " active" : ""), type: "button", "data-index": i, "aria-pressed": i === 0 ? "true" : "false", text: s.name, onclick: function () { play(i); } }));
  });
  play(0);
  window.addEventListener("beforeunload", function () { if (currentVideo) saveProgress(currentVideo, true); });

  document.getElementById("cinemaBtn").addEventListener("click", function () {
    var on = document.body.classList.toggle("cinema");
    this.textContent = on ? "✕ إنهاء وضع السينما" : "🎬 وضع السينما";
    if (on) stageEl.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && document.body.classList.contains("cinema")) document.getElementById("cinemaBtn").click(); });
  document.getElementById("fsBtn").addEventListener("click", function () {
    var t = stageEl.querySelector(".player"); if (!t) return;
    (t.requestFullscreen || t.webkitRequestFullscreen || function () {}).call(t);
  });

  /* ---- trailer (plays inside the page, not in a new tab) ---- */
  function ytId(u) {
    try {
      var x = new URL(u);
      if (/youtu\.be$/i.test(x.hostname)) return x.pathname.slice(1);
      return x.searchParams.get("v") || (x.pathname.match(/\/(?:embed|shorts)\/([\w-]{6,})/) || [])[1] || "";
    } catch (e) { return ""; }
  }
  function openTrailer(url) {
    var id = ytId(url);
    if (!/^[\w-]{6,}$/.test(id)) { window.open(url, "_blank", "noopener,noreferrer"); return; }
    var frame = el("iframe", { class: "trailer-frame", title: "تريلر " + W.title, allow: "autoplay; fullscreen; picture-in-picture; encrypted-media", allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin" });
    frame.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0&modestbranding=1";
    var modal = el("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-label": "التريلر" }, [
      el("div", { class: "modal-bg" }),
      el("div", { class: "modal-card trailer-card" }, [
        el("button", { class: "modal-x", type: "button", "aria-label": "إغلاق", html: "&times;" }),
        frame
      ])
    ]);
    function close() { document.removeEventListener("keydown", onKey); modal.classList.remove("open"); setTimeout(function () { modal.remove(); }, 300); }
    function onKey(e) { if (e.key === "Escape") close(); }
    modal.querySelector(".modal-bg").addEventListener("click", close);
    modal.querySelector(".modal-x").addEventListener("click", close);
    document.addEventListener("keydown", onKey);
    document.body.append(modal);
    requestAnimationFrame(function () { modal.classList.add("open"); });
  }

  /* ---- info ---- */
  var info = document.getElementById("info");
  var poster = MZ.poster({ title: W.title, poster: W.poster }, { eager: true, sizes: "170px" });
  var epLabel = "";
  var seasonObj = D.seasons.filter(function (s) { return s.number === D.current.season; })[0];
  var epObj = seasonObj && seasonObj.episodes.filter(function (e) { return e.number === D.current.episode; })[0];
  if (D.isSeries && epObj) epLabel = "موسم " + D.current.season + " · الحلقة " + D.current.episode + (epObj.title ? " — " + epObj.title : "");
  var overview = el("p", { class: "overview", text: W.overview || "لا يوجد وصف متاح لهذا العمل حالياً." });
  var moreBtn = el("button", { class: "linkish hidden", type: "button", text: "عرض المزيد", onclick: function () { var o = overview.classList.toggle("open"); this.textContent = o ? "عرض أقل" : "عرض المزيد"; } });
  var genres = (W.genres || "").split(/[،,]/).map(function (g) { return g.trim(); }).filter(Boolean);
  var ratingHtml = W.rating > 0
    ? "★ " + MZ.rating(W.rating) + "<small>/ 10</small>"
    : "☆ <small>غير مُقيّم</small>";
  info.append(poster, el("div", null, [
    el("h1", { dir: "auto", text: W.title }),
    W.title_en && MZ.norm(W.title_en) !== MZ.norm(W.title) ? el("div", { class: "pill dim", dir: "ltr", text: W.title_en }) : null,
    W.trailer_url ? el("button", { class: "btn btn-sm", type: "button", style: "margin:6px 0 10px", text: "▶ شاهد التريلر", onclick: function () { openTrailer(W.trailer_url); } }) : null,
    epLabel ? el("div", { class: "pill soon", style: "margin-bottom:12px", text: epLabel }) : null,
    el("div", { class: "meta" }, [
      el("span", { class: "big-rate" + (W.rating > 0 ? "" : " none"), title: "التقييم", html: ratingHtml }),
      W.year ? el("span", { class: "pill", text: "📅 " + W.year }) : null,
      el("span", { class: "pill", text: MZ.TYPE_LABEL[W.type] || "" }),
      el("span", { class: "pill", text: W.lang === "en" ? "أجنبي" : "عربي" })
    ].concat(genres.map(function (g) { return el("span", { class: "pill dim", text: g }); }))),
    overview, moreBtn
  ]));
  requestAnimationFrame(function () { if (overview.scrollHeight > overview.clientHeight + 4) moreBtn.classList.remove("hidden"); });

  /* ---- cast ---- */
  if (D.cast && D.cast.length) {
    document.getElementById("castBlock").classList.remove("hidden");
    var castEl = document.getElementById("cast");
    D.cast.forEach(function (c) {
      var av = el("div", { class: "avatar", style: "--h:" + MZ.hue(c.name) });
      if (c.photo) {
        var im = el("img", { src: MZ.thumb(c.photo, 200), alt: c.name, loading: "lazy", decoding: "async" });
        im.addEventListener("error", function () { im.remove(); av.textContent = c.name.trim().charAt(0); });
        av.append(im);
      } else av.textContent = c.name.trim().charAt(0);
      castEl.append(el("div", { class: "actor" }, [av, el("b", { text: c.name }), c.role ? el("span", { text: c.role }) : null]));
    });
  }

  /* ---- seasons + episodes ---- */
  if (D.isSeries) {
    document.getElementById("seasonsBlock").classList.remove("hidden");
    var tabs = document.getElementById("seasonTabs"), eps = document.getElementById("eps");
    var showSeason = D.current.season;
    function drawEps(sn) {
      showSeason = sn;
      MZ.$$("button", tabs).forEach(function (b) { b.classList.toggle("on", Number(b.dataset.s) === sn); });
      eps.textContent = ""; eps.style.animation = "none"; void eps.offsetWidth; eps.style.animation = "";
      var s = D.seasons.filter(function (x) { return x.number === sn; })[0];
      (s ? s.episodes : []).forEach(function (e) {
        var isCur = sn === D.current.season && e.number === D.current.episode;
        eps.append(el("a", { class: "ep" + (isCur ? " cur" : ""), href: "/watch/" + W.id + "?s=" + sn + "&e=" + e.number }, [
          el("span", { class: "n", text: e.number }),
          el("div", null, [el("b", { text: "الحلقة " + e.number }), e.title ? el("span", { text: e.title }) : null])
        ]));
      });
    }
    D.seasons.forEach(function (s) { tabs.append(el("button", { type: "button", "data-s": s.number, text: "الموسم " + s.number, onclick: function () { drawEps(s.number); } })); });
    if (D.seasons.length < 2) tabs.classList.add("hidden");
    drawEps(showSeason);

    /* previous / next episode buttons in the player toolbar */
    var flat = [];
    D.seasons.forEach(function (s) { s.episodes.forEach(function (e) { flat.push({ s: s.number, e: e.number }); }); });
    var at = flat.findIndex(function (x) { return x.s === D.current.season && x.e === D.current.episode; });
    var tools = document.querySelector(".stage-bar .tools");
    if (tools && at > -1) {
      if (at > 0) {
        var p = flat[at - 1];
        tools.append(el("a", { class: "btn btn-sm", href: "/watch/" + W.id + "?s=" + p.s + "&e=" + p.e, text: "الحلقة السابقة" }));
      }
      if (at < flat.length - 1) {
        var n = flat[at + 1];
        tools.append(el("a", { class: "btn btn-sm", href: "/watch/" + W.id + "?s=" + n.s + "&e=" + n.e, text: "الحلقة التالية" }));
      }
    }
  }

  /* ---- related ---- */
  var rel = document.getElementById("related");
  if (!D.related.length) { document.querySelector(".watch-side").classList.add("hidden"); document.querySelector(".watch-grid").classList.add("no-side"); }
  D.related.forEach(function (r) {
    var it = { title: r.title, poster: r.poster };
    rel.append(el("a", { class: "rel", href: "/watch/" + r.id }, [
      MZ.poster(it, { sizes: "56px" }),
      el("div", null, [el("b", { dir: "auto", text: r.title }), el("span", { text: [MZ.TYPE_LABEL[r.type], r.year].filter(Boolean).join(" · ") + (Number(r.rating) > 0 ? " · ★ " + Number(r.rating).toFixed(1) : "") })])
    ]));
  });
})();
