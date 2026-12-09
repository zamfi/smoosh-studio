'use strict';
/* ASMR: every sound is synthesized live with WebAudio — tiny grains of filtered
   noise plus soft sine "thumps" and "bloops", panned to wherever you touch.
   Each filling has its own voice for press, release and ongoing wobble. */
const ASMR = (() => {
  let ac = null, master = null, noise = null, muted = false, acc = 0, late = null;
  const R = (a, b) => a + Math.random() * (b - a);
  const live = () => ac && !muted && ac.state === 'running';

  // Phones start the sound engine paused and only let a finished tap wake it, so the
  // very first squish would be silent: remember it and play it the moment sound is on.
  function wake() {
    if (!ac || ac.state === 'running') return;
    try { const p = ac.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* not allowed yet */ }
  }
  function flush() {
    if (!ac || ac.state !== 'running') return;
    const l = late;
    late = null;
    if (l && live() && performance.now() - l.at < 700) l.fn();
  }
  const play = (fn) => {
    if (!ac || muted) return;
    if (ac.state === 'running') fn(); else late = { fn, at: performance.now() };
  };

  function init() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      // iPhones silence web sound while the ringer switch is off unless the page says
      // it is here to play audio — and for an ASMR toy, sound is the point.
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* older browsers */ }
      ac = new AC({ latencyHint: 'interactive' });
      ac.addEventListener('statechange', flush);
      master = ac.createGain();
      master.gain.value = muted ? 0 : 1;
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 5;
      comp.attack.value = 0.003; comp.release.value = 0.15;
      master.connect(comp); comp.connect(ac.destination);
      const len = ac.sampleRate * 2 | 0;
      noise = ac.createBuffer(1, len, ac.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    wake();
    return true;
  }
  // coming back from another app or a locked screen leaves the engine paused
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });

  function chain(pan) {
    const g = ac.createGain();
    let tail = g;
    if (ac.createStereoPanner) {
      const p = ac.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan + R(-0.12, 0.12)));
      g.connect(p); tail = p;
    }
    tail.connect(master);
    return { g, kill() { try { tail.disconnect(); } catch (e) { /* already gone */ } } };
  }

  // one grain of filtered noise. `level` is roughly the loudness you hear:
  // the gain is compensated for how much of the noise the filter lets through.
  function grain(o) {
    if (!live()) return;
    const t0 = ac.currentTime + (o.t || 0) + 0.005, dur = o.dur || 0.05;
    const type = o.type || 'bandpass', q = o.q || 1, nyq = ac.sampleRate / 2;
    const fm = o.f2 ? Math.sqrt(o.f * o.f2) : o.f;
    const frac = type === 'lowpass' ? fm / nyq : type === 'highpass' ? (nyq - fm) / nyq : (fm / q) / nyq;
    const gain = o.level / (0.58 * Math.sqrt(Math.max(0.002, Math.min(1, frac))));
    const rate = o.rate || R(0.85, 1.2);
    const src = ac.createBufferSource();
    src.buffer = noise; src.loop = true; src.playbackRate.value = rate;
    const f = ac.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(o.f, t0);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t0 + dur);
    const c = chain(o.pan || 0), a = Math.min(o.attack || 0.004, dur * 0.5);
    c.g.gain.setValueAtTime(0.0001, t0);
    c.g.gain.linearRampToValueAtTime(gain, t0 + a);
    c.g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(c.g);
    src.start(t0, R(0, 1.9), (dur + 0.1) * rate);
    src.onended = c.kill;
  }

  function tone(o) {
    if (!live()) return;
    const t0 = ac.currentTime + (o.t || 0) + 0.005, dur = o.dur || 0.1;
    const osc = ac.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t0);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t0 + dur);
    const c = chain(o.pan || 0), a = Math.min(o.attack || 0.005, dur * 0.5);
    c.g.gain.setValueAtTime(0.0001, t0);
    c.g.gain.linearRampToValueAtTime(o.level, t0 + a);
    c.g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(c.g);
    osc.start(t0); osc.stop(t0 + dur + 0.03);
    osc.onended = c.kill;
  }

  const click = (pan, level, t, lo = 2200, hi = 7000) =>
    grain({ t, pan, f: R(lo, hi), q: R(1.5, 4), dur: R(0.004, 0.012), level, attack: 0.001 });
  const bubble = (pan, level, t) => {
    const f = R(220, 420);
    tone({ t, pan, f, f2: f * R(2, 3), dur: R(0.03, 0.06), level });
  };

  const VOICES = {
    mochi: {
      rate: 16,
      press(pan) {
        tone({ pan, f: 120, f2: 52, dur: 0.14, level: 0.3 });
        for (let i = 0; i < 5; i++) grain({ t: R(0, 0.12), pan, type: 'lowpass', f: R(350, 800), dur: R(0.05, 0.11), level: R(0.05, 0.1), attack: 0.01 });
      },
      release(pan) {
        grain({ pan, type: 'lowpass', f: 300, f2: 750, dur: 0.22, level: 0.06, attack: 0.06 });
      },
      move(a, pan, t) {
        grain({ t, pan, type: 'lowpass', f: R(300, 700), dur: R(0.06, 0.12), level: 0.025 + 0.06 * a, attack: 0.012 });
      },
    },
    jelly: {
      rate: 20,
      press(pan) {
        grain({ pan, f: 1500, f2: 320, q: 7, dur: 0.17, level: 0.16 });
        tone({ pan, f: 150, f2: 70, dur: 0.1, level: 0.16 });
        for (let i = 0; i < 3; i++) click(pan, 0.1, R(0.01, 0.12), 1800, 3600);
      },
      release(pan) {
        tone({ pan, f: 260, f2: 640, dur: 0.09, level: 0.14 });
        grain({ pan, f: 900, f2: 1800, q: 5, dur: 0.05, level: 0.08 });
      },
      move(a, pan, t) {
        const f = R(400, 1600);
        grain({ t, pan, f, f2: f * R(0.5, 0.8), q: 6, dur: R(0.03, 0.07), level: 0.04 + 0.1 * a });
      },
    },
    foam: {
      rate: 12,
      press(pan) {
        grain({ pan, type: 'highpass', f: 2200, q: 0.5, dur: 0.34, level: 0.09, attack: 0.02 });
        tone({ pan, f: 95, f2: 50, dur: 0.16, level: 0.22 });
      },
      release(pan) {
        grain({ pan, f: 1600, f2: 3400, q: 0.8, dur: 1.1, level: 0.05, attack: 0.3, rate: 1 });
      },
      move(a, pan, t) {
        grain({ t, pan, f: R(2500, 4500), q: 0.7, dur: R(0.08, 0.16), level: 0.015 + 0.035 * a, attack: 0.02 });
      },
    },
    beads: {
      rate: 70,
      press(pan) {
        tone({ pan, f: 100, f2: 60, dur: 0.08, level: 0.14 });
        for (let i = 0; i < 16; i++) click(pan, R(0.08, 0.2), Math.pow(Math.random(), 1.5) * 0.2);
      },
      release(pan) {
        for (let i = 0; i < 7; i++) click(pan, R(0.06, 0.14), R(0, 0.35));
      },
      move(a, pan, t) { click(pan, 0.05 + 0.14 * a, t); },
    },
    slime: {
      rate: 16,
      press(pan) {
        grain({ pan, f: 800, f2: 180, q: 9, dur: 0.28, level: 0.18 });
        grain({ t: 0.12, pan, f: 400, f2: 900, q: 6, dur: 0.1, level: 0.08 });
        bubble(pan, 0.08, R(0.05, 0.2));
      },
      release(pan) {
        for (let i = 0; i < 3; i++) click(pan, 0.12, R(0, 0.08), 1200, 2600);
        tone({ pan, f: 180, f2: 520, dur: 0.06, level: 0.12 });
      },
      move(a, pan, t) {
        const f = R(250, 800);
        grain({ t, pan, f, f2: f * R(0.6, 1.5), q: 8, dur: R(0.05, 0.1), level: 0.05 + 0.1 * a });
        if (Math.random() < 0.1) bubble(pan, 0.05, t);
      },
    },
  };

  return {
    init,
    get muted() { return muted; },
    get state() { return ac ? ac.state : 'none'; },
    setMuted(m) {
      muted = m;
      if (master) master.gain.setTargetAtTime(m ? 0 : 1, ac.currentTime, 0.02);
    },
    press(fill, pan) { if (VOICES[fill]) play(() => VOICES[fill].press(pan)); },
    release(fill, pan) { if (VOICES[fill]) play(() => VOICES[fill].release(pan)); },
    // called every frame: the more the squishy wobbles, the more grains it sheds
    motion(fill, activity, pan, dt) {
      const V = VOICES[fill];
      if (!live() || !V) return;
      const a = Math.min(1, activity * 2.2);
      if (a < 0.05) { acc = 0; return; }
      acc += V.rate * a * dt;
      let n = 0;
      while (acc >= 1 && n < 4) { acc -= 1; n++; V.move(a, pan, R(0, dt)); }
      if (acc > 4) acc = 0;
    },
    ui(kind) {
      if (!live()) return;
      if (kind === 'tick') tone({ f: 520, f2: 780, dur: 0.05, level: 0.05 });
      else if (kind === 'chime') [659, 784, 988, 1319].forEach((f, i) => tone({ t: i * 0.08, f, dur: 0.5, level: 0.06 }));
    },
  };
})();
