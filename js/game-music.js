// موسيقى خلفية هادية بتتولّد بالكود (من غير ملفات صوت ولا حقوق).
// بتشتغل بعد أول لمسة (قيود المتصفح)، وليها زرار تشغيل/إيقاف، وبتفتكر اختيار اللاعب.
//
// المقطوعة كلها (16 بار) بتتولّد مرة واحدة بـ OfflineAudioContext بعيد عن خيط اللعبة، وبعدين
// بتتشغّل كلووب من مصدر صوت واحد. مفيش مؤقتات جدولة، فالضغط على اللعبة مابيقطّعش الصوت.
const STORAGE_KEY = 'madar_music_v1';
const BPM = 76;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
const LOOP_BARS = 16;
const TAIL_SECONDS = 5; // ذيل النغمات والصدى، بيتلف على أول اللووب
const SAMPLE_RATE = 24000;
const PEAK = 0.55;

// كوردات من سلم دو الكبير (هادية ومتناسقة مع بعض)
const CHORDS = [
  [57, 60, 64, 67], // Am7
  [53, 57, 60, 64], // Fmaj7
  [48, 52, 55, 59], // Cmaj7
  [55, 59, 62, 64], // G6
  [50, 53, 57, 60], // Dm7
  [52, 55, 59, 62], // Em7
  [53, 57, 60, 64], // Fmaj7
  [55, 59, 62, 65], // G7
];
const PENTATONIC = [72, 74, 76, 79, 81, 84];
const ARP_ORDER = [0, 2, 1, 3, 2, 1, 3, 2];
const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// أرقام "عشوائية" ثابتة: نفس اللحن كل مرة
function seeded(a) {
  return () => {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeImpulse(ctx, seconds = 2.2, decay = 2.8, rand = Math.random) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (rand() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

function voice(ctx, bus, { type, hz, t, dur, attack, release, gain, detune = 0 }) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(hz, t);
  osc.detune.setValueAtTime(detune, t);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.setTargetAtTime(0.0001, t + dur, release / 5);
  osc.connect(g);
  g.connect(bus);
  osc.start(t);
  osc.stop(t + dur + release * 1.4); // بنقف بعد ما الصوت يختفي خالص (مفيش طقطقة)
}

function scheduleBar(ctx, buses, t0, bar, rand) {
  const { padBus, pluckBus, bassBus } = buses;
  const chord = CHORDS[bar % CHORDS.length];
  // خلفية ناعمة (باد)
  chord.forEach((m, i) => {
    const hz = midiToHz(m);
    voice(ctx, padBus, { type: 'triangle', hz, t: t0, dur: BAR * 0.98, attack: 0.9, release: 1.6, gain: 0.032 - i * 0.003, detune: -6 });
    voice(ctx, padBus, { type: 'sine', hz, t: t0, dur: BAR * 0.98, attack: 1.1, release: 1.6, gain: 0.028 - i * 0.002, detune: 7 });
  });
  // باس خفيف
  const root = midiToHz(chord[0] - 12);
  voice(ctx, bassBus, { type: 'sine', hz: root, t: t0, dur: BEAT * 1.6, attack: 0.02, release: 0.9, gain: 0.16 });
  voice(ctx, bassBus, { type: 'sine', hz: root, t: t0 + BEAT * 2, dur: BEAT * 1.2, attack: 0.02, release: 0.8, gain: 0.12 });
  // أربيجيو (نغمات الكورد واحدة واحدة) مع سكتات
  for (let s = 0; s < 8; s++) {
    if (rand() < 0.18) continue;
    const m = chord[ARP_ORDER[s] % chord.length] + 12;
    voice(ctx, pluckBus, { type: 'triangle', hz: midiToHz(m), t: t0 + (s * BEAT) / 2, dur: 0.05, attack: 0.008, release: 0.9, gain: 0.05 });
  }
  // لحن قليل على السلم الخماسي
  if (rand() < 0.65) {
    const n = rand() < 0.4 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const beat = [1.5, 2.5, 3, 3.5][Math.floor(rand() * 4)];
      const m = PENTATONIC[Math.floor(rand() * PENTATONIC.length)];
      voice(ctx, pluckBus, { type: 'sine', hz: midiToHz(m), t: t0 + beat * BEAT, dur: 0.12, attack: 0.02, release: 1.6, gain: 0.045 });
    }
  }
}

// يولّد اللووب كامل كـ AudioBuffer
export async function renderMusicLoop(sampleRate = SAMPLE_RATE) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const loopSeconds = BAR * LOOP_BARS;
  const loopLength = Math.round(loopSeconds * sampleRate);
  const ctx = new OAC(2, loopLength + Math.round(TAIL_SECONDS * sampleRate), sampleRate);
  const rand = seeded(2026);

  const master = ctx.createGain();
  master.connect(ctx.destination);
  const filter = (frequency, Q) => {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = frequency;
    f.Q.value = Q;
    return f;
  };
  const buses = { padBus: filter(1100, 0.5), pluckBus: filter(2400, 0.4), bassBus: ctx.createGain() };
  const dry = ctx.createGain();
  dry.gain.value = 0.9;
  const send = ctx.createGain();
  send.gain.value = 0.32;
  const convolver = ctx.createConvolver();
  convolver.buffer = makeImpulse(ctx, 2.2, 2.8, seeded(7));
  const wet = ctx.createGain();
  wet.gain.value = 0.9;
  buses.padBus.connect(dry);
  buses.pluckBus.connect(dry);
  buses.bassBus.connect(dry);
  buses.padBus.connect(send);
  buses.pluckBus.connect(send);
  send.connect(convolver);
  convolver.connect(wet);
  dry.connect(master);
  wet.connect(master);

  for (let bar = 0; bar < LOOP_BARS; bar++) scheduleBar(ctx, buses, bar * BAR, bar, rand);

  const rendered = await new Promise((resolve, reject) => {
    ctx.oncomplete = (e) => resolve(e.renderedBuffer);
    const p = ctx.startRendering();
    if (p && p.catch) p.catch(reject);
  });

  const loop = new AudioBuffer({ numberOfChannels: 2, length: loopLength, sampleRate });
  let peak = 0;
  const channels = [0, 1].map((c) => {
    const src = rendered.getChannelData(c);
    const out = loop.getChannelData(c);
    out.set(src.subarray(0, loopLength));
    for (let i = loopLength; i < src.length; i++) out[i - loopLength] += src[i]; // لووب من غير فاصل
    for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
    return out;
  });
  // مستوى ثابت وبعيد عن التشويش
  const scale = peak > 0 ? PEAK / peak : 1;
  for (const out of channels) for (let i = 0; i < out.length; i++) out[i] *= scale;
  return loop;
}

