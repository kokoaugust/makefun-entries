// Synthesized race audio: engine hum that follows speed, item chimes,
// drift squeal and a little brass for the finish. No audio files at all.

export class RaceAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
  }

  ensure() {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    this.ctx = new AudioContext();
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 62;
    gain.gain.value = 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    osc.connect(filter).connect(gain).connect(this.ctx.destination);
    osc.start();
    this.engine = { osc, gain, filter };
  }

  setEngine(speedRatio, boosting) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const freq = 58 + speedRatio * 165 + (boosting ? 34 : 0);
    this.engine.osc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engine.filter.frequency.setTargetAtTime(520 + speedRatio * 900, t, 0.08);
    this.engine.gain.gain.setTargetAtTime(this.muted ? 0 : 0.028 + speedRatio * 0.03, t, 0.09);
  }

  tone(freq, dur = 0.14, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  pickup() { this.tone(880, 0.1, 'triangle', 0.18); this.tone(1318, 0.16, 'triangle', 0.18, null, 0.07); }
  boost() { this.tone(240, 0.42, 'sawtooth', 0.1, 920); }
  spin() { this.tone(720, 0.5, 'square', 0.07, 140); }
  shield() { this.tone(523, 0.2, 'sine', 0.16); this.tone(784, 0.28, 'sine', 0.14, null, 0.09); }
  countBeep(final) { this.tone(final ? 1046 : 587, final ? 0.5 : 0.18, 'square', 0.12); }
  lapBell() { this.tone(1568, 0.34, 'sine', 0.15); this.tone(2093, 0.4, 'sine', 0.1, null, 0.05); }
  fanfare(won) {
    const notes = won ? [523, 659, 784, 1046, 784, 1046] : [392, 440, 523, 440];
    notes.forEach((n, i) => this.tone(n, 0.34, 'triangle', 0.17, null, i * 0.16));
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.engine) this.engine.gain.gain.value = 0;
    return this.muted;
  }
}
