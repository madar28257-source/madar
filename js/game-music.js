// موسيقى خلفية هادية بتتولّد بالكود (من غير ملفات صوت ولا حقوق).
// بتشتغل بعد أول لمسة (قيود المتصفح)، وليها زرار تشغيل/إيقاف، وبتفتكر اختيار اللاعب.
const STORAGE_KEY = 'madar_music_v1';
const BPM = 76;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;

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

function makeImpulse(ctx, seconds = 2.2, decay = 2.8) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

export function createGameMusic({ storageKey = STORAGE_KEY, volume = 0.75 } = {}) {
  let enabled = true;
  try {
    enabled = localStorage.getItem(storageKey) !== '0';
  } catch (_) {}

  let ctx = null;
  let master = null;
  let padBus = null;
  let pluckBus = null;
  let bassBus = null;
  let timer = 0;
  let nextBarTime = 0;
  let barIndex = 0;
  let started = false;
  let gestureSeen = false;
  const buttons = new Set();

  function ensureContext() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -20;
    compressor.knee.value = 24;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.25;
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(compressor);
    compressor.connect(ctx.destination);

    padBus = ctx.createBiquadFilter();
    padBus.type = 'lowpass';
    padBus.frequency.value = 1100;
    padBus.Q.value = 0.5;
    pluckBus = ctx.createBiquadFilter();
    pluckBus.type = 'lowpass';
    pluckBus.frequency.value = 2400;
    pluckBus.Q.value = 0.4;
    bassBus = ctx.createGain();

    const dry = ctx.createGain();
    dry.gain.value = 0.9;
    const send = ctx.createGain();
    send.gain.value = 0.32;
    const convolver = ctx.createConvolver();
    convolver.buffer = makeImpulse(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.9;
    padBus.connect(dry);
    pluckBus.connect(dry);
    bassBus.connect(dry);
    padBus.connect(send);
    pluckBus.connect(send);
    send.connect(convolver);
    convolver.connect(wet);
    dry.connect(master);
    wet.connect(master);
    return ctx;
  }

  function voice(bus, { type, hz, t, dur, attack, release, gain, detune = 0 }) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, t);
    osc.detune.setValueAtTime(detune, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setTargetAtTime(0.0001, t + dur, release / 3);
    osc.connect(g);
    g.connect(bus);
    osc.start(t);
    osc.stop(t + dur + release + 0.05);
  }

  function scheduleBar(t0, bar) {
    const chord = CHORDS[bar % CHORDS.length];
    // خلفية ناعمة (باد)
    chord.forEach((m, i) => {
      const hz = midiToHz(m);
      voice(padBus, { type: 'triangle', hz, t: t0, dur: BAR * 0.98, attack: 0.9, release: 1.6, gain: 0.032 - i * 0.003, detune: -6 });
      voice(padBus, { type: 'sine', hz, t: t0, dur: BAR * 0.98, attack: 1.1, release: 1.6, gain: 0.028 - i * 0.002, detune: 7 });
    });
    // باس خفيف
    const root = midiToHz(chord[0] - 12);
    voice(bassBus, { type: 'sine', hz: root, t: t0, dur: BEAT * 1.6, attack: 0.02, release: 0.9, gain: 0.16 });
    voice(bassBus, { type: 'sine', hz: root, t: t0 + BEAT * 2, dur: BEAT * 1.2, attack: 0.02, release: 0.8, gain: 0.12 });
    // أربيجيو (نغمات الكورد واحدة واحدة) مع سكتات عشوائية
    for (let s = 0; s < 8; s++) {
      if (Math.random() < 0.18) continue;
      const m = chord[ARP_ORDER[s] % chord.length] + 12;
      voice(pluckBus, { type: 'triangle', hz: midiToHz(m), t: t0 + (s * BEAT) / 2, dur: 0.05, attack: 0.008, release: 0.9, gain: 0.05 });
    }
    // لحن قليل على السلم الخماسي
    if (Math.random() < 0.65) {
      const n = Math.random() < 0.4 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const beat = [1.5, 2.5, 3, 3.5][Math.floor(Math.random() * 4)];
        const m = PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)];
        voice(pluckBus, { type: 'sine', hz: midiToHz(m), t: t0 + beat * BEAT, dur: 0.12, attack: 0.02, release: 1.6, gain: 0.045 });
      }
    }
  }

  function tick() {
    if (!ctx || !enabled) return;
    while (nextBarTime < ctx.currentTime + 1.5) {
      scheduleBar(nextBarTime, barIndex++);
      nextBarTime += BAR;
    }
  }

  function start() {
    if (!ensureContext()) return;
    if (ctx.resume) ctx.resume();
    if (!started) {
      started = true;
      nextBarTime = ctx.currentTime + 0.15;
    }
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(volume, ctx.currentTime, 0.6);
    clearInterval(timer);
    timer = setInterval(tick, 250);
    tick();
  }

  function stop() {
    if (!ctx) return;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
    clearInterval(timer);
    started = false;
    setTimeout(() => {
      if (!enabled && ctx && ctx.suspend) ctx.suspend();
    }, 900);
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
    if (enabled) {
      if (gestureSeen) start();
    } else {
      stop();
    }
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

  // المتصفح بيمنع الصوت قبل أول لمسة، فبنبدأ مع أول ضغطة في أي مكان
  function onFirstGesture() {
    if (gestureSeen) return;
    gestureSeen = true;
    if (enabled) start();
  }
  for (const ev of ['pointerdown', 'touchstart', 'keydown', 'click']) {
    window.addEventListener(ev, onFirstGesture, { capture: true, passive: true });
  }

  // توفير بطارية: نوقف الصوت لما الصفحة تتخفي
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) {
      if (ctx.suspend) ctx.suspend();
    } else if (enabled && gestureSeen && ctx.resume) {
      ctx.resume();
    }
  });

  return { mountButton, mountTopBarButton, toggle, setEnabled, isEnabled: () => enabled };
}
