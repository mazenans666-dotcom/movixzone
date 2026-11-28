// Reads DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, PORT from the .env file (if it exists)
try { process.loadEnvFile(require("path").join(__dirname, ".env")); } catch {}

const express = require("express");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const compression = require("compression");
const sharp = require("sharp");
const { initDb, getPool } = require("./config/db");
const tmdb = require("./services/tmdb");
const { pickSources, finalizeSources } = require("./services/sources");

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const VIEWS = path.join(ROOT, "views");
const CACHE_DIR = path.join(ROOT, ".cache", "images");

app.disable("x-powered-by");
app.use(compression());
app.use(express.json({ limit: "300kb" }));

// Basic hardening for every response. The watch page adds a stricter CSP below.
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (process.env.NODE_ENV === "production") res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  next();
});

app.use(express.static(path.join(ROOT, "public"), {
  maxAge: process.env.NODE_ENV === "production" ? "7d" : "1h",
  setHeaders(res, filePath) {
    if (filePath.includes(`${path.sep}uploads${path.sep}`)) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    }
  }
})); // /css/..., /js/..., /images/..., /uploads/...

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}
function verifyPassword(password, salt, hash) {
  const test = crypto.scryptSync(password, salt, 64);
  const real = Buffer.from(hash, "hex");
  return test.length === real.length && crypto.timingSafeEqual(test, real);
}

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || "").split(";").forEach((c) => {
    const i = c.indexOf("=");
    if (i > 0) out[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim());
  });
  return out;
}

