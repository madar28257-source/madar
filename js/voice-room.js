// ============ صوت جماعي للغرف الخاصة بالكود بس (WebRTC) ============
// - زرار الصوت بيظهر في الغرف بالكود (room_XXXX) بس، ومش بيظهر في العوالم العامة.
// - المايك مقفول لحد ما اللاعب يفتحه بنفسه: مفيش طلب صلاحية ولا تسجيل قبل كده، واللاعب يقدر يسمع بس.
// - الصوت بيروح من جهاز لجهاز مباشرة (مش بيتسجّل ومش بيعدّي على سيرفر)، وFirebase بيوصّل رسايل الاتصال بس.
// - أقصى عدد في الصوت 6 أشخاص (كل واحد متوصّل بالباقيين).
const ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  // لو عندك سيرفر TURN ضيفه هنا (بيزوّد نسبة نجاح الاتصال على شبكات الموبايل):
  // { urls: 'turn:YOUR_HOST:3478', username: 'USER', credential: 'PASSWORD' },
];
const MAX_VOICE = 6;
const STALE_MS = 12000;
const PURGE_MS = 60000;
const SIGNAL_POLL_MS = 700;
const MEMBER_POLL_MS = 3000;
const SPEAK_POLL_MS = 200;
const PEER_ID_RE = /^p_[a-z0-9]{6,12}$/;
const isRoom = (id) => typeof id === 'string' && /^room_[A-Z0-9]{3,8}$/.test(id);

