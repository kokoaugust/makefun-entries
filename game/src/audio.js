// audio.js — tiny WebAudio sound effects, synthesised in code (no files).
// Every sound is a few oscillators; the game stays fully offline.

let ctx = null;
let muted = false;

function ensureContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, start, dur, type = 'sine', gain = 0.16) {
  const ac = ensureContext();
  if (!ac || muted) return;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  amp.gain.setValueAtTime(gain, ac.currentTime + start);
  amp.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + start + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(ac.currentTime + start);
  osc.stop(ac.currentTime + start + dur + 0.02);
}

// A bright two-note chime when a difference is found; pitch climbs with streak.
export function playFound(streak = 0) {
  const base = 660 + Math.min(streak, 6) * 40;
  tone(base, 0, 0.14, 'sine', 0.18);
  tone(base * 1.335, 0.07, 0.2, 'sine', 0.16);
}

// A soft low buzz for a wrong click.
export function playWrong() {
  tone(150, 0, 0.18, 'triangle', 0.14);
  tone(112, 0.02, 0.2, 'triangle', 0.1);
}

// A gentle shimmer when a hint rings a difference.
export function playHint() {
  tone(1046, 0, 0.25, 'sine', 0.1);
  tone(1568, 0.08, 0.3, 'sine', 0.08);
}

// A short fanfare when a scene is completed.
export function playSceneComplete() {
  [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.09, 0.22, 'triangle', 0.15));
}

// A longer fanfare for finishing the whole game.
export function playGameComplete() {
  [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, i * 0.11, 0.26, 'triangle', 0.15));
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}