function sessionToken(req) {
  return parseCookies(req).session || "";
}
function sessionHash(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}
async function getSession(req) {
  const token = sessionToken(req);
  if (!token) return null;
  const [[row]] = await getPool().query(
    `SELECT s.id AS session_id, s.user_id, u.username, u.email, u.role
     FROM sessions s JOIN users u ON u.id=s.user_id
     WHERE s.token_hash=? AND s.expires_at > NOW() LIMIT 1`, [sessionHash(token)]
  );
  return row || null;
}
async function setSessionCookie(res, token, maxAge) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure}`);
}
async function requireUser(req, res, next) {
  try {
    const s = await getSession(req);
    if (!s) return res.status(401).json({ error: "Please sign in first." });
    req.user = s;
    next();
  } catch (e) { next(e); }
}
function safeLike(v) {
  return String(v || "").slice(0, 100).replace(/[\\%_]/g, "\\$&");
}

// The legacy exports sometimes contain HTML entities or tags inside overviews.
// Everything is rendered with textContent on the client, so clean it here once.
function cleanText(v, max = 5000) {
  return String(v == null ? "" : v)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;?/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : " ";
    })
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

// Arabic search should treat أ / إ / آ as ا, ى as ي and ة as ه.
function normalizeArabic(v) {
  return String(v || "")
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[\u064B-\u065F\u0670]/g, "");
}

// Only allow relative, same-site redirect targets.
function safeNext(v) {
  const s = String(v || "");
  return s.startsWith("/") && !s.startsWith("//") && !s.includes("\\") ? s : "/";
}

function escapeHtml(v) {
  return String(v == null ? "" : v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Small in-memory limiter for auth endpoints (per IP + bucket).
const limitBuckets = new Map();
function allowAttempt(bucket, key, max, windowMs) {
  const now = Date.now();
  const id = `${bucket}:${key}`;
  const row = limitBuckets.get(id);
  if (!row || row.reset < now) {
    limitBuckets.set(id, { count: 1, reset: now + windowMs });
    return true;
  }
  row.count++;
  return row.count <= max;
}
function clientIp(req) {
  return String(req.ip || req.socket.remoteAddress || "unknown");
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of limitBuckets) if (v.reset < now) limitBuckets.delete(k);
}, 10 * 60 * 1000).unref();
// Same-origin protection for browser state-changing requests.
app.use(async (req, res, next) => {
  if (!["POST","PUT","PATCH","DELETE"].includes(req.method) || !req.path.startsWith("/api/")) return next();
  const origin = req.get("origin");
  if (origin) {
    try {
      const u = new URL(origin);
      if (u.host !== req.get("host")) return res.status(403).json({ error: "Invalid request origin." });
    } catch { return res.status(403).json({ error: "Invalid request origin." }); }
  }
  next();
});

/* ---------- pages ---------- */
// Every page gets the PWA manifest + favicon in <head> without repeating the
// two tags in 15 HTML files.
const HEAD_EXTRA = '  <link rel="manifest" href="/manifest.webmanifest">\n  <link rel="icon" href="/icon.svg" type="image/svg+xml">\n  <link rel="icon" href="/icon-192.png" type="image/png" sizes="192x192">\n  <link rel="icon" href="/icon-512.png" type="image/png" sizes="512x512">\n  <link rel="apple-touch-icon" href="/icon-192.png">\n';
function injectHead(html) {
  if (!/<head[^>]*>/i.test(html) || /manifest\.webmanifest/.test(html)) return html;
  return html.replace(/<\/head>/i, HEAD_EXTRA + "</head>");
}
function sendPage(res, ...parts) {
  res.type("html").send(injectHead(fs.readFileSync(path.join(VIEWS, ...parts), "utf8")));
}
const page = (...parts) => (req, res) => sendPage(res, ...parts);
function isGuest(req) {
  return parseCookies(req).guest === "1";
}
async function requireUserPage(req, res, next) {
  try {
    const s = await getSession(req);
    if (!s && !isGuest(req)) return res.redirect("/auth/login?next=" + encodeURIComponent(req.originalUrl));
    next();
  } catch (e) { next(e); }
}
async function requireAuthPage(req, res, next) {
  try {
    const s = await getSession(req);
    if (!s) return res.redirect("/auth/login?next=" + encodeURIComponent(req.originalUrl));
    next();
  } catch (e) { next(e); }
}
async function requireAdminPage(req, res, next) {
  try {
    const s = await getSession(req);
    if (!s) return res.redirect("/auth/login?next=" + encodeURIComponent(req.originalUrl));
    if (s.role !== "admin") { res.status(403); return sendPage(res, "pages", "404.html"); }
    next();
  } catch (e) { next(e); }
}

/* Require a signed-in session before serving any site page.
   Static assets and auth endpoints stay reachable so the login screen works. */
app.use(async (req, res, next) => {
  if (!["GET", "HEAD"].includes(req.method)) return next();
  if (req.path.startsWith("/api/")) return next();
  if (/\\.[a-z0-9]{1,8}$/i.test(req.path)) return next(); // CSS, JS, images, icons
  if (["/auth/login", "/auth/register", "/login", "/register"].includes(req.path)) return next();
  try {
    const session = await getSession(req);
    if (!session) return res.redirect(302, "/auth/login?next=" + encodeURIComponent(req.originalUrl));
    next();
  } catch (e) { next(e); }
});

/* ---------- static info / legal pages ---------- */
const INFO_LINKS = [
  ["about", "عن MovixZone", "🎬"],
  ["contact", "اتصل بنا", "✉️"],
  ["privacy", "سياسة الخصوصية", "🔒"],
  ["terms", "شروط الاستخدام", "📋"],
  ["dmca", "حقوق الملكية (DMCA)", "©️"]
];
const INFO_PAGES = {
  about: {
    title: "عن MovixZone",
    kicker: "من نحن",
    desc: "MovixZone بيت سينمائي رقمي بيجمع الأفلام والمسلسلات والأنمي في تجربة مشاهدة واحدة، سريعة ومرتبة ومريحة للعين.",
    body: `
      <div class="prose-lead">
        <span class="pill soon">قصتنا</span>
        <h2>بنحب السينما… وبنبسّطها ليك</h2>
        <p>MovixZone اتعمل عشان المشاهد العربي يلاقي مكان واحد مرتب، من غير ما يلف بين عشرات المواقع. بنختار الأعمال بعناية، بننظمها في أقسام واضحة، وبنخلي الوصول للمشاهدة أسرع وأسهل.</p>
        <p>الموقع مش مجرد قائمة روابط؛ هو تجربة كاملة: بحث ذكي، قوائم شخصية، متابعة للحلقات، تقييمات، وتصميم متجاوب يشتغل على الموبايل والكمبيوتر بنفس الجودة.</p>
      </div>
      <div class="info-features">
        <div class="info-feature"><span>🎯</span><h3>اختيارات مدروسة</h3><p>بنهتم بالمحتوى اللي يستاهل وقتك، من كلاسيكيات السينما لأحدث المسلسلات والأنمي.</p></div>
        <div class="info-feature"><span>⚡</span><h3>تجربة سريعة</h3><p>صور محسّنة، تحميل تدريجي، وواجهة خفيفة عشان تبدأ المشاهدة في أقل وقت.</p></div>
        <div class="info-feature"><span>🧡</span><h3>لك شخصيًا</h3><p>احفظ أعمالك المفضلة، كمّل من حيث وقفت، وابني مكتبتك الخاصة.</p></div>
        <div class="info-feature"><span>🛡️</span><h3>خصوصية أولًا</h3><p>بنحترم بياناتك، وبنستخدم أقل قدر ممكن منها عشان الخدمة تشتغل.</p></div>
      </div>
      <h2>أرقام بتكبر معانا</h2>
      <div class="info-stats">
        <div><b>+300</b><span>عمل في المكتبة</span></div>
        <div><b>+5,600</b><span>حلقة ونسخة مشاهدة</span></div>
        <div><b>6</b><span>أقسام رئيسية</span></div>
        <div><b>24/7</b><span>متاحين ليك</span></div>
      </div>
      <h2>وعدنا ليك</h2>
      <p>هنفضل نطوّر الموقع ونضيف أعمال جديدة باستمرار. لو لاقيت مشكلة أو عندك اقتراح، متترددش تكلمنا من <a href="/contact">صفحة التواصل</a>؛ رأيك هو اللي بيخلينا أحسن.</p>
      <div class="info-callout"><b>ملحوظة مهمة:</b> MovixZone لا يستضيف ملفات الفيديو على سيرفراته، وكل الروابط مقدمة من مصادر خارجية. لو أنت مالك حقوق ووجدت محتوى يخصك، راجع <a href="/dmca">صفحة DMCA</a>.</div>
    `
  },
  contact: {
    title: "اتصل بنا",
    kicker: "كلمنا",
    desc: "عندك سؤال، اقتراح، أو مشكلة تقنية؟ ابعتلنا وهنرجعلك في أقرب وقت.",
    body: `
      <div class="prose-lead">
        <h2>إزاي نقدر نساعدك؟</h2>
        <p>سواء عندك مشكلة في رابط مشاهدة، اقتراح لعمل جديد، أو استفسار عن حسابك — اكتبلنا التفاصيل هنا. فريق MovixZone بيراجع الرسائل يوميًا.</p>
      </div>
      <form id="contactForm" class="contact-form" novalidate>
        <div class="field-row">
          <label>اسمك
            <input name="name" type="text" maxlength="80" autocomplete="name" placeholder="اكتب اسمك" required>
          </label>
          <label>بريدك الإلكتروني
            <input name="email" type="email" maxlength="255" autocomplete="email" placeholder="you@example.com" dir="ltr" required>
          </label>
        </div>
        <label>موضوع الرسالة
          <input name="subject" type="text" maxlength="120" placeholder="مثال: رابط لا يعمل / اقتراح فيلم" required>
        </label>
        <label>الرسالة
          <textarea name="message" rows="6" maxlength="3000" placeholder="اكتب تفاصيل المشكلة أو الاقتراح…" required></textarea>
        </label>
        <div class="contact-actions">
          <button class="btn btn-primary" type="submit" id="contactSubmit">إرسال الرسالة</button>
          <span class="form-message" id="contactMsg" aria-live="polite"></span>
        </div>
      </form>
      <div class="info-features contact-cards">
        <div class="info-feature"><span>⏱️</span><h3>وقت الرد</h3><p>بنحاول نرد خلال 24 إلى 48 ساعة، وأسرع في أيام الأسبوع.</p></div>
        <div class="info-feature"><span>🔗</span><h3>بلاغ رابط</h3><p>لو المشكلة في سيرفر معين، اكتب اسم العمل ورقم الحلقة واسم السيرفر.</p></div>
        <div class="info-feature"><span>🔐</span><h3>خصوصيتك</h3><p>بياناتك بتستخدم للرد على رسالتك فقط، ومش بتتشارك مع أي طرف تالت.</p></div>
      </div>
      <div class="info-callout"><b>قبل ما تبعت:</b> جرّب تحديث الصفحة أو تغيير السيرفر الأول. أغلب مشاكل التشغيل بتتحل بتجربة سيرفر تاني.</div>
    `
  },
  privacy: {
    title: "سياسة الخصوصية",
    kicker: "بياناتك عندنا",
    desc: "إيه البيانات اللي بنجمعها، وليه، وإزاي بنحميها. سياسة واضحة ومختصرة.",
    body: `
      <div class="prose-lead"><h2>خصوصيتك تهمنا</h2><p>الصفحة دي بتوضح إزاي MovixZone بيتعامل مع بياناتك لما تستخدم الموقع. باستخدامك للموقع، أنت موافق على الممارسات الموضحة هنا.</p></div>
      <h2>1. البيانات اللي بنجمعها</h2>
      <ul>
        <li><b>بيانات الحساب:</b> اسم المستخدم، البريد الإلكتروني، وكلمة المرور (مشفرة باستخدام scrypt ولا يمكن قراءتها).</li>
        <li><b>بيانات الاستخدام:</b> الأعمال المفضلة، تقدم المشاهدة، والبلاغات اللي بترسلها.</li>
        <li><b>بيانات تقنية:</b> عنوان IP ونوع المتصفح بشكل مؤقت للحماية من الإساءة وتشغيل الخدمة.</li>
      </ul>
      <h2>2. الكوكيز</h2>
      <p>بنستخدم كوكيز أساسية فقط: كوكي جلسة لتسجيل الدخول، وكوكي ضيف اختياري. مفيش كوكيز إعلانية أو تتبع من أطراف تالتة.</p>
      <h2>3. إزاي بنستخدم البيانات</h2>
      <ul>
        <li>تشغيل حسابك وحفظ قائمتك وتقدم المشاهدة.</li>
        <li>الرد على رسائل التواصل والبلاغات.</li>
        <li>حماية الموقع من محاولات الاختراق أو الإساءة.</li>
        <li>تحسين جودة المكتبة وتجربة الاستخدام.</li>
      </ul>
      <h2>4. مشاركة البيانات</h2>
      <p>مش بنبيع بياناتك ومش بنشاركها مع جهات إعلانية. ممكن نشاركها فقط لو القانون يطلب ذلك أو لحماية حقوق الموقع ومستخدميه.</p>
      <h2>5. الأمان</h2>
      <p>بنستخدم تشفير كلمات المرور، جلسات منتهية الصلاحية، وحدود لمحاولات الدخول. لكن مفيش نظام على الإنترنت آمن بنسبة 100%، فحافظ على سرية كلمة المرور.</p>
      <h2>6. حقوقك</h2>
      <p>تقدر تطلب تعديل بياناتك أو حذف حسابك من خلال <a href="/contact">صفحة التواصل</a>. هنراجع الطلب ونتواصل معاك للتأكيد.</p>
      <h2>7. الأطفال</h2>
      <p>الموقع غير موجه للأطفال أقل من 13 سنة. لو اكتشفنا حسابًا بهذا العمر، ممكن يتم تعليقه أو حذفه.</p>
      <h2>8. التغييرات</h2>
      <p>ممكن نحدّث السياسة من وقت للتاني. التغييرات الجوهرية هنعلن عنها على الموقع.</p>
    `
  },
  terms: {
    title: "شروط الاستخدام",
    kicker: "القواعد",
    desc: "الشروط اللي بتنظم استخدامك للموقع وحسابك والمحتوى المعروض.",
    body: `
      <div class="prose-lead"><h2>استخدم الموقع بذكاء واحترام</h2><p>دخولك واستخدامك لـ MovixZone معناه إنك موافق على الشروط دي. لو مش موافق، من فضلك متستخدمش الموقع.</p></div>
      <h2>1. استخدام الموقع</h2>
      <p>الموقع مخصص للاستخدام الشخصي غير التجاري. ممنوع نسخ أو إعادة نشر أو بيع أي جزء من الموقع أو محتواه بدون إذن.</p>
      <h2>2. الحساب</h2>
      <ul>
        <li>لازم تكون بياناتك صحيحة ومحدثة.</li>
        <li>أنت مسؤول عن الحفاظ على سرية كلمة المرور وعن أي نشاط على حسابك.</li>
        <li>ممنوع إنشاء حسابات متعددة بغرض الإساءة أو التحايل.</li>
      </ul>
      <h2>3. المحتوى والروابط</h2>
      <p>MovixZone بيوفر واجهة اكتشاف ومشاهدة، لكنه لا يستضيف ملفات الفيديو. الروابط مقدمة من مصادر خارجية، وممكن تتوقف أو تتغير بدون إشعار. إحنا مش مسؤولين عن محتوى المواقع الخارجية.</p>
      <h2>4. الملكية الفكرية</h2>
      <p>العلامة التجارية MovixZone والتصميم والكود ملك للموقع. أسماء الأعمال والصور والملصقات ملك لأصحابها. لو عندك اعتراض على محتوى، راجع <a href="/dmca">صفحة DMCA</a>.</p>
      <h2>5. السلوك الممنوع</h2>
      <ul>
        <li>محاولة اختراق الموقع أو تعطيله أو تجاوز الحماية.</li>
        <li>استخدام أدوات آلية لجمع البيانات بشكل مفرط.</li>
        <li>إرسال محتوى مسيء أو مضلل في البلاغات أو رسائل التواصل.</li>
      </ul>
      <h2>6. إخلاء المسؤولية</h2>
      <p>الخدمة مقدمة "كما هي". بنحاول نضمن استقرارها، لكن ممكن تحدث أعطال أو توقف مؤقت. مش مسؤولين عن أي خسارة ناتجة عن استخدام الموقع.</p>
      <h2>7. التغييرات والتعليق</h2>
      <p>ممكن نعدّل الشروط أو نوقف خدمة معينة في أي وقت. الاستمرار في استخدام الموقع بعد التغييرات معناه موافقتك عليها.</p>
    `
  },
  dmca: {
    title: "حقوق الملكية (DMCA)",
    kicker: "حقوق النشر",
    desc: "لو أنت مالك حقوق ووجدت محتوى يخصك على MovixZone، اتبع الخطوات دي وهنتعامل مع البلاغ بسرعة.",
    body: `
      <div class="prose-lead"><h2>احترام حقوق النشر</h2><p>MovixZone بيحترم حقوق الملكية الفكرية. الموقع لا يستضيف ملفات الفيديو بنفسه، لكن بنراجع أي بلاغ جدّي ونشيل أو نعطّل الوصول للمحتوى المخالف في أسرع وقت.</p></div>
      <h2>1. إزاي تبعت بلاغ DMCA</h2>
      <p>ابعت بلاغك من <a href="/contact">صفحة التواصل</a> واختار موضوع "بلاغ حقوق ملكية"، أو استخدم البيانات التالية:</p>
      <ul>
        <li><b>اسمك الكامل</b> وبيانات التواصل (بريد إلكتروني).</li>
        <li><b>وصف العمل المحمي</b> بحقوق النشر اللي بتطالب بيها.</li>
        <li><b>رابط الصفحة</b> على MovixZone اللي فيها المحتوى المخالف (مثال: /watch/123).</li>
        <li><b>إثبات الملكية</b> أو تفويضك للتحدث باسم المالك.</li>
        <li><b>إقرار حسن النية</b> بأن الاستخدام غير مصرح به.</li>
        <li><b>توقيعك</b> (إلكتروني مقبول).</li>
      </ul>
      <h2>2. اللي بيحصل بعد البلاغ</h2>
      <p>بنراجع البلاغ، ولو التأكد من صحته بنشيل الرابط أو نعطّل الوصول للمحتوى. ممكن نبلغ صاحب الحساب أو المصدر المسؤول، ونحتفظ بسجل البلاغ.</p>
      <h2>3. بلاغ مضلل</h2>
      <p>لو البلاغ كاذب أو مضلل، ممكن نرفضه ونتخذ إجراءات ضد مرسله. تأكد من دقة المعلومات قبل الإرسال.</p>
      <h2>4. إشعار مضاد (Counter-Notice)</h2>
      <p>لو المحتوى اتشال بالغلط، تقدر تبعت إشعار مضاد يحتوي على بياناتك، وصف المحتوى، سبب أحقيتك في نشره، وتعهد بالمسؤولية القانونية. هنراجع الإشعار ونبلغ الطرف الآخر.</p>
      <h2>5. التكرار</h2>
      <p>بنحتفظ بحقنا في تعليق أو حذف حسابات بتكرر نشر محتوى مخالف لحقوق النشر.</p>
      <div class="info-callout"><b>تنبيه:</b> الصفحة دي إرشادية وليست استشارة قانونية. لو محتاج إجراء قانوني رسمي، استشر محاميك.</div>
    `
  }
};
function infoPage(slug) {
  return (req, res) => {
    const meta = INFO_PAGES[slug];
    if (!meta) { res.status(404); return sendPage(res, "pages", "404.html"); }
    const origin = `${req.protocol}://${req.get("host")}`;
    const nav = INFO_LINKS.map(([s, label, icon]) =>
      `<a href="/${s}" class="${s === slug ? "active" : ""}"><span>${icon}</span>${escapeHtml(label)}</a>`
    ).join("");
    let html = fs.readFileSync(path.join(VIEWS, "pages", "info.html"), "utf8");
    html = html
      .replaceAll("__TITLE__", escapeHtml(meta.title))
      .replaceAll("__KICKER__", escapeHtml(meta.kicker))
      .replaceAll("__DESC__", escapeHtml(meta.desc))
      .replaceAll("__SLUG__", escapeHtml(slug))
      .replaceAll("__NAV__", nav)
      .replaceAll("__BODY__", meta.body)
      .replaceAll("__UPDATED__", "أكتوبر 2026")
      .replace("__CANONICAL__", escapeHtml(origin + "/" + slug));
    res.type("html").send(injectHead(html));
  };
}
// Home and other pages are protected by the sign-in gate above.
app.get("/", async (req, res, next) => {
  try {
    const session = await getSession(req);

    // لو المستخدم مسجل دخول بالفعل، دخّله على الموقع
    if (session) {
      return res.redirect("/search");
    }

    // أول دخول: إنشاء حساب
    return res.redirect("/auth/register");
  } catch (e) {
    next(e);
  }
});
app.get("/about", infoPage("about"));
app.get("/contact", infoPage("contact"));
app.get("/privacy", infoPage("privacy"));
app.get("/terms", infoPage("terms"));
app.get("/dmca", infoPage("dmca"));

