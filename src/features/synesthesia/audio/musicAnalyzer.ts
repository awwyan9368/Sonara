/**
 * Music feature analysis for Synesthesia.
 *
 * Works on one FFT frame at a time (magnitudes in dB from AnalyserNode
 * getFloatFrequencyData, plus the time-domain waveform) and keeps a few seconds of
 * history to find rhythm. It measures signals, not emotions:
 *
 * - bands:      energy in 7 frequency bands, auto-levelled so quiet and loud
 *               masters both use the full range
 * - loudness:   RMS level, auto-levelled, plus a slow average for context
 * - brightness: spectral centroid on a log-frequency scale (dark → bright timbre)
 * - noisiness:  spectral flatness (tonal → noisy)
 * - kick / snare / hat: onset envelopes from spectral flux in low / mid / high
 *               regions, each 1 on a hit and decaying over ~0.2 s
 * - tempo:      BPM estimated from the spacing of onsets over the last ~8 s, with
 *               a confidence, and the phase of the beat grid it implies
 * - chroma:     energy per pitch class (C … B) from 130 Hz up, and the dominant one
 * - build / drop: rising loudness over several seconds, and a sudden jump after it
 */

export const BAND_EDGES_HZ = [20, 60, 250, 500, 2000, 4000, 8000, 16000] as const;
export const BAND_NAMES = ['subBass', 'bass', 'lowMid', 'mid', 'highMid', 'presence', 'brilliance'] as const;
export type BandName = (typeof BAND_NAMES)[number];

export const PITCH_CLASSES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;

export interface MusicFrame {
  bands: Record<BandName, number>;
  loudness: number;
  loudnessLong: number;
  brightness: number;
  noisiness: number;
  kick: number;
  snare: number;
  hat: number;
  /** Any onset at all this frame (0/1), for discrete events. */
  onset: boolean;
  tempoBpm: number | null;
  tempoConfidence: number;
  /** 0 at an estimated beat, rising to 1 just before the next. */
  beatPhase: number;
  chroma: number[];
  pitchClass: number | null;
  pitchStrength: number;
  build: number;
  drop: number;
  silent: boolean;
}

export const SILENT_FRAME: MusicFrame = {
  bands: { subBass: 0, bass: 0, lowMid: 0, mid: 0, highMid: 0, presence: 0, brilliance: 0 },
  loudness: 0,
  loudnessLong: 0,
  brightness: 0,
  noisiness: 0,
  kick: 0,
  snare: 0,
  hat: 0,
  onset: false,
  tempoBpm: null,
  tempoConfidence: 0,
  beatPhase: 0,
  chroma: new Array(12).fill(0),
  pitchClass: null,
  pitchStrength: 0,
  build: 0,
  drop: 0,
  silent: true,
};

/** Tracks a running peak that decays slowly, so values normalise to 0..1 per song. */
class AutoLevel {
  private peak: number;
  constructor(private readonly floor: number, private readonly releasePerSec = 0.08) {
    this.peak = floor;
  }
  normalise(v: number, dt: number): number {
    this.peak = Math.max(this.floor, v, this.peak * (1 - this.releasePerSec * dt));
    return Math.max(0, Math.min(1, v / this.peak));
  }
}

/** Onset detector over a flux signal: adaptive threshold (mean + k·σ) with a refractory gap. */
class OnsetDetector {
  private history: number[] = [];
  private lastOnset = -Infinity;
  envelope = 0;
  constructor(private readonly k: number, private readonly refractory: number, private readonly decayPerSec: number) {}
  update(flux: number, now: number, dt: number, maxHistory: number): boolean {
    this.history.push(flux);
    if (this.history.length > maxHistory) this.history.shift();
    const n = this.history.length;
    const mean = this.history.reduce((s, v) => s + v, 0) / n;
    const sd = Math.sqrt(this.history.reduce((s, v) => s + (v - mean) ** 2, 0) / n);
    this.envelope = Math.max(0, this.envelope - this.decayPerSec * dt);
    const hit = n > 8 && flux > mean + this.k * sd && flux > 1e-4 && now - this.lastOnset > this.refractory;
    if (hit) {
      this.lastOnset = now;
      this.envelope = 1;
    }
    return hit;
  }
}

