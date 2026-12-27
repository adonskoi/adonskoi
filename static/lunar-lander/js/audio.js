'use strict';

// All sounds are made in code, so there are no audio files to load.
globalThis.Lander ??= {};
{
  const NOISE_SECONDS = 2;

  class Sound {
    constructor(muted) {
      this.muted = muted;
      this.ctx = null;
    }

    // Browsers allow sound only after a key press or a touch.
    unlock() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      if (!globalThis.AudioContext) return;
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.ctx.destination);

      const { sampleRate } = this.ctx;
      this.noise = this.ctx.createBuffer(1, sampleRate * NOISE_SECONDS, sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

      this.engine = this.addNoise(420, 0);
    }

    addNoise(cutoff, volume) {
      const source = this.ctx.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      const gain = this.ctx.createGain();
      gain.gain.value = volume;
      source.connect(filter).connect(gain).connect(this.master);
      source.start();
      return { source, filter, gain };
    }

    setMuted(muted) {
      this.muted = muted;
      if (this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.02);
    }

    setThrust(level) {
      if (this.ctx) this.engine.gain.gain.setTargetAtTime(Math.min(level, 1.6) * 0.35, this.ctx.currentTime, 0.03);
    }

    beep(frequency, delay, length) {
      const start = this.ctx.currentTime + delay;
      const oscillator = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      oscillator.type = 'square';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.06, start);
      gain.gain.setTargetAtTime(0, start + length, 0.02);
      oscillator.connect(gain).connect(this.master);
      oscillator.start(start);
      oscillator.stop(start + length + 0.2);
    }

    explode() {
      const now = this.ctx.currentTime;
      const { source, filter, gain } = this.addNoise(1800, 0.7);
      filter.frequency.exponentialRampToValueAtTime(80, now + 1.4);
      gain.gain.setTargetAtTime(0, now + 0.1, 0.35);
      source.stop(now + 2);
    }

    play(name) {
      if (!this.ctx) return;
      if (name === 'good') [523, 659, 784, 1047].forEach((f, i) => this.beep(f, i * 0.12, 0.1));
      if (name === 'hard') [392, 330].forEach((f, i) => this.beep(f, i * 0.16, 0.13));
      if (name === 'lowfuel') [880, 880, 880].forEach((f, i) => this.beep(f, i * 0.22, 0.1));
      if (name === 'nofuel') [440, 330, 220].forEach((f, i) => this.beep(f, i * 0.2, 0.16));
      if (name === 'crash') this.explode();
    }
  }

  Lander.Sound = Sound;
}
