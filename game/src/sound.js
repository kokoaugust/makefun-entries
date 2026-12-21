// sound.js — WebAudio engine hum and radio chirps, oscillators only,
// no audio files. Everything stays silent until the first user gesture.

export function createSound() {
  return { ctx: null, engineOsc: null, engineGain: null, muted: false, started: false };
}

export function startSound(sound) {
  if (sound.started) return;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return;
  sound.ctx = new AudioCtor();
  sound.engineOsc = sound.ctx.createOscillator();
  sound.engineOsc.type = 'sawtooth';
  sound.engineOsc.frequency.value = 62;
  const filter = sound.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  sound.engineGain = sound.ctx.createGain();
  sound.engineGain.gain.value = 0.0;
  sound.engineOsc.connect(filter).connect(sound.engineGain).connect(sound.ctx.destination);
  sound.engineOsc.start();
  sound.started = true;
}

export function updateEngineSound(sound, plane) {
  if (!sound.started || !sound.ctx) return;
  const t = sound.ctx.currentTime;
  const freq = plane.engineOn ? 52 + plane.throttle * 66 : 30;
  sound.engineOsc.frequency.setTargetAtTime(freq, t, 0.08);
  const gain = sound.muted ? 0 : plane.engineOn ? 0.028 + plane.throttle * 0.03 : 0.006;
  sound.engineGain.gain.setTargetAtTime(gain, t, 0.1);
}

export function radioChirp(sound, kind) {
  if (!sound.started || !sound.ctx || sound.muted) return;
  const notes = {
    good: [880, 1174],
    bad: [220, 174],
    photo: [1320, 1760],
    drop: [660, 520],
    win: [659, 880, 1174, 1568],
  }[kind] ?? [880];
  notes.forEach((freq, i) => {
    const osc = sound.ctx.createOscillator();
    const gain = sound.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const at = sound.ctx.currentTime + i * 0.11;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.06, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
    osc.connect(gain).connect(sound.ctx.destination);
    osc.start(at);
    osc.stop(at + 0.2);
  });
}

export function toggleMute(sound) {
  sound.muted = !sound.muted;
  return sound.muted;
}
