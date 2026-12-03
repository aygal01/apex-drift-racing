// Sound for Apex Drift Racing: everything is synthesized live with the
// Web Audio API — engine hum, skid, chimes and a looping original bass
// line. No audio files, no network.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.skidGain = null;
    this.musicTimer = null;
    this.musicStep = 0;
    this.musicOn = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
    } catch (e) {
      return false;
    }
    // Engine: two detuned saws through a lowpass, gain follows the throttle.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 900;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filt);
    this.engineOsc2.connect(filt);
    filt.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc.start();
    this.engineOsc2.start();
    // Skid: looped white noise through a bandpass.
    const len = this.ctx.sampleRate * 1;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    bp.Q.value = 0.8;
    this.skidGain = this.ctx.createGain();
    this.skidGain.gain.value = 0;
    noise.connect(bp);
    bp.connect(this.skidGain);
    this.skidGain.connect(this.ctx.destination);
    noise.start();
    return true;
  }

  setMuted(m) {
    this.muted = m;
    if (this.engineGain) this.engineGain.gain.value = 0;
    if (this.skidGain) this.skidGain.gain.value = 0;
  }

  // Called every frame while racing: pitch follows speed, gain follows
  // throttle; skid noise fades in while drifting or off the road.
  engine(speedN, throttle, drifting, offTrack) {
    if (!this.ctx || this.muted) return;
    const f = 55 + speedN * 165 + throttle * 22;
    this.engineOsc.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(f * 1.494, this.ctx.currentTime, 0.06);
    const g = 0.028 + throttle * 0.05 + speedN * 0.03;
    this.engineGain.gain.setTargetAtTime(g, this.ctx.currentTime, 0.08);
    const skid = drifting ? 0.06 : offTrack ? 0.035 : 0;
    this.skidGain.gain.setTargetAtTime(skid, this.ctx.currentTime, 0.05);
  }

  engineOff() {
    if (!this.ctx) return;
    this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    this.skidGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
  }

  tone(freq, dur, type = 'square', vol = 0.12, when = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  beep(final = false) {
    this.tone(final ? 1320 : 880, final ? 0.5 : 0.16, 'square', 0.14);
  }

  pickup() {
    this.tone(660, 0.1, 'sine', 0.16);
    this.tone(990, 0.14, 'sine', 0.16, 0.07);
  }

  pad() {
    this.tone(440, 0.08, 'sawtooth', 0.1);
    this.tone(880, 0.16, 'sawtooth', 0.1, 0.06);
  }

  bump() {
    this.tone(140, 0.1, 'triangle', 0.14);
  }

  fanfare() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((n, i) => this.tone(n, 0.22, 'triangle', 0.16, i * 0.13));
  }

  // Original loop: a driving 16-step bass riff in A minor with a sparse
  // lead. Scheduled ahead in small chunks so it stays in time.
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this.musicStep = 0;
    const bass = [55, 0, 55, 0, 65.41, 0, 55, 0, 49, 0, 49, 0, 58.27, 0, 65.41, 0];
    const lead = [220, 0, 261.63, 329.63, 0, 293.66, 0, 261.63, 220, 0, 196, 0, 246.94, 0, 293.66, 0];
    const stepDur = 60 / 132 / 2; // 132 BPM eighth notes
    let nextTime = this.ctx.currentTime + 0.05;
    const tick = () => {
      if (!this.musicOn || !this.ctx) return;
      while (nextTime < this.ctx.currentTime + 0.25) {
        const i = this.musicStep % 16;
        const b = bass[i];
        const l = lead[i];
        if (b && !this.muted) this.noteAt(b, nextTime, stepDur * 0.95, 'triangle', 0.11);
        if (l && !this.muted) this.noteAt(l, nextTime, stepDur * 0.9, 'sine', 0.05);
        nextTime += stepDur;
        this.musicStep++;
      }
      this.musicTimer = setTimeout(tick, 90);
    };
    tick();
  }

  noteAt(freq, t0, dur, type, vol) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  stopMusic() {
    this.musicOn = false;
    if (this.musicTimer) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }
}
