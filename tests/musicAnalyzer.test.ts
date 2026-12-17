import { describe, it, expect } from 'vitest';
import { MusicAnalyzer, estimateTempo } from '@/features/synesthesia/audio/musicAnalyzer';

const SR = 48000;
const FFT = 2048;
const BINS = FFT / 2;
const binHz = SR / FFT;

/** A dB spectrum with a noise floor and the given peaks (hz → linear magnitude). */
function spectrum(peaks: Record<number, number>, floor = 1e-4): Float32Array {
  const db = new Float32Array(BINS);
  for (let i = 0; i < BINS; i++) db[i] = 20 * Math.log10(floor);
  for (const [hz, m] of Object.entries(peaks)) {
    const i = Math.round(Number(hz) / binHz);
    for (let k = -1; k <= 1; k++) if (i + k > 0 && i + k < BINS) db[i + k] = 20 * Math.log10(k === 0 ? m : m * 0.3);
  }
  return db;
}
const wave = (amp: number) => {
  const w = new Float32Array(FFT);
  for (let i = 0; i < FFT; i++) w[i] = amp * Math.sin((i / FFT) * Math.PI * 40);
  return w;
};

describe('MusicAnalyzer', () => {
  it('finds the pitch class of a steady tone', () => {
    const a = new MusicAnalyzer({ sampleRate: SR, fftSize: FFT });
    let f;
    for (let t = 0; t < 60; t++) f = a.process(spectrum({ 440: 0.5 }), wave(0.3), t / 60);
    expect(f!.pitchClass).toBe(9); // A
    expect(f!.silent).toBe(false);
  });

  it('names the root of a low chord despite coarse bins (A minor at A3)', () => {
    const a = new MusicAnalyzer({ sampleRate: 44100, fftSize: FFT });
    const hz = 44100 / FFT;
    // Leakage: energy spread over the two bins around each note, like a real FFT.
    const db = new Float32Array(BINS).fill(-80);
    for (const [f, m] of [[220, 0.6], [261.63, 0.35], [329.63, 0.3]]) {
      const x = f / hz;
      const i = Math.floor(x);
      const frac = x - i;
      db[i] = 20 * Math.log10(m * (1 - frac) + 1e-4);
      db[i + 1] = 20 * Math.log10(m * frac + 1e-4);
      db[i - 1] = 20 * Math.log10(m * 0.1);
      db[i + 2] = 20 * Math.log10(m * 0.08);
    }
    let f;
    for (let t = 0; t < 60; t++) f = a.process(db, wave(0.3), t / 60);
    expect(f!.pitchClass).toBe(9); // A, not A♯
  });

  it('reports silence and no hits for a silent input', () => {
    const a = new MusicAnalyzer({ sampleRate: SR, fftSize: FFT });
    let f;
    for (let t = 0; t < 30; t++) f = a.process(spectrum({}, 1e-9), wave(0), t / 60);
    expect(f!.silent).toBe(true);
    expect(f!.kick).toBe(0);
    expect(f!.loudness).toBe(0);
    expect(f!.pitchClass).toBeNull();
  });

  it('rates a high tone brighter than a low tone', () => {
    const low = new MusicAnalyzer({ sampleRate: SR, fftSize: FFT });
    const high = new MusicAnalyzer({ sampleRate: SR, fftSize: FFT });
    let fl;
    let fh;
    for (let t = 0; t < 20; t++) {
      fl = low.process(spectrum({ 110: 0.5 }), wave(0.3), t / 60);
      fh = high.process(spectrum({ 6000: 0.5 }), wave(0.3), t / 60);
    }
    expect(fh!.brightness).toBeGreaterThan(fl!.brightness);
  });

  it('detects kicks and estimates 120 BPM from a four-on-the-floor pattern', () => {
    const a = new MusicAnalyzer({ sampleRate: SR, fftSize: FFT });
    let kicks = 0;
    let last;
    for (let frame = 0; frame < 60 * 10; frame++) {
      const t = frame / 60;
      const inBeat = frame % 30 < 2; // a kick every 0.5 s = 120 BPM
      const f = a.process(spectrum(inBeat ? { 60: 0.9, 90: 0.7, 440: 0.05 } : { 440: 0.05 }), wave(inBeat ? 0.5 : 0.05), t);
      if (f.kick === 1) kicks++;
      last = f;
    }
    expect(kicks).toBeGreaterThan(14);
    expect(last!.tempoBpm).not.toBeNull();
    expect(Math.abs(last!.tempoBpm! - 120)).toBeLessThanOrEqual(2);
  });
});

describe('estimateTempo', () => {
  it('needs enough onsets before answering', () => {
    expect(estimateTempo([0, 0.5, 1]).bpm).toBeNull();
  });

  it('folds half-time and double-time intervals into range', () => {
    const at90 = Array.from({ length: 12 }, (_, i) => i * (60 / 90));
    expect(estimateTempo(at90).bpm).toBe(90);
    const slow = Array.from({ length: 10 }, (_, i) => i * (60 / 50)); // 50 BPM folds to 100
    expect(estimateTempo(slow).bpm).toBe(100);
  });
});
