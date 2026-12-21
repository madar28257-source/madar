// قوائم المواد (نفس أسماء الداشبورد بالظبط) + اختيار السنة/المسار/المادة للأدمن
const SCI = ["اللغة العربية", "اللغة الأجنبية الأولى", "الرياضيات", "التاريخ", "الكيمياء", "الفيزياء", "التربية الدينية", "اللغة الأجنبية الثانية"];
const FIN = "الثقافة المالية", L1 = "اللغة الأجنبية الأولى", AR = "اللغة العربية", HI = "التاريخ";
export const SUBJECTS = {
  "3-prep": [AR, "اللغة الإنجليزية", "الرياضيات", "الدراسات الاجتماعية", "العلوم", "التربية الدينية", "الكمبيوتر"],
  "1-sec": [AR, L1, HI, "الرياضيات", "العلوم المتكاملة", "الفلسفة والمنطق", "التربية الدينية", "اللغة الأجنبية الثانية", "البرمجة والذكاء الاصطناعي"],
  "2-sec-general": SCI,
  "2-sec-bac-medicine": [AR, L1, HI, "الفيزياء", "الرياضيات", FIN],
  "2-sec-bac-engineering": [AR, L1, HI, "الكيمياء", "البرمجة والذكاء الاصطناعي", FIN],
  "2-sec-bac-business": [AR, L1, HI, "المحاسبة", "إدارة الأعمال", FIN],
  "2-sec-bac-arts": [AR, L1, HI, "علم النفس", "اللغة الأجنبية الثانية", FIN],
};
const GRADES = [["3-prep", "الثالث الإعدادي"], ["1-sec", "الأول الثانوي"], ["2-sec-general", "الثاني الثانوي (عام)"], ["2-sec-bac", "الثاني الثانوي (بكالوريا)"]];
const TRACKS = [["medicine", "الطب"], ["engineering", "الهندسة"], ["business", "الأعمال"], ["arts", "الآداب"]];
const $ = (id) => document.getElementById(id);
const opt = (v, t, x = {}) => Object.assign(document.createElement("option"), { value: v, textContent: t }, x);

// grade/subject = ids عناصر select. allowed = ["all"] أو الصفوف المسموحة للمدرس (مثل ["2-sec"])
export function mountPicker({ grade, subject, allowed = ["all"] }) {
  const gs = $(grade), ss = $(subject);
  ["system-group", "track-group"].forEach((id) => $(id)?.remove());
  const grades = GRADES.filter(([v]) => allowed.includes("all") || allowed.includes(v.startsWith("2-sec") ? "2-sec" : v));
  gs.replaceChildren(opt("", "اختر السنة...", { disabled: true, selected: true }), ...grades.map(([v, t]) => opt(v, t)));

  const tg = document.createElement("div");
  tg.className = "input-group"; tg.style.display = "none";
  tg.innerHTML = "<label>المسار</label><select></select>";
  const ts = tg.querySelector("select");
  ts.replaceChildren(opt("", "اختر المسار..."), ...TRACKS.map(([v, t]) => opt(v, t)));
  gs.closest(".input-group").after(tg);

  const refresh = () => {
    const g = gs.value, bac = g === "2-sec-bac";
    tg.style.display = bac ? "" : "none";
    const list = !g ? [] : bac ? SUBJECTS["2-sec-bac-" + ts.value] || [] : SUBJECTS[g] || [];
    const hint = !g ? "اختر السنة أولاً" : bac && !ts.value ? "اختر المسار أولاً" : "اختر المادة...";
    ss.replaceChildren(opt("", hint, { disabled: true, selected: true }), ...list.map((s) => opt(s, s)));
  };
  gs.addEventListener("change", () => { ts.value = ""; refresh(); });
  ts.addEventListener("change", refresh);
  if (grades.length === 1) gs.value = grades[0][0];
  refresh();

  return {
    get() {
      const g = gs.value, bac = g === "2-sec-bac";
      return { gradeLevel: g.startsWith("2-sec") ? "2-sec" : g, system: g === "2-sec-general" ? "general" : bac ? "baccalaureate" : null, track: bac ? ts.value || null : null, subject: ss.value };
    },
  };
}