export interface AnalyzerOptions {
  sampleRate: number;
  fftSize: number;
  /** Multiplies how strongly features react; 1 is neutral. */
  sensitivity?: number;
}

export class MusicAnalyzer {
  private readonly binHz: number;
  private readonly bins: number;
  private prevMag: Float32Array | null = null;
  private lastTime: number | null = null;
  private bandLevels = BAND_NAMES.map(() => new AutoLevel(1e-6, 0.06));
  private loudLevel = new AutoLevel(1e-4, 0.05);
  private fluxLevels = [new AutoLevel(1e-6, 0.1), new AutoLevel(1e-6, 0.1), new AutoLevel(1e-6, 0.1)];
  private kickDet = new OnsetDetector(1.6, 0.18, 5.5);
  private snareDet = new OnsetDetector(1.8, 0.14, 6.5);
  private hatDet = new OnsetDetector(1.5, 0.07, 9);
  private onsetTimes: number[] = [];
  private loudLong = 0;
  private loudShort = 0;
  private loudHistory: { t: number; v: number }[] = [];
  private dropEnv = 0;
  private lastDrop = -Infinity;
  private chromaSmooth = new Array(12).fill(0);
  private frameRate = 60;
  sensitivity: number;

  constructor(private readonly opts: AnalyzerOptions) {
    this.binHz = opts.sampleRate / opts.fftSize;
    this.bins = opts.fftSize / 2;
    this.sensitivity = opts.sensitivity ?? 1;
  }

  reset() {
    this.prevMag = null;
    this.lastTime = null;
    this.onsetTimes = [];
    this.loudHistory = [];
    this.loudLong = 0;
    this.loudShort = 0;
    this.dropEnv = 0;
  }

  private binOf(hz: number) {
    return Math.max(1, Math.min(this.bins - 1, Math.round(hz / this.binHz)));
  }

