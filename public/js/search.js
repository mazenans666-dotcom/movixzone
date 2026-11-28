/* Global server-side search + type filtering + pagination. */
(function () {
  "use strict";
  MZ.init("search");

  var el = MZ.el;
  var q = document.getElementById("q");
  var grid = document.getElementById("grid");
  var count = document.getElementById("count");
  var empty = document.getElementById("empty");
  var typesEl = document.getElementById("types");
  var pager = document.getElementById("pager");
  var prev = document.getElementById("prev");
  var next = document.getElementById("next");

  var TYPES = [["", "الكل"], ["movie", "أفلام"], ["series", "مسلسلات"], ["anime", "أنمي"], ["cartoon", "كرتون"]];
  var initial = new URL(location.href).searchParams;
  var type = TYPES.some(function (x) { return x[0] === (initial.get("type") || ""); }) ? (initial.get("type") || "") : "";
  var page = Math.max(parseInt(initial.get("page") || "1", 10) || 1, 1);
  var pages = 1;

  TYPES.forEach(function (t) {
    typesEl.append(el("button", {
      type: "button",
      class: t[0] === type ? "on" : "",
      "data-t": t[0],
      text: t[1],
      onclick: function () {
        type = t[0];
        page = 1;
        setUrl();
        syncTypeButtons();
        load();
      }
    }));
  });

  function syncTypeButtons() {
    MZ.$$("button", typesEl).forEach(function (b) {
      b.classList.toggle("on", b.dataset.t === type);
    });
  }

  function params() {
    var p = new URLSearchParams({ page: String(page), limit: "24", sort: "top" });
    if (q.value.trim()) p.set("q", q.value.trim());
    if (type) p.set("type", type);
    return p;
  }

  function setUrl() {
    var p = params();
    history.replaceState({ q: q.value.trim(), type: type, page: page }, "", "/search?" + p.toString());
  }

  function renderPager() {
    pager.classList.toggle("hidden", pages <= 1);
    prev.disabled = page <= 1;
    next.disabled = page >= pages;

    var pageNo = document.getElementById("pageNo");
    pageNo.textContent = "صفحة " + page + " من " + pages;

    // Keep the existing design and add clickable numbers when there are several pages.
    var old = document.getElementById("searchPageNumbers");
    if (old) old.remove();
    if (pages > 1) {
      var wrap = el("span", { id: "searchPageNumbers", class: "pager-pages" });
      var start = Math.max(1, page - 2), end = Math.min(pages, start + 4);
      start = Math.max(1, end - 4);
      for (var n = start; n <= end; n++) {
        (function (num) {
          var b = el("button", { type: "button", class: "btn btn-sm page-number" + (num === page ? " active" : ""), text: String(num) });
          b.onclick = function () {
            if (num === page) return;
            page = num; setUrl(); load(); window.scrollTo(0, 0);
          };
          wrap.append(b);
        })(n);
      }
      pageNo.parentNode.insertBefore(wrap, pageNo);
    }
  }

  function load() {
    grid.textContent = "";
    grid.append(MZ.skeletons(12));
    fetch("/api/titles?" + params().toString(), { credentials: "same-origin" })
      .then(function (r) { if (!r.ok) throw new Error("search failed"); return r.json(); })
      .then(function (d) {
        grid.textContent = "";
        var rows = d.rows || [];
        pages = Math.max(1, Number(d.pages) || 1);

        if (page > pages) {
          page = pages;
          setUrl();
          return load();
        }

        rows.forEach(function (r, i) {
          grid.append(MZ.card({
            id: r.id, db: true, title: r.title, type: r.type, lang: r.lang,
            year: r.year, rating: Number(r.rating) || 0, poster: r.poster_url || "",
            backdrop: r.backdrop || "", href: r.coming_soon ? "" : "/watch/" + r.id,
            coming_soon: !!r.coming_soon
          }, i));
        });

        count.textContent = "الإجمالي: " + (d.total || 0) + " · صفحة " + page + " من " + pages;
        empty.classList.toggle("hidden", rows.length > 0);
        document.getElementById("sub").textContent = q.value.trim()
          ? "نتائج البحث عن «" + q.value.trim() + "»"
          : "تصفح الأعمال من السيرفر مباشرة";

        /* The database has no anime/cartoon rows yet, so a search for
           "Demon Slayer" or "ناروتو" would otherwise say "no results".
           Fall back to the curated catalog and show those cards. */
        if (!rows.length && page === 1 && q.value.trim()) {
          var needle = MZ.norm(q.value.trim());
          MZ.loadDb().then(function (lib) {
            var hits = MZ.catalog(lib).filter(function (c) {
              if (type && c.type !== type) return false;
              return MZ.norm(c.title).indexOf(needle) >= 0 || MZ.norm(c.title_en || "").indexOf(needle) >= 0;
            }).slice(0, 24);
            if (!hits.length) return;
            grid.textContent = "";
            hits.forEach(function (c, i) { grid.append(MZ.card(c, i)); });
            count.textContent = "الإجمالي: " + hits.length + " · من مكتبة الموقع";
            empty.classList.add("hidden");
          }).catch(function () {});
        }

        renderPager();
        setUrl();
      })
      .catch(function () {
        grid.textContent = "";
        empty.classList.remove("hidden");
        empty.querySelector("b").textContent = "تعذر تحميل النتائج";
      });
  }

  q.value = initial.get("q") || "";
  syncTypeButtons();

  q.addEventListener("input", function () {
    // Do not create a history entry for every keystroke.
    clearTimeout(window.__mzSearchTimer);
    window.__mzSearchTimer = setTimeout(function () {
      page = 1; setUrl(); load();
    }, 250);
  });

  prev.onclick = function () { if (page > 1) { page--; setUrl(); load(); window.scrollTo(0, 0); } };
  next.onclick = function () { if (page < pages) { page++; setUrl(); load(); window.scrollTo(0, 0); } };

  window.addEventListener("popstate", function () {
    var u = new URL(location.href);
    q.value = u.searchParams.get("q") || "";
    type = u.searchParams.get("type") || "";
    page = Math.max(parseInt(u.searchParams.get("page") || "1", 10) || 1, 1);
    syncTypeButtons();
    load();
  });

  load();
})();
