// ==========================================
// 💾 حفظ التايكون لكل حساب (UID): نسخة على الجهاز + نسخة سحابية في Realtime Database
//
// - الجهاز:  madar_tycoon_save_v2:<uid>  = { save, baseRev, session }
// - السحابة: tycoonSaves/<uid>           = { save (نص JSON), rev, session, writer }
//
// تعدد الأجهزة: الحساب الواحد له "جلسة لعب" واحدة نشطة. أحدث جهاز/تبويب يفتح اللعبة
// بياخدها، والقديم بيقف عن الحفظ، فمفيش جهازين بيكتبوا فوق بعض.
//
// الحفظ القديم المشترك (madar_tycoon_save_v1) مابيتمسحش، وبيتنقل لحساب واحد بس بعد تأكيد اللاعب.
// ==========================================
export const LEGACY_SAVE_KEY = 'madar_tycoon_save_v1';
const RECORD_PREFIX = 'madar_tycoon_save_v2:';
const BACKUP_PREFIX = 'madar_tycoon_backup:';
const SESSION_PREFIX = 'madar_tycoon_session:';
const LEGACY_OWNER_KEY = 'madar_tycoon_legacy_owner_v1';
const LEGACY_DECLINED_KEY = 'madar_tycoon_legacy_declined_v1';

export function newSessionId() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => (b % 36).toString(36)).join('');
}