app.get("/search", page("pages", "search.html"));
app.get("/movies/english", page("pages", "english.html"));
app.get("/movies/arabic", page("pages", "arabic.html"));
app.get("/series", page("pages", "series.html"));
app.get("/anime", page("pages", "anime.html"));
app.get("/cartoons", page("pages", "cartoon.html"));
// Friendly aliases for links people type by hand.
app.get("/movies", (req, res) => res.redirect(301, "/search?type=movie"));
app.get("/cartoon", (req, res) => res.redirect(301, "/cartoons"));
app.get("/tv", (req, res) => res.redirect(301, "/series"));
app.get("/auth/login", async (req, res, next) => {
  try {
    const s = await getSession(req);
    if (s) return res.redirect("/");
    // Clear an old guest cookie from earlier builds so it cannot affect routing.
    res.setHeader("Set-Cookie", "guest=; Path=/; Max-Age=0; SameSite=Lax");
    sendPage(res, "auth", "login.html");
  } catch (e) { next(e); }
});
app.get("/auth/register", page("auth", "register.html"));
app.get("/admin", requireAdminPage, page("admin", "index.html"));
app.get("/admin/manage", requireAdminPage, page("admin", "manage.html"));
app.get("/admin/reports", requireAdminPage, page("admin", "reports.html"));
app.get("/profile", requireAuthPage, page("pages", "profile.html"));
app.get("/login", (req, res) => res.redirect("/auth/login"));
app.get("/register", (req, res) => res.redirect("/auth/register"));
app.get("/api/health", (req, res) => res.json({ status: "ok" }));

/* ---------- image proxy: cache + resize external posters ---------- */
const IMAGE_HOSTS = [
  "ahwaktv.net", "image.tmdb.org", "gstatic.com", "imgur.com", "ibb.co",
  "ytimg.com", "googleusercontent.com", "cloudfront.net", "anilist.co"
];
function allowedImageHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  return IMAGE_HOSTS.some((h) => host === h || host.endsWith("." + h));
}
async function fetchImage(url, depth = 0) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {
      headers: { "user-agent": "Mozilla/5.0 MovixZoneImageProxy/1.0", "accept": "image/*" },
      redirect: "manual",
      signal: controller.signal
    });
    if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
      if (depth >= 3) throw new Error("Too many redirects");
      const next = new URL(response.headers.get("location"), url);
      if (!["http:", "https:"].includes(next.protocol) || !allowedImageHost(next.hostname)) throw new Error("Blocked redirect");
      return fetchImage(next.href, depth + 1);
    }
    if (!response.ok) throw new Error("Image host returned " + response.status);
    return response;
  } finally { clearTimeout(timer); }
}

function imageCacheFile(source, width) {
  const key = crypto.createHash("sha256").update(source.href + "|" + width).digest("hex");
  return path.join(CACHE_DIR, key + ".webp");
}
async function renderImage(source, width) {
  const response = await fetchImage(source.href);
  const type = String(response.headers.get("content-type") || "").split(";")[0].toLowerCase();
  if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(type)) throw new Error("Not an image");
  const input = Buffer.from(await response.arrayBuffer());
  if (!input.length || input.length > 15 * 1024 * 1024) throw new Error("Image too large");
  return sharp(input, { animated: false })
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 82, effort: 4 })
    .toBuffer();
}

const imageJobs = new Map();
app.get("/img", async (req, res, next) => {
  try {
    let source;
    try { source = new URL(String(req.query.u || "")); } catch { return res.status(400).end(); }
    if (!["http:", "https:"].includes(source.protocol) || !allowedImageHost(source.hostname))
      return res.status(400).end();
    const width = Math.min(Math.max(Number(req.query.w) || 500, 80), 1600);
    const file = imageCacheFile(source, width);

    try {
      const data = await fs.promises.readFile(file);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      return res.type("image/webp").send(data);
    } catch {}

    let job = imageJobs.get(file);
    if (!job) {
      job = (async () => {
        const output = await renderImage(source, width);
        await fs.promises.mkdir(CACHE_DIR, { recursive: true });
        await fs.promises.writeFile(file, output);
        return output;
      })().finally(() => imageJobs.delete(file));
      imageJobs.set(file, job);
    }
    const output = await job;
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.type("image/webp").send(output);
  } catch (err) {
    if (/aborted|abort/i.test(err.message)) return res.status(504).end();
    // A 404 lets the client show its styled title card instead of a broken image.
    res.status(404).end();
  }
});

/* ---------- background image cache warmer ----------
 * A cold home page asks for ~140 posters at once; the browser only opens six
 * connections per host, so the last rows could stay grey for 10+ seconds.
 * Warming the two card widths in the background (four at a time) makes the
 * first real visit paint from disk. Existing files are skipped on every boot.
 */
let warmingImages = false;
async function warmImageCache() {
  if (warmingImages) return;
  warmingImages = true;
  try {
    const [rows] = await getPool().query(
      "SELECT DISTINCT poster FROM works WHERE poster LIKE 'http://%' OR poster LIKE 'https://%'"
    );
    const sources = [];
    for (const row of rows) {
      try {
        const u = new URL(row.poster);
        if (["http:", "https:"].includes(u.protocol) && allowedImageHost(u.hostname)) sources.push(u);
      } catch {}
    }
    const jobs = [];
    for (const source of sources) for (const width of [342, 500]) jobs.push({ source, width });
    let made = 0;
    async function worker(queue) {
      for (const job of queue) {
        try {
          const file = imageCacheFile(job.source, job.width);
          try { await fs.promises.access(file); continue; } catch {}
          const output = await renderImage(job.source, job.width);
          await fs.promises.mkdir(CACHE_DIR, { recursive: true });
          await fs.promises.writeFile(file, output);
          made++;
        } catch {}
      }
    }
    const lanes = Array.from({ length: 4 }, (_, i) => jobs.filter((_, n) => n % 4 === i));
    await Promise.all(lanes.map(worker));
    if (made) console.log(`Image cache: ${made} poster${made === 1 ? "" : "s"} prepared for fast loading.`);
  } catch (e) {
    console.error("Image cache warm-up skipped:", e.message);
  } finally { warmingImages = false; }
}

/* ---------- API: auth (MySQL) ---------- */
app.post("/api/register", (req, res, next) => {
  if (!allowAttempt("register", clientIp(req), 5, 60 * 60 * 1000))
    return res.status(429).json({ error: "Too many accounts from this connection. Try again later." });
  next();
}, async (req, res) => {
  const username = String(req.body.username || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  if (username.length < 3 || username.length > 30)
    return res.status(400).json({ error: "Username must be 3 to 30 characters." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255)
    return res.status(400).json({ error: "Please enter a valid email." });
  if (password.length < 8)
    return res.status(400).json({ error: "Password must be at least 8 characters." });
  if (password.length > 200)
    return res.status(400).json({ error: "Password is too long (max 200 characters)." });

  const db = getPool();
  const [byEmail] = await db.query("SELECT id FROM users WHERE email = ?", [email]);
  if (byEmail.length) return res.status(409).json({ error: "This email is already registered." });
  const [byName] = await db.query("SELECT id FROM users WHERE username = ?", [username]);
  if (byName.length) return res.status(409).json({ error: "This username is taken." });

  const { salt, hash } = hashPassword(password);
  try {
    await db.query(
      "INSERT INTO users (username, email, password_salt, password_hash) VALUES (?, ?, ?, ?)",
      [username, email, salt, hash]
    );
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY")
      return res.status(409).json({ error: "This email or username is already used." });
    throw err;
  }
  res.status(201).json({ ok: true });
});

app.post("/api/guest", (req, res) => {
  res.setHeader("Set-Cookie", "guest=1; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000");
  res.json({ ok: true });
});

app.post("/api/login", (req, res, next) => {
  const key = clientIp(req) + ":" + String(req.body.email || "").trim().toLowerCase();

  if (!allowAttempt("login", key, 8, 15 * 60 * 1000)) {
    return res.status(429).json({
      error: "Too many login attempts. Wait 15 minutes and try again."
    });
  }

  next();
}, async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!email || !password) {
      return res.status(400).json({
        error: "Email and password are required."
      });
    }

    if (password.length > 200) {
      return res.status(401).json({
        error: "Incorrect email or password."
      });
    }

    const [rows] = await getPool().query(
      "SELECT id, username, role, password_salt, password_hash FROM users WHERE email = ? LIMIT 1",
      [email]
    );

    const user = rows[0];

    if (
      !user ||
      !user.password_salt ||
      !user.password_hash ||
      !verifyPassword(password, user.password_salt, user.password_hash)
    ) {
      return res.status(401).json({
        error: "Incorrect email or password."
      });
    }

    const token = crypto.randomBytes(32).toString("hex");

    const days = Math.min(
      Math.max(Number(process.env.SESSION_DAYS) || 7, 1),
      30
    );

    await getPool().query(
      `INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ${days} DAY), NOW())`,
      [sessionHash(token), user.id]
    );

    await getPool().query(
      "DELETE FROM sessions WHERE expires_at <= NOW()"
    );

    // Remove any legacy guest cookie and set the real authenticated session.
    res.setHeader("Set-Cookie", [
      `session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${days * 86400}`,
      "guest=; Path=/; Max-Age=0; SameSite=Lax"
    ]);

    res.json({
      ok: true,
      username: user.username,
      redirect: safeNext(req.body.next)
    });
  } catch (err) {
    next(err);
  }
});
app.get("/api/me", async (req, res, next) => {
  try {
    const s = await getSession(req);
    if (!s) return res.status(401).json({ error: "Not logged in." });
    res.json({ id: s.user_id, username: s.username, email: s.email, role: s.role });
  } catch (e) { next(e); }
});

app.post("/api/logout", async (req, res, next) => {
  try {
    const token = sessionToken(req);
    if (token) await getPool().query("DELETE FROM sessions WHERE token_hash = ?", [sessionHash(token)]);
    res.setHeader("Set-Cookie", "session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0");
    res.json({ ok: true });
  } catch (e) { next(e); }
});

