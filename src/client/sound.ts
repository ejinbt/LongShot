// Daily Derby Acoustic Web Audio Synthesizer Engine
// Reddit Devvit Web compliant:
//   - No autoplay (only unlocks on explicit user interaction)
//   - Persistent mute/unmute control
//   - Auto-silences on document visibilitychange (tab switch / scroll away)

const STORAGE_MUTE_KEY = 'daily_derby_muted_v1';

class DerbySoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  private gallopTimer: number | null = null;
  private gallopStep = 0;
  private gallopMuddy = false;
  private gallopIntensity = 0;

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
  public startGallop(isMuddy: boolean) {
    this.stopGallop();
    if (this.muted || !this.unlock()) return;

    this.gallopMuddy = isMuddy;
    this.gallopStep = 0;
    this.gallopIntensity = 0;

    const scheduleNext = () => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') {
        this.stopGallop();
        return;
      }

      const t = this.ctx.currentTime;
      const beat = this.gallopStep % 4;

      // Classic horse gallop rhythm: da-da-DUM - (rest)
      if (beat !== 3) {
        const accent = beat === 2 ? 1.25 : 0.85;
        const baseFreq = this.gallopMuddy ? 95 : 122;
        this.playWarmTone(t, 0.055, baseFreq + beat * 12, 52, 'triangle', 0.15 * accent, 420);

        if (this.gallopMuddy) {
          // Subtle wet-turf mud splash
          this.playFilteredNoise(t, 0.045, 'bandpass', 950 + beat * 140, 1.5, 0.09 * accent);
        } else {
          // Soft dry turf kick
          this.playFilteredNoise(t, 0.03, 'lowpass', 720, 0.9, 0.08 * accent);
        }
      }

      this.gallopStep++;
      // Slightly faster cadence in the final stretch
      const baseMs = Math.max(88, Math.round(118 - this.gallopIntensity * 24));
      const delay = beat === 2 ? Math.round(baseMs * 1.45) : baseMs;
      this.gallopTimer = window.setTimeout(scheduleNext, delay);
    };

    // Start hoofbeats right after the gate clang
    this.gallopTimer = window.setTimeout(scheduleNext, 260);
  }

  public setGallopIntensity(progressZeroToOne: number) {
    this.gallopIntensity = Math.max(0, Math.min(1, progressZeroToOne));
  }

  public stopGallop() {
    if (this.gallopTimer !== null) {
      window.clearTimeout(this.gallopTimer);
      this.gallopTimer = null;
    }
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
}

export const sound = new DerbySoundEngine();
