import { mountPicker } from "./admin-subjects.js";
import { auth, db } from "../firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js";
import { collection, serverTimestamp, getDocs, getDoc, setDoc, doc, deleteDoc, updateDoc } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";
const esc = v => String(v ?? '').replace(/[&<>"'`]/g, c => '&#' + c.charCodeAt(0) + ';');

let allExams = [];
let allResults = [];
let currentFilter = "all";
let allowedGrades = [];
let picker = null;
let isSuperAdmin = false;

onAuthStateChanged(auth, async (user) => {
  if (user) { 
    document.getElementById("admin-name").textContent = user.displayName || "الأدمن"; 
    
    // 🔥 فلترة صلاحيات المدرس
    const cleanEmail = user.email.trim().toLowerCase();
    const adminSnap = await getDocs(collection(db, "admins"));
    adminSnap.forEach((doc) => {
        const data = doc.data();
        if (data.email && data.email.trim().toLowerCase() === cleanEmail) {
            if (data.role === 'super_admin') {
                isSuperAdmin = true;
                allowedGrades = ["all"];
            } else {
                allowedGrades = Array.isArray(data.gradeLevel) ? data.gradeLevel : [data.gradeLevel];
            }
        }
    });

    picker = mountPicker({ grade: 'exam-grade', subject: 'exam-subject', allowed: allowedGrades });
    loadData(); 
  } else { 
    window.location.href = "../index.html"; 
  }
});

// ===== مفتاح التصحيح: بعيد عن الطلاب =====
const cleanPoints = v => Math.min(100, Math.max(1, parseInt(v) || 1));
const publicQuestions = qs => qs.map(({ correct, ...q }) => ({ ...q, points: cleanPoints(q.points) }));
async function writeKey(examId, qs) {
  const key = { answers: {}, mcqMax: 0, essayMax: 0 };
  for (let b = 0; b < 7; b++) key['b' + b] = [];
  qs.forEach((q, i) => {
    const p = cleanPoints(q.points);
    if (q.type !== 'mcq') { key.essayMax += p; return; }
    key.answers[i] = q.correct; key.mcqMax += p;
    for (let b = 0; b < 7; b++) if (p & (1 << b)) key['b' + b].push(String(i));
  });
  await setDoc(doc(db, "examKeys", examId), key);
  await Promise.all(qs.map((q, i) => setDoc(doc(db, "examKeys", examId, "reveal", String(i)), { correct: q.type === 'mcq' ? q.correct : -1 })));
}
// الامتحانات القديمة: ننقل الإجابة الصح من مستند الامتحان للمفتاح
async function moveOldKeys() {
  for (const exam of allExams) {
    if (!Array.isArray(exam.questions) || !exam.questions.some(q => q.type === 'mcq' && Number.isInteger(q.correct))) continue;
    try {
      await writeKey(exam.id, exam.questions);
      const questions = publicQuestions(exam.questions);
      await updateDoc(doc(db, "exams", exam.id), { questions });
      exam.questions = questions;
    } catch (error) { console.warn("key migration:", exam.id, error); }
  }
}

// تحميل البيانات
async function loadData() {
  try {
    const examsSnap = await getDocs(collection(db, "exams"));
    const resultsSnap = await getDocs(collection(db, "results"));
    allExams = examsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    allResults = resultsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    await moveOldKeys();
    renderExams(currentFilter);
  } catch (error) { console.error(error); }
}

// عرض الامتحانات
function renderExams(gradeFilter) {
  const container = document.getElementById("exams-container");
  container.innerHTML = "";

  let filtered = gradeFilter === "all" ? allExams : allExams.filter(e => e.gradeLevel === gradeFilter);

  // لو مش سوبر أدمن، يشوف امتحاناته هو بس
  if (!isSuperAdmin) {
      filtered = filtered.filter(e => allowedGrades.includes(e.gradeLevel));
      // إخفاء التابات التانية
      document.querySelectorAll('.tab-btn').forEach(btn => {
          if (btn.dataset.grade !== 'all' && !allowedGrades.includes(btn.dataset.grade)) btn.style.display = 'none';
      });
  }

  if (filtered.length === 0) {
    container.innerHTML = `<p style="color:var(--text-muted); text-align:center; grid-column:1/-1;">لا توجد امتحانات في هذا الصف.</p>`;
    return;
  }

  const gradeNames = { "1-prep": "أولى إعدادي", "2-prep": "تانية إعدادي", "3-prep": "تالتة إعدادي", "1-sec": "أولى ثانوي", "2-sec": "تانية ثانوي" };

  filtered.forEach(exam => {
    const examResults = allResults.filter(r => r.examId === exam.id);
    const card = document.createElement("div");
    card.className = "exam-manage-card";
    card.innerHTML = `
      <h3>${esc(exam.title)}</h3>
      <div class="meta">
        <span class="badge">${esc(exam.subject)}</span>
        <span class="badge" style="background:rgba(245,158,11,0.1); color:#f59e0b;">${gradeNames[exam.gradeLevel] || exam.gradeLevel}</span>
        <span class="badge students">${examResults.length} طالب امتحن</span>
      </div>
      <div class="card-actions">
        <button class="btn-manage" onclick="editExam('${exam.id}')">تعديل</button>
        <button class="btn-manage" onclick="manageExam('${exam.id}')">إدارة الامتحان</button>
        <button class="btn-delete-exam" data-n="${esc(exam.title)}" onclick="deleteExam('${exam.id}', this.dataset.n)">مسح</button>
      </div>
    `;
    container.appendChild(card);
  });
}

// (باقي كود الإدارة والمسح وإضافة السؤال زي ما هو من الرسالة اللي فاتت)
window.manageExam = (examId) => {
  const exam = allExams.find(e => e.id === examId);
  const examResults = allResults.filter(r => r.examId === examId);
  if (examResults.length === 0) { Swal.fire({ icon: 'info', title: 'لا يوجد طلاب', text: 'لم يقم أي طالب بأداء هذا الامتحان بعد.', background: '#12121f', color: '#fff' }); return; }
  examResults.sort((a, b) => { if (b.score !== a.score) return b.score - a.score; return (a.timeTaken || 0) - (b.timeTaken || 0); });
  
  let tableHTML = `<div style="text-align:center; margin-bottom:15px;"><h3 style="color:#fff;">${esc(exam.title)}</h3><p style="color:var(--text-muted); font-size:0.9rem;">${esc(exam.subject)} - ${examResults.length} طالب</p></div><table class="leaderboard-table"><thead><tr><th>الترتيب</th><th>الطالب</th><th>الدرجة</th><th>الوقت</th><th>خروج</th><th>المقالي</th></tr></thead><tbody>`;
  examResults.forEach((res, index) => {
    let timeTakenStr = "غير محدد";
    if (res.timeTaken) { const mins = Math.floor(res.timeTaken / 60); const secs = res.timeTaken % 60; timeTakenStr = `${mins} دقيقة و ${secs} ثانية`; }
    tableHTML += `<tr><td class="rank">#${index + 1}</td><td>${esc(res.studentName)}</td><td class="score">${Number(res.score) || 0} / ${Number(res.totalMarks) || 0}</td><td class="time">${timeTakenStr}</td><td>${Number(res.violations) || 0}</td><td>${(res.studentAnswers || []).some(a => a.type === 'essay') ? `<button class="btn-manage" data-id="${esc(res.id)}" onclick="gradeEssays(this.dataset.id)">${res.studentAnswers.some(a => a.graded) ? 'عدّل' : 'صحّح'}</button>` : '-'}</td></tr>`;
  });
  tableHTML += `</tbody></table>`;
  Swal.fire({ html: tableHTML, width: 600, background: '#12121f', showCloseButton: true, confirmButtonText: 'إغلاق', confirmButtonColor: '#7c3aed' });
};

window.deleteExam = (id, title) => {
  Swal.fire({ title: 'تأكيد المسح', text: `هل أنت متأكد من مسح (${title})؟`, icon: 'warning', showCancelButton: true, confirmButtonColor: '#ef4444', confirmButtonText: 'نعم، امسح', cancelButtonText: 'إلغاء', background: '#12121f', color: '#fff' }).then(async (result) => {
    if (result.isConfirmed) { await deleteDoc(doc(db, "exams", id)); try { await deleteDoc(doc(db, "examKeys", id)); } catch (e) { console.warn(e); } Swal.fire({ icon: 'success', title: 'تم المسح', background: '#12121f', color: '#fff', timer: 1500, showConfirmButton: false }); loadData(); }
  });
};

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    e.target.classList.add('active');
    currentFilter = e.target.dataset.grade;
    renderExams(currentFilter);
  });
});

