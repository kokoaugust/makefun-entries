// Tiny WebAudio sound effects: no audio files, everything is synthesised.
// The context is created lazily on the first user gesture, as browsers require.

let ctx = null;
let enabled = true;

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function tone(freq, t0, dur, type = "sine", gain = 0.12) {
  const ac = ensure();
  if (!ac || !enabled) return;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, ac.currentTime + t0);
  g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(ac.currentTime + t0);
  osc.stop(ac.currentTime + t0 + dur + 0.02);
}

export function setSound(on) { enabled = on; }
export function soundOn() { return enabled; }
export function sfxFind(streak) {
  const base = 660 + Math.min(streak, 6) * 40;
  tone(base, 0, 0.16, "sine", 0.14);
  tone(base * 1.5, 0.07, 0.22, "sine", 0.11);
}
export function sfxMiss() { tone(140, 0, 0.18, "triangle", 0.14); }
export function sfxHint() { tone(880, 0, 0.12, "sine", 0.08); tone(1174, 0.09, 0.16, "sine", 0.07); }
export function sfxComplete() {
  [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.11, 0.3, "sine", 0.12));
}
export function sfxClick() { tone(520, 0, 0.06, "sine", 0.05); }