  /**
   * @param freqDb   dB magnitudes, length fftSize/2 (AnalyserNode.getFloatFrequencyData)
   * @param wave     time-domain samples in -1..1 (getFloatTimeDomainData)
   * @param now      seconds (monotonic)
   */
  process(freqDb: Float32Array, wave: Float32Array, now: number): MusicFrame {
    const dt = this.lastTime === null ? 1 / 60 : Math.min(0.1, Math.max(1e-3, now - this.lastTime));
    this.lastTime = now;
    this.frameRate = this.frameRate * 0.95 + (1 / dt) * 0.05;
    const s = this.sensitivity;

    // Linear magnitudes.
    const n = Math.min(freqDb.length, this.bins);
    const mag = new Float32Array(n);
    for (let i = 0; i < n; i++) mag[i] = freqDb[i] > -160 ? Math.pow(10, freqDb[i] / 20) : 0;

    // RMS loudness.
    let sq = 0;
    for (let i = 0; i < wave.length; i++) sq += wave[i] * wave[i];
    const rms = Math.sqrt(sq / Math.max(1, wave.length));
    const silent = rms < 0.003;
    const loudness = silent ? 0 : Math.min(1, this.loudLevel.normalise(rms, dt) * s);
    this.loudShort += (loudness - this.loudShort) * Math.min(1, dt * 8);
    this.loudLong += (loudness - this.loudLong) * Math.min(1, dt * 0.35);

    // Bands.
    const bands = {} as Record<BandName, number>;
    BAND_NAMES.forEach((name, b) => {
      const lo = this.binOf(BAND_EDGES_HZ[b]);
      const hi = Math.max(lo + 1, this.binOf(BAND_EDGES_HZ[b + 1]));
      let e = 0;
      for (let i = lo; i < hi && i < n; i++) e += mag[i] * mag[i];
      e = Math.sqrt(e / (hi - lo));
      bands[name] = silent ? 0 : Math.min(1, this.bandLevels[b].normalise(e, dt) * s);
    });

    // Spectral centroid on a log scale (60 Hz → 0, 12 kHz → 1) and flatness.
    let num = 0;
    let den = 0;
    let logSum = 0;
    let linSum = 0;
    let count = 0;
    const lo = this.binOf(40);
    const hi = this.binOf(16000);
    for (let i = lo; i < hi && i < n; i++) {
      const m = mag[i] + 1e-12;
      num += i * this.binHz * m;
      den += m;
      logSum += Math.log(m);
      linSum += m;
      count++;
    }
    const centroidHz = den > 0 ? num / den : 0;
    const brightness = centroidHz > 0 ? Math.max(0, Math.min(1, Math.log(centroidHz / 60) / Math.log(12000 / 60))) : 0;
    const noisiness = count > 0 && linSum > 0 ? Math.min(1, Math.exp(logSum / count) / (linSum / count)) : 0;

    // Spectral flux (positive change only) in three regions.
    const regions: [number, number][] = [
      [this.binOf(30), this.binOf(150)], // kick
      [this.binOf(180), this.binOf(4000)], // snare body + crack
      [this.binOf(6000), this.binOf(16000)], // hats, cymbals
    ];
    const flux = regions.map(([a, b]) => {
      if (!this.prevMag) return 0;
      let f = 0;
      for (let i = a; i < b && i < n; i++) {
        const d = mag[i] - this.prevMag[i];
        if (d > 0) f += d;
      }
      return f / Math.max(1, b - a);
    });
    this.prevMag = mag;
    const history = Math.round(this.frameRate * 1.5);
    const normFlux = flux.map((f, i) => this.fluxLevels[i].normalise(f, dt));
    const kickHit = !silent && this.kickDet.update(normFlux[0], now, dt, history);
    const snareHit = !silent && this.snareDet.update(normFlux[1], now, dt, history);
    // Hats drive their envelope only; they are too frequent to count as rhythm onsets.
    if (!silent) this.hatDet.update(normFlux[2], now, dt, history);
    if (silent) {
      this.kickDet.envelope = Math.max(0, this.kickDet.envelope - dt * 5);
      this.snareDet.envelope = Math.max(0, this.snareDet.envelope - dt * 6);
      this.hatDet.envelope = Math.max(0, this.hatDet.envelope - dt * 9);
    }
    const onset = kickHit || snareHit;
    if (onset) {
      this.onsetTimes.push(now);
      while (this.onsetTimes.length && now - this.onsetTimes[0] > 8) this.onsetTimes.shift();
    }
    const tempo = estimateTempo(this.onsetTimes);
    let beatPhase = 0;
    if (tempo.bpm && this.onsetTimes.length) {
      const period = 60 / tempo.bpm;
      const last = this.onsetTimes[this.onsetTimes.length - 1];
      beatPhase = (((now - last) / period) % 1 + 1) % 1;
    }

    // Chroma: spectral peaks between 130 Hz (above kick drums) and 5 kHz, each placed at its interpolated
    // frequency (parabolic fit on log magnitude) so leakage into neighbouring bins does
    // not land on the wrong note, then folded into 12 pitch classes.
    const chroma = new Array(12).fill(0);
    const cLo = Math.max(2, this.binOf(130));
    const cHi = Math.min(n - 2, this.binOf(5000));
    let peakFloor = 0;
    for (let i = cLo; i < cHi; i++) peakFloor = Math.max(peakFloor, mag[i]);
    peakFloor *= 0.05;
    for (let i = cLo; i < cHi; i++) {
      const b = mag[i];
      if (b <= peakFloor || b < mag[i - 1] || b < mag[i + 1]) continue;
      const la = Math.log(mag[i - 1] + 1e-12);
      const lb = Math.log(b + 1e-12);
      const lc = Math.log(mag[i + 1] + 1e-12);
      const denom = la - 2 * lb + lc;
      const offset = denom !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (la - lc)) / denom)) : 0;
      const hz = (i + offset) * this.binHz;
      const midi = 69 + 12 * Math.log2(hz / 440);
      const pc = ((Math.round(midi) % 12) + 12) % 12;
      chroma[pc] += b * b;
    }
    const cmax = Math.max(...chroma);
    const ctotal = chroma.reduce((a, b) => a + b, 0);
    for (let i = 0; i < 12; i++) {
      const v = cmax > 0 ? chroma[i] / cmax : 0;
      this.chromaSmooth[i] += (v - this.chromaSmooth[i]) * Math.min(1, dt * 6);
    }
    let pitchClass: number | null = null;
    let best = 0;
    this.chromaSmooth.forEach((v, i) => {
      if (v > best) {
        best = v;
        pitchClass = i;
      }
    });
    // Strength: how much the top class stands out from an even spread (tonal vs noisy).
    const pitchStrength = ctotal > 0 && !silent ? Math.max(0, Math.min(1, (cmax / ctotal - 1 / 12) * 2.2)) * (1 - noisiness) : 0;

    // Build-up: loudness slope over the last ~4 s; drop: a jump well above the slow average after a build or a lull.
    this.loudHistory.push({ t: now, v: this.loudShort });
    while (this.loudHistory.length && now - this.loudHistory[0].t > 4) this.loudHistory.shift();
    const first = this.loudHistory[0];
    const slope = first && now - first.t > 1 ? (this.loudShort - first.v) / (now - first.t) : 0;
    const build = Math.max(0, Math.min(1, slope * 3));
    this.dropEnv = Math.max(0, this.dropEnv - dt * 0.9);
    if (!silent && kickHit && this.loudShort > this.loudLong + 0.28 && now - this.lastDrop > 6) {
      this.dropEnv = 1;
      this.lastDrop = now;
    }

    return {
      bands,
      loudness,
      loudnessLong: this.loudLong,
      brightness,
      noisiness,
      kick: this.kickDet.envelope,
      snare: this.snareDet.envelope,
      hat: this.hatDet.envelope,
      onset,
      tempoBpm: tempo.bpm,
      tempoConfidence: tempo.confidence,
      beatPhase,
      chroma: [...this.chromaSmooth],
      pitchClass: silent ? null : pitchClass,
      pitchStrength,
      build,
      drop: this.dropEnv,
      silent,
    };
  }
}