/* ---------- API: media catalog (server-side search/filter/pagination) ---------- */
const SORTS = {
  new: "w.created_at DESC, w.id DESC",
  top: "COALESCE(w.rating, 0) DESC, w.id DESC",
  year: "CAST(w.year AS UNSIGNED) DESC, w.id DESC",
  az: "w.title ASC",
};
function catalogFilters(req) {
  const where = ["w.type IN ('movie','series','anime','cartoon')"], params = [];
  const q = String(req.query.q || "").trim().slice(0, 100);
  if (["movie", "series", "anime", "cartoon"].includes(req.query.type)) { where.push("w.type = ?"); params.push(req.query.type); }
  if (["ar", "en"].includes(req.query.lang)) {
    if (req.query.lang === "en") {
      // Older exports may leave lang empty; use the title as a fallback only then.
      where.push("(w.lang = 'en' OR ((w.lang IS NULL OR w.lang = '') AND w.title REGEXP '[A-Za-z]'))");
    } else {
      where.push("(w.lang = 'ar' OR w.lang IS NULL OR w.lang = '')");
    }
  }
  if (req.query.category) { where.push("w.genres LIKE ?"); params.push(`%${safeLike(req.query.category)}%`); }
  if (req.query.year && /^\d{4}$/.test(String(req.query.year))) { where.push("w.year = ?"); params.push(String(req.query.year)); }
  if (req.query.minRating && Number.isFinite(Number(req.query.minRating))) { where.push("COALESCE(w.rating,0) >= ?"); params.push(Math.min(Math.max(Number(req.query.minRating),0),10)); }
  if (q) {
    // FULLTEXT handles larger catalog searches efficiently; LIKE + Arabic
    // normalisation make "العراب" match "العراب" even with أ/إ/آ differences.
    const qSafe = q.replace(/[+\-<>()~*"@]/g, " ").replace(/\s+/g, " ").trim();
    const like = `%${safeLike(qSafe)}%`;
    const normLike = `%${safeLike(normalizeArabic(qSafe))}%`;
    const normTitle = "REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(LOWER(w.title),'أ','ا'),'إ','ا'),'آ','ا'),'ى','ي'),'ة','ه')";
    if (qSafe.length >= 3) {
      where.push(`(MATCH(w.title,w.title_en,w.genres) AGAINST(? IN BOOLEAN MODE) OR w.title LIKE ? OR w.title_en LIKE ? OR ${normTitle} LIKE ?)`);
      params.push(qSafe, like, like, normLike);
    } else if (qSafe) {
      where.push(`(w.title LIKE ? OR w.title_en LIKE ? OR ${normTitle} LIKE ?)`);
      params.push(like, like, normLike);
    }
  }
  return { where, params };
}
function cleanCatalogRow(r) {
  const safeImage = (v) => /^(https?:\/\/|\/uploads\/|\/images\/)/i.test(String(v || "")) ? v : null;
  return {
    ...r,
    title: cleanText(r.title, 255),
    title_en: cleanText(r.title_en, 255) || null,
    genres: cleanText(r.genres, 255),
    description: cleanText(r.description, 5000),
    poster_url: safeImage(r.poster_url),
    backdrop: safeImage(r.backdrop),
  };
}
app.get("/api/titles", async (req, res, next) => {
  try {
    const { where, params } = catalogFilters(req);
    const limit = Math.min(Math.max(Number(req.query.limit) || 24, 1), 60);
    const pageNo = Math.max(Number(req.query.page) || 1, 1);
    const offset = (pageNo - 1) * limit;
    const order = SORTS[req.query.sort] || SORTS.new;
    const db = getPool();
    const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM works w WHERE ${where.join(" AND ")}`, params);
    const [rows] = await db.query(
      `SELECT w.id,w.title,w.title_en,w.type,COALESCE(w.lang,'ar') AS lang,w.year,
              COALESCE(w.rating,0) AS rating,w.poster AS poster_url,w.backdrop,w.genres,w.overview AS description,
              w.coming_soon,
              (SELECT COALESCE(es.server_url,e.link) FROM episodes e LEFT JOIN episode_servers es
               ON es.work_id=e.work_id AND es.season_number=e.season_number AND es.episode_number=e.episode_number
               WHERE e.work_id=w.id ORDER BY e.season_number,e.episode_number,e.id LIMIT 1) AS watch_url
       FROM works w WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    res.json({ rows: rows.map(cleanCatalogRow), total, page: pageNo, limit, pages: Math.max(1, Math.ceil(total / limit)) });
  } catch (err) { next(err); }
});

/* ---------- API: one request for the whole home page ---------- */
app.get("/api/home", async (req, res, next) => {
  try {
    const db = getPool();
    const cols = `w.id,w.title,w.title_en,w.type,COALESCE(w.lang,'ar') AS lang,w.year,
                  COALESCE(w.rating,0) AS rating,w.poster AS poster_url,w.backdrop,w.genres,
                  w.overview AS description,w.coming_soon`;
    const list = (where, order, limit, params = []) =>
      db.query(`SELECT ${cols} FROM works w WHERE ${where} ORDER BY ${order} LIMIT ?`, [...params, limit])
        .then(([rows]) => rows.map(cleanCatalogRow));
    const arWhere = "(w.lang = 'ar' OR w.lang IS NULL OR w.lang = '')";
    const enWhere = "(w.lang = 'en' OR ((w.lang IS NULL OR w.lang = '') AND w.title REGEXP '[A-Za-z]'))";
    const [latest, top, english, arabic, series, anime, cartoon, comingSoon, hero, library] = await Promise.all([
      list("w.type = 'movie' AND w.coming_soon = 0", "w.created_at DESC, w.id DESC", 20),
      list("COALESCE(w.rating,0) > 0 AND w.coming_soon = 0", "COALESCE(w.rating,0) DESC, w.id DESC", 20),
      list(`w.type = 'movie' AND w.coming_soon = 0 AND ${enWhere}`, "COALESCE(w.rating,0) DESC, w.id DESC", 20),
      list(`w.type = 'movie' AND w.coming_soon = 0 AND ${arWhere}`, "w.created_at DESC, w.id DESC", 20),
      list("w.type = 'series' AND w.coming_soon = 0", "w.created_at DESC, w.id DESC", 20),
      list("w.type = 'anime' AND w.coming_soon = 0", "COALESCE(w.rating,0) DESC, w.id DESC", 20),
      list("w.type = 'cartoon' AND w.coming_soon = 0", "COALESCE(w.rating,0) DESC, w.id DESC", 20),
      list("w.coming_soon = 1", "COALESCE(w.rating,0) DESC, w.id DESC", 24),
      list("w.coming_soon = 0 AND w.backdrop IS NOT NULL AND (w.backdrop LIKE 'http://%' OR w.backdrop LIKE 'https://%' OR w.backdrop LIKE '/%')", "COALESCE(w.rating,0) DESC, w.id DESC", 6),
      list("1=1", "w.id DESC", 800)
    ]);

    let continueWatching = [], favorites = [];
    const s = await getSession(req);
    if (s) {
      const [cw] = await db.query(
        `SELECT p.work_id AS id,w.title,w.title_en,w.type,w.year,w.poster AS poster_url,w.rating,w.lang,
                p.season_number,p.episode_number,p.position_seconds,p.duration_seconds,p.updated_at
         FROM watch_progress p JOIN works w ON w.id=p.work_id
         WHERE p.user_id=? ORDER BY p.updated_at DESC LIMIT 12`, [s.user_id]
      );
      continueWatching = cw.map((r) => ({ ...cleanCatalogRow(r), description: "" }));
      const [fav] = await db.query(
        `SELECT w.id,w.title,w.title_en,w.type,COALESCE(w.lang,'ar') AS lang,w.year,
                COALESCE(w.rating,0) AS rating,w.poster AS poster_url,w.backdrop,w.genres,
                w.overview AS description,w.coming_soon
         FROM favorites f JOIN works w ON w.id=f.work_id WHERE f.user_id=? ORDER BY f.created_at DESC LIMIT 12`,
        [s.user_id]
      );
      favorites = fav.map(cleanCatalogRow);
    }

    res.setHeader("Cache-Control", "private, no-store");
    res.json({ latest, top, english, arabic, series, anime, cartoon, comingSoon, hero, library, continueWatching, favorites });
  } catch (err) { next(err); }
});

app.get("/api/titles/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Bad id." });
    const [[work]] = await getPool().query(
      `SELECT id, title, type, COALESCE(lang, 'ar') AS lang, year, COALESCE(rating, 0) AS rating,
              poster AS poster_url, backdrop, genres, overview AS description, release_date, actors, title_en, coming_soon, trailer_url, tmdb_id
       FROM works WHERE id = ?`, [id]
    );
    if (!work) return res.status(404).json({ error: "Title not found." });
    const [servers] = await getPool().query(
      `SELECT id, season_number, episode_number, server_name, server_url
       FROM episode_servers
       WHERE work_id = ?
       ORDER BY season_number, episode_number, id`, [id]
    );
    const [episodes] = await getPool().query(
      `SELECT id, season_number, episode_number, title, link
       FROM episodes WHERE work_id = ?
       ORDER BY season_number, episode_number, id`, [id]
    );
    res.json({
      ...cleanCatalogRow(work),
      actors: cleanText(work.actors, 5000),
      trailer_url: work.trailer_url || "",
      episodes,
      servers,
    });
  } catch (err) { next(err); }
});

/* ---------- random title ---------- */
async function randomWorkId(type) {
  const allowed = ["movie", "series", "anime", "cartoon"].includes(type);
  const where = ["w.coming_soon = 0", `(EXISTS (SELECT 1 FROM episode_servers es WHERE es.work_id = w.id) OR EXISTS (SELECT 1 FROM episodes e WHERE e.work_id = w.id))`];
  const params = [];
  if (allowed) { where.push("w.type = ?"); params.push(type); }
  const [[row]] = await getPool().query(
    `SELECT w.id FROM works w WHERE ${where.join(" AND ")} ORDER BY RAND() LIMIT 1`, params
  );
  return row ? row.id : null;
}
app.get("/api/random", async (req, res, next) => {
  try {
    const id = await randomWorkId(String(req.query.type || ""));
    if (!id) return res.status(404).json({ error: "مفيش عمل متاح للمشاهدة حاليًا." });
    res.setHeader("Cache-Control", "no-store");
    res.json({ id, url: "/watch/" + id });
  } catch (e) { next(e); }
});
app.get("/random", async (req, res, next) => {
  try {
    const id = await randomWorkId(String(req.query.type || ""));
    res.setHeader("Cache-Control", "no-store");
    res.redirect(302, id ? "/watch/" + id : "/");
  } catch (e) { next(e); }
});

/* ---------- API: admin (add / delete works) ---------- */
async function requireAdmin(req, res, next) {
  try {
    const s = await getSession(req);
    if (!s) return res.status(401).json({ error: "Please sign in first." });
    if (s.role !== "admin") return res.status(403).json({ error: "Admins only." });
    req.user = s;
    next();
  } catch (e) { next(e); }
}

