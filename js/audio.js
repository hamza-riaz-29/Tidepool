// Generative soundscape: no audio files, everything synthesized with Web Audio.
const PENTA = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];

export class Soundscape {
  constructor() {
    this.ctx = null;
    this.ambientOn = false;
    this.sfxOn = true;
    this.volume = 0.6;
    this.chimeTimer = null;
  }

  /** Must be called from a user gesture (browser autoplay rules). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      const ctx = (this.ctx = new AC());
      this.out = ctx.createGain();
      this.out.gain.value = this.volume;
      this.out.connect(ctx.destination);

      // a cheap "space" for chimes: feedback delay
      this.delay = ctx.createDelay(1.5);
      this.delay.delayTime.value = 0.42;
      const fb = ctx.createGain();
      fb.gain.value = 0.38;
      const wet = ctx.createGain();
      wet.gain.value = 0.35;
      this.delay.connect(fb).connect(this.delay);
      this.delay.connect(wet).connect(this.out);

      this.ambient = ctx.createGain();
      this.ambient.gain.value = 0;
      this.ambient.connect(this.out);
      this.buildOcean();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  buildOcean() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 6;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // brown noise
      data[i] = last * 3.2;
    }
    // crossfade loop seam
    const fade = ctx.sampleRate * 0.5;
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      data[i] = data[i] * k + data[len - fade + i] * (1 - k);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopEnd = (len - fade) / ctx.sampleRate;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    const swell = ctx.createGain();
    swell.gain.value = 0.55;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 0.3;
    lfo.connect(lfoAmt).connect(swell.gain);
    src.connect(lp).connect(swell).connect(this.ambient);
    src.start();
    lfo.start();
  }

  setVolume(v) {
    this.volume = v;
    if (this.ctx) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
  }

  setAmbient(on) {
    this.ambientOn = on;
    if (!this.unlock()) return;
    const now = this.ctx.currentTime;
    this.ambient.gain.cancelScheduledValues(now);
    this.ambient.gain.setTargetAtTime(on ? 0.5 : 0, now, 0.8);
    clearTimeout(this.chimeTimer);
    if (on) this.scheduleChime();
  }

  scheduleChime() {
    this.chimeTimer = setTimeout(() => {
      if (!this.ambientOn) return;
      const f = PENTA[Math.floor(Math.random() * PENTA.length)] * (Math.random() < 0.3 ? 2 : 1);
      this.tone(f, { type: 'sine', gain: 0.035, attack: 0.04, decay: 3.2, toDelay: true, dest: this.ambient });
      this.scheduleChime();
    }, 2500 + Math.random() * 5000);
  }

  tone(freq, { type = 'sine', gain = 0.1, attack = 0.01, decay = 0.6, when = 0, slideTo = null, toDelay = false, dest = null } = {}) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + decay * 0.6);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
    o.connect(g);
    g.connect(dest || this.out);
    if (toDelay) g.connect(this.delay);
    o.start(t0);
    o.stop(t0 + attack + decay + 0.05);
  }

  sfx(fn) {
    if (!this.sfxOn || !this.unlock()) return;
    fn();
  }

  blip() {
    this.sfx(() => this.tone(700 + Math.random() * 300, { slideTo: 1500, gain: 0.05, decay: 0.12 }));
  }

  plop() {
    this.sfx(() => this.tone(320, { slideTo: 120, gain: 0.08, decay: 0.18, type: 'triangle' }));
  }

  start() {
    this.sfx(() => {
      [392, 523.25].forEach((f, i) => this.tone(f, { gain: 0.07, decay: 0.9, when: i * 0.12, toDelay: true }));
    });
  }

  hatch() {
    this.sfx(() => {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
        this.tone(f, { type: 'triangle', gain: 0.08, decay: 1.2, when: i * 0.09, toDelay: true }));
    });
  }

  bell() {
    this.sfx(() => {
      this.tone(880, { gain: 0.09, decay: 2.6, toDelay: true });
      this.tone(1320, { gain: 0.04, decay: 2.2, toDelay: true });
    });
  }

  release() {
    this.sfx(() => [440, 349.23, 293.66].forEach((f, i) => this.tone(f, { gain: 0.06, decay: 0.7, when: i * 0.14 })));
  }
}