// فورم إضافة الامتحان (زي ما هو)
let questionCount = 0;
let editingId = null;
const container = document.getElementById("questions-container");
function addQuestionBlock() {
  questionCount++; const qId = `q-${questionCount}`; const block = document.createElement("div"); block.className = "question-block"; block.id = qId;
  block.innerHTML = `
    <div class="q-header"><h4>السؤال رقم ${questionCount}</h4><button class="btn-delete-q" onclick="deleteQuestion('${qId}')">حذف</button></div>
    <div class="form-grid" style="margin-bottom: 15px;">
      <div class="input-group"><label>نوع السؤال</label><select class="q-type" onchange="toggleQuestionType(this)"><option value="mcq">اختيار من متعدد</option><option value="essay">سؤال مقالي</option></select></div>
      <div class="input-group"><label>رابط صورة (اختياري)</label><input type="url" class="q-image" placeholder="الصق رابط الصورة هنا"></div>
    </div>
    <div class="input-group" style="margin-bottom: 15px;"><label>نص السؤال</label><input type="text" class="q-text-input" placeholder="اكتب السؤال هنا..." required></div>
    <div class="mcq-section">
      <div class="options-grid"><div class="input-group"><label>A</label><input type="text" class="q-opt1" required></div><div class="input-group"><label>B</label><input type="text" class="q-opt2" required></div><div class="input-group"><label>C</label><input type="text" class="q-opt3" required></div><div class="input-group"><label>D</label><input type="text" class="q-opt4" required></div></div>
      <div class="input-group" style="margin-top: 15px;"><label style="color: #22c55e;">الإجابة الصحيحة</label><select class="q-correct"><option value="0">A</option><option value="1">B</option><option value="2">C</option><option value="3">D</option></select></div>
    </div>
    <div class="input-group" style="margin-top: 15px;"><label>الدرجة</label><input type="number" class="q-points" value="1" min="1" required></div>
  `;
  container.appendChild(block);
}
window.toggleQuestionType = (selectEl) => { const block = selectEl.closest('.question-block'); const mcqSection = block.querySelector('.mcq-section'); if (selectEl.value === 'essay') { mcqSection.style.display = 'none'; block.querySelectorAll('.q-opt1, .q-opt2, .q-opt3, .q-opt4').forEach(input => input.required = false); } else { mcqSection.style.display = 'block'; block.querySelectorAll('.q-opt1, .q-opt2, .q-opt3, .q-opt4').forEach(input => input.required = true); } };
window.deleteQuestion = (id) => { const el = document.getElementById(id); if (el) el.remove(); };
addQuestionBlock();
document.getElementById("add-question-btn").addEventListener("click", addQuestionBlock);