export function createVoiceChat({ dbUrl, peerId, getWorldId, getPlayerName, onToast }) {
  const toast = (m) => {
    try {
      onToast?.(m);
    } catch (_) {}
  };
  let world = getWorldId();
  let joined = false;
  let micOn = false;
  let micStream = null;
  let micTrack = null;
  let audioCtx = null;
  let silentStream = null;
  let silentTrack = null;
  let localAnalyser = null;
  let myJoinedAt = 0;
  let panelOpen = false;
  let needGesture = false;
  let members = new Map();
  const conns = new Map();
  const retryAt = new Map();
  const earlyIce = new Map(); // ICE وصلت قبل العرض (ترتيب الوصول على السيرفر مش مضمون)
  const seenKeys = new Set();
  let signalsBusy = false;
  const timers = { members: 0, signals: 0, beat: 0, speak: 0 };

  const base = (w = world) => `${dbUrl}/worlds/${w}/voice`;
  async function api(path, method = 'GET', body, extra = {}) {
    try {
      const res = await fetch(`${base(extra.world)}${path}`, {
        method,
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        keepalive: extra.keepalive,
      });
      let data = null;
      if (method === 'GET' && res.ok) data = await res.json();
      return { ok: res.ok, status: res.status, data };
    } catch (_) {
      return { ok: false, status: 0, data: null };
    }
  }
  const signal = (to, type, data) => api(`/signals/${to}.json`, 'POST', { from: peerId, type, data: JSON.stringify(data) });

  // ---------- واجهة ----------
  let btn = null;
  let pill = null;
  let panel = null;
  let listEl = null;
  let statusEl = null;
  let joinBtn = null;
  let micBtn = null;
  let pillMic = null;
  let pillCount = null;

  const setClass = (node, cls, on) => {
    if (!node || !node.classList) return;
    if (on) node.classList.add(cls);
    else node.classList.remove(cls);
  };

  function el(tag, props = {}, kids = []) {
    const e = document.createElement(tag);
    Object.assign(e, props);
    for (const k of kids) e.appendChild(k);
    return e;
  }

  function buildUI() {
    if (document.getElementById('vc-panel')) return;
    const style = document.createElement('style');
    style.textContent = `
      @media (max-width: 820px) { #voice-btn .lbl { display: none; } }
      #voice-btn.joined { outline: 2px solid #22c55e; }
      #voice-btn .dot { display: none; width: 8px; height: 8px; border-radius: 50%; background: #ef4444; margin-inline-start: 4px; }
      #voice-btn.mic .dot { display: inline-block; }
      #vc-pill { position: fixed; bottom: 14px; left: 50%; transform: translateX(-50%); z-index: 9990; display: none; align-items: center; gap: 8px; padding: 6px 10px; border-radius: 999px; background: rgba(15, 23, 42, 0.92); border: 1px solid rgba(148, 163, 184, 0.3); color: #e2e8f0; font-family: Tahoma, Arial, sans-serif; font-size: 0.85rem; }
      #vc-pill.show { display: flex; }
      #vc-pill button, #vc-panel button { background: #334155; color: #e2e8f0; border: 0; border-radius: 9px; padding: 6px 12px; font-family: inherit; cursor: pointer; }
      #vc-pill button.on, #vc-panel button.on { background: #16a34a; }
      #vc-panel { position: fixed; inset: 0; z-index: 10060; display: none; align-items: center; justify-content: center; background: rgba(2, 6, 23, 0.64); }
      #vc-panel.open { display: flex; }
      #vc-panel .vc-card { width: min(420px, 94vw); max-height: 92vh; overflow-y: auto; box-sizing: border-box; background: #0f172a; color: #e2e8f0; border: 1px solid rgba(148, 163, 184, 0.28); border-radius: 18px; padding: 12px 14px; font-family: Tahoma, Arial, sans-serif; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5); }
      #vc-panel .vc-head { display: flex; align-items: center; justify-content: space-between; font-size: 1.05rem; }
      #vc-panel .vc-x { background: transparent !important; color: #94a3b8 !important; font-size: 1.2rem; }
      #vc-panel .vc-note { margin: 8px 0; padding: 8px 10px; border-radius: 10px; background: rgba(56, 189, 248, 0.12); font-size: 0.82rem; line-height: 1.6; }
      #vc-panel .vc-status { margin: 6px 0; color: #94a3b8; font-size: 0.8rem; }
      #vc-panel .vc-actions { display: flex; gap: 8px; margin: 8px 0; }
      #vc-panel .vc-list { display: flex; flex-direction: column; gap: 5px; }
      #vc-panel .vc-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 9px; border-radius: 10px; background: #1e293b; font-size: 0.88rem; }
      #vc-panel .vc-state { margin-inline-start: auto; font-size: 0.75rem; color: #94a3b8; }
      #vc-panel .vc-speak { color: #22c55e; }
    `;
    document.head.appendChild(style);

    btn = el('button', { id: 'voice-btn', type: 'button', className: 'madar-btn' });
    btn.innerHTML = '🎤<span class="lbl"> صوت</span><span class="dot"></span>';
    btn.style.display = 'none';
    const exit = document.getElementById('exit-game-btn');
    if (exit && exit.parentNode) exit.parentNode.insertBefore(btn, exit);
    else document.body.appendChild(btn);
    btn.addEventListener('click', openPanel);

    pillMic = el('button', { type: 'button' });
    pillCount = el('span');
    const pillOpen = el('button', { type: 'button' });
    pillOpen.textContent = 'الصوت';
    pillOpen.addEventListener('click', openPanel);
    pillMic.addEventListener('click', () => setMic(!micOn));
    pill = el('div', { id: 'vc-pill' }, [pillMic, pillCount, pillOpen]);
    document.body.appendChild(pill);

    const close = el('button', { type: 'button', className: 'vc-x' });
    close.textContent = '✕';
    close.addEventListener('click', closePanel);
    const title = el('b');
    title.textContent = '🎤 صوت الغرفة';
    const head = el('div', { className: 'vc-head' }, [title, close]);
    const note = el('div', { className: 'vc-note' });
    note.textContent = 'الصوت بيتسمع لكل اللي في الغرفة (حد أقصى 6). المايك بيبدأ مقفول ومحدش بيسمعك لحد ما تفتحه بنفسك. الصوت بيروح من جهاز لجهاز ومش بيتسجّل. يفضّل سماعة عشان مفيش صدى.';
    statusEl = el('div', { className: 'vc-status' });
    joinBtn = el('button', { type: 'button', className: 'on' });
    joinBtn.addEventListener('click', () => (joined ? leaveVoice() : joinVoice()));
    micBtn = el('button', { type: 'button' });
    micBtn.addEventListener('click', () => setMic(!micOn));
    const actions = el('div', { className: 'vc-actions' }, [joinBtn, micBtn]);
    listEl = el('div', { className: 'vc-list' });
    const card = el('div', { className: 'vc-card' }, [head, note, statusEl, actions, listEl]);
    card.setAttribute('dir', 'rtl');
    panel = el('div', { id: 'vc-panel' }, [card]);
    panel.addEventListener('click', (e) => {
      if (e.target === panel) closePanel();
    });
    document.body.appendChild(panel);
    renderUI();
  }

  function renderUI() {
    if (!btn) return;
    const inRoom = isRoom(world);
    btn.style.display = inRoom ? '' : 'none';
    setClass(btn, 'joined', joined);
    setClass(btn, 'mic', micOn);
    setClass(pill, 'show', joined && inRoom);
    if (!inRoom && panelOpen) closePanel();
    pillMic.textContent = micOn ? '🎤 مفتوح' : '🔇 مقفول';
    pillMic.className = micOn ? 'on' : '';
    pillCount.textContent = `👥 ${members.size || (joined ? 1 : 0)}`;
    if (!panelOpen) return;
    const live = [...members.values()];
    statusEl.textContent = joined
      ? `أنت في الصوت — ${live.length}/${MAX_VOICE}${needGesture ? ' — اضغط في أي مكان عشان الصوت يشتغل' : ''}`
      : live.length
        ? `${live.length} في الصوت دلوقتي`
        : 'مفيش حد في الصوت دلوقتي';
    joinBtn.textContent = joined ? 'اطلع من الصوت' : 'ادخل الصوت (سماع)';
    joinBtn.className = joined ? '' : 'on';
    micBtn.style.display = joined ? '' : 'none';
    micBtn.textContent = micOn ? '🎤 اقفل المايك' : '🎤 افتح المايك';
    micBtn.className = micOn ? 'on' : '';
    if (listEl.replaceChildren) listEl.replaceChildren();
    else while (listEl.children && listEl.children.length) listEl.removeChild(listEl.children[0]);
    for (const m of live) {
      const me = m.id === peerId;
      const c = conns.get(m.id);
      const name = el('span');
      name.textContent = `${m.name}${me ? ' (أنت)' : ''}`;
      const speak = el('span', { className: 'vc-speak' });
      speak.textContent = (me ? micOn && localSpeaking : c && c.speaking) ? '🔊' : '';
      const state = el('span', { className: 'vc-state' });
      state.textContent = me ? (micOn ? 'المايك مفتوح' : 'مقفول') : !joined ? '' : c ? (c.state === 'connected' ? 'متوصّل' : 'بيتوصّل…') : 'بيتوصّل…';
      const row = el('div', { className: 'vc-row' }, [name, speak, state]);
      if (!me && c) {
        const mute = el('button', { type: 'button' });
        mute.textContent = c.muted ? '🔇 مكتوم' : '🔊 اكتم';
        mute.addEventListener('click', () => {
          c.muted = !c.muted;
          if (c.audioEl) c.audioEl.muted = c.muted;
          renderUI();
        });
        row.appendChild(mute);
      }
      listEl.appendChild(row);
    }
  }

  function openPanel() {
    if (!isRoom(world)) return;
    panelOpen = true;
    panel.classList.add('open');
    syncPolling();
    pollMembers();
    renderUI();
  }
  function closePanel() {
    panelOpen = false;
    panel?.classList.remove('open');
    syncPolling();
  }

  // ---------- مؤقتات ----------
  function syncPolling() {
    const wantMembers = (panelOpen || joined) && isRoom(world);
    if (wantMembers && !timers.members) timers.members = setInterval(pollMembers, MEMBER_POLL_MS);
    if (!wantMembers && timers.members) {
      clearInterval(timers.members);
      timers.members = 0;
    }
    if (joined && !timers.signals) {
      timers.signals = setInterval(pollSignals, SIGNAL_POLL_MS);
      timers.beat = setInterval(heartbeat, MEMBER_POLL_MS);
      timers.speak = setInterval(pollSpeaking, SPEAK_POLL_MS);
    }
    if (!joined && timers.signals) {
      clearInterval(timers.signals);
      clearInterval(timers.beat);
      clearInterval(timers.speak);
      timers.signals = timers.beat = timers.speak = 0;
    }
  }

  // ---------- الأعضاء ----------
  async function heartbeat() {
    if (!joined) return;
    await api(`/members/${peerId}.json`, 'PUT', {
      name: String(getPlayerName?.() || 'لاعب').slice(0, 24),
      joinedAt: myJoinedAt || { '.sv': 'timestamp' },
      updatedAt: { '.sv': 'timestamp' },
    });
  }

  async function pollMembers() {
    if (!isRoom(world)) return;
    const w = world;
    const res = await api('/members.json');
    if (!res.ok || w !== world) return;
    const obj = res.data || {};
    const stamps = Object.values(obj).map((m) => Number(m?.updatedAt) || 0);
    const mine = obj[peerId];
    const ref = Number(mine?.updatedAt) || (stamps.length ? Math.max(...stamps) : 0);
    const list = Object.entries(obj)
      .filter(([id, m]) => PEER_ID_RE.test(id) && m && typeof m === 'object')
      .map(([id, m]) => ({ id, name: String(m.name || 'لاعب').slice(0, 24), joinedAt: Number(m.joinedAt) || 0, age: Math.max(0, ref - (Number(m.updatedAt) || 0)) }));
    let purged = 0;
    for (const m of list) {
      if (m.id !== peerId && m.age >= PURGE_MS && purged < 3) {
        purged += 1;
        api(`/members/${m.id}.json`, 'DELETE');
      }
    }
    members = new Map(list.filter((m) => m.age < STALE_MS).map((m) => [m.id, m]));
    if (mine && joined) myJoinedAt = Number(mine.joinedAt) || myJoinedAt;

    if (joined && mine) {
      const order = [...members.values()].sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
      if (order.findIndex((m) => m.id === peerId) >= MAX_VOICE) {
        toast(`الصوت ممتلئ (${MAX_VOICE} أشخاص)`);
        await leaveVoice({ silent: true });
        return;
      }
    }
    if (joined) {
      for (const m of members.values()) {
        if (m.id === peerId) continue;
        const c = conns.get(m.id);
        if (c && c.joinedAt && m.joinedAt && c.joinedAt !== m.joinedAt) closeConn(m.id); // رجع تاني: نبدأ من الأول
        if (c && !c.joinedAt) c.joinedAt = m.joinedAt;
        c && (c.name = m.name);
        if (!conns.get(m.id) && peerId < m.id && Date.now() >= (retryAt.get(m.id) || 0)) {
          const nc = createConn(m.id, m.name, m.joinedAt);
          makeOffer(nc);
        }
      }
      for (const id of [...conns.keys()]) if (!members.has(id) && Date.now() - conns.get(id).createdAt > MEMBER_POLL_MS * 2) closeConn(id);
    }
    renderUI();
  }

  // ---------- مايك ----------
  function ensureAudio() {
    if (audioCtx) return audioCtx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
    const dest = audioCtx.createMediaStreamDestination();
    silentStream = dest.stream;
    silentTrack = silentStream.getAudioTracks()[0];
    return audioCtx;
  }

  let localSpeaking = false;
  function analyserFor(stream) {
    try {
      const a = audioCtx.createAnalyser();
      a.fftSize = 512;
      audioCtx.createMediaStreamSource(stream).connect(a);
      return { node: a, buf: new Uint8Array(a.fftSize) };
    } catch (_) {
      return null;
    }
  }
  function level(an) {
    an.node.getByteTimeDomainData(an.buf);
    let sum = 0;
    for (let i = 0; i < an.buf.length; i++) {
      const v = (an.buf[i] - 128) / 128;
      sum += v * v;
    }
    return Math.sqrt(sum / an.buf.length);
  }
  function pollSpeaking() {
    let changed = false;
    for (const c of conns.values()) {
      if (!c.analyser) continue;
      const s = level(c.analyser) > 0.035;
      if (s !== c.speaking) {
        c.speaking = s;
        changed = true;
      }
    }
    if (localAnalyser) {
      const s = micOn && level(localAnalyser) > 0.035;
      if (s !== localSpeaking) {
        localSpeaking = s;
        changed = true;
      }
    }
    if (changed && panelOpen) renderUI();
  }

  function stopMic() {
    if (micStream) for (const t of micStream.getTracks()) t.stop();
    micStream = null;
    micTrack = null;
    localAnalyser = null;
    localSpeaking = false;
  }

  async function setMic(on) {
    if (!joined) return false;
    if (on) {
      if (micOn) return true;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
        micStream = stream;
        micTrack = stream.getAudioTracks()[0];
        micTrack.onended = () => {
          if (micOn) setMic(false);
        };
        for (const c of conns.values()) await c.sender?.replaceTrack(micTrack).catch(() => {});
        micOn = true;
        localAnalyser = analyserFor(stream);
      } catch (_) {
        micOn = false;
        toast('المتصفح منع المايك — فعّله من إعدادات الموقع');
      }
    } else {
      micOn = false;
      for (const c of conns.values()) await c.sender?.replaceTrack(silentTrack).catch(() => {});
      stopMic();
    }
    renderUI();
    return micOn;
  }

  // ---------- الاتصالات ----------
  function createConn(otherId, name, joinedAt) {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const c = { id: otherId, pc, sender: null, audioEl: null, pending: [], joinedAt: joinedAt || 0, name: name || 'لاعب', speaking: false, muted: false, state: 'new', analyser: null, createdAt: Date.now() };
    const track = micOn && micTrack ? micTrack : silentTrack;
    c.sender = pc.addTrack(track, micOn && micStream ? micStream : silentStream);
    pc.onicecandidate = (e) => {
      if (e.candidate) signal(otherId, 'ice', e.candidate.toJSON ? e.candidate.toJSON() : e.candidate);
    };
    pc.ontrack = (e) => attachRemote(c, e.streams && e.streams[0] ? e.streams[0] : new MediaStream([e.track]));
    pc.onconnectionstatechange = () => {
      c.state = pc.connectionState;
      if (pc.connectionState === 'failed') {
        retryAt.set(otherId, Date.now() + 5000);
        closeConn(otherId);
      }
      renderUI();
    };
    conns.set(otherId, c);
    return c;
  }

  function attachRemote(c, stream) {
    if (c.audioEl) {
      c.audioEl.srcObject = stream;
      return;
    }
    const a = document.createElement('audio');
    a.autoplay = true;
    a.playsInline = true;
    a.muted = c.muted;
    a.srcObject = stream;
    a.style.display = 'none';
    document.body.appendChild(a);
    c.audioEl = a;
    const p = a.play && a.play();
    if (p && p.catch) {
      p.catch(() => {
        needGesture = true;
        const retry = () => {
          needGesture = false;
          a.play && a.play().catch(() => {});
          renderUI();
        };
        window.addEventListener('pointerdown', retry, { once: true });
        renderUI();
      });
    }
    if (audioCtx) c.analyser = analyserFor(stream);
  }

  function closeConn(id) {
    const c = conns.get(id);
    if (!c) return;
    conns.delete(id);
    try {
      c.pc.onicecandidate = null;
      c.pc.ontrack = null;
      c.pc.onconnectionstatechange = null;
      c.pc.close();
    } catch (_) {}
    if (c.audioEl) {
      c.audioEl.srcObject = null;
      c.audioEl.remove?.();
    }
    renderUI();
  }

  async function makeOffer(c) {
    try {
      const offer = await c.pc.createOffer();
      await c.pc.setLocalDescription(offer);
      await signal(c.id, 'offer', c.pc.localDescription);
    } catch (_) {
      closeConn(c.id);
    }
  }

  async function flushPending(c) {
    const items = c.pending.splice(0);
    for (const cand of items) await c.pc.addIceCandidate(cand).catch(() => {});
  }

  async function handleSignal(msg) {
    if (!msg || typeof msg !== 'object' || !PEER_ID_RE.test(String(msg.from)) || msg.from === peerId) return;
    const from = msg.from;
    let data;
    try {
      data = JSON.parse(msg.data);
    } catch (_) {
      return;
    }
    if (msg.type === 'offer') {
      let c = conns.get(from);
      if (c && peerId < from && c.pc.signalingState !== 'stable') return; // أنا اللي بعرض عليه، أتجاهل عرضه
      if (c && (c.pc.connectionState === 'closed' || c.pc.connectionState === 'failed' || c.pc.signalingState === 'stable')) {
        closeConn(from);
        c = null;
      }
      const m = members.get(from);
      if (!c) c = createConn(from, m?.name, m?.joinedAt);
      const early = earlyIce.get(from);
      if (early) {
        c.pending.push(...early);
        earlyIce.delete(from);
      }
      await c.pc.setRemoteDescription(data);
      await flushPending(c);
      const answer = await c.pc.createAnswer();
      await c.pc.setLocalDescription(answer);
      await signal(from, 'answer', c.pc.localDescription);
    } else if (msg.type === 'answer') {
      const c = conns.get(from);
      if (!c || c.pc.signalingState !== 'have-local-offer') return;
      await c.pc.setRemoteDescription(data);
      await flushPending(c);
    } else if (msg.type === 'ice') {
      const c = conns.get(from);
      if (!c) {
        const arr = earlyIce.get(from) || [];
        if (arr.length < 40) arr.push(data);
        earlyIce.set(from, arr);
        return;
      }
      if (c.pc.remoteDescription) await c.pc.addIceCandidate(data).catch(() => {});
      else c.pending.push(data);
    }
  }

  async function pollSignals() {
    if (!joined || signalsBusy) return;
    signalsBusy = true;
    try {
      const res = await api(`/signals/${peerId}.json`);
      if (!res.ok || !res.data || typeof res.data !== 'object') return;
      for (const [key, msg] of Object.entries(res.data).sort(([a], [b]) => (a < b ? -1 : 1))) {
        if (seenKeys.has(key)) continue; // رسالة اتعالجت قبل كده (المسح لسه ماوصلش)
        seenKeys.add(key);
        if (seenKeys.size > 400) seenKeys.delete(seenKeys.values().next().value);
        api(`/signals/${peerId}/${key}.json`, 'DELETE');
        try {
          await handleSignal(msg);
        } catch (_) {}
      }
    } finally {
      signalsBusy = false;
    }
  }

  // ---------- دخول وخروج ----------
  async function joinVoice() {
    if (joined || !isRoom(world)) return false;
    if (!window.RTCPeerConnection) {
      toast('المتصفح ده مش بيدعم الصوت');
      return false;
    }
    const first = await api('/members.json');
    if (first.ok && first.data) {
      const stamps = Object.values(first.data).map((m) => Number(m?.updatedAt) || 0);
      const ref = stamps.length ? Math.max(...stamps) : 0;
      const others = Object.entries(first.data).filter(([id, m]) => id !== peerId && m && ref - (Number(m.updatedAt) || 0) < STALE_MS);
      if (others.length >= MAX_VOICE) {
        toast(`الصوت ممتلئ (${MAX_VOICE} أشخاص)`);
        return false;
      }
    }
    const ac = ensureAudio();
    if (!ac) {
      toast('المتصفح ده مش بيدعم الصوت');
      return false;
    }
    if (ac.resume) ac.resume();
    await api(`/signals/${peerId}.json`, 'DELETE'); // رسائل قديمة
    myJoinedAt = 0;
    joined = true;
    await heartbeat();
    syncPolling();
    await pollMembers();
    toast('دخلت الصوت — المايك مقفول، افتحه لما تحب');
    renderUI();
    return true;
  }

  async function leaveVoice({ silent = false } = {}) {
    if (!joined) return;
    const w = world;
    joined = false;
    micOn = false;
    for (const id of [...conns.keys()]) closeConn(id);
    earlyIce.clear();
    stopMic();
    try {
      silentTrack?.stop?.();
      audioCtx?.close?.();
    } catch (_) {}
    audioCtx = null;
    silentStream = null;
    silentTrack = null;
    myJoinedAt = 0;
    syncPolling();
    api(`/members/${peerId}.json`, 'DELETE', undefined, { world: w });
    api(`/signals/${peerId}.json`, 'DELETE', undefined, { world: w });
    renderUI();
    if (!silent) toast('طلعت من الصوت');
  }

  async function onWorldChanged(id) {
    if (id === world) {
      renderUI();
      return;
    }
    const wasJoined = joined;
    if (joined) await leaveVoice({ silent: true });
    world = id;
    members = new Map();
    syncPolling();
    renderUI();
    if (wasJoined) toast('الصوت اتقفل لأنك غيّرت العالم');
  }

  window.addEventListener('pagehide', () => {
    if (joined) {
      try {
        fetch(`${base()}/members/${peerId}.json`, { method: 'DELETE', keepalive: true }).catch(() => {});
      } catch (_) {}
    }
  });

  buildUI();
  return { onWorldChanged, leave: () => leaveVoice(), isJoined: () => joined, isMicOn: () => micOn, _debug: { conns, members: () => members } };
}
