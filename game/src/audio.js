// audio.js — small WebAudio voice for the cabin: dial clicks with weight,
// a keypad beep, the flat buzz of a wrong code, locks letting go, and a
// soft wind bed under everything. All synthesized, no files, no network.

let ctx = null;
let master = null;
let muted = false;
let windNodes = null;

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  return ctx;
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
}

export function isMuted() {
  return muted;
}

function tone(freq, dur, type = 'sine', gain = 0.18, slideTo = null, delay = 0) {
  if (!ensureAudio()) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, filterFreq, gain = 0.12, delay = 0) {
  if (!ensureAudio()) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterFreq;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(filter).connect(g).connect(master);
  src.start(t0);
}

export const sfx = {
  hover() { tone(1200, 0.03, 'sine', 0.02); },
  click() { noiseBurst(0.05, 2400, 0.08); tone(700, 0.05, 'triangle', 0.06); },
  dial() { noiseBurst(0.07, 900, 0.16); tone(180, 0.09, 'square', 0.05, 120); },
  keyBeep(n) { tone(660 + (Number(n) || 0) * 40, 0.09, 'sine', 0.12); },
  buzz() { tone(140, 0.32, 'sawtooth', 0.1, 110); },
  unlock() {
    noiseBurst(0.1, 500, 0.2);
    tone(392, 0.16, 'triangle', 0.14, null, 0.05);
    tone(587, 0.22, 'triangle', 0.14, null, 0.16);
  },
  lever() { noiseBurst(0.12, 700, 0.18); tone(220, 0.14, 'triangle', 0.1, 330); },
  clunk() { noiseBurst(0.16, 300, 0.22); tone(90, 0.2, 'sine', 0.16, 60); },
  screw() { tone(900, 0.06, 'square', 0.04, 1400); noiseBurst(0.05, 3200, 0.05); },
  hatch() {
    noiseBurst(0.7, 400, 0.14);
    tone(523, 0.3, 'triangle', 0.12, null, 0.1);
    tone(659, 0.3, 'triangle', 0.12, null, 0.28);
    tone(784, 0.5, 'triangle', 0.14, null, 0.46);
  },
};

export function startWind() {
  if (!ensureAudio() || windNodes) return;
  const len = ctx.sampleRate * 3;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.2;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  const g = ctx.createGain();
  g.gain.value = 0.05;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.025;
  lfo.connect(lfoGain).connect(g.gain);
  src.connect(filter).connect(g).connect(master);
  src.start();
  lfo.start();
  windNodes = { src, lfo };
}
