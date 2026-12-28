// تطبيق Firebase منفصل لولي الأمر، عشان الدخول ميخرّجش الطالب من حسابه على نفس الجهاز
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";

const app = initializeApp({
  apiKey: "AIzaSyA73OgCUyX9Vwc91Ulk1xEgdF74e_k8ZiE",
  authDomain: "madar-a2fd7.firebaseapp.com",
  projectId: "madar-a2fd7",
  appId: "1:790178291833:web:69c273b5db8bcafe8ef4a8"
}, "parent");
const auth = getAuth(app);
export const db = getFirestore(app);
export async function parentSignIn() {
  await auth.authStateReady();
  return auth.currentUser || (await signInAnonymously(auth)).user;
}