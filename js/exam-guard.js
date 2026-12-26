// ==========================================
// 🔒 حماية الامتحان من الغش (exam-guard)
// ==========================================
// بيشتغل من لحظة بدء الامتحان (examGuard.start) لحد التسليم (examGuard.stop).
// اللي بيعمله:
//  - يمنع النسخ واللصق والتحديد والضغط بزر الماوس الأيمن واختصارات الفحص والطباعة
//  - يكشف الخروج من الامتحان (تبويب/تطبيق تاني/تقسيم شاشة) ويحسب إنذار، وبعد MAX_VIOLATIONS يتسلّم تلقائيًا
//  - يخفي محتوى الشاشة (تغبيش) لما الصفحة تفقد التركيز
//  - علامة مائية فيها اسم الطالب والوقت: لو اتصوّر الامتحان وانتشر، بيبان مين صوّره
// ⚠️ المتصفح مايقدرش يمنع لقطة الشاشة نفسها. العلامة المائية رادع وبتكشف المصدر، مش حظر.

const MAX_VIOLATIONS = 3;        // عدد مرات الخروج المسموحة قبل التسليم التلقائي
const MIN_AWAY_MS = 800;         // الخروج الأقصر من كده بيتتجاهل (وميض الشاشة)

const st = { on: false, count: 0, away: null, undo: [], timers: [], name: "طالب", uid: "" };
const isField = (t) => !!(t && t.closest && t.closest("input, textarea, [contenteditable='true']"));
const $ = (id) => document.getElementById(id);

function listen(target, type, fn, opts) { target.addEventListener(type, fn, opts); st.undo.push(() => target.removeEventListener(type, fn, opts)); }
function add(tag, id, css, html) { const el = document.createElement(tag); el.id = id; if (css) el.style.cssText = css; if (html) el.innerHTML = html; document.body.appendChild(el); st.undo.push(() => el.remove()); return el; }

function injectStyle() {
  const s = document.createElement("style"); s.id = "exam-guard-css";
  s.textContent = `
    html.exam-guard-on, html.exam-guard-on body { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
    html.exam-guard-on input, html.exam-guard-on textarea, html.exam-guard-on [contenteditable="true"] { -webkit-user-select: text; user-select: text; }
    html.exam-guard-hidden body > *:not(#exam-guard-veil):not(#exam-guard-warn) { filter: blur(26px) !important; pointer-events: none !important; }
    #exam-guard-veil { display: none; }
    html.exam-guard-hidden #exam-guard-veil { display: flex; }
    @media print { html.exam-guard-on body { display: none !important; } }`;
  document.head.appendChild(s); st.undo.push(() => s.remove());
}

