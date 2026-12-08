// Writes public/music.wav: an original, upbeat chiptune loop for the Devpost video (no samples, no licence needed).
// Run from the video folder: node scripts/music.mjs
import { writeFileSync } from 'node:fs';

const SR = 44100;
const BPM = 132;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
const SECONDS = 61;
const N = Math.ceil(SR * SECONDS);
const L = new Float32Array(N);
const R = new Float32Array(N);

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
let seed = 7;
const noise = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff) - 1;

/** Adds one note. wave: 'pulse' | 'tri'. pan: -1..1 */
function note(start, dur, midi, vol, wave, pan = 0, duty = 0.25) {
  const f = hz(midi);
  const s0 = Math.floor(start * SR);
  const len = Math.floor(dur * SR);
  const lv = vol * (1 - Math.max(0, pan)) ;
  const rv = vol * (1 + Math.min(0, pan));
  let prev = 0;
  for (let i = 0; i < len && s0 + i < N; i++) {
    const t = i / SR;
    const ph = (t * f) % 1;
    let v = wave === 'tri' ? 1 - 4 * Math.abs(ph - 0.5) : ph < duty ? 1 : -1;
    // soften the pulse a little (one-pole low-pass)
    if (wave === 'pulse') v = prev = prev + (v - prev) * 0.35;
    const env = Math.min(1, t / 0.005) * Math.exp(-t * (wave === 'tri' ? 2.5 : 4)) * Math.min(1, (dur - t) / 0.02);
    L[s0 + i] += v * env * lv;
    R[s0 + i] += v * env * rv;
  }
}
function kick(start, vol) {
  const s0 = Math.floor(start * SR);
  for (let i = 0; i < SR * 0.18 && s0 + i < N; i++) {
    const t = i / SR;
    const f = 120 * Math.exp(-t * 25) + 45;
    const v = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 18) * vol;
    L[s0 + i] += v;
    R[s0 + i] += v;
  }
}
function snare(start, vol) {
  const s0 = Math.floor(start * SR);
  for (let i = 0; i < SR * 0.15 && s0 + i < N; i++) {
    const t = i / SR;
    const v = (noise() * 0.8 + Math.sin(2 * Math.PI * 190 * t) * 0.3) * Math.exp(-t * 22) * vol;
    L[s0 + i] += v;
    R[s0 + i] += v;
  }
}
function hat(start, vol, pan) {
  const s0 = Math.floor(start * SR);
  let prev = 0;
  for (let i = 0; i < SR * 0.04 && s0 + i < N; i++) {
    const t = i / SR;
    const n = noise();
    const hp = n - prev; // crude high-pass
    prev = n;
    const v = hp * Math.exp(-t * 90) * vol;
    L[s0 + i] += v * (1 - Math.max(0, pan));
    R[s0 + i] += v * (1 + Math.min(0, pan));
  }
}

// C – Am – F – G, then a lift to Dm – G – C – G
const CHORDS = [
  [48, [60, 64, 67]],
  [45, [57, 60, 64]],
  [41, [57, 60, 65]],
  [43, [59, 62, 67]],
  [50, [62, 65, 69]],
  [43, [59, 62, 67]],
  [48, [60, 64, 67]],
  [43, [59, 62, 67]],
];
// Melody per bar: [beat offset, length in beats, midi]
const MELODY_A = [
  [[0, 0.5, 72], [0.5, 0.5, 74], [1, 1, 76], [2, 0.5, 79], [2.5, 0.5, 76], [3, 1, 74]],
  [[0, 1, 72], [1, 0.5, 69], [1.5, 0.5, 72], [2, 1.5, 76], [3.5, 0.5, 74]],
  [[0, 0.5, 72], [0.5, 0.5, 69], [1, 1, 65], [2, 0.5, 69], [2.5, 0.5, 72], [3, 1, 77]],
  [[0, 1.5, 79], [1.5, 0.5, 77], [2, 0.5, 74], [2.5, 0.5, 71], [3, 1, 74]],
];
const MELODY_B = [
  [[0, 0.5, 77], [0.5, 0.5, 76], [1, 1, 74], [2, 0.5, 72], [2.5, 0.5, 74], [3, 1, 77]],
  [[0, 1, 79], [1, 0.5, 77], [1.5, 0.5, 76], [2, 2, 74]],
  [[0, 0.5, 76], [0.5, 0.5, 79], [1, 1, 84], [2, 0.5, 79], [2.5, 0.5, 76], [3, 1, 72]],
  [[0, 1, 74], [1, 0.5, 76], [1.5, 0.5, 79], [2, 2, 83]],
];

const bars = Math.ceil(SECONDS / BAR);
for (let b = 0; b < bars; b++) {
  const t0 = b * BAR;
  const [root, chord] = CHORDS[b % 8];
  const intro = b < 2;
  const outro = b >= bars - 2;
  // bass: pumping eighths, octave jumps
  for (let e = 0; e < 8; e++) note(t0 + e * BEAT * 0.5, BEAT * 0.45, root + (e % 2 ? 12 : 0) - 12 + 12, 0.32, 'tri');
  // arpeggio: sixteenths
  if (!intro) for (let s = 0; s < 16; s++) note(t0 + s * BEAT * 0.25, BEAT * 0.22, chord[s % 3] + (s % 6 < 3 ? 0 : 12), 0.05, 'pulse', s % 2 ? 0.4 : -0.4, 0.125);
  // drums
  for (let q = 0; q < 4; q++) {
    if (!outro || q < 2) {
      if (q % 2 === 0) kick(t0 + q * BEAT, 0.55);
      else if (!intro) snare(t0 + q * BEAT, 0.22);
    }
    hat(t0 + q * BEAT + BEAT * 0.5, 0.18, 0.3);
    if (!intro) hat(t0 + q * BEAT, 0.1, -0.3);
  }
  // melody (from bar 2), A A B A
  if (!intro && !outro) {
    const phrase = Math.floor((b - 2) / 4) % 4 === 2 ? MELODY_B : MELODY_A;
    for (const [off, len, m] of phrase[(b - 2) % 4]) note(t0 + off * BEAT, len * BEAT * 0.92, m, 0.11, 'pulse', 0, 0.25);
  }
}

// master: fade in/out, soft clip, 16-bit stereo WAV
const buf = Buffer.alloc(44 + N * 4);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVE', 8);
buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  const t = i / SR;
  const fade = Math.min(1, t / 1.0, (SECONDS - t) / 2.5);
  const l = Math.tanh(L[i] * 1.1) * fade * 0.85;
  const r = Math.tanh(R[i] * 1.1) * fade * 0.85;
  buf.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(r * 32767), 46 + i * 4);
}
writeFileSync(new URL('../public/music.wav', import.meta.url), buf);
console.log(`music.wav: ${SECONDS}s at ${BPM} bpm`);
