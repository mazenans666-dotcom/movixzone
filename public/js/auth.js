(() => {
  "use strict";

  const page = document.body?.dataset.authPage || "login";
  const form = document.getElementById(page === "register" ? "registerForm" : "loginForm");
  const message = document.getElementById("formMessage");
  const submit = document.getElementById("submitBtn");
  const guest = document.getElementById("guestBtn");

  const nextParam = (() => {
    try {
      const value = new URLSearchParams(location.search).get("next") || "/search";
      return value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") ? value : "/search";
    } catch { return "/search"; }
  })();

  function show(text, ok = false) {
    if (!message) return;
    message.textContent = text || "";
    message.classList.toggle("visible", !!text);
    message.classList.toggle("ok", !!ok);
  }

  function busy(on, label) {
    if (!submit) return;
    submit.disabled = on;
    submit.querySelector("span:first-child").textContent = on ? label : (page === "register" ? "إنشاء حساب" : "دخول إلى MovixZone");
  }

  async function api(url, options = {}) {
    const response = await fetch(url, {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options
    });
    let data = {};
    try { data = await response.json(); } catch {}
    if (!response.ok) throw new Error(data.error || "حصل خطأ غير متوقع. جرّب تاني.");
    return data;
  }

  document.querySelectorAll("[data-toggle-password]").forEach((button) => {
    button.addEventListener("click", () => {
      const input = document.getElementById(button.dataset.togglePassword);
      if (!input) return;
      const visible = input.type === "text";
      input.type = visible ? "password" : "text";
      button.setAttribute("aria-label", visible ? "إظهار كلمة المرور" : "إخفاء كلمة المرور");
    });
  });

  if (form) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      show("");

      const data = Object.fromEntries(new FormData(form).entries());
      const email = String(data.email || "").trim().toLowerCase();
      const password = String(data.password || "");

      if (!email || !/^\S+@\S+\.\S+$/.test(email)) return show("اكتب بريد إلكتروني صحيح.");
      if (!password) return show("اكتب كلمة المرور.");

      if (page === "register") {
        const username = String(data.username || "").trim();
        const password2 = String(data.password2 || "");
        if (username.length < 3 || username.length > 30) return show("اسم المستخدم لازم يكون من 3 لـ 30 حرف.");
        if (password.length < 8) return show("كلمة المرور لازم تكون 8 أحرف على الأقل.");
        if (password !== password2) return show("كلمتا المرور مش متطابقين.");

        busy(true, "جاري إنشاء الحساب...");
        try {
          await api("/api/register", {
            method: "POST",
            body: JSON.stringify({ username, email, password })
          });
          show("تم إنشاء الحساب بنجاح. جاري تحويلك لتسجيل الدخول...", true);
          setTimeout(() => {
            location.href = "/auth/login?registered=1&next=" + encodeURIComponent(nextParam);
          }, 650);
        } catch (error) {
          show(error.message);
          busy(false);
        }
        return;
      }

      busy(true, "جاري تسجيل الدخول...");
      try {
        const result = await api("/api/login", {
          method: "POST",
          body: JSON.stringify({ email, password, next: nextParam })
        });
        location.replace(result.redirect || nextParam || "/search");
      } catch (error) {
        show(error.message);
        busy(false);
      }
    });
  }

  if (guest) {
    guest.addEventListener("click", async () => {
      show("");
      guest.disabled = true;
      guest.textContent = "جاري الدخول كزائر...";
      try {
        await api("/api/guest", { method: "POST", body: "{}" });
        location.replace("/search");
      } catch (error) {
        show(error.message);
        guest.disabled = false;
        guest.textContent = "الدخول كزائر مؤقتًا";
      }
    });
  }

  const registered = new URLSearchParams(location.search).get("registered");
  if (page === "login" && registered === "1") {
    show("تم إنشاء حسابك. سجّل الدخول دلوقتي.", true);
  }

  // Build the cinematic poster wall from the site's own catalog without requiring login.
  const wall = document.querySelector(".wall");
  if (wall) {
    fetch("/api/home", { credentials: "same-origin" })
      .then((r) => r.ok ? r.json() : null)
      .then((data) => {
        const items = [...(data?.hero || []), ...(data?.top || []), ...(data?.latest || []), ...(data?.library || [])]
          .filter((x) => x && x.poster_url)
          .filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i)
          .slice(0, 36);
        if (!items.length) return;
        const cols = 6;
        wall.innerHTML = "";
        for (let c = 0; c < cols; c++) {
          const col = document.createElement("div");
          col.className = "wall-col";
          for (let i = c; i < items.length; i += cols) {
            const tile = document.createElement("div");
            tile.className = "tile";
            tile.style.backgroundImage = `url("${String(items[i].poster_url).replace(/"/g, "%22")}")`;
            col.appendChild(tile);
          }
          wall.appendChild(col);
        }
      })
      .catch(() => {});
  }
})();
