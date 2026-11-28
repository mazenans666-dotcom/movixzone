/* Category pages: URL-driven server-side filtering/search/pagination. */
(function () {
  "use strict";

  var page = document.body.dataset.page, MZ = window.MZ, el = MZ.el;
  MZ.init(page);
  var CONFIG = {
    english: { title: "أفلام أجنبية", sub: "أشهر وأفضل الأفلام العالمية بتقييمات واضحة", type: "movie", lang: "en" },
    arabic: { title: "أفلام عربية", sub: "أحدث الأفلام من السينما العربية", type: "movie", lang: "ar" },
    series: { title: "مسلسلات", sub: "مسلسلات تستحق المتابعة", type: "series" },
    anime: { title: "أنمي", sub: "أفضل الأنميات وأحدث الحلقات", type: "anime" },
    cartoon: { title: "كرتون وأنيميشن", sub: "أنيميشن للكبار والصغار", type: "cartoon" }
  };

  var cfg = CONFIG[page] || CONFIG.english;
  var url = new URL(window.location.href);
  var search = (url.searchParams.get("search") || url.searchParams.get("q") || "").trim();
  var pageNo = Math.max(parseInt(url.searchParams.get("page") || "1", 10) || 1, 1);
  var sort = url.searchParams.get("sort") || "new";
  var selectedLang = ["ar", "en"].includes(url.searchParams.get("lang")) ? url.searchParams.get("lang") : cfg.lang;
  var totalPages = 1;

  var grid = document.getElementById("grid");
  var count = document.getElementById("count");
  var empty = document.getElementById("empty");
  var pager = document.getElementById("pager");
  var firstBtn = document.getElementById("firstBtn");
  var prevBtn = document.getElementById("prevBtn");
  var nextBtn = document.getElementById("nextBtn");
  var lastBtn = document.getElementById("lastBtn");
  var pageNumbers = document.getElementById("pageNumbers");
  var input = document.getElementById("catalogSearchInput");
  var clearBtn = document.getElementById("catalogSearchClear");

  function sectionLabel() {
    if (page === "series" && selectedLang === "ar") return "مسلسلات عربية";
    if (page === "series" && selectedLang === "en") return "مسلسلات أجنبية";
    return cfg.title;
  }

  document.getElementById("pageTitle").textContent = sectionLabel();
  document.getElementById("pageSub").textContent = cfg.sub;
  document.title = sectionLabel() + " | MovixZone";
  input.value = search;
  clearBtn.hidden = !search;

  var bar = document.getElementById("catBar");
  var cats = [
    ["english", "أفلام أجنبية", "/movies/english"],
    ["arabic", "أفلام عربية", "/movies/arabic"],
    ["series", "مسلسلات", "/series"],
    ["series-ar", "مسلسلات عربية", "/series?lang=ar"],
    ["series-en", "مسلسلات أجنبية", "/series?lang=en"],
    ["anime", "أنمي", "/anime"],
    ["cartoon", "كرتون", "/cartoons"]
  ];
  cats.forEach(function (c) {
    var active = c[0] === page || (page === "series" && ((selectedLang === "ar" && c[0] === "series-ar") || (selectedLang === "en" && c[0] === "series-en")));
    if (page === "series" && !url.searchParams.has("lang") && c[0] === "series") active = true;
    bar.append(el("a", { class: "cat" + (active ? " active" : ""), href: c[2], text: c[1] }));
  });

  var seg = document.getElementById("sorts");
  [["new", "الأحدث"], ["top", "الأعلى تقييماً"], ["year", "سنة الإصدار"], ["az", "أ - ي"]].forEach(function (x) {
    seg.append(el("button", {
      type: "button",
      class: x[0] === sort ? "on" : "",
      text: x[1],
      onclick: function () {
        sort = x[0];
        pageNo = 1;
        updateUrl();
        MZ.$$("button", seg).forEach(function (b) { b.classList.toggle("on", b.textContent === x[1]); });
        load();
      }
    }));
  });

  function buildParams() {
    var p = new URLSearchParams();
    if (selectedLang) p.set("lang", selectedLang);
    if (search) p.set("search", search);
    p.set("page", String(pageNo));
    p.set("sort", sort);
    return p;
  }

  function updateUrl() {
    var u = new URL(window.location.href);
    var p = buildParams();
    u.search = p.toString();
    history.replaceState({ category: page, search: search, page: pageNo, lang: selectedLang, sort: sort }, "", u.pathname + u.search);
  }

  function renderPager() {
    pager.classList.toggle("hidden", totalPages <= 1);
    firstBtn.disabled = pageNo <= 1;
    prevBtn.disabled = pageNo <= 1;
    nextBtn.disabled = pageNo >= totalPages;
    lastBtn.disabled = pageNo >= totalPages;
    pageNumbers.textContent = "";

    var start = Math.max(1, pageNo - 2);
    var end = Math.min(totalPages, start + 4);
    start = Math.max(1, end - 4);

    for (var n = start; n <= end; n++) {
      (function (num) {
        var b = el("button", {
          type: "button",
          class: "btn btn-sm page-number" + (num === pageNo ? " active" : ""),
          text: String(num)
        });
        b.addEventListener("click", function () {
          if (num === pageNo) return;
          pageNo = num;
          updateUrl();
          load();
          window.scrollTo(0, 0);
        });
        pageNumbers.append(b);
      })(n);
    }
  }

  function load() {
    grid.textContent = "";
    grid.append(MZ.skeletons(12));

    var p = new URLSearchParams({
      page: String(pageNo),
      limit: "36",
      sort: sort,
      type: cfg.type
    });
    if (selectedLang) p.set("lang", selectedLang);
    if (search) p.set("q", search);

    fetch("/api/titles?" + p.toString(), { credentials: "same-origin" })
      .then(function (r) {
        if (!r.ok) throw new Error("catalog request failed");
        return r.json();
      })
      .then(function (d) {
        grid.textContent = "";
        var rows = d.rows || [];
        totalPages = Math.max(1, Number(d.pages) || 1);

        /* If an old/deep URL is beyond the end, correct it to the last page. */
        if (pageNo > totalPages) {
          pageNo = totalPages;
          updateUrl();
          return load();
        }

        /* Anime/cartoon have no database entries yet: show the curated
           "coming soon" catalog instead of an empty page. */
        if (!rows.length && !search && (page === "anime" || page === "cartoon")) {
          rows = MZ.catalog([]).filter(function (c) { return c.type === page; });
          totalPages = 1;
          grid.textContent = "";
          rows.forEach(function (r, i) { grid.append(MZ.card(r, i)); });
          count.textContent = "قريباً — " + rows.length + " عمل";
          empty.classList.add("hidden");
          clearBtn.hidden = !search;
          renderPager();
          updateUrl();
          return;
        }

        rows.forEach(function (r, i) {
          grid.append(MZ.card({
            id: r.id, db: true, title: r.title, type: r.type, lang: r.lang,
            year: r.year, rating: Number(r.rating) || 0, poster: r.poster_url || "",
            backdrop: r.backdrop || "", href: r.coming_soon ? "" : "/watch/" + r.id,
            coming_soon: !!r.coming_soon
          }, i));
        });

        count.textContent = "الإجمالي: " + (d.total || 0) + " · صفحة " + pageNo + " من " + totalPages;
        empty.classList.toggle("hidden", rows.length > 0);

        var emptyTitle = empty.querySelector("b");
        var emptyText = empty.querySelector("b + *");
        if (search && !rows.length) {
          emptyTitle.textContent = "لم يتم العثور على نتائج";
          if (emptyText) emptyText.textContent = "جرّب كلمة أخرى أو عد إلى جميع أعمال هذا القسم.";
        } else {
          emptyTitle.textContent = "لا توجد أعمال في هذا القسم بعد";
          if (emptyText) emptyText.textContent = "أضف أعمالاً جديدة من لوحة التحكم وستظهر هنا مباشرة.";
        }

        clearBtn.hidden = !search;
        renderPager();
        updateUrl();
      })
      .catch(function () {
        grid.textContent = "";
        empty.classList.remove("hidden");
        empty.querySelector("b").textContent = "تعذر تحميل النتائج";
        renderPager();
      });
  }

  document.getElementById("catalogSearchForm").addEventListener("submit", function (e) {
    e.preventDefault();
    search = input.value.trim();
    pageNo = 1;
    clearBtn.hidden = !search;
    updateUrl();
    load();
  });

  input.addEventListener("input", function () {
    clearBtn.hidden = !input.value.trim();
  });

  clearBtn.addEventListener("click", function () {
    input.value = "";
    search = "";
    pageNo = 1;
    clearBtn.hidden = true;
    updateUrl();
    load();
    input.focus();
  });

  firstBtn.addEventListener("click", function () {
    if (pageNo <= 1) return;
    pageNo = 1;
    updateUrl();
    load();
    window.scrollTo(0, 0);
  });
  prevBtn.addEventListener("click", function () {
    if (pageNo <= 1) return;
    pageNo--;
    updateUrl();
    load();
    window.scrollTo(0, 0);
  });
  nextBtn.addEventListener("click", function () {
    if (pageNo >= totalPages) return;
    pageNo++;
    updateUrl();
    load();
    window.scrollTo(0, 0);
  });
  lastBtn.addEventListener("click", function () {
    if (pageNo >= totalPages) return;
    pageNo = totalPages;
    updateUrl();
    load();
    window.scrollTo(0, 0);
  });

  window.addEventListener("popstate", function () {
    var u = new URL(window.location.href);
    search = (u.searchParams.get("search") || u.searchParams.get("q") || "").trim();
    pageNo = Math.max(parseInt(u.searchParams.get("page") || "1", 10) || 1, 1);
    sort = u.searchParams.get("sort") || "new";
    selectedLang = ["ar", "en"].includes(u.searchParams.get("lang")) ? u.searchParams.get("lang") : cfg.lang;
    input.value = search;
    clearBtn.hidden = !search;
    load();
  });

  load();
})();