// ---------- العلامة المائية ----------
function watermark() {
  const el = add("div", "exam-guard-wm", "position:fixed;inset:0;z-index:99990;pointer-events:none;");
  const draw = () => {
    const t = `${st.name} • ${st.uid.slice(-6)} • ${new Date().toLocaleString("ar-EG", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "numeric" })}`;
    const esc = t.replace(/[<>&"]/g, "");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="220"><text x="20" y="150" transform="rotate(-24 180 110)" font-family="Tahoma,Arial,sans-serif" font-size="19" font-weight="700" fill="white" fill-opacity="0.13" stroke="black" stroke-opacity="0.07" stroke-width="0.6">${esc}</text></svg>`;
    el.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  };
  st.redraw = draw; draw(); st.timers.push(setInterval(draw, 30000));
}

// ---------- الخروج من الامتحان ----------
function leave(since) { if (st.on && st.away === null) { st.away = since || Date.now(); document.documentElement.classList.add("exam-guard-hidden"); } }
function back(forceCount) {
  if (!st.on || st.away === null) return;
  const gone = Date.now() - st.away; st.away = null;
  document.documentElement.classList.remove("exam-guard-hidden");
  if (forceCount || gone >= MIN_AWAY_MS) violation();
}
function violation() {
  st.count++;
  const last = st.count >= MAX_VIOLATIONS, w = $("exam-guard-warn");
  w.querySelector("b").textContent = last ? "⛔ تم تسليم الامتحان" : `⚠️ تحذير ${st.count} من ${MAX_VIOLATIONS}`;
  w.querySelector("p").textContent = last ? "خرجت من الامتحان أكتر من مرة، فاتسلّمت إجاباتك تلقائيًا." : `خروجك من شاشة الامتحان بيتسجّل. لو خرجت ${MAX_VIOLATIONS - st.count === 1 ? "مرة كمان" : (MAX_VIOLATIONS - st.count) + " مرات كمان"} هيتسلّم الامتحان تلقائيًا.`;
  w.querySelector("button").textContent = last ? "عرض النتيجة" : "تمام، كمّل الامتحان";
  w.style.display = "flex";
  window.dispatchEvent(new CustomEvent("exam-guard-violation", { detail: { count: st.count } }));
  if (last) window.dispatchEvent(new CustomEvent("exam-guard-limit"));
}

const BLOCK_KEYS = ["c", "x", "v", "u", "s", "p", "a"];
function start() {
  if (st.on) return;
  st.on = true; st.count = 0; st.away = null;
  injectStyle(); document.documentElement.classList.add("exam-guard-on"); st.undo.push(() => document.documentElement.classList.remove("exam-guard-on", "exam-guard-hidden"));

  add("div", "exam-guard-veil", "position:fixed;inset:0;z-index:99995;align-items:center;justify-content:center;flex-direction:column;gap:10px;background:rgba(8,9,16,.82);color:#fff;font-family:inherit;text-align:center;", "<div style='font-size:3rem'>🔒</div><b style='font-size:1.3rem'>الامتحان مخفي</b><span style='color:#9ca3af'>ارجع لشاشة الامتحان</span>");
  const w = add("div", "exam-guard-warn", "display:none;position:fixed;inset:0;z-index:99999;align-items:center;justify-content:center;background:rgba(0,0,0,.78);font-family:inherit;", "<div style='max-width:340px;margin:20px;padding:26px 22px;border-radius:18px;background:#14152a;border:1px solid rgba(255,255,255,.18);color:#fff;text-align:center;display:flex;flex-direction:column;gap:12px'><b style='font-size:1.25rem'></b><p style='margin:0;line-height:1.8;color:#d6d9ea'></p><button style='padding:12px;border:0;border-radius:12px;background:#7c3aed;color:#fff;font:inherit;font-weight:700;cursor:pointer'></button></div>");
  w.querySelector("button").addEventListener("click", () => { w.style.display = "none"; });
  watermark();

  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  for (const type of ["contextmenu", "copy", "cut", "paste", "dragstart"]) listen(document, type, stop, true);
  listen(document, "selectstart", (e) => { if (!isField(e.target)) e.preventDefault(); }, true);
  listen(document, "keydown", (e) => {
    const k = (e.key || "").toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (k === "f12" || (mod && e.shiftKey && ["i", "j", "c", "k"].includes(k)) || (mod && BLOCK_KEYS.includes(k) && !(k === "a" && isField(e.target)))) stop(e);
  }, true);
  listen(document, "keyup", (e) => {
    if (e.key === "PrintScreen") { try { navigator.clipboard.writeText(" "); } catch (_) {} st.away = st.away || Date.now() - MIN_AWAY_MS; back(true); }
  }, true);
  listen(window, "beforeprint", () => document.documentElement.classList.add("exam-guard-hidden"));
  listen(window, "afterprint", () => { if (st.away === null) document.documentElement.classList.remove("exam-guard-hidden"); });

  listen(document, "visibilitychange", () => (document.hidden ? leave() : back()));
  listen(window, "blur", () => { const t0 = Date.now(); st.timers.push(setTimeout(() => { if (!document.hasFocus()) leave(t0); }, 350)); });   // نحسب الغياب من لحظة الـ blur نفسها
  listen(window, "focus", () => back());
}

function stop() {
  if (!st.on) return;
  st.on = false; st.timers.forEach((t) => { clearTimeout(t); clearInterval(t); }); st.timers = [];
  st.undo.splice(0).reverse().forEach((f) => f()); st.redraw = null;
}

window.examGuard = { start, stop, get violations() { return st.count; }, set violations(v) { st.count = v || 0; }, MAX_VIOLATIONS };

// اسم الطالب للعلامة المائية (من حساب فايربيس لو متاح)
import("../firebase.js").then(({ auth }) => {
  const set = () => { const u = auth && auth.currentUser; if (u) { st.name = u.displayName || "طالب"; st.uid = u.uid || ""; if (st.redraw) st.redraw(); } };
  set(); if (auth && auth.authStateReady) auth.authStateReady().then(set).catch(() => {});
}).catch(() => {});