const IMAGE_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

app.post("/api/admin/upload", requireAdmin, express.raw({ type: Object.keys(IMAGE_TYPES), limit: "5mb" }), (req, res) => {
  const ext = IMAGE_TYPES[String(req.headers["content-type"] || "").split(";")[0]];
  if (!ext || !Buffer.isBuffer(req.body) || !req.body.length)
    return res.status(400).json({ error: "Please send a PNG, JPG, WEBP or GIF image (max 5 MB)." });
  const dir = path.join(ROOT, "public", "uploads");
  fs.mkdirSync(dir, { recursive: true });
  const name = crypto.randomBytes(12).toString("hex") + "." + ext;
  fs.writeFileSync(path.join(dir, name), req.body);
  res.status(201).json({ url: "/uploads/" + name });
});

app.post("/api/admin/titles", requireAdmin, async (req, res, next) => {
  try {
    const b = req.body || {};
    const title = String(b.title || "").trim();
    const year = b.year === "" || b.year == null ? null : String(b.year).trim();
    const poster = String(b.poster_url || "").trim() || null;
    const description = String(b.description || "").trim().slice(0, 5000) || null;
    const rating = b.rating === "" || b.rating == null ? null : Math.min(Math.max(Number(b.rating) || 0, 0), 10) || null;
    const lang = ["ar", "en"].includes(b.lang) ? b.lang : null;
    const titleEn = String(b.title_en || "").trim().slice(0,255) || null;
    const backdrop = String(b.backdrop || "").trim() || null;
    const genres = String(b.genres || b.category || "").trim().slice(0,255) || null;
    const trailerUrl = String(b.trailer_url || "").trim() || null;
    const comingSoon = Boolean(b.coming_soon);
    const actors = String(b.actors || "").trim().slice(0,5000) || null;

    if (!title || title.length > 255) return res.status(400).json({ error: "Title is required (max 255 characters)." });
    if (!["movie", "series", "anime", "cartoon"].includes(b.type)) return res.status(400).json({ error: "Choose a type." });
    if (poster && !/^(https?:\/\/|\/uploads\/)/i.test(poster)) return res.status(400).json({ error: "Poster link is not valid." });

    if (year && !/^(19|20)\d{2}$/.test(year)) return res.status(400).json({ error: "السنة غير صحيحة." });
    if (backdrop && !/^https?:\/\//i.test(backdrop)) return res.status(400).json({ error: "رابط الخلفية غير صحيح." });
    if (trailerUrl && !/^https?:\/\//i.test(trailerUrl)) return res.status(400).json({ error: "رابط التريلر غير صحيح." });
    const [r] = await getPool().query(
      `INSERT INTO works (title, title_en, type, category, year, overview, actors, poster, rating, backdrop, genres, lang, coming_soon, trailer_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [title, titleEn, b.type, b.type === "movie" ? "فيلم" : b.type, year, description, actors, poster, rating, backdrop, genres, lang, comingSoon ? 1 : 0, trailerUrl]
    );
    const workId = r.insertId;
    const servers = Array.isArray(b.servers) ? b.servers.slice(0, 20) : [];
    const episodes = Array.isArray(b.episodes) ? b.episodes.slice(0, 500) : [];
    for (const ep of episodes) {
      const season = Math.max(Number(ep.season_number)||1,1), number = Math.max(Number(ep.episode_number)||1,1);
      const link = String(ep.link||"").trim();
      if (!link || !/^https?:\/\//i.test(link)) continue;
      await getPool().query("INSERT INTO episodes(work_id,season_number,episode_number,title,link) VALUES(?,?,?,?,?)",
        [workId,season,number,String(ep.title||"").slice(0,255),link]);
    }
    for (const srv of servers) {
      const url=String(srv.server_url||"").trim();
      if (!url || !/^https?:\/\//i.test(url)) continue;
      await getPool().query("INSERT INTO episode_servers(work_id,season_number,episode_number,server_name,server_url) VALUES(?,?,?,?,?)",
        [workId,Math.max(Number(srv.season_number)||1,1),Math.max(Number(srv.episode_number)||1,1),String(srv.server_name||"Server 1").slice(0,100),url]);
    }
    res.status(201).json({ ok: true, id: workId });
  } catch (err) { next(err); }
});

app.delete("/api/admin/titles/:id", requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Bad id." });
    await getPool().query("DELETE FROM works WHERE id = ?", [id]);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

/* ---------- API: admin manager (list / edit poster / bulk delete) ---------- */
const NO_POSTER_SQL = "(poster IS NULL OR poster = '' OR poster LIKE '%placeholder%')";
const POSTER_OK = /^(https?:\/\/|\/uploads\/|\/images\/)/i;

app.get("/api/admin/works", requireAdmin, async (req, res, next) => {
  try {
    const where = ["1=1"], params = [];
    if (req.query.q) { where.push("title LIKE ?"); params.push(`%${String(req.query.q).slice(0, 100)}%`); }
    if (["movie", "series", "anime", "cartoon"].includes(req.query.type)) { where.push("type = ?"); params.push(req.query.type); }
    if (req.query.noPoster === "1") where.push(NO_POSTER_SQL);
    if (req.query.comingSoon === "1") where.push("coming_soon = 1");
    const limit = Math.min(Math.max(Number(req.query.limit) || 48, 1), 200);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const [[{ total }]] = await getPool().query(`SELECT COUNT(*) AS total FROM works WHERE ${where.join(" AND ")}`, params);
    const [rows] = await getPool().query(
      `SELECT id, title, title_en, type, year, poster, backdrop, rating, COALESCE(lang, 'ar') AS lang, coming_soon, genres, trailer_url, overview, actors, ${NO_POSTER_SQL} AS no_poster
       FROM works WHERE ${where.join(" AND ")} ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit]
    );
    res.json({ total, page, limit, rows });
  } catch (err) { next(err); }
});

app.put("/api/admin/works/:id", requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Bad id." });
    const b = req.body || {}, sets = [], params = [];
    if (b.title !== undefined) {
      const t = String(b.title).trim();
      if (!t || t.length > 255) return res.status(400).json({ error: "Title is required (max 255 characters)." });
      sets.push("title = ?"); params.push(t);
    }
    if (b.year !== undefined) { sets.push("year = ?"); params.push(String(b.year).trim().slice(0, 10) || null); }
    if (b.type !== undefined) {
      if (!["movie", "series", "anime", "cartoon"].includes(b.type)) return res.status(400).json({ error: "Bad type." });
      sets.push("type = ?"); params.push(b.type);
    }
    if (b.poster !== undefined) {
      const poster = String(b.poster || "").trim();
      if (poster && !POSTER_OK.test(poster)) return res.status(400).json({ error: "Poster link is not valid." });
      sets.push("poster = ?"); params.push(poster || null);
    }
    if (b.rating !== undefined) {
      const r = b.rating === "" || b.rating === null ? null : Number(b.rating);
      if (r !== null && (!Number.isFinite(r) || r < 0 || r > 10)) return res.status(400).json({ error: "Rating must be between 0 and 10." });
      sets.push("rating = ?"); params.push(r === null ? null : Math.round(r * 10) / 10);
    }
    if (b.lang !== undefined) {
      if (!["ar", "en"].includes(b.lang)) return res.status(400).json({ error: "Bad language." });
      sets.push("lang = ?"); params.push(b.lang);
    }
    if (b.backdrop !== undefined) {
      const bd = String(b.backdrop || "").trim();
      if (bd && !POSTER_OK.test(bd)) return res.status(400).json({ error: "Backdrop link is not valid." });
      sets.push("backdrop = ?"); params.push(bd || null);
    }
    if (b.title_en !== undefined) { sets.push("title_en = ?"); params.push(String(b.title_en || "").trim().slice(0,255) || null); }
    if (b.overview !== undefined) { sets.push("overview = ?"); params.push(String(b.overview || "").trim().slice(0,5000) || null); }
    if (b.genres !== undefined) { sets.push("genres = ?"); params.push(String(b.genres || "").trim().slice(0,255) || null); }
    if (b.actors !== undefined) { sets.push("actors = ?"); params.push(String(b.actors || "").trim().slice(0,5000) || null); }
    if (b.trailer_url !== undefined) {
      const tr = String(b.trailer_url || "").trim();
      if (tr && !/^https?:\/\//i.test(tr)) return res.status(400).json({ error: "Trailer link is not valid." });
      sets.push("trailer_url = ?"); params.push(tr || null);
    }
    if (b.coming_soon !== undefined) { sets.push("coming_soon = ?"); params.push(b.coming_soon ? 1 : 0); }
    if (!sets.length) return res.status(400).json({ error: "Nothing to update." });
    const [r] = await getPool().query(`UPDATE works SET ${sets.join(", ")} WHERE id = ?`, [...params, id]);
    res.json({ ok: true, changed: r.affectedRows });
  } catch (err) { next(err); }
});

/* Replace all watch links for one work (used by the admin links editor). */
app.put("/api/admin/works/:id/links", requireAdmin, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Bad work id." });
  const validUrl = (v) => {
    const s = String(v || "").trim();
    if (!s || s.length > 2000) return null;
    try { const u = new URL(s); return ["http:", "https:"].includes(u.protocol) ? u.href : null; } catch { return null; }
  };
  const seen = new Set();
  const episodes = (Array.isArray(req.body.episodes) ? req.body.episodes : []).slice(0, 2000).map((ep) => {
    const url = validUrl(ep.link);
    if (!url) return null;
    const season = Math.min(Math.max(Number(ep.season_number) || 1, 1), 100);
    const number = Math.min(Math.max(Number(ep.episode_number) || 1, 1), 10000);
    const key = `e:${season}:${number}:${url}`;
    if (seen.has(key)) return null;
    seen.add(key);
    return { season, number, title: cleanText(ep.title, 255), url };
  }).filter(Boolean);
  const servers = (Array.isArray(req.body.servers) ? req.body.servers : []).slice(0, 2000).map((srv) => {
    const url = validUrl(srv.server_url);
    if (!url) return null;
    const season = Math.min(Math.max(Number(srv.season_number) || 1, 1), 100);
    const number = Math.min(Math.max(Number(srv.episode_number) || 1, 1), 10000);
    const key = `s:${season}:${number}:${url}`;
    if (seen.has(key)) return null;
    seen.add(key);
    return { season, number, name: cleanText(srv.server_name, 100) || "Server 1", url };
  }).filter(Boolean);

  const conn = await getPool().getConnection();
  try {
    const [[work]] = await conn.query("SELECT id FROM works WHERE id = ?", [id]);
    if (!work) return res.status(404).json({ error: "Title not found." });
    await conn.beginTransaction();
    await conn.query("DELETE FROM episodes WHERE work_id = ?", [id]);
    await conn.query("DELETE FROM episode_servers WHERE work_id = ?", [id]);
    for (const ep of episodes) {
      await conn.query(
        "INSERT INTO episodes (work_id, season_number, episode_number, title, link) VALUES (?, ?, ?, ?, ?)",
        [id, ep.season, ep.number, ep.title || null, ep.url]
      );
    }
    for (const srv of servers) {
      await conn.query(
        "INSERT INTO episode_servers (work_id, season_number, episode_number, server_name, server_url) VALUES (?, ?, ?, ?, ?)",
        [id, srv.season, srv.number, srv.name, srv.url]
      );
    }
    await conn.commit();
    res.json({ ok: true, episodes: episodes.length, servers: servers.length });
  } catch (err) {
    try { await conn.rollback(); } catch {}
    next(err);
  } finally { conn.release(); }
});