export function createSaveStore({ uid, dbUrl, getToken, cachedToken, storage, fetchImpl, sessionId = newSessionId() }) {
  if (!uid) throw new Error('uid required');
  const store = storage || window.localStorage;
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  const recordKey = RECORD_PREFIX + uid;

  let record = null; // { save, baseRev, session, fromLegacy }
  let cloud = 'unknown'; // 'ok' | 'offline' | 'denied'
  let claimed = false; // هل الجلسة دي هي صاحبة النسخة السحابية؟
  let dirty = false;
  let frozen = false;
  let busy = null;
  let lostCb = null;

  const readJSON = (key) => {
    try {
      return JSON.parse(store.getItem(key) || 'null');
    } catch (_) {
      return null;
    }
  };
  const writeRaw = (key, value) => {
    try {
      store.setItem(key, value);
      return true;
    } catch (_) {
      return false;
    }
  };

  async function request(path, { method = 'GET', body, keepalive = false, token } = {}) {
    const auth = token ?? (await getToken());
    const url = `${dbUrl}/tycoonSaves/${uid}${path}.json${auth ? `?auth=${encodeURIComponent(auth)}` : ''}`;
    try {
      const res = await doFetch(url, {
        method,
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        keepalive,
      });
      const data = res.ok ? await res.json().catch(() => null) : null;
      return { ok: res.ok, status: res.status, data };
    } catch (_) {
      return { ok: false, status: 0, data: null };
    }
  }

  const cloudStateOf = (res) => (res.ok ? 'ok' : res.status === 401 || res.status === 403 ? 'denied' : 'offline');

  function parseCloudSave(node) {
    try {
      const s = JSON.parse(node?.save || 'null');
      return s && typeof s === 'object' ? s : null;
    } catch (_) {
      return null;
    }
  }

  function persistLocal() {
    if (record) writeRaw(recordKey, JSON.stringify(record));
  }

  function lose(reason) {
    if (frozen) return;
    frozen = true;
    lostCb?.(reason);
  }

  // تبويب تاني على نفس المتصفح أخد الجلسة؟
  function takenLocally() {
    try {
      const s = store.getItem(SESSION_PREFIX + uid);
      return Boolean(s) && s !== sessionId;
    } catch (_) {
      return false;
    }
  }

  async function claimCloud() {
    const res = await request('', { method: 'PATCH', body: { session: sessionId, writer: sessionId } });
    cloud = cloudStateOf(res);
    claimed = res.ok;
    return claimed;
  }

  // يحدد أحدث نسخة لهذا الحساب بس، ويحجز الجلسة. مابيرجعش أبدًا حفظ حساب تاني.
  async function load() {
    const local = readJSON(recordKey);
    const res = await request('');
    cloud = cloudStateOf(res);
    const node = res.ok ? res.data : null;
    const remote = parseCloudSave(node);
    let source = 'none';

    if (remote) {
      const rev = Number(node.rev) || 0;
      // النسخة المحلية تكسب لو آخر كتابة في السحابة كانت من الجلسة بتاعتها، أو السحابة ماتغيّرتش من آخر مزامنة
      const localWins = local?.save && (node.writer === local.session || rev <= (Number(local.baseRev) || 0));
      if (localWins) {
        record = { save: local.save, baseRev: rev, session: sessionId };
        source = 'local';
        dirty = true;
      } else {
        if (local?.save) writeRaw(BACKUP_PREFIX + uid, JSON.stringify(local));
        // حفظ قديم اتنقل أوفلاين وطلع إن الحساب له نسخة سحابية: نرجّع القديم متاح لصاحبه
        if (local?.fromLegacy && readRawOwner() === uid) store.removeItem(LEGACY_OWNER_KEY);
        record = { save: remote, baseRev: rev, session: sessionId };
        source = 'cloud';
      }
    } else if (local?.save) {
      record = { ...local, session: sessionId };
      source = 'local';
      dirty = true;
    }

    writeRaw(SESSION_PREFIX + uid, sessionId);
    persistLocal();
    if (cloud === 'ok') await claimCloud();
    return { save: record?.save || null, source, cloud };
  }

  function readRawOwner() {
    try {
      return store.getItem(LEGACY_OWNER_KEY);
    } catch (_) {
      return null;
    }
  }

  // الحفظ القديم المتاح للنقل لهذا الحساب (أو null)
  function legacyCandidate() {
    if (record?.save) return null;
    if (readRawOwner()) return null; // اتنقل لحساب قبل كده
    if ((readJSON(LEGACY_DECLINED_KEY) || []).includes(uid)) return null;
    const legacy = readJSON(LEGACY_SAVE_KEY);
    return legacy && typeof legacy === 'object' ? legacy : null;
  }

  function adoptLegacy() {
    const legacy = legacyCandidate();
    if (!legacy) return null;
    writeRaw(LEGACY_OWNER_KEY, uid);
    record = { save: legacy, baseRev: 0, session: sessionId, fromLegacy: true };
    dirty = true;
    persistLocal();
    return legacy;
  }

  function declineLegacy() {
    const list = readJSON(LEGACY_DECLINED_KEY) || [];
    if (!list.includes(uid)) writeRaw(LEGACY_DECLINED_KEY, JSON.stringify([...list, uid]));
  }

  // حفظ فوري على الجهاز. الرفع للسحابة بيتم مع flush()
  function write(save) {
    if (frozen) return false;
    if (takenLocally()) {
      lose('other-session');
      return false;
    }
    const text = JSON.stringify(save);
    if (!record || JSON.stringify(record.save) !== text) dirty = true;
    record = { save: JSON.parse(text), baseRev: record?.baseRev || 0, session: sessionId, ...(record?.fromLegacy ? { fromLegacy: true } : {}) };
    persistLocal();
    return true;
  }

  async function push() {
    if (frozen || !record?.save) return false;
    if (takenLocally()) {
      lose('other-session');
      return false;
    }
    if (!claimed) {
      // ماقدرناش نقرأ السحابة وقت الفتح: لازم نتأكد إن مفيش نسخة أحدث قبل أي كتابة
      const res = await request('');
      cloud = cloudStateOf(res);
      if (!res.ok) return false;
      if (parseCloudSave(res.data) && (Number(res.data.rev) || 0) > (record.baseRev || 0)) {
        lose('newer-cloud');
        return false;
      }
      if (!(await claimCloud())) return false;
    } else {
      const s = await request('/session');
      cloud = cloudStateOf(s);
      if (!s.ok) return false;
      if (s.data && s.data !== sessionId) {
        lose('other-session');
        return false;
      }
    }
    if (!dirty) return true;
    dirty = false;
    const res = await request('', { method: 'PATCH', body: patchBody() });
    if (!res.ok) {
      dirty = true;
      cloud = cloudStateOf(res);
      if (cloud === 'denied') {
        // القواعد بترفض كتابة جلسة قديمة
        const s = await request('/session');
        if (s.ok && s.data && s.data !== sessionId) lose('other-session');
      }
      return false;
    }
    cloud = 'ok';
    let rev = Number(res.data?.rev);
    if (!rev) rev = Number((await request('/rev')).data) || 0;
    if (rev && record) {
      record.baseRev = rev;
      delete record.fromLegacy;
      if (!frozen && !takenLocally()) persistLocal();
    }
    return true;
  }

  const patchBody = () => ({ save: JSON.stringify(record.save), rev: { '.sv': 'timestamp' }, writer: sessionId });

  function flush() {
    if (!busy) {
      busy = push().finally(() => {
        busy = null;
      });
    }
    return busy;
  }

  // عند قفل الصفحة: طلب واحد keepalive من غير انتظار
  function flushOnExit() {
    if (frozen || !claimed || !dirty || !record?.save || takenLocally()) return;
    const token = cachedToken?.() || '';
    dirty = false;
    request('', { method: 'PATCH', body: patchBody(), keepalive: true, token }).then((r) => {
      if (!r.ok) dirty = true;
    });
  }

  return {
    sessionId,
    load,
    legacyCandidate,
    adoptLegacy,
    declineLegacy,
    write,
    flush,
    flushOnExit,
    freeze() {
      frozen = true;
    },
    isFrozen: () => frozen,
    cloudState: () => cloud,
    onLost(cb) {
      lostCb = cb;
    },
  };
}