// حفظ الامتحان
document.getElementById("save-exam-btn").addEventListener("click", async () => {
  const { gradeLevel: grade, system, track, subject } = picker.get();
  const title = document.getElementById("exam-title").value.trim();
  const duration = parseInt(document.getElementById("exam-duration").value);
  if (!(duration > 0)) { Swal.fire({ icon: 'warning', title: 'تنبيه', text: 'اكتب مدة الامتحان بالدقايق', background: '#12121f', color: '#fff' }); return; }

  if ((!editingId && (!grade || !subject)) || !title) { Swal.fire({ icon: 'warning', title: 'تنبيه', text: 'اختر السنة، المادة، والعنوان', background: '#12121f', color: '#fff' }); return; }
  
  // (باقي كود الحفظ زي ما هو)
  const questionBlocks = document.querySelectorAll(".question-block");
  const questions = []; let totalMarks = 0; let isValid = true;
  questionBlocks.forEach(block => {
    const type = block.querySelector(".q-type").value; const imageUrl = block.querySelector(".q-image").value.trim(); const qText = block.querySelector(".q-text-input").value.trim(); const points = cleanPoints(block.querySelector(".q-points").value);
    let qData = { text: qText, type: type, imageUrl: imageUrl || null, points: points };
    if (type === 'mcq') {
        const opt1 = block.querySelector(".q-opt1").value.trim(); const opt2 = block.querySelector(".q-opt2").value.trim(); const opt3 = block.querySelector(".q-opt3").value.trim(); const opt4 = block.querySelector(".q-opt4").value.trim(); const correct = parseInt(block.querySelector(".q-correct").value);
        if (!qText || !opt1 || !opt2 || !opt3 || !opt4 || !Number.isInteger(correct)) { isValid = false; return; }
        qData.options = [opt1, opt2, opt3, opt4]; qData.correct = correct;
    } else { if (!qText) { isValid = false; return; } qData.options = []; qData.correct = null; }
    totalMarks += points; questions.push(qData);
  });
  if (!isValid || !questions.length) { Swal.fire({ icon: 'error', title: 'خطأ', text: 'تأكد من ملء جميع بيانات الأسئلة المطلوبة', background: '#12121f', color: '#fff' }); return; }

  const btn = document.getElementById("save-exam-btn"); btn.disabled = true; btn.textContent = "جاري الحفظ...";
  try {
    const examRef = editingId ? doc(db, "exams", editingId) : doc(collection(db, "exams"));
    const shown = publicQuestions(questions);   // من غير الإجابة الصح
    if (editingId) await updateDoc(examRef, { title, duration, totalMarks, questions: shown });
    else await setDoc(examRef, { gradeLevel: grade, system: system, track: track, subject: subject, title: title, duration: duration, totalMarks: totalMarks, questions: shown, createdAt: serverTimestamp() });
    await writeKey(examRef.id, questions);
    Swal.fire({ icon: 'success', title: 'تم الحفظ!', text: 'الامتحان متاح للطلاب الآن.', background: '#12121f', color: '#fff' });
    document.getElementById("exam-subject").value = ""; document.getElementById("exam-title").value = ""; container.innerHTML = ""; questionCount = 0; editingId = null; addQuestionBlock(); loadData();
  } catch (error) { console.error(error); Swal.fire({ icon: 'error', title: 'خطأ', text: 'حدثت مشكلة أثناء الحفظ.', background: '#12121f', color: '#fff' }); } finally { btn.disabled = false; btn.textContent = editingId ? "حفظ التعديلات" : "حفظ الامتحان في قاعدة البيانات"; }
});
// ====== تعديل امتحان ======
window.editExam = async (id) => {
  const exam = allExams.find(e => e.id === id);
  let correct = {};
  try { const key = await getDoc(doc(db, "examKeys", id)); if (key.exists()) correct = key.data().answers || {}; }
  catch (error) { console.warn(error); }
  editingId = id;
  document.getElementById("exam-title").value = exam.title;
  document.getElementById("exam-duration").value = exam.duration;
  container.innerHTML = ""; questionCount = 0;
  exam.questions.forEach((q, qi) => {
    addQuestionBlock();
    const b = container.lastElementChild, set = (sel, v) => { b.querySelector(sel).value = v ?? ""; };
    set(".q-type", q.type); toggleQuestionType(b.querySelector(".q-type"));
    set(".q-image", q.imageUrl); set(".q-text-input", q.text); set(".q-points", q.points);
    if (q.type === "mcq") { q.options.forEach((o, i) => set(`.q-opt${i + 1}`, o)); set(".q-correct", String(correct[qi] ?? q.correct ?? "")); }
  });
  document.getElementById("save-exam-btn").textContent = "حفظ التعديلات";
  document.getElementById("exam-title").scrollIntoView({ behavior: "smooth", block: "center" });
  Swal.fire({ icon: 'info', title: 'وضع التعديل', text: 'السنة والمادة مبيتغيروش، ونتايج اللي حلوا قبل كده بتفضل زي ما هي. للإلغاء حدّث الصفحة.', background: '#12121f', color: '#fff' });
};