app.post("/api/admin/works/bulk-delete", requireAdmin, async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body && req.body.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : [];
    if (!ids.length) return res.status(400).json({ error: "No items selected." });
    if (ids.length > 500) return res.status(400).json({ error: "Max 500 items at once." });
    const [r] = await getPool().query("DELETE FROM works WHERE id IN (?)", [ids]);
    res.json({ ok: true, deleted: r.affectedRows });
  } catch (err) { next(err); }
});

/* ---------- User features: favorites / continue watching / reports / profile ---------- */
app.get("/api/favorites", requireUser, async (req,res,next)=>{
  try {
    const [rows]=await getPool().query(
      `SELECT w.id,w.title,w.title_en,w.type,w.year,w.poster AS poster_url,w.rating,w.lang,w.coming_soon
       FROM favorites f JOIN works w ON w.id=f.work_id WHERE f.user_id=? ORDER BY f.created_at DESC`, [req.user.user_id]);
    res.json({rows});
  } catch(e){next(e);}
});
app.post("/api/favorites/:workId", requireUser, async(req,res,next)=>{
  try {
    const id=Number(req.params.workId); if(!Number.isInteger(id)||id<1) return res.status(400).json({error:"Bad work id."});
    const [[w]]=await getPool().query("SELECT id FROM works WHERE id=?",[id]); if(!w) return res.status(404).json({error:"Work not found."});
    await getPool().query("INSERT IGNORE INTO favorites(user_id,work_id) VALUES(?,?)",[req.user.user_id,id]);
    res.json({ok:true, favorite:true});
  }catch(e){next(e);}
});
app.delete("/api/favorites/:workId", requireUser, async(req,res,next)=>{
  try { const id=Number(req.params.workId); await getPool().query("DELETE FROM favorites WHERE user_id=? AND work_id=?",[req.user.user_id,id]); res.json({ok:true,favorite:false}); }catch(e){next(e);}
});
app.get("/api/favorites/:workId", requireUser, async(req,res,next)=>{
  try { const [[r]]=await getPool().query("SELECT 1 AS favorite FROM favorites WHERE user_id=? AND work_id=? LIMIT 1",[req.user.user_id,Number(req.params.workId)]); res.json({favorite:!!r}); }catch(e){next(e);}
});

app.get("/api/continue-watching", requireUser, async(req,res,next)=>{
  try {
    const [rows]=await getPool().query(
      `SELECT p.work_id AS id,w.title,w.title_en,w.type,w.year,w.poster AS poster_url,w.rating,w.lang,
              p.season_number,p.episode_number,p.position_seconds,p.duration_seconds,p.updated_at
       FROM watch_progress p JOIN works w ON w.id=p.work_id
       WHERE p.user_id=? ORDER BY p.updated_at DESC LIMIT 24`,[req.user.user_id]);
    res.json({rows});
  }catch(e){next(e);}
});
app.post("/api/continue-watching", requireUser, async(req,res,next)=>{
  try {
    const workId=Number(req.body.work_id), season=Math.max(Number(req.body.season_number)||1,1), episode=Math.max(Number(req.body.episode_number)||1,1);
    const position=Math.max(Number(req.body.position_seconds)||0,0), duration=Math.max(Number(req.body.duration_seconds)||0,0);
    if(!Number.isInteger(workId)||workId<1) return res.status(400).json({error:"Bad work id."});
    await getPool().query(
      `INSERT INTO watch_progress(user_id,work_id,season_number,episode_number,position_seconds,duration_seconds,updated_at)
       VALUES(?,?,?,?,?,?,NOW()) ON DUPLICATE KEY UPDATE season_number=VALUES(season_number),episode_number=VALUES(episode_number),
       position_seconds=VALUES(position_seconds),duration_seconds=VALUES(duration_seconds),updated_at=NOW()`,
      [req.user.user_id,workId,season,episode,position,duration]);
    res.json({ok:true});
  }catch(e){next(e);}
});
app.delete("/api/continue-watching/:workId", requireUser, async(req,res,next)=>{
  try { await getPool().query("DELETE FROM watch_progress WHERE user_id=? AND work_id=?",[req.user.user_id,Number(req.params.workId)]); res.json({ok:true}); }catch(e){next(e);}
});

app.get("/api/profile", requireUser, async(req,res,next)=>{
  try {
    const [[u]]=await getPool().query("SELECT id,username,email,avatar_url,created_at FROM users WHERE id=?",[req.user.user_id]);
    const [[fav]]=await getPool().query("SELECT COUNT(*) AS n FROM favorites WHERE user_id=?",[req.user.user_id]);
    const [[watch]]=await getPool().query("SELECT COUNT(*) AS n FROM watch_progress WHERE user_id=?",[req.user.user_id]);
    res.setHeader("Cache-Control", "private, no-store");
    res.json({user:u,stats:{favorites:Number(fav.n),continueWatching:Number(watch.n)}});
  }catch(e){next(e);}
});

/* Update the public profile fields (username + avatar) without touching the email. */
app.put("/api/profile", requireUser, async (req, res, next) => {
  try {
    const username = String((req.body && req.body.username) || "").trim();
    if (username.length < 3 || username.length > 30)
      return res.status(400).json({ error: "اسم المستخدم لازم يكون من 3 لـ 30 حرف." });
    const db = getPool();
    if (username !== req.user.username) {
      const [taken] = await db.query("SELECT id FROM users WHERE username = ? AND id <> ? LIMIT 1", [username, req.user.user_id]);
      if (taken.length) return res.status(409).json({ error: "اسم المستخدم ده مستخدم بالفعل، جرّب اسم تاني." });
    }
    let avatar = null, setAvatar = false;
    if (req.body && req.body.avatar_url !== undefined) {
      avatar = String(req.body.avatar_url || "").trim();
      if (avatar && avatar.length > 500) return res.status(400).json({ error: "رابط الصورة طويل جدًا." });
      if (avatar && !/^(https?:\/\/|\/uploads\/|\/images\/)/i.test(avatar))
        return res.status(400).json({ error: "رابط الصورة لازم يبدأ بـ https:// أو /uploads/." });
      setAvatar = true;
    }
    if (setAvatar) {
      await db.query("UPDATE users SET username = ?, avatar_url = ? WHERE id = ?", [username, avatar || null, req.user.user_id]);
    } else {
      await db.query("UPDATE users SET username = ? WHERE id = ?", [username, req.user.user_id]);
    }
    const [[user]] = await db.query("SELECT id, username, email, avatar_url, created_at FROM users WHERE id = ?", [req.user.user_id]);
    res.json({ ok: true, user });
  } catch (e) { next(e); }
});

