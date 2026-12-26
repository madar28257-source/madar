import { auth, db } from "../firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js";
import { collection, getDocs, setDoc, deleteDoc, doc, query, where } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";
const esc = v => String(v ?? '').replace(/[&<>"'`]/g, c => '&#' + c.charCodeAt(0) + ';');

onAuthStateChanged(auth, async (user) => {
  if (user) {
    document.getElementById("admin-name").textContent = user.displayName || "الأدمن";
    const cleanEmail = user.email.trim().toLowerCase();

    // 🔥 حل الطوارئ: إنت (mohamed7) هتخش علطول
    if (cleanEmail === "mohamed7@gmail.com") {
        document.getElementById("admins-tab").style.display = "flex";
        loadAdmins();
        return; // وقف هنا ومتطلعش بره
    }

    // لو حد تاني، نشوف هو super_admin ولا لأ
    try {
        const adminSnap = await getDocs(collection(db, "admins"));
        let isSuper = false;
        adminSnap.forEach((doc) => {
            const data = doc.data();
            if (data.email && data.email.trim().toLowerCase() === cleanEmail && data.role && data.role.trim() === 'super_admin') {
                isSuper = true;
            }
        });

        if (isSuper) {
            document.getElementById("admins-tab").style.display = "flex";
            loadAdmins();
        } else {
            Swal.fire({ icon: 'error', title: 'ممنوع الدخول', text: 'هذه الصفحة مخصصة للمدير العام فقط.', background: '#12121f', color: '#fff' })
            .then(() => window.location.href = "admin.html");
        }
    } catch (error) {
        window.location.href = "admin.html";
    }
  } else {
    window.location.href = "../index.html";
  }
});

// تحويل الأدمنز القدام (رقم مستند عشوائي) لرقم = الإيميل. بيتعمل تلقائيًا مرة واحدة لما المدير العام يفتح الصفحة
async function migrateAdminIds(snap) {
  let changed = false;
  for (const d of snap.docs) {
    const data = d.data(), mail = String(data.email || "").trim().toLowerCase();
    if (mail && d.id !== mail) {
      await setDoc(doc(db, "admins", mail), { ...data, email: mail, role: String(data.role || "").trim() });
      await deleteDoc(doc(db, "admins", d.id));
      changed = true;
    }
  }
  return changed;
}

async function loadAdmins() {
  const tbody = document.getElementById("admins-table-body");
  try {
    let snap = await getDocs(collection(db, "admins"));
    try { if (await migrateAdminIds(snap)) snap = await getDocs(collection(db, "admins")); } catch (e) { console.warn("migrate admins:", e); }
    tbody.innerHTML = "";
    
    const roleNames = { "super_admin": "مدير عام", "sub_admin": "مدرس" };
    const gradeNames = { "1-prep": "أولى إعدادي", "2-prep": "تانية إعدادي", "3-prep": "تالتة إعدادي", "1-sec": "أولى ثانوي", "2-sec": "تانية ثانوي", "all": "الكل" };

    snap.forEach((docSnap) => {
      const data = docSnap.data();
      let gradesText = Array.isArray(data.gradeLevel) ? data.gradeLevel.map(g => gradeNames[g] || g).join(" و ") : (gradeNames[data.gradeLevel] || data.gradeLevel || "غير محدد");

      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td class="student-name" style="direction: ltr; text-align: right;">${esc(data.email)}</td>
        <td><span class="subject-badge">${roleNames[data.role] || data.role}</span></td>
        <td>${gradesText}</td>
        <td><button class="btn-action" style="background: rgba(239, 68, 68, 0.1); color: #ef4444; border-color: rgba(239, 68, 68, 0.3);" data-n="${esc(data.email)}" onclick="deleteAdmin('${docSnap.id}', this.dataset.n)">مسح</button></td>
      `;
      tbody.appendChild(tr);
    });
  } catch (error) {
    console.error(error);
  }
}

document.getElementById("add-admin-btn").addEventListener("click", async () => {
  const email = document.getElementById("new-admin-email").value.trim();
  const role = document.getElementById("new-admin-role").value;
  const grade = document.getElementById("new-admin-grade").value;

  if (!email) {
    Swal.fire({ icon: 'warning', title: 'تنبيه', text: 'اكتب الإيميل الأول', background: '#12121f', color: '#fff' });
    return;
  }

  const btn = document.getElementById("add-admin-btn");
  btn.disabled = true; btn.textContent = "جاري الإضافة...";

  try {
    // رقم المستند = الإيميل بحروف صغيرة (قواعد Firestore بتتعرّف على الأدمن من كده)
    const key = email.trim().toLowerCase();
    await setDoc(doc(db, "admins", key), {
      email: key,
      role: role,
      gradeLevel: role === 'super_admin' ? "all" : [grade]
    });

    Swal.fire({ icon: 'success', title: 'تمت الإضافة', text: 'تم إضافة الأدمن بنجاح.', background: '#12121f', color: '#fff' });
    document.getElementById("new-admin-email").value = "";
    loadAdmins();

  } catch (error) {
    console.error(error);
    Swal.fire({ icon: 'error', title: 'خطأ', text: 'حدثت مشكلة.', background: '#12121f', color: '#fff' });
  } finally {
    btn.disabled = false; btn.textContent = "إضافة الحساب";
  }
});

window.deleteAdmin = (id, email) => {
  Swal.fire({
    title: 'تأكيد المسح', text: `هل تريد إزالة صلاحيات الأدمن من (${email})؟`, icon: 'warning',
    showCancelButton: true, confirmButtonColor: '#ef4444', confirmButtonText: 'نعم، امسح', cancelButtonText: 'إلغاء', background: '#12121f', color: '#fff'
  }).then(async (result) => {
    if (result.isConfirmed) {
      await deleteDoc(doc(db, "admins", id));
      Swal.fire({ icon: 'success', title: 'تم المسح', background: '#12121f', color: '#fff' });
      loadAdmins();
    }
  });
};