// ====== تصحيح المقالي ======
window.gradeEssays = async (resultId) => {
  const res = allResults.find(r => r.id === resultId);
  const essays = res.studentAnswers.map((a, i) => ({ a, i })).filter(x => x.a.type === 'essay');
  const html = essays.map(({ a, i }) => `<div style="text-align:right;margin-bottom:14px;color:#fff"><b>${esc(a.questionText)}</b><p style="color:#94a3b8">${esc(a.studentAnswer)}</p>${a.aiReason ? `<p style="color:#a78bfa;font-size:.85rem">تصحيح آلي: ${esc(a.aiReason)}</p>` : ''}الدرجة من ${Number(a.maxPoints) || 0}: <input type="number" id="g${i}" min="0" max="${Number(a.maxPoints) || 0}" value="${a.graded ? Number(a.pointsEarned) || 0 : ''}" style="width:80px;padding:6px"></div>`).join('');
  const { value } = await Swal.fire({ title: 'تصحيح المقالي', html, showCancelButton: true, confirmButtonText: 'حفظ', cancelButtonText: 'إلغاء', background: '#12121f', color: '#fff',
    preConfirm: () => {
      const marks = essays.map(({ a, i }) => [i, document.getElementById('g' + i).value, Number(a.maxPoints)]);
      if (marks.some(([, v, max]) => v === '' || v < 0 || v > max)) { Swal.showValidationMessage('اكتب درجة صحيحة لكل سؤال'); return false; }
      return marks;
    } });
  if (!value) return;
  const answers = res.studentAnswers.map(a => ({ ...a }));
  value.forEach(([i, v]) => { answers[i].pointsEarned = Number(v); answers[i].graded = true; });
  const counted = answers.filter(a => a.type !== 'essay' || a.graded);
  const score = counted.reduce((s, a) => s + (Number(a.pointsEarned) || 0), 0);
  const totalMarks = counted.reduce((s, a) => s + (Number(a.maxPoints) || 0), 0);
  const update = { studentAnswers: answers, score, totalMarks, percentage: totalMarks ? Math.round(score / totalMarks * 100) : 0 };
  try {
    await updateDoc(doc(db, "results", resultId), update);
    Object.assign(res, update);
    manageExam(res.examId);
  } catch (error) { console.error(error); Swal.fire({ icon: 'error', title: 'الدرجة متحفظتش', text: 'اتأكد إنك نشرت قواعد Firestore الجديدة.', background: '#12121f', color: '#fff' }); }
};