/* Password change keeps the current session and revokes every other device. */
app.post("/api/change-password", requireUser, async (req, res, next) => {
  try {
    const current = String((req.body && req.body.current_password) || "");
    const nextPassword = String((req.body && req.body.new_password) || "");
    if (!current || !nextPassword) return res.status(400).json({ error: "اكتب كلمة المرور الحالية والجديدة." });
    if (nextPassword.length < 8) return res.status(400).json({ error: "كلمة المرور الجديدة لازم تكون 8 أحرف على الأقل." });
    if (nextPassword.length > 200) return res.status(400).json({ error: "كلمة المرور طويلة جدًا." });
    if (current === nextPassword) return res.status(400).json({ error: "كلمة المرور الجديدة لازم تختلف عن الحالية." });
    const [[user]] = await getPool().query("SELECT password_salt, password_hash FROM users WHERE id = ?", [req.user.user_id]);
    if (!user || !verifyPassword(current, user.password_salt, user.password_hash))
      return res.status(401).json({ error: "كلمة المرور الحالية غير صحيحة." });
    const { salt, hash } = hashPassword(nextPassword);
    await getPool().query("UPDATE users SET password_salt = ?, password_hash = ? WHERE id = ?", [salt, hash, req.user.user_id]);
    const token = sessionToken(req);
    if (token) await getPool().query("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?", [req.user.user_id, sessionHash(token)]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

/* Public contact form. Messages land in the admin inbox. */
app.post("/api/contact", (req, res, next) => {
  if (!allowAttempt("contact", clientIp(req), 5, 60 * 60 * 1000))
    return res.status(429).json({ error: "بعتت رسائل كتير في وقت قصير. جرّب تاني بعد شوية." });
  next();
}, async (req, res, next) => {
  try {
    const name = cleanText(req.body && req.body.name, 80);
    const email = String((req.body && req.body.email) || "").trim().toLowerCase().slice(0, 255);
    const subject = cleanText(req.body && req.body.subject, 120);
    const message = cleanText(req.body && req.body.message, 3000);
    if (name.length < 2) return res.status(400).json({ error: "اكتب اسمك من فضلك." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "البريد الإلكتروني غير صحيح." });
    if (subject.length < 3) return res.status(400).json({ error: "اكتب موضوع الرسالة." });
    if (message.length < 10) return res.status(400).json({ error: "الرسالة قصيرة جدًا، اكتب تفاصيل أكتر." });
    await getPool().query(
      "INSERT INTO contact_messages (name, email, subject, message, status, created_at) VALUES (?, ?, ?, ?, 'new', NOW())",
      [name, email, subject, message]
    );
    res.status(201).json({ ok: true });
  } catch (e) { next(e); }
});

app.get("/api/admin/contact", requireAdmin, async (req, res, next) => {
  try {
    const status = ["new", "read", "replied", "archived"].includes(req.query.status) ? req.query.status : null;
    const where = status ? "WHERE status = ?" : "", params = status ? [status] : [];
    const [rows] = await getPool().query(
      `SELECT id, name, email, subject, message, status, created_at, updated_at
       FROM contact_messages ${where} ORDER BY created_at DESC LIMIT 300`, params
    );
    res.json({ rows });
  } catch (e) { next(e); }
});

app.put("/api/admin/contact/:id", requireAdmin, async (req, res, next) => {
  try {
    const status = String((req.body && req.body.status) || "");
    if (!["new", "read", "replied", "archived"].includes(status)) return res.status(400).json({ error: "Bad status." });
    await getPool().query("UPDATE contact_messages SET status = ?, updated_at = NOW() WHERE id = ?", [status, Number(req.params.id)]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

app.delete("/api/admin/contact/:id", requireAdmin, async (req, res, next) => {
  try {
    await getPool().query("DELETE FROM contact_messages WHERE id = ?", [Number(req.params.id)]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});


app.post("/api/reports", requireUser, async(req,res,next)=>{
  try {
    const workId=Number(req.body.work_id), episodeId=req.body.episode_id?Number(req.body.episode_id):null;
    const serverName=String(req.body.server_name||"").trim().slice(0,100);
    const serverUrl=String(req.body.server_url||"").trim().slice(0,1000);
    const message=String(req.body.message||"").trim().slice(0,500);
    if(!Number.isInteger(workId)||workId<1||!serverUrl) return res.status(400).json({error:"بيانات البلاغ غير مكتملة."});
    const [[recent]]=await getPool().query(
      `SELECT id FROM link_reports WHERE user_id=? AND server_url=? AND created_at > DATE_SUB(NOW(), INTERVAL 10 MINUTE) LIMIT 1`,
      [req.user.user_id,serverUrl]);
    if(recent) return res.status(429).json({error:"تم إرسال بلاغ لهذا الرابط مؤخرًا. انتظر قليلًا."});
    await getPool().query(
      `INSERT INTO link_reports(user_id,work_id,episode_id,server_name,server_url,message,status,created_at)
       VALUES(?,?,?,?,?,?, 'new', NOW())`,[req.user.user_id,workId,episodeId,serverName,serverUrl,message]);
    res.status(201).json({ok:true});
  }catch(e){next(e);}
});
app.get("/api/admin/reports", requireAdmin, async(req,res,next)=>{
  try {
    const status=["new","reviewing","fixed","ignored"].includes(req.query.status)?req.query.status:null;
    const where=status?"WHERE r.status=?":"", params=status?[status]:[];
    const [rows]=await getPool().query(
      `SELECT r.id,r.work_id,r.episode_id,r.server_name,r.server_url,r.message,r.status,r.created_at,
              u.username,w.title FROM link_reports r JOIN users u ON u.id=r.user_id JOIN works w ON w.id=r.work_id
       ${where} ORDER BY r.created_at DESC LIMIT 200`,params);
    res.json({rows});
  }catch(e){next(e);}
});
app.put("/api/admin/reports/:id", requireAdmin, async(req,res,next)=>{
  try {
    const st=String(req.body.status||"");
    if(!["new","reviewing","fixed","ignored"].includes(st)) return res.status(400).json({error:"Bad status."});
    await getPool().query("UPDATE link_reports SET status=?,updated_at=NOW() WHERE id=?",[st,Number(req.params.id)]);
    res.json({ok:true});
  }catch(e){next(e);}
});

/* ---------- Optional: fill ratings / backdrops / cast from TMDB ---------- */
// Runs in the background: once a TMDB key exists, every work without TMDB data is filled in automatically.
let enriching = false;
async function autoEnrich() {
  if (enriching || !tmdb.hasKey()) return;
  enriching = true;
  try {
    const db = getPool();
    for (;;) {
      const [rows] = await db.query("SELECT id, title, type, year FROM works WHERE tmdb_id IS NULL ORDER BY id DESC LIMIT 10");
      if (!rows.length) break;
      for (const w of rows) await tmdb.enrichWork(db, w);
      await new Promise((r) => setTimeout(r, 250));
    }
    // works enriched earlier (before trailers worked) still need their trailer link
    for (;;) {
      const [rows] = await db.query("SELECT id, type, tmdb_id FROM works WHERE tmdb_id > 0 AND trailer_url IS NULL ORDER BY id DESC LIMIT 15");
      if (!rows.length) break;
      for (const w of rows) await tmdb.backfillTrailer(db, w);
      await new Promise((r) => setTimeout(r, 250));
    }
    console.log("TMDB: ratings / cast / posters / trailers are up to date.");
  } catch (e) {
    console.error("TMDB auto-fill stopped:", e.message);
  } finally { enriching = false; }
}

app.get("/api/admin/enrich/status", requireAdmin, async (req, res, next) => {
  try {
    const [[{ remaining }]] = await getPool().query("SELECT COUNT(*) AS remaining FROM works WHERE tmdb_id IS NULL");
    const [[{ unmatched }]] = await getPool().query("SELECT COUNT(*) AS unmatched FROM works WHERE tmdb_id = 0");
    res.json({ hasKey: tmdb.hasKey(), remaining, unmatched, running: enriching });
  } catch (err) { next(err); }
});

// Save the TMDB key from the admin page (no manual .env editing, no restart needed).
app.post("/api/admin/tmdb-key", requireAdmin, async (req, res, next) => {
  try {
    const key = String((req.body && req.body.key) || "").trim();
    if (!/^[a-f0-9]{32}$/i.test(key)) return res.status(400).json({ error: "المفتاح لازم يكون 32 حرف/رقم (API Key v3 من TMDB)." });
    const check = await tmdb.testKey(key);
    if (check === "invalid") return res.status(400).json({ error: "TMDB رفض المفتاح. تأكد إنك نسخت API Key (v3) كامل." });
    if (check === "network") return res.status(502).json({ error: "تعذّر الاتصال بـ TMDB. تأكد من الإنترنت وجرب تاني." });
    const envFile = path.join(__dirname, ".env");
    let text = "";
    try { text = fs.readFileSync(envFile, "utf8"); } catch {}
    const line = `TMDB_API_KEY=${key}`;
    text = /^TMDB_API_KEY=.*$/m.test(text) ? text.replace(/^TMDB_API_KEY=.*$/m, line) : (text && !text.endsWith("\n") ? text + "\n" : text) + line + "\n";
    fs.writeFileSync(envFile, text);
    process.env.TMDB_API_KEY = key;
    autoEnrich();
    res.json({ ok: true });
  } catch (err) { next(err); }
});

app.post("/api/admin/enrich", requireAdmin, async (req, res, next) => {
  try {
    if (!tmdb.hasKey()) return res.status(400).json({ error: "ضيف TMDB_API_KEY في ملف .env وأعد تشغيل السيرفر." });
    const db = getPool();
    if (enriching) return res.json({ ok: true, running: true });
    if (req.body && req.body.retryUnmatched) await db.query("UPDATE works SET tmdb_id = NULL WHERE tmdb_id = 0");

    // Explicit refresh: update existing poster/backdrop/title/trailer fields too,
    // because adding a TMDB key alone does not replace artwork already saved in MySQL.
    if (req.body && req.body.refreshExisting) {
      enriching = true;
      res.json({ ok: true, running: true, refreshingExisting: true });
      (async () => {
        try {
          const [rows] = await db.query("SELECT id, title, type, year FROM works WHERE tmdb_id > 0 ORDER BY id DESC");
          for (const w of rows) {
            try { await tmdb.enrichWork(db, w); }
            catch (e) { console.error("TMDB refresh failed for work", w.id, e.message); }
            await new Promise((r) => setTimeout(r, 300));
          }
        } catch (e) { console.error("TMDB existing-artwork refresh failed:", e.message); }
        finally { enriching = false; }
      })();
      return;
    }

    const [rows] = await db.query("SELECT id, title, type, year FROM works WHERE tmdb_id IS NULL ORDER BY id DESC LIMIT 12");
    let matched = 0;
    for (const w of rows) {
      try { if (await tmdb.enrichWork(db, w)) matched++; }
      catch (e) { if (/TMDB_API_KEY/.test(e.message)) return res.status(400).json({ error: e.message }); }
    }
    const [[{ remaining }]] = await db.query("SELECT COUNT(*) AS remaining FROM works WHERE tmdb_id IS NULL");
    res.json({ ok: true, processed: rows.length, matched, remaining });
  } catch (err) { next(err); }
});

/* Resolve a source-page URL to its actual embedded player URL when possible.
   This is useful when a scraper accidentally saved an AhwakTV film page instead
   of the iframe URL. The browser must never be pointed at the poster URL. */
async function resolvePlayerUrl(rawUrl) {
  const source = new URL(String(rawUrl).trim());
  if (!['http:', 'https:'].includes(source.protocol)) throw new Error('Unsupported player URL protocol');
  const host = source.hostname.toLowerCase();
  // Only inspect AhwakTV pages; don't fetch arbitrary URLs from database rows.
  if (!host.endsWith('ahwaktv.net')) return source.href;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(source.href, {
      headers: { 'user-agent': 'Mozilla/5.0 MovixZonePlayer/1.0', 'accept': 'text/html,application/xhtml+xml' },
      signal: controller.signal,
      redirect: 'follow'
    });
    if (!response.ok) return source.href;
    const html = await response.text();
    const candidates = [];
    // Prioritize actual player iframe/video URLs over generic links and artwork.
    const patterns = [
      /<iframe[^>]+(?:src|data-src)=["']([^"']+)["']/ig,
      /<video[^>]+src=["']([^"']+)["']/ig,
      /<source[^>]+src=["']([^"']+)["']/ig,
      /(?:file|hls|mp4|embedUrl|playerUrl)\s*[:=]\s*["']([^"']+)["']/ig
    ];
    for (const pattern of patterns) {
      let match;
      while ((match = pattern.exec(html)) !== null) {
        const value = match[1].replace(/&amp;/g, '&').replace(/\\\//g, '/').trim();
        try {
          const candidate = new URL(value, response.url);
          if (!['http:', 'https:'].includes(candidate.protocol)) continue;
          if (/\.(?:jpg|jpeg|png|webp|gif)(?:$|[?#])/i.test(candidate.pathname)) continue;
          if (candidate.hostname.toLowerCase().endsWith('ahwaktv.net') && candidate.pathname.includes('/uploads/thumbs/')) continue;
          candidates.push(candidate.href);
        } catch {}
      }
    }
    const chosen = candidates.find(u => /embed|player|video|stream|1vid|vid|ok\.ru|vkvideo/i.test(u)) || candidates[0];
    return chosen || source.href;
  } catch {
    return source.href;
  } finally {
    clearTimeout(timeout);
  }
}

/* ---------- Watch page ---------- */
const WATCH_TEMPLATE = path.join(VIEWS, "movies", "watch.html");
const WATCH_ERROR_TEMPLATE = path.join(VIEWS, "pages", "watch-error.html");

// Styled error page (with header/footer) instead of a bare text response when
// a watch link is wrong, deleted, still "coming soon", or has no playable server.
function sendWatchError(res, status, title, message) {
  let html = fs.readFileSync(WATCH_ERROR_TEMPLATE, "utf8");
  html = html
    .replaceAll("__CODE__", String(status))
    .replaceAll("__TITLE__", escapeHtml(title))
    .replaceAll("__MESSAGE__", escapeHtml(message));
  res.status(status).type("html").send(injectHead(html));
}

const normName = (v) => String(v || "").toLowerCase().replace(/[\s\-_:|()\[\].,،!؟?'"]+/g, "");

// A "server" that is just named after the film itself (e.g. "فيلم X 2026 كامل HD") is the
// non-working one and must never be offered to the viewer.
function isFilmNamed(name, work) {
  const n = normName(name);
  if (!n) return false;
  const full = normName(work.title);
  const core = normName(tmdb.cleanTitle(work.title).name);
  if (n === full || (core.length >= 2 && n.includes(core))) return true;
  return /^(فيلم|مسلسل)/.test(String(name).trim()) || /كامل[ةه]?\s*hd/i.test(String(name));
}

function parseCast(work) {
  if (work.cast_json) {
    try {
      const list = JSON.parse(work.cast_json);
      if (Array.isArray(list) && list.length) return list.map((c) => ({ name: String(c.name || ""), role: String(c.role || ""), photo: c.photo || null })).filter((c) => c.name);
    } catch {}
  }
  return String(work.actors || "").split(/[,،;|\n]+/).map((n) => n.trim()).filter(Boolean).slice(0, 14).map((name) => ({ name, role: "", photo: null }));
}

app.get("/watch/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1)
      return sendWatchError(res, 400, "رابط غير صحيح", "رقم الفيلم في الرابط غير صحيح. تأكد من الرابط أو ابحث عن العمل من الصفحة الرئيسية.");

    const db = getPool();
    const [[work]] = await db.query(
      `SELECT id, title, type, year, overview, release_date, actors, poster, rating, backdrop, genres,
              COALESCE(lang, 'ar') AS lang, cast_json, trailer_url, coming_soon, title_en
       FROM works WHERE id = ? LIMIT 1`, [id]
    );
    if (!work)
      return sendWatchError(res, 404, "العمل غير موجود", "الفيلم أو المسلسل اللي بتدور عليه مش موجود في قاعدة البيانات، أو تم حذفه من الموقع.");
    if (work.coming_soon)
      return sendWatchError(res, 403, "قريبًا على MovixZone", "العمل ده لسه ما نزلش للمشاهدة. هيتفتح تلقائيًا أول ما الإدارة تفعّله، تابعنا.");

    const [[episodeRows], [serverRows], [relatedRows]] = await Promise.all([
      db.query(
        `SELECT id, season_number, episode_number, title, link
         FROM episodes WHERE work_id = ? ORDER BY season_number, episode_number, id`, [id]
      ),
      db.query(
        `SELECT id, season_number, episode_number, server_name, server_url
         FROM episode_servers WHERE work_id = ? ORDER BY season_number, episode_number, id`, [id]
      ),
      db.query(
        `SELECT id, title, type, year, poster, COALESCE(rating, 0) AS rating
         FROM works WHERE type = ? AND id <> ? ORDER BY (poster IS NULL OR poster = ''), id DESC LIMIT 14`, [work.type, id]
      )
    ]);

    const isMovie = work.type === "movie";
    const cleanUrl = (raw) => {
      try { const u = new URL(String(raw || "").trim()); return ["http:", "https:"].includes(u.protocol) ? u.href : null; } catch { return null; }
    };

    // ---- seasons / episodes (series, anime, cartoon) ----
    const epMap = new Map(); // "s:e" -> { season, number, title, links: [{name,url,fromEpisodes}] }
    const touch = (s, e, title, id) => {
      const key = `${s}:${e}`;
      if (!epMap.has(key)) epMap.set(key, { season: s, number: e, title: title || "", id: id || null, links: [] });
      const ep = epMap.get(key);
      if (title && !ep.title) ep.title = title;
      return ep;
    };
    for (const r of episodeRows) { const ep = touch(r.season_number, r.episode_number, r.title, r.id); const u = cleanUrl(r.link); if (u) ep.links.push({ name: r.title || "", url: u, fromEpisodes: true }); }
    for (const r of serverRows) { const ep = touch(r.season_number, r.episode_number, ""); const u = cleanUrl(r.server_url); if (u) ep.links.push({ name: r.server_name || "", url: u, fromEpisodes: false }); }

    const allEps = [...epMap.values()].sort((a, b) => a.season - b.season || a.number - b.number);
    if (!allEps.length || !allEps.some((e) => e.links.length))
      return sendWatchError(res, 404, "مفيش روابط مشاهدة", "العمل موجود عندنا، لكن لسه ما اتضافتلوش روابط مشاهدة صالحة. جرّب عمل تاني، أو ارجع لنا بعد شوية.");

    const wantS = Number(req.query.s), wantE = Number(req.query.e);
    const current = allEps.find((e) => e.season === wantS && e.number === wantE && e.links.length) || allEps.find((e) => e.links.length);

    // ---- build the server list for the current episode / movie ----
    const picked = pickSources(current.links, work, isMovie, isFilmNamed);
    await Promise.all(picked.map(async (src) => { try { src.url = await resolvePlayerUrl(src.url); } catch {} }));
    const sources = finalizeSources(picked);

    const seasons = [];
    for (const e of allEps) {
      if (!e.links.length) continue;
      let sObj = seasons.find((x) => x.number === e.season);
      if (!sObj) { sObj = { number: e.season, episodes: [] }; seasons.push(sObj); }
      const t = e.title && !isFilmNamed(e.title, work) ? e.title : "";
      sObj.episodes.push({ number: e.number, title: t, id: e.id });
    }

    const related = relatedRows.map((r) => ({ ...r, title: cleanText(r.title, 255) }));

    const data = {
      work: {
        id: work.id, title: cleanText(work.title, 255), type: work.type, year: work.year, lang: work.lang,
        rating: work.rating ? Number(work.rating) : 0, overview: cleanText(work.overview, 5000), genres: cleanText(work.genres, 255),
        poster: work.poster || "", backdrop: /^(https?:\/\/|\/)/i.test(work.backdrop || "") ? work.backdrop : "",
        release_date: work.release_date || "",
        trailer_url: work.trailer_url || "", coming_soon: !!work.coming_soon, title_en: cleanText(work.title_en, 255),
      },
      cast: parseCast(work),
      seasons, current: { season: current.season, episode: current.number, episode_id: current.id || null },
      isSeries: !isMovie || seasons.length > 1 || (seasons[0] && seasons[0].episodes.length > 1),
      sources, related,
    };
    const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
    let html = injectHead(fs.readFileSync(WATCH_TEMPLATE, "utf8").replace("/*__WATCH_DATA__*/null", () => json));

    /* Server-rendered SEO tags: crawlers and social previews do not run JS. */
    const origin = `${req.protocol}://${req.get("host")}`;
    const pageTitle = `${data.work.title}${work.year ? " (" + work.year + ")" : ""} | MovixZone`;
    const desc = cleanText(work.overview, 170) || `شاهد ${data.work.title} أونلاين بجودة عالية على MovixZone.`;
    const image = work.backdrop || work.poster || "";
    const imageUrl = image ? (/^https?:\/\//i.test(image) ? image : origin + image) : origin + "/icon.svg";
    const canonical = origin + req.path;
    const ld = {
      "@context": "https://schema.org",
      "@type": work.type === "movie" ? "Movie" : "TVSeries",
      name: data.work.title,
      alternateName: data.work.title_en || undefined,
      description: desc,
      image: imageUrl,
      url: canonical,
      datePublished: work.release_date || work.year || undefined,
      genre: data.work.genres || undefined,
      inLanguage: work.lang === "en" ? "en" : "ar",
      aggregateRating: data.work.rating > 0 ? {
        "@type": "AggregateRating", ratingValue: data.work.rating, bestRating: 10, ratingCount: 1
      } : undefined
    };
    const metaTags = [
      `<meta name="description" content="${escapeHtml(desc)}">`,
      `<link rel="canonical" href="${escapeHtml(canonical)}">`,
      `<meta property="og:site_name" content="MovixZone">`,
      `<meta property="og:type" content="${work.type === "movie" ? "video.movie" : "video.tv_show"}">`,
      `<meta property="og:title" content="${escapeHtml(data.work.title)}">`,
      `<meta property="og:description" content="${escapeHtml(desc)}">`,
      `<meta property="og:image" content="${escapeHtml(imageUrl)}">`,
      `<meta property="og:url" content="${escapeHtml(canonical)}">`,
      `<meta name="twitter:card" content="summary_large_image">`,
      `<meta name="twitter:title" content="${escapeHtml(data.work.title)}">`,
      `<meta name="twitter:description" content="${escapeHtml(desc)}">`,
      `<meta name="twitter:image" content="${escapeHtml(imageUrl)}">`,
      `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`
    ].join("\n  ");
    html = html.replace("<title>مشاهدة | MovixZone</title>", `<title>${escapeHtml(pageTitle)}</title>\n  ${metaTags}`);

    res.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; frame-src https: http:; media-src https: http: blob:; img-src 'self' https: http: data:; connect-src 'self'; base-uri 'self'; form-action 'self'");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.type("html").send(html);
  } catch (err) { next(err); }
});

/* ---------- SEO: sitemap + robots ---------- */
app.get("/sitemap.xml", async (req, res, next) => {
  try {
    const origin = `${req.protocol}://${req.get("host")}`;
    const [rows] = await getPool().query("SELECT id, created_at FROM works ORDER BY id");
    const staticPages = ["/", "/movies/english", "/movies/arabic", "/series", "/anime", "/cartoons", "/search", "/about", "/contact", "/privacy", "/terms", "/dmca"];
    const entries = staticPages.map((p) => ({ loc: origin + p, priority: p === "/" ? "1.0" : p === "/search" ? "0.4" : "0.6" }))
      .concat(rows.map((r) => ({
        loc: origin + "/watch/" + r.id,
        lastmod: r.created_at ? new Date(r.created_at).toISOString().slice(0, 10) : "",
        priority: "0.8"
      })));
    const body = entries.map((e) =>
      `  <url><loc>${escapeHtml(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ""}<priority>${e.priority}</priority></url>`
    ).join("\n");
    res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>`);
  } catch (err) { next(err); }
});

app.get("/robots.txt", (req, res) => {
  const origin = `${req.protocol}://${req.get("host")}`;
  res.type("text/plain").send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /profile\nDisallow: /api/\nDisallow: /auth/\nSitemap: ${origin}/sitemap.xml\n`);
});

/* ---------- errors ---------- */
app.use((req, res) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ error: "Not found." });
  res.status(404);
  sendPage(res, "pages", "404.html");
});

app.use((err, req, res, next) => {
  if (err.type === "entity.too.large") return res.status(413).json({ error: "File is too large (max 5 MB)." });
  console.error(err);
  res.status(500).json({ error: "Server error. Please try again." });
});

/* ---------- start ---------- */
initDb()
  .then(() => {
    console.log(`MySQL connected (database: ${process.env.DB_NAME || "movixzone"})`);
    getPool().query("DELETE FROM sessions WHERE expires_at <= NOW()").catch(() => {});
    setInterval(() => getPool().query("DELETE FROM sessions WHERE expires_at <= NOW()").catch(() => {}), 60 * 60 * 1000);

    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
      setTimeout(autoEnrich, 3000);
      setTimeout(warmImageCache, 5000);
    });
  })
  .catch((err) => {
    console.error("\nCould not connect to MySQL:", err.code || err.message);
    console.error("1) Open XAMPP Control Panel and press Start next to MySQL.");
    console.error("2) Check DB_PORT and DB_PASSWORD inside the .env file.\n");
    process.exit(1);
  });