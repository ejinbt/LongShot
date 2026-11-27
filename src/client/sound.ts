// Daily Derby Acoustic Web Audio Synthesizer Engine
// Reddit Devvit Web compliant:
//   - No autoplay (only unlocks on explicit user interaction)
//   - Persistent mute/unmute control
//   - Auto-silences on document visibilitychange (tab switch / scroll away)

import type { AccessoryId } from './sprites/accessories.js';

const STORAGE_MUTE_KEY = 'daily_derby_muted_v1';

class DerbySoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private loopNoiseBuffer: AudioBuffer | null = null;
  private muted = false;

  private gallopTimer: number | null = null;
  private gallopStep = 0;
  private gallopSurface: 'dry' | 'muddy' | 'snow' | 'night' = 'dry';
  private gallopIntensity = 0;
  private gallopSlowMo = 1;
  private gallopVolume = 1;

  // Rain ambience state
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private rainDropTimer: number | null = null;
  private isRainActive = false;

  // Snow wind ambience state
  private snowSource: AudioBufferSourceNode | null = null;
  private snowGain: GainNode | null = null;
  private snowLfo: OscillatorNode | null = null;
  private isSnowActive = false;

  // Night ambience state (warm stadium hum + subtle evening crickets)
  private nightHumOsc: OscillatorNode | null = null;
  private nightHumGain: GainNode | null = null;
  private nightChirpTimer: number | null = null;
  private isNightActive = false;

  // Crowd murmur state (pre-race grandstand chatter)
  private murmurSource: AudioBufferSourceNode | null = null;
  private murmurGain: GainNode | null = null;
  private murmurLfo: OscillatorNode | null = null;
  private isMurmurActive = false;

  // Live crowd cheer/roar state (racing excitement)
  private cheerSource: AudioBufferSourceNode | null = null;
  private cheerGain: GainNode | null = null;
  private cheerFilter: BiquadFilterType | null = null;
  private cheerFilterNode: BiquadFilterNode | null = null;
  private isCheerActive = false;
  private crowdType: 'quiet' | 'loud' = 'loud';

  constructor() {
    try {
      this.muted = window.localStorage.getItem(STORAGE_MUTE_KEY) === 'true';
    } catch {
      this.muted = false;
    }

    // Reddit Devvit requirement: silence ongoing audio when tab/post loses visibility
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.stopGallop();
        this.stopAllAmbience();
        if (this.ctx && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      }
    });
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      window.localStorage.setItem(STORAGE_MUTE_KEY, String(this.muted));
    } catch {
      // Ignore storage errors in restricted webviews
    }

    if (this.muted) {
      this.stopGallop();
      this.stopAllAmbience();
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);
      }
    } else {
      this.unlock();
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setValueAtTime(0.42, this.ctx.currentTime);
      }
      this.playSwitchClick();
    }
    return this.muted;
  }

  /**
   * Lazily creates and resumes AudioContext inside a user gesture.
   */
  public unlock(): boolean {
    if (this.muted) return false;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();

        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 18;
        comp.ratio.value = 6;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.42;

        this.masterGain.connect(comp);
        comp.connect(this.ctx.destination);
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
        this.loopNoiseBuffer = this.createPinkNoiseBuffer(this.ctx, 3.2);
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  /**
   * Paul Kellet 1/f filter generating smooth, natural pink noise for rain and crowd beds.
   */
  private createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      data[i] = pink * 0.11; // scale to safe normalized bounds
    }
    return buf;
  }

  private getLoopNoiseBuffer(): AudioBuffer {
    if (!this.loopNoiseBuffer && this.ctx) {
      this.loopNoiseBuffer = this.createPinkNoiseBuffer(this.ctx, 3.2);
    }
    return this.loopNoiseBuffer || this.createNoiseBuffer(this.ctx || new AudioContext());
  }

  private playFilteredNoise(
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    peakGain: number
  ) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, startTime);
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.008, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  private playWarmTone(
    startTime: number,
    duration: number,
    freqStart: number,
    freqEnd: number,
    type: OscillatorType,
    peakGain: number,
    lowpassFreq = 2600
  ) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);
    }

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lowpassFreq, startTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.012, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  /* ------------------------------------------------------------------------
     1. UI & PADDOCK INTERACTION SOUNDS
     ------------------------------------------------------------------------ */

  /** Crisp racecard paper flick + soft woodblock tap when switching horses */
  public playCardFlip() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.playFilteredNoise(t, 0.045, 'bandpass', 1900, 1.4, 0.22);
    this.playWarmTone(t + 0.008, 0.055, 520, 380, 'triangle', 0.14, 1400);
  }

  /** Subtle mechanical toggle click for theme switch / mute unmute */
  public playSwitchClick() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.playFilteredNoise(t, 0.022, 'highpass', 2400, 1.0, 0.18);
    this.playWarmTone(t, 0.04, 680, 440, 'triangle', 0.12, 1800);
  }

  /** Tactile button press for Enter Paddock / navigation */
  public playButtonTap() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.playWarmTone(t, 0.07, 360, 520, 'triangle', 0.18, 1600);
    this.playFilteredNoise(t, 0.025, 'bandpass', 1500, 1.2, 0.12);
  }

  /** Two crisp carrot crunches + happy wooden pop */
  public playCarrotCrunch() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;
    // Crunch 1
    this.playFilteredNoise(t, 0.055, 'bandpass', 2300, 1.6, 0.34);
    this.playWarmTone(t, 0.045, 290, 210, 'triangle', 0.12, 1100);
    // Crunch 2
    this.playFilteredNoise(t + 0.085, 0.065, 'bandpass', 2700, 1.8, 0.38);
    // Warm cheerful pop
    this.playWarmTone(t + 0.13, 0.1, 440, 660, 'sine', 0.16, 2200);
  }

  /** Mid-race crowd carrot surge: crisp crunch + rising speed-up whoosh */
  public playCarrotSurge() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;
    // Quick crisp crunch
    this.playFilteredNoise(t, 0.05, 'bandpass', 2400, 1.7, 0.34);
    this.playFilteredNoise(t + 0.065, 0.055, 'bandpass', 2800, 1.8, 0.36);
    // Rising speed-up whoosh
    if (this.noiseBuffer && this.masterGain) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.6;
      filter.frequency.setValueAtTime(520, t + 0.08);
      filter.frequency.exponentialRampToValueAtTime(2600, t + 0.34);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t + 0.08);
      gain.gain.linearRampToValueAtTime(0.26, t + 0.16);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(t + 0.08);
      src.stop(t + 0.38);
    }
    this.playWarmTone(t + 0.09, 0.24, 380, 820, 'triangle', 0.18, 2800);
  }

  /** Metallic brass bell ring using authentic inharmonic bell partials */
  public playBrassBell() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;
    const base = 784; // G5
    const partials: Array<[number, number, number]> = [
      [1.0, 0.24, 0.65],
      [2.0, 0.14, 0.48],
      [2.76, 0.11, 0.36],
      [4.07, 0.06, 0.24],
    ];
    for (const [ratio, amp, dur] of partials) {
      this.playWarmTone(t, dur, base * ratio, base * ratio, 'sine', amp, 6000);
    }
    // Crisp metallic clapper strike
    this.playFilteredNoise(t, 0.022, 'highpass', 3800, 1.0, 0.2);
  }

  /** Mechanical tote-printer ticket stamp + warm confirmation chime */
  public playTicketStamp() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;
    // Heavy stamp thud
    this.playWarmTone(t, 0.085, 175, 68, 'triangle', 0.36, 650);
    this.playFilteredNoise(t, 0.045, 'bandpass', 1200, 1.1, 0.26);
    // Paper feed snap + brass confirmation chime
    this.playFilteredNoise(t + 0.08, 0.04, 'highpass', 2600, 1.0, 0.14);
    this.playWarmTone(t + 0.1, 0.18, 587.33, 587.33, 'triangle', 0.16, 2200); // D5
    this.playWarmTone(t + 0.18, 0.26, 880, 880, 'triangle', 0.18, 2600); // A5
  }

  /* ------------------------------------------------------------------------
     2. RACECOURSE DRAMA & LIVE GALLOP SOUNDS
     ------------------------------------------------------------------------ */

  /** Metallic starting gate latch clang + classic 4-note brass racecourse bugle */
  public playGateOpenAndBugle() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;

    // Gate clang
    this.playFilteredNoise(t, 0.08, 'bandpass', 1600, 2.2, 0.38);
    this.playWarmTone(t, 0.12, 240, 120, 'sawtooth', 0.24, 900);
    this.playWarmTone(t, 0.14, 620, 580, 'triangle', 0.16, 2400);

    // Quick 4-note brass bugle call: C5 -> E5 -> G5 -> C6
    const notes: Array<[number, number, number]> = [
      [0.09, 523.25, 0.1],
      [0.19, 659.25, 0.1],
      [0.29, 783.99, 0.1],
      [0.39, 1046.5, 0.28],
    ];
    for (const [offset, freq, dur] of notes) {
      this.playWarmTone(t + offset, dur, freq, freq, 'sawtooth', 0.12, 1900);
      this.playWarmTone(t + offset, dur, freq, freq, 'triangle', 0.14, 2400);
    }
  }

  /** Soft rhythmic triple-beat hoof cadence during the live race */
  public startGallop(surface: boolean | 'dry' | 'muddy' | 'snow' | 'night', initialDelayMs = 120) {
    this.stopGallop();
    if (this.muted || !this.unlock()) return;

    this.gallopSurface = typeof surface === 'boolean' ? (surface ? 'muddy' : 'dry') : surface;
    this.gallopStep = 0;
    this.gallopIntensity = 0;
    this.gallopSlowMo = 1;
    this.gallopVolume = 1;

    const scheduleNext = () => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') {
        this.stopGallop();
        return;
      }

      const t = this.ctx.currentTime;
      const beat = this.gallopStep % 4;
      const slowFactor = Math.max(0.4, Math.min(1, this.gallopSlowMo));
      const vol = Math.max(0, Math.min(1.2, this.gallopVolume));
      const pitchScale = 0.72 + 0.28 * slowFactor;

      // Classic horse gallop rhythm: da-da-DUM - (rest)
      if (beat !== 3 && vol > 0.05) {
        const accent = (beat === 2 ? 1.25 : 0.85) * vol;
        const baseFreq =
          (this.gallopSurface === 'muddy' ? 95 : this.gallopSurface === 'snow' ? 104 : 122) * pitchScale;
        this.playWarmTone(t, 0.055 / Math.sqrt(slowFactor), baseFreq + beat * 12 * pitchScale, 46, 'triangle', 0.15 * accent, 420);

        if (this.gallopSurface === 'muddy') {
          // Subtle wet-turf mud splash
          this.playFilteredNoise(t, 0.045, 'bandpass', (950 + beat * 140) * pitchScale, 1.5, 0.09 * accent);
        } else if (this.gallopSurface === 'snow') {
          // Crisp packed-snow hoof crunch
          this.playFilteredNoise(t, 0.04, 'bandpass', (1850 + beat * 180) * pitchScale, 1.8, 0.085 * accent);
        } else {
          // Soft dry turf kick (dry or night dirt)
          this.playFilteredNoise(t, 0.03, 'lowpass', 720 * pitchScale, 0.9, 0.08 * accent);
        }
      }

      this.gallopStep++;
      // Slightly faster cadence in the final stretch, smoothly spaced out during slow-mo
      const baseMs = Math.max(88, Math.round(118 - this.gallopIntensity * 24));
      const rawDelay = beat === 2 ? Math.round(baseMs * 1.45) : baseMs;
      const delay = Math.round(rawDelay / slowFactor);
      this.gallopTimer = window.setTimeout(scheduleNext, delay);
    };

    // Start hoofbeats right as the horses break from the gate (or resume after PHOTO freeze)
    this.gallopTimer = window.setTimeout(scheduleNext, Math.max(20, initialDelayMs));
  }

  public setGallopIntensity(progressZeroToOne: number) {
    this.gallopIntensity = Math.max(0, Math.min(1, progressZeroToOne));
  }

  public setGallopSlowMo(factor: number) {
    this.gallopSlowMo = Math.max(0.4, Math.min(1, factor));
  }

  public setGallopVolume(vol: number) {
    this.gallopVolume = Math.max(0, Math.min(1.2, vol));
  }

  public stopGallop() {
    if (this.gallopTimer !== null) {
      window.clearTimeout(this.gallopTimer);
      this.gallopTimer = null;
    }
  }

  /* ------------------------------------------------------------------------
     2B. CROWD & WEATHER AMBIENCE ENGINE
     ------------------------------------------------------------------------ */

  /**
   * Authentic ambient rain with continuous pink-filtered turf patter
   * and organic micro-droplet clicks.
   */
  public startRain() {
    if (this.muted || !this.unlock() || !this.ctx || !this.masterGain) return;
    if (this.isRainActive) return;
    this.isRainActive = true;

    try {
      const t = this.ctx.currentTime;
      const buffer = this.getLoopNoiseBuffer();

      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      // Warm turf rain filter
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2100, t);
      filter.Q.value = 0.85;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      // Soft, pleasing rain bed: 0.048 volume
      gain.gain.linearRampToValueAtTime(0.048, t + 0.35);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      src.start(t);
      this.rainSource = src;
      this.rainGain = gain;

      // Micro-droplet generator (random grass & rail droplet transients)
      const scheduleDrop = () => {
        if (!this.isRainActive || this.muted || !this.ctx) return;
        const now = this.ctx.currentTime;
        const dropFreq = 3400 + Math.random() * 2400;
        const dropGain = 0.012 + Math.random() * 0.022;
        this.playFilteredNoise(now, 0.016, 'bandpass', dropFreq, 2.8, dropGain);
        const delay = 40 + Math.floor(Math.random() * 95);
        this.rainDropTimer = window.setTimeout(scheduleDrop, delay);
      };
      scheduleDrop();
    } catch {
      this.isRainActive = false;
    }
  }

  public stopRain() {
    this.isRainActive = false;
    if (this.rainDropTimer !== null) {
      window.clearTimeout(this.rainDropTimer);
      this.rainDropTimer = null;
    }
    if (this.rainGain && this.ctx) {
      const t = this.ctx.currentTime;
      this.rainGain.gain.setValueAtTime(Math.max(0.0001, this.rainGain.gain.value), t);
      this.rainGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      const src = this.rainSource;
      window.setTimeout(() => {
        try {
          src?.stop();
          src?.disconnect();
        } catch {}
      }, 280);
    }
    this.rainSource = null;
    this.rainGain = null;
  }

  /**
   * Pre-race grandstand murmur with human vocal formant resonances
   * (480Hz & 1120Hz) modulated by slow conversation waves.
   */
  public startCrowdMurmur(crowdType: 'quiet' | 'loud' = 'loud') {
    if (this.muted || !this.unlock() || !this.ctx || !this.masterGain) return;
    if (this.isMurmurActive) return;
    this.isMurmurActive = true;
    this.crowdType = crowdType;

    try {
      const t = this.ctx.currentTime;
      const buffer = this.getLoopNoiseBuffer();

      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      // Dual vocal formants
      const f1 = this.ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(480, t);
      f1.Q.value = 2.4;

      const f2 = this.ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.setValueAtTime(1120, t);
      f2.Q.value = 2.0;

      // Subtle LFO wave
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.setValueAtTime(0.42, t);
      lfoGain.gain.setValueAtTime(0.008, t);
      lfo.connect(lfoGain.gain);

      const targetVol = crowdType === 'loud' ? 0.046 : 0.026;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(targetVol, t + 0.35);

      src.connect(f1);
      src.connect(f2);
      f1.connect(gain);
      f2.connect(gain);
      gain.connect(this.masterGain);

      src.start(t);
      lfo.start(t);

      this.murmurSource = src;
      this.murmurGain = gain;
      this.murmurLfo = lfo;
    } catch {
      this.isMurmurActive = false;
    }
  }

  public stopCrowdMurmur() {
    this.isMurmurActive = false;
    if (this.murmurLfo) {
      try {
        this.murmurLfo.stop();
        this.murmurLfo.disconnect();
      } catch {}
      this.murmurLfo = null;
    }
    if (this.murmurGain && this.ctx) {
      const t = this.ctx.currentTime;
      this.murmurGain.gain.setValueAtTime(Math.max(0.0001, this.murmurGain.gain.value), t);
      this.murmurGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      const src = this.murmurSource;
      window.setTimeout(() => {
        try {
          src?.stop();
          src?.disconnect();
        } catch {}
      }, 220);
    }
    this.murmurSource = null;
    this.murmurGain = null;
  }

  /**
   * Live race crowd cheering and roar that builds dynamically as the pack
   * reaches the final stretch and crosses the wire.
   */
  public startRaceCrowd(crowdType: 'quiet' | 'loud' = 'loud') {
    this.stopCrowdMurmur();
    if (this.muted || !this.unlock() || !this.ctx || !this.masterGain) return;
    if (this.isCheerActive) return;
    this.isCheerActive = true;
    this.crowdType = crowdType;

    try {
      const t = this.ctx.currentTime;
      const buffer = this.getLoopNoiseBuffer();

      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      // Resonant roar filter
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(560, t);
      filter.Q.value = 1.8;

      const gain = this.ctx.createGain();
      const initialVol = crowdType === 'loud' ? 0.075 : 0.045;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(initialVol, t + 0.25);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      src.start(t);

      this.cheerSource = src;
      this.cheerGain = gain;
      this.cheerFilterNode = filter;
    } catch {
      this.isCheerActive = false;
    }
  }

  /**
   * Dynamically swells crowd roar and opens frequency spectrum towards the finish line.
   */
  public setCrowdCheerIntensity(progressZeroToOne: number) {
    if (!this.isCheerActive || !this.cheerGain || !this.cheerFilterNode || !this.ctx) return;
    const p = Math.max(0, Math.min(1, progressZeroToOne));
    const t = this.ctx.currentTime;

    const maxVol = this.crowdType === 'loud' ? 0.26 : 0.17;
    const baseVol = this.crowdType === 'loud' ? 0.075 : 0.045;
    const targetVol = baseVol + Math.pow(p, 1.8) * (maxVol - baseVol);

    const targetFreq = 560 + Math.pow(p, 1.5) * 880; // 560Hz -> 1440Hz

    this.cheerGain.gain.setValueAtTime(this.cheerGain.gain.value, t);
    this.cheerGain.gain.linearRampToValueAtTime(targetVol, t + 0.15);

    this.cheerFilterNode.frequency.setValueAtTime(this.cheerFilterNode.frequency.value, t);
    this.cheerFilterNode.frequency.linearRampToValueAtTime(targetFreq, t + 0.15);
  }

  /**
   * Smoothly settles crowd roar after the photo-finish flash.
   */
  public settleRaceCrowd() {
    if (!this.isCheerActive || !this.cheerGain || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.cheerGain.gain.setValueAtTime(Math.max(0.0001, this.cheerGain.gain.value), t);
    this.cheerGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    const src = this.cheerSource;
    window.setTimeout(() => {
      try {
        src?.stop();
        src?.disconnect();
      } catch {}
    }, 1250);
    this.isCheerActive = false;
    this.cheerSource = null;
    this.cheerGain = null;
    this.cheerFilterNode = null;
  }

  public stopRaceCrowd() {
    this.isCheerActive = false;
    if (this.cheerGain && this.ctx) {
      const t = this.ctx.currentTime;
      this.cheerGain.gain.setValueAtTime(Math.max(0.0001, this.cheerGain.gain.value), t);
      this.cheerGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      const src = this.cheerSource;
      window.setTimeout(() => {
        try {
          src?.stop();
          src?.disconnect();
        } catch {}
      }, 220);
    }
    this.cheerSource = null;
    this.cheerGain = null;
    this.cheerFilterNode = null;
  }

  /**
   * Soft winter breeze for snowy tracks using slow LFO-modulated pink noise.
   */
  public startSnowWind() {
    if (this.muted || !this.unlock() || !this.ctx || !this.masterGain) return;
    if (this.isSnowActive) return;
    this.isSnowActive = true;

    try {
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.getLoopNoiseBuffer();
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(520, t);
      filter.Q.value = 1.6;

      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.setValueAtTime(0.18, t);
      lfoGain.gain.setValueAtTime(210, t);
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.04, t + 0.45);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      src.start(t);
      lfo.start(t);

      this.snowSource = src;
      this.snowGain = gain;
      this.snowLfo = lfo;
    } catch {
      this.isSnowActive = false;
    }
  }

  public stopSnowWind() {
    this.isSnowActive = false;
    if (this.snowLfo) {
      try {
        this.snowLfo.stop();
        this.snowLfo.disconnect();
      } catch {}
      this.snowLfo = null;
    }
    if (this.snowGain && this.ctx) {
      const t = this.ctx.currentTime;
      this.snowGain.gain.setValueAtTime(Math.max(0.0001, this.snowGain.gain.value), t);
      this.snowGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      const src = this.snowSource;
      window.setTimeout(() => {
        try {
          src?.stop();
          src?.disconnect();
        } catch {}
      }, 280);
    }
    this.snowSource = null;
    this.snowGain = null;
  }

  /**
   * Subtle evening stadium floodlight warmth + distant summer-night cricket chirps.
   */
  public startNightAmbience() {
    if (this.muted || !this.unlock() || !this.ctx || !this.masterGain) return;
    if (this.isNightActive) return;
    this.isNightActive = true;

    try {
      const t = this.ctx.currentTime;
      // Very soft 120Hz warm stadium ballast hum
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(120, t);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.012, t + 0.5);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);

      this.nightHumOsc = osc;
      this.nightHumGain = gain;

      const scheduleChirp = () => {
        if (!this.isNightActive || this.muted || !this.ctx) return;
        const now = this.ctx.currentTime;
        const baseFreq = 3950 + Math.random() * 260;
        // Soft 3-pulse evening cricket trill
        for (let p = 0; p < 3; p++) {
          this.playWarmTone(now + p * 0.055, 0.036, baseFreq, baseFreq + 40, 'sine', 0.011, 5200);
        }
        const delay = 1100 + Math.floor(Math.random() * 1900);
        this.nightChirpTimer = window.setTimeout(scheduleChirp, delay);
      };
      this.nightChirpTimer = window.setTimeout(scheduleChirp, 420);
    } catch {
      this.isNightActive = false;
    }
  }

  public stopNightAmbience() {
    this.isNightActive = false;
    if (this.nightChirpTimer !== null) {
      window.clearTimeout(this.nightChirpTimer);
      this.nightChirpTimer = null;
    }
    if (this.nightHumGain && this.ctx) {
      const t = this.ctx.currentTime;
      this.nightHumGain.gain.setValueAtTime(Math.max(0.0001, this.nightHumGain.gain.value), t);
      this.nightHumGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      const osc = this.nightHumOsc;
      window.setTimeout(() => {
        try {
          osc?.stop();
          osc?.disconnect();
        } catch {}
      }, 280);
    }
    this.nightHumOsc = null;
    this.nightHumGain = null;
  }

  /**
   * Starts on-track weather and crowd murmur for pre-race countdown.
   */
  public startTrackAmbience(track: boolean | 'dry' | 'muddy' | 'snow' | 'night', crowdType: 'quiet' | 'loud' = 'loud') {
    const mode = typeof track === 'boolean' ? (track ? 'muddy' : 'dry') : track;
    if (mode === 'muddy') {
      this.stopSnowWind();
      this.stopNightAmbience();
      this.startRain();
    } else if (mode === 'snow') {
      this.stopRain();
      this.stopNightAmbience();
      this.startSnowWind();
    } else if (mode === 'night') {
      this.stopRain();
      this.stopSnowWind();
      this.startNightAmbience();
    } else {
      this.stopRain();
      this.stopSnowWind();
      this.stopNightAmbience();
    }
    this.startCrowdMurmur(crowdType);
  }

  /**
   * Starts weather layer alone (useful during live racing when crowd murmur switches to roar).
   */
  public startWeatherForTrack(track: 'dry' | 'muddy' | 'snow' | 'night') {
    if (track === 'muddy') {
      this.stopSnowWind();
      this.stopNightAmbience();
      this.startRain();
    } else if (track === 'snow') {
      this.stopRain();
      this.stopNightAmbience();
      this.startSnowWind();
    } else if (track === 'night') {
      this.stopRain();
      this.stopSnowWind();
      this.startNightAmbience();
    } else {
      this.stopRain();
      this.stopSnowWind();
      this.stopNightAmbience();
    }
  }

  /**
   * Stops all continuous ambient tracks (weather, murmur, roar).
   */
  public stopAllAmbience() {
    this.stopRain();
    this.stopSnowWind();
    this.stopNightAmbience();
    this.stopCrowdMurmur();
    this.stopRaceCrowd();
  }

  /** Muffled low skid/thud when a horse stumbles */
  public playStumble() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.playWarmTone(t, 0.14, 210, 82, 'triangle', 0.24, 600);
    this.playFilteredNoise(t, 0.11, 'bandpass', 680, 1.2, 0.18);
  }

  /** Vintage mechanical SLR camera shutter click synced to photo-finish flash */
  public playPhotoShutter() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;
    // Mirror slap + curtain snap
    this.playFilteredNoise(t, 0.032, 'highpass', 2600, 1.2, 0.34);
    this.playWarmTone(t, 0.03, 920, 420, 'triangle', 0.14, 2400);
    this.playFilteredNoise(t + 0.055, 0.028, 'bandpass', 3200, 1.5, 0.26);
  }

  /* ------------------------------------------------------------------------
     3. RESULTS PAYOFF SOUNDS
     ------------------------------------------------------------------------ */

  /** Warm brass celebratory chord arpeggio when your pick wins */
  public playVictoryFanfare() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;
    const notes: Array<[number, number, number]> = [
      [0.0, 523.25, 0.24],  // C5
      [0.09, 659.25, 0.24], // E5
      [0.18, 783.99, 0.28], // G5
      [0.28, 1046.5, 0.52], // C6
    ];
    for (const [offset, freq, dur] of notes) {
      this.playWarmTone(t + offset, dur, freq, freq, 'triangle', 0.2, 2600);
      this.playWarmTone(t + offset, dur, freq * 0.5, freq * 0.5, 'sine', 0.12, 1400);
    }
  }

  /** Classy mellow closing cadence when your horse did not win */
  public playFinishCadence() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.playWarmTone(t, 0.22, 440, 440, 'triangle', 0.15, 1600);      // A4
    this.playWarmTone(t + 0.16, 0.38, 392, 392, 'triangle', 0.16, 1500); // G4
  }

  /* ------------------------------------------------------------------------
     4. STABLE SHOP: HAY CURRENCY & 15 TAILORED ACCESSORY FOLEY SOUNDS
     ------------------------------------------------------------------------ */

  /** Interactive live-race tap-to-cheer crowd burst + bright upbeat pop */
  public playCrowdCheerBurst() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.playFilteredNoise(t, 0.16, 'bandpass', 1700, 1.2, 0.22);
    this.playWarmTone(t, 0.08, 493.88, 659.25, 'triangle', 0.14, 2400);
    this.playWarmTone(t + 0.055, 0.12, 659.25, 880, 'sine', 0.13, 3000);
  }

  /** Dry golden hay straw rustle + cheerful harvest double-chime */
  public playHayEarn() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.playFilteredNoise(t, 0.09, 'bandpass', 2600, 1.3, 0.22);
    this.playWarmTone(t + 0.03, 0.14, 587.33, 659.25, 'triangle', 0.16, 2400);
    this.playWarmTone(t + 0.12, 0.22, 880, 880, 'sine', 0.18, 3000);
  }

  /** Satisfying burlap hay bale thump + warm wooden trade chime */
  public playHaySpend() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.playWarmTone(t, 0.08, 180, 88, 'triangle', 0.26, 680);
    this.playFilteredNoise(t + 0.02, 0.075, 'bandpass', 2100, 1.4, 0.22);
    this.playWarmTone(t + 0.09, 0.18, 523.25, 783.99, 'triangle', 0.16, 2400);
  }

  /** Celebratory royal turf fanfare when claiming a horse's Reddit username */
  public playNameClaimFanfare() {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;
    const notes: Array<[number, number, number]> = [
      [0.0, 440, 0.14],
      [0.08, 554.37, 0.14],
      [0.16, 659.25, 0.16],
      [0.25, 880, 0.42],
    ];
    for (const [offset, freq, dur] of notes) {
      this.playWarmTone(t + offset, dur, freq, freq, 'triangle', 0.19, 2800);
      this.playWarmTone(t + offset, dur, freq * 0.5, freq * 0.5, 'sine', 0.1, 1400);
    }
    this.playFilteredNoise(t + 0.24, 0.06, 'highpass', 3200, 1.0, 0.14);
  }

  /** Tailored handcrafted foley/chime for equipping or previewing any of the 15 accessories */
  public playAccessoryEquip(id: AccessoryId) {
    if (!this.unlock() || !this.ctx) return;
    const t = this.ctx.currentTime;

    switch (id) {
      case 'gold_crown': {
        // Regal brass-gold triad shimmer
        const chord = [587.33, 739.99, 880, 1174.66];
        chord.forEach((f, idx) => {
          this.playWarmTone(t + idx * 0.045, 0.34, f, f, 'triangle', 0.15, 3600);
          this.playWarmTone(t + idx * 0.045, 0.28, f * 2, f * 2, 'sine', 0.06, 5200);
        });
        break;
      }
      case 'cowboy_hat': {
        // Crisp western leather brim snap + warm cowboy fifth twang
        this.playFilteredNoise(t, 0.045, 'bandpass', 1800, 1.8, 0.34);
        this.playWarmTone(t + 0.04, 0.18, 293.66, 286, 'sawtooth', 0.12, 1200);
        this.playWarmTone(t + 0.12, 0.24, 440, 434, 'triangle', 0.16, 1700);
        break;
      }
      case 'top_hat': {
        // Dapper Ascot silk brush + crisp woodblock double-tap
        this.playFilteredNoise(t, 0.06, 'bandpass', 2400, 1.2, 0.18);
        this.playWarmTone(t + 0.03, 0.07, 660, 520, 'triangle', 0.18, 2200);
        this.playWarmTone(t + 0.11, 0.16, 783.99, 783.99, 'sine', 0.15, 2800);
        break;
      }
      case 'wizard_hat': {
        // Ascending sparkling magic harp arpeggio
        const arp = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
        arp.forEach((f, idx) => {
          this.playWarmTone(t + idx * 0.035, 0.24, f, f * 1.01, 'sine', 0.13, 5200);
        });
        break;
      }
      case 'flower_crown':
      case 'garland': {
        // Soft petal rustle + gentle botanical harp bloom
        this.playFilteredNoise(t, 0.08, 'highpass', 2600, 0.9, 0.14);
        this.playWarmTone(t + 0.02, 0.2, 523.25, 523.25, 'sine', 0.14, 2800);
        this.playWarmTone(t + 0.09, 0.24, 659.25, 659.25, 'sine', 0.15, 3000);
        this.playWarmTone(t + 0.16, 0.28, 987.77, 987.77, 'sine', 0.12, 3400);
        break;
      }
      case 'halo': {
        // Ethereal radiant harmonic choir-bell shimmer
        this.playWarmTone(t, 0.48, 880, 880, 'sine', 0.14, 4800);
        this.playWarmTone(t + 0.04, 0.44, 1318.5, 1318.5, 'sine', 0.11, 5200);
        this.playWarmTone(t + 0.09, 0.42, 1760, 1760, 'sine', 0.08, 6000);
        break;
      }
      case 'pixel_shades': {
        // Slick retro snap + cool ascending synth slide
        this.playFilteredNoise(t, 0.028, 'highpass', 3200, 1.1, 0.24);
        this.playWarmTone(t + 0.02, 0.12, 240, 560, 'triangle', 0.2, 2400);
        this.playWarmTone(t + 0.11, 0.15, 660, 880, 'sine', 0.14, 3200);
        break;
      }
      case 'monocle': {
        // Delicate polished crystal lens ping
        this.playWarmTone(t, 0.32, 1480, 1480, 'sine', 0.16, 6000);
        this.playWarmTone(t + 0.015, 0.22, 2220, 2220, 'sine', 0.08, 6000);
        this.playFilteredNoise(t, 0.018, 'highpass', 4200, 1.0, 0.12);
        break;
      }
      case 'red_scarf':
      case 'leg_wraps': {
        // Cozy woven fabric flutter whoosh + snug tuck pop
        this.playFilteredNoise(t, 0.13, 'bandpass', 1450, 1.1, 0.24);
        this.playWarmTone(t + 0.08, 0.1, 340, 480, 'triangle', 0.14, 1800);
        break;
      }
      case 'royal_cape': {
        // Dramatic velvet cape billow + low regal brass swell
        this.playFilteredNoise(t, 0.2, 'bandpass', 950, 0.9, 0.28);
        this.playWarmTone(t + 0.05, 0.28, 220, 329.63, 'sawtooth', 0.1, 1300);
        this.playWarmTone(t + 0.08, 0.34, 440, 659.25, 'triangle', 0.16, 2200);
        break;
      }
      case 'gold_shoes': {
        // Bright metallic horseshoe anvil clink-clink!
        this.playWarmTone(t, 0.24, 1174.66, 1174.66, 'sine', 0.18, 6000);
        this.playWarmTone(t, 0.16, 2780, 2780, 'sine', 0.09, 6000);
        this.playWarmTone(t + 0.1, 0.28, 1396.91, 1396.91, 'sine', 0.18, 6000);
        this.playWarmTone(t + 0.1, 0.18, 3150, 3150, 'sine', 0.09, 6000);
        break;
      }
      case 'racing_boots': {
        // Snappy leather turf-boot double stomp
        this.playWarmTone(t, 0.06, 190, 74, 'triangle', 0.3, 700);
        this.playFilteredNoise(t, 0.035, 'bandpass', 1200, 1.4, 0.24);
        this.playWarmTone(t + 0.11, 0.07, 220, 82, 'triangle', 0.32, 760);
        this.playFilteredNoise(t + 0.11, 0.04, 'bandpass', 1500, 1.4, 0.26);
        break;
      }
      case 'flame_hooves': {
        // Fiery ignition flare + crackling heat whoosh
        this.playFilteredNoise(t, 0.26, 'bandpass', 1300, 0.85, 0.32);
        this.playFilteredNoise(t + 0.06, 0.18, 'highpass', 2600, 1.2, 0.18);
        this.playWarmTone(t, 0.22, 160, 420, 'sawtooth', 0.14, 1500);
        this.playWarmTone(t + 0.09, 0.16, 420, 680, 'triangle', 0.13, 2400);
        break;
      }
    }
  }
}

export const sound = new DerbySoundEngine();