/**
 * Tempo from onset times: histogram of inter-onset intervals (and their doubles and
 * halves) folded into 70–180 BPM, picking the strongest bin. Confidence is that bin's
 * share of all intervals considered.
 */
export function estimateTempo(onsetTimes: number[]): { bpm: number | null; confidence: number } {
  if (onsetTimes.length < 5) return { bpm: null, confidence: 0 };
  const votes = new Map<number, number>();
  let total = 0;
  for (let i = 0; i < onsetTimes.length; i++) {
    for (let j = i + 1; j < Math.min(onsetTimes.length, i + 5); j++) {
      const ioi = onsetTimes[j] - onsetTimes[i];
      if (ioi < 0.2 || ioi > 2.5) continue;
      let bpm = 60 / ioi;
      while (bpm < 70) bpm *= 2;
      while (bpm > 180) bpm /= 2;
      const bin = Math.round(bpm);
      const w = 1 / (j - i); // nearer neighbours count more
      for (const b of [bin - 1, bin, bin + 1]) votes.set(b, (votes.get(b) ?? 0) + (b === bin ? w : w * 0.5));
      total += w;
    }
  }
  if (total === 0) return { bpm: null, confidence: 0 };
  let bestBpm = 0;
  let bestVotes = 0;
  for (const [b, v] of votes) {
    if (v > bestVotes || (v === bestVotes && b < bestBpm)) {
      bestBpm = b;
      bestVotes = v;
    }
  }
  const confidence = Math.min(1, bestVotes / total);
  return confidence < 0.25 ? { bpm: null, confidence } : { bpm: bestBpm, confidence };
}
