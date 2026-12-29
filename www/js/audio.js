import { getSettings } from './store.js';

let ctx = null;

function ensureContext() {
  if (ctx) {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
    return ctx;
  } catch {
    return null;
  }
}

export function unlockAudio() {
  const ac = ensureContext();
  if (!ac) return;
  try {
    if (ac.state === 'suspended') {
      ac.resume().catch(() => {});
    }
  } catch {
    // ignore
  }
}

if (typeof window !== 'undefined') {
  const onceUnlock = () => unlockAudio();
  window.addEventListener('pointerdown', onceUnlock, { passive: true, once: true });
  window.addEventListener('click', onceUnlock, { passive: true, once: true });
}

function playTone({ freq = 440, endFreq = null, duration = 0.09, type = 'sine', gain = 0.14, delay = 0 }) {
  if (!getSettings().sound) return;
  const ac = ensureContext();
  if (!ac) return;
  try {
    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {
    // ignore audio errors
  }
}

function playNoise({ duration = 0.12, gain = 0.12, filterFreq = 800 }) {
  if (!getSettings().sound) return;
  const ac = ensureContext();
  if (!ac) return;
  try {
    const sampleCount = Math.floor(ac.sampleRate * duration);
    const buffer = ac.createBuffer(1, sampleCount, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const g = ac.createGain();
    g.gain.value = gain;
    src.connect(filter);
    filter.connect(g);
    g.connect(ac.destination);
    src.start();
  } catch {
    // ignore
  }
}

export function vibrate(pattern = 18) {
  if (!getSettings().haptics) return;
  try {
    if (navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore
  }
}

export const audio = {
  tap() {
    playTone({ freq: 520, endFreq: 380, duration: 0.05, type: 'triangle', gain: 0.1 });
  },
  bounce(pitchMul = 1) {
    playTone({ freq: 340 * pitchMul, endFreq: 520 * pitchMul, duration: 0.065, type: 'triangle', gain: 0.14 });
  },
  hit() {
    playTone({ freq: 210, endFreq: 95, duration: 0.09, type: 'square', gain: 0.11 });
    playNoise({ duration: 0.06, gain: 0.08, filterFreq: 1200 });
    vibrate(16);
  },
  pop() {
    playTone({ freq: 420, endFreq: 760, duration: 0.08, type: 'sine', gain: 0.14 });
  },
  clang() {
    playTone({ freq: 980, endFreq: 620, duration: 0.12, type: 'sawtooth', gain: 0.09 });
    playTone({ freq: 1420, endFreq: 880, duration: 0.14, type: 'triangle', gain: 0.08 });
    vibrate([20, 15, 20]);
  },
  score() {
    playTone({ freq: 523.25, duration: 0.09, type: 'triangle', gain: 0.14, delay: 0 });
    playTone({ freq: 659.25, duration: 0.1, type: 'triangle', gain: 0.14, delay: 0.07 });
    playTone({ freq: 783.99, duration: 0.16, type: 'triangle', gain: 0.15, delay: 0.14 });
    vibrate([22, 18, 30]);
  },
  whistle() {
    playTone({ freq: 1680, endFreq: 1850, duration: 0.18, type: 'sine', gain: 0.08 });
  },
  explosion() {
    playNoise({ duration: 0.28, gain: 0.22, filterFreq: 480 });
    playTone({ freq: 140, endFreq: 42, duration: 0.26, type: 'sawtooth', gain: 0.14 });
    vibrate([40, 20, 40]);
  },
  wrong() {
    playTone({ freq: 240, endFreq: 170, duration: 0.16, type: 'sawtooth', gain: 0.11 });
    vibrate([30, 20, 30]);
  },
  tick() {
    playTone({ freq: 620, duration: 0.06, type: 'triangle', gain: 0.1 });
  },
  go() {
    playTone({ freq: 880, endFreq: 1175, duration: 0.22, type: 'triangle', gain: 0.16 });
    vibrate(28);
  },
  victory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      playTone({ freq: n, duration: i === notes.length - 1 ? 0.36 : 0.12, type: 'triangle', gain: 0.15, delay: i * 0.095 });
    });
    vibrate([35, 30, 35, 30, 60]);
  }
};
