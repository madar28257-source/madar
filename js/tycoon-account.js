// ==========================================
// 👤 هوية اللاعب في اللعبة = Firebase Authentication UID
// الاسم للعرض بس، ومش بيتستخدم أبدًا كمعرّف للحساب.
// ==========================================
const FIREBASE_SDK = 'https://www.gstatic.com/firebasejs/13.1.0';

const cleanName = (n) => String(n ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);

// كاش الاسم اللي بتحطه المنصة: بنقبله بس لو بتاع نفس الحساب
function cachedName(uid) {
  try {
    const c = JSON.parse(sessionStorage.getItem('madar_sidebar_user') || 'null');
    return c && c.uid === uid ? cleanName(c.name) : '';
  } catch (_) {
    return '';
  }
}

// بترجع null لو مفيش حد مسجّل دخول. بترمي خطأ لو Firebase نفسه ماتحمّلش.
export async function loadAccount() {
  const { auth, db } = await import('../firebase.js');
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) return null;
  const uid = user.uid;
  let name = cachedName(uid) || cleanName(user.displayName);
  let token = '';
  let onSwitch = null;
  let switched = null;

  async function getToken() {
    // لو الحساب اتغيّر (من تبويب تاني مثلًا) مانرجّعش توكن حساب تاني أبدًا
    if (auth.currentUser?.uid !== uid) return token;
    try {
      token = await auth.currentUser.getIdToken(); // بيتجدد لوحده لما يقرب ينتهي
    } catch (_) {}
    return token;
  }
  await getToken();

  auth.onAuthStateChanged((u) => {
    if (u?.uid === uid) return;
    switched = u ? 'other' : 'signed-out';
    onSwitch?.(switched);
  });

  if (!name) {
    import(`${FIREBASE_SDK}/firebase-firestore.js`)
      .then(async ({ doc, getDoc }) => {
        const snap = await getDoc(doc(db, 'users', uid));
        if (snap.exists()) name = cleanName(snap.data().name) || name;
      })
      .catch(() => {});
  }

  return {
    uid,
    getName: () => name || 'طالب',
    getToken,
    cachedToken: () => token,
    isStillSignedIn: () => auth.currentUser?.uid === uid,
    onAccountSwitch(cb) {
      onSwitch = cb;
      if (switched) cb(switched);
    },
  };
}