export function createGameMusic({ storageKey = STORAGE_KEY, volume = 0.75 } = {}) {
  let enabled = true;
  try {
    enabled = localStorage.getItem(storageKey) !== '0';
  } catch (_) {}

  let ctx = null;
  let master = null;
  let source = null;
  let loopPromise = null;
  let gestureSeen = false;
  let ducked = false;
  let suspendTimer = 0;
  let sourcesCreated = 0;
  const buttons = new Set();

  const prepare = () => {
    if (!loopPromise) {
      loopPromise = renderMusicLoop().catch((e) => {
        console.warn('[madar-music]', e);
        loopPromise = null;
        return null;
      });
    }
    return loopPromise;
  };

  function ensureContext() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC({ latencyHint: 'playback' }); // بافر أكبر = تقطيع أقل على الموبايل
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    return ctx;
  }

  function fadeTo(value, speed) {
    const g = master.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueAtTime(g.value, ctx.currentTime);
    g.setTargetAtTime(value, ctx.currentTime, speed);
  }

  const level = () => (ducked ? volume * 0.25 : volume);

  // تشغيل أو استئناف. آمنة تتنادى أي عدد مرات: مصدر الصوت بيتعمل مرة واحدة بس
  async function start() {
    if (!enabled || !gestureSeen || document.hidden || !ensureContext()) return;
    clearTimeout(suspendTimer);
    if (ctx.state !== 'running') ctx.resume?.()?.catch?.(() => {}); // suspended أو interrupted (iOS)
    const buffer = await prepare();
    if (!buffer || !enabled || !ctx) return;
    if (!source) {
      source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(master);
      source.start();
      sourcesCreated += 1;
    }
    fadeTo(level(), 0.4);
  }

  function pause() {
    if (!ctx) return;
    fadeTo(0, 0.12);
    clearTimeout(suspendTimer);
    suspendTimer = setTimeout(() => {
      if (!enabled || document.hidden) ctx.suspend?.();
    }, 700);
  }

  function refreshButtons() {
    for (const b of buttons) {
      b.textContent = enabled ? '🎵 موسيقى' : '🔇 موسيقى';
      b.style.opacity = enabled ? '1' : '0.65';
      b.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    }
  }

  function setEnabled(value) {
    enabled = Boolean(value);
    try {
      localStorage.setItem(storageKey, enabled ? '1' : '0');
    } catch (_) {}
    if (enabled) start();
    else pause();
    refreshButtons();
  }

  function toggle() {
    gestureSeen = true; // الضغطة نفسها بتفتح الصوت
    setEnabled(!enabled);
  }

  function mountButton(btn) {
    buttons.add(btn);
    btn.addEventListener('click', toggle);
    refreshButtons();
  }

  function mountTopBarButton() {
    const exit = document.getElementById('exit-game-btn');
    if (!exit || !exit.parentNode || document.getElementById('music-btn')) return null;
    const btn = document.createElement('button');
    btn.id = 'music-btn';
    btn.type = 'button';
    btn.className = 'madar-btn';
    exit.parentNode.insertBefore(btn, exit);
    mountButton(btn);
    return btn;
  }

  // المتصفح بيمنع الصوت قبل أول لمسة. وبنفضل نسمع اللمسات عشان نستأنف لو النظام وقّف الصوت
  function onGesture(e) {
    if (e.target?.id === 'music-btn') return; // الزرار ليه منطقه
    gestureSeen = true;
    if (enabled && (!source || ctx?.state !== 'running')) start();
  }
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
    window.addEventListener(ev, onGesture, { capture: true, passive: true });
  }

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) {
      clearTimeout(suspendTimer);
      ctx.suspend?.();
    } else start();
  });
  window.addEventListener('pageshow', () => start());
  window.addEventListener('focus', () => start());
  window.addEventListener('madar:voice', (e) => {
    ducked = Boolean(e.detail?.joined);
    if (ctx && source && enabled) fadeTo(level(), 0.3);
  });

  if (enabled) (window.requestIdleCallback || ((f) => setTimeout(f, 800)))(() => prepare());

  return {
    mountButton,
    mountTopBarButton,
    toggle,
    setEnabled,
    isEnabled: () => enabled,
    _debug: () => ({ state: ctx?.state, sourcesCreated, gain: master?.gain.value, time: ctx?.currentTime, ducked }),
  };
}
