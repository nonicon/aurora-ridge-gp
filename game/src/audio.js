// Synthesised sound, no audio files: an engine hum that follows the speed,
// tyre noise while drifting, and beeps for the countdown and the laps.
// Everything is built with the Web Audio API, so the game loads nothing.
export class SoundEngine {
  constructor() {
    this.context = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.noiseGain = null;
    this.started = false;
  }

  // Called from the first user gesture; browsers block audio before one.
  ensure() {
    if (this.context) {
      if (this.context.state === 'suspended') void this.context.resume();
      return;
    }
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      this.context = new AudioContext();
    } catch {
      this.context = null;
      return;
    }
    const ctx = this.context;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 700;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(ctx.destination);
    this.engineOsc.start();
    this.engineOsc2.start();

    // Looping filtered noise for skids and off-track rumble.
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 900;
    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0;
    noise.connect(noiseFilter);
    noiseFilter.connect(this.noiseGain);
    this.noiseGain.connect(ctx.destination);
    noise.start();
    this.started = true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.engineGain) this.engineGain.gain.value = 0;
    if (this.noiseGain) this.noiseGain.gain.value = 0;
    return this.muted;
  }

  // Called every frame while racing: speed 0..maxSpeed, drifting bool.
  update(speed, drifting, racing) {
    if (!this.context || this.muted) return;
    const t = this.context.currentTime;
    const ratio = Math.max(0, Math.min(1, speed / 58));
    const target = racing ? 0.045 + ratio * 0.05 : 0;
    this.engineGain.gain.setTargetAtTime(target, t, 0.08);
    const freq = 52 + ratio * 165 + (drifting ? 12 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(freq * 1.5 + 3, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(500 + ratio * 2400, t, 0.1);
    this.noiseGain.gain.setTargetAtTime(drifting ? 0.05 : 0, t, 0.05);
  }

  beep(freq, duration, when = 0) {
    if (!this.context || this.muted) return;
    const ctx = this.context;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  countdownBeep(final) {
    this.beep(final ? 880 : 440, final ? 0.5 : 0.18);
  }

  lapChime() {
    this.beep(660, 0.12, 0);
    this.beep(880, 0.12, 0.12);
    this.beep(1320, 0.3, 0.24);
  }

  finishFanfare() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((freq, i) => this.beep(freq, 0.22, i * 0.14));
  }
}
