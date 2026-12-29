// بروفايل عام (الاسم والـ XP بس) عشان زمايل الفريق، من غير تليفون ولا إيميل
import { db } from "../firebase.js";
import { doc, setDoc } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";

export async function syncProfile(uid, user) {
  if (!user || typeof user.name !== "string") return;
  try { await setDoc(doc(db, "profiles", uid), { name: user.name, xp: user.xp ?? 0 }); }
  catch (error) { console.warn("profile:", error); }
}
