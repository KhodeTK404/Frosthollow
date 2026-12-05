// ============================================================================
// AUDIO — wind, music and every sound effect, synthesised at runtime.
//
// There are no audio files in this project, so everything here is built from
// oscillators and filtered noise. A single AudioContext lives for the whole
// session: a browser allows only a handful, and the game may restart.
// ============================================================================

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.musicOn = true;
    this.noiseBuffer = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.windGain = null;
    this.windFilter = null;

    // Music sequencer state — a slow nordic figure in D minor.
    this.step = 0;
    this.timer = 0;
    this.tempo = 0.46;
    this.scale = [146.83, 174.61, 196.0, 220.0, 261.63, 293.66, 349.23];
    this.mood = 0; // 0 = calm village, 1 = combat
  }

  /// Must run inside a user gesture (a tap or a key press) the first time,
  /// or mobile browsers leave the context suspended and silent.
  init() {
    if (this.ready) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;

    try {
      this.ctx = new Ctor();
    } catch {
      return;
    }

    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.7;
    this.master.connect(ctx.destination);

    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.16;
    this.musicGain.connect(this.master);

    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = 0.55;
    this.sfxGain.connect(this.master);

    // Two seconds of white noise, reused by wind, swings, impacts and breath.
    const length = Math.floor(ctx.sampleRate * 2);
    this.noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

    this.buildWind();
    this.ready = true;
    if (ctx.state === 'suspended') ctx.resume();
  }

  /// Continuous wind: filtered noise, with a slow LFO gusting the cutoff.
  buildWind() {
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.value = 0.1;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();

    // A second, band-passed layer gives the wind a whistle at the treeline.
    const whistle = ctx.createBufferSource();
    whistle.buffer = this.noiseBuffer;
    whistle.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 780;
    band.Q.value = 6;
    const whistleGain = ctx.createGain();
    whistleGain.gain.value = 0.018;
    whistle.connect(band);
    band.connect(whistleGain);
    whistleGain.connect(this.master);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.06;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 220;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    this.windGain = gain;
    this.windFilter = filter;
  }

  /// The music gain follows the situation: louder and lower in combat.
  setMood(mood) {
    this.mood = mood;
  }

  setMusicOn(on) {
    this.musicOn = on;
    if (!this.ready) return;
    this.musicGain.gain.setTargetAtTime(on ? 0.16 : 0, this.ctx.currentTime, 0.4);
  }

  setWindLevel(level) {
    if (!this.ready) return;
    // 0 on a calm day, 1 in a blizzard.
    this.windGain.gain.setTargetAtTime(0.06 + level * 0.16, this.ctx.currentTime, 1.2);
  }

  /// Advances the music sequencer. Called from the scene each frame.
  update(dt) {
    if (!this.ready || !this.musicOn) return;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = this.tempo;

    const beat = this.step % 16;
    // A sparse melody: root on the downbeat, a wandering note above it.
    const pattern = [0, 4, 2, 5, 3, 4, 1, 2, 0, 5, 3, 6, 2, 4, 1, 3];
    const note = this.scale[pattern[beat] % this.scale.length];

    if (beat % 4 === 0) this.drone(note / 2, 2.6);
    if (beat % 2 === 0) this.pluck(note, 0.9);
    if (this.mood > 0.5 && beat % 8 === 2) this.pluck(note * 1.5, 0.5);

    this.step++;
  }

  pluck(freq, length) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + length);

    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + length + 0.1);
  }

  drone(freq, length) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.13, now + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.001, now + length);

    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + length + 0.1);
  }

  // ------------------------------------------------------------ helpers ---
  noise(duration, { type = 'lowpass', freq = 800, q = 1, gain = 0.3, sweepTo = null } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.playbackRate.value = 0.8 + Math.random() * 0.4;

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, now);
    if (sweepTo !== null) filter.frequency.exponentialRampToValueAtTime(sweepTo, now + duration);
    filter.Q.value = q;

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    source.connect(filter);
    filter.connect(amp);
    amp.connect(this.sfxGain);
    source.start(now);
    source.stop(now + duration + 0.05);
  }

  tone(freq, duration, { type = 'sine', gain = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(gain, now + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(amp);
    amp.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  // ---------------------------------------------------------------- SFX ---
  play(name) {
    if (!this.ready) return;
    switch (name) {
      case 'swing':
        this.noise(0.22, { type: 'bandpass', freq: 900, q: 1.4, gain: 0.16, sweepTo: 2400 });
        break;
      case 'hit':
        this.noise(0.18, { type: 'lowpass', freq: 900, q: 1, gain: 0.34, sweepTo: 140 });
        this.tone(120, 0.16, { type: 'square', gain: 0.1, slideTo: 60 });
        break;
      case 'crit':
        this.noise(0.24, { type: 'lowpass', freq: 1400, q: 1, gain: 0.42, sweepTo: 120 });
        this.tone(220, 0.22, { type: 'triangle', gain: 0.14, slideTo: 80 });
        break;
      case 'hurt':
        this.tone(180, 0.24, { type: 'sawtooth', gain: 0.12, slideTo: 70 });
        this.noise(0.2, { type: 'lowpass', freq: 700, gain: 0.16, sweepTo: 200 });
        break;
      case 'block':
        this.tone(880, 0.1, { type: 'square', gain: 0.09, slideTo: 620 });
        this.noise(0.14, { type: 'bandpass', freq: 2200, q: 3, gain: 0.2 });
        break;
      case 'bow':
        this.noise(0.14, { type: 'bandpass', freq: 1500, q: 2.5, gain: 0.2, sweepTo: 500 });
        this.tone(320, 0.1, { type: 'triangle', gain: 0.06, slideTo: 180 });
        break;
      case 'arrowhit':
        this.noise(0.1, { type: 'bandpass', freq: 1800, q: 2, gain: 0.22 });
        break;
      case 'fire':
        this.noise(0.5, { type: 'lowpass', freq: 1800, q: 0.8, gain: 0.3, sweepTo: 300 });
        this.tone(90, 0.4, { type: 'sawtooth', gain: 0.08, slideTo: 40 });
        break;
      case 'explode':
        this.noise(0.7, { type: 'lowpass', freq: 2200, q: 0.7, gain: 0.45, sweepTo: 90 });
        this.tone(70, 0.6, { type: 'square', gain: 0.12, slideTo: 30 });
        break;
      case 'frost':
        this.noise(0.4, { type: 'highpass', freq: 2400, q: 1.4, gain: 0.2, sweepTo: 600 });
        this.tone(1200, 0.3, { type: 'sine', gain: 0.07, slideTo: 780 });
        break;
      case 'heal':
        [523.25, 659.25, 783.99].forEach((f, i) => this.tone(f, 0.55, { type: 'sine', gain: 0.1, delay: i * 0.09 }));
        break;
      case 'coin':
        this.tone(1046, 0.09, { type: 'square', gain: 0.07 });
        this.tone(1568, 0.12, { type: 'square', gain: 0.06, delay: 0.06 });
        break;
      case 'pickup':
        this.tone(660, 0.12, { type: 'triangle', gain: 0.1 });
        this.tone(990, 0.16, { type: 'triangle', gain: 0.08, delay: 0.07 });
        break;
      case 'levelup':
        [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          this.tone(f, 0.7, { type: 'triangle', gain: 0.11, delay: i * 0.12 }));
        break;
      case 'quest':
        this.tone(523.25, 0.5, { type: 'triangle', gain: 0.1 });
        this.tone(659.25, 0.6, { type: 'triangle', gain: 0.09, delay: 0.16 });
        break;
      case 'death':
        [220, 174.61, 146.83, 110].forEach((f, i) =>
          this.tone(f, 1.1, { type: 'sine', gain: 0.12, delay: i * 0.22 }));
        break;
      case 'roar':
        this.noise(1.1, { type: 'lowpass', freq: 380, q: 1.2, gain: 0.4, sweepTo: 120 });
        this.tone(70, 1.0, { type: 'sawtooth', gain: 0.16, slideTo: 42 });
        break;
      case 'breath':
        this.noise(0.9, { type: 'lowpass', freq: 1100, q: 0.9, gain: 0.28, sweepTo: 260 });
        break;
      case 'step':
        this.noise(0.09, { type: 'lowpass', freq: 520, q: 1, gain: 0.1 });
        break;
      case 'click':
        this.tone(520, 0.06, { type: 'square', gain: 0.05, slideTo: 400 });
        break;
      case 'menu':
        this.tone(392, 0.1, { type: 'triangle', gain: 0.06 });
        break;
      default:
        break;
    }
  }

  dispose() {
    if (this.ctx && this.ctx.state !== 'closed') this.ctx.close();
    this.ctx = null;
    this.ready = false;
  }
}

// One engine for the whole session: a scene restart must not build a second
// AudioContext, which browsers cap at a small number.
export const audio = new AudioEngine();
