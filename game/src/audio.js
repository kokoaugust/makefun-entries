// audio.js — all sound is synthesised with WebAudio oscillators: the engine
// hum follows the throttle, rings chime, the radio blips, crashes thud.
// No audio files, nothing loaded over the network.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let muted = false;

  // Browsers require a user gesture before audio may start; main.js calls
  // this from the first click or key press.
  function ensureStarted() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    ctx = new AudioCtor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    // Engine: a low sawtooth through a soft low-pass, pitch follows throttle.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 62;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;
    engineOsc.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();

    // Wind: filtered noise whose level follows airspeed.
    const noiseLength = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseLength; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0.0;
    noise.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    noise.start();
  }

  function updateEngine(throttle, speedKnots, running) {
    if (!ctx || !engineOsc) return;
    const now = ctx.currentTime;
    engineOsc.frequency.setTargetAtTime(52 + throttle * 68, now, 0.08);
    engineGain.gain.setTargetAtTime(running ? 0.05 + throttle * 0.06 : 0, now, 0.1);
    windGain.gain.setTargetAtTime(running ? Math.min(0.09, speedKnots / 1600) : 0, now, 0.15);
  }

  function tone(freq, startIn, duration, type, volume) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = ctx.currentTime + startIn;
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  function playRing(centerBonus) {
    tone(880, 0, 0.28, 'sine', 0.22);
    tone(1318, 0.07, 0.34, 'sine', 0.18);
    if (centerBonus) tone(1760, 0.14, 0.4, 'sine', 0.16);
  }

  function playMissed() {
    tone(330, 0, 0.22, 'triangle', 0.14);
    tone(262, 0.1, 0.3, 'triangle', 0.12);
  }

  function playRadioBlip() {
    tone(1568, 0, 0.06, 'square', 0.05);
  }

  function playStallWarning() {
    tone(1046, 0, 0.09, 'square', 0.07);
    tone(1046, 0.13, 0.09, 'square', 0.07);
  }

  function playCrash() {
    if (!ctx) return;
    const noiseLength = ctx.sampleRate * 0.5;
    const buffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLength; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / noiseLength);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 300;
    const gain = ctx.createGain();
    gain.gain.value = 0.5;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start();
    tone(64, 0, 0.5, 'sine', 0.4);
  }

  function playWin() {
    tone(523, 0, 0.3, 'triangle', 0.2);
    tone(659, 0.12, 0.3, 'triangle', 0.2);
    tone(784, 0.24, 0.45, 'triangle', 0.22);
    tone(1046, 0.38, 0.6, 'sine', 0.18);
  }

  function setMuted(value) {
    muted = value;
    if (master) master.gain.value = muted ? 0 : 0.5;
  }

  return {
    ensureStarted,
    updateEngine,
    playRing,
    playMissed,
    playRadioBlip,
    playStallWarning,
    playCrash,
    playWin,
    setMuted,
    isMuted: () => muted,
  };
}
