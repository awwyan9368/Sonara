import { MusicAnalyzer, SILENT_FRAME, type MusicFrame } from './musicAnalyzer';

/**
 * Synesthesia's audio graph. One AudioContext for the whole app.
 *
 *   file  ── <audio> ─┬─▶ output ─▶ speakers
 *                     └─▶ bus ─┬─▶ analyser
 *   capture (system/tab) ──▶ bus ─┘   └─▶ recorder tap
 *
 * Captured audio is analysed only and never sent to the speakers (it is already
 * playing there), so there is no echo and no microphone anywhere in the graph.
 * All analysis happens in this browser; nothing is uploaded.
 */

export type PlaybackState = 'idle' | 'loading' | 'playing' | 'paused' | 'error';
export type AudioSourceKind = 'none' | 'file' | 'capture';

export class CaptureError extends Error {
  constructor(
    public readonly reason: 'unsupported' | 'cancelled' | 'no-audio' | 'failed',
    message: string
  ) {
    super(message);
  }
}

export interface EngineStatus {
  state: PlaybackState;
  source: AudioSourceKind;
  /** File name, or what the browser says is being shared. */
  label: string | null;
}

const ACCEPTED_AUDIO = /^audio\//;

export class AudioEngine {
  private static instance: AudioEngine | null = null;

  private ctx: AudioContext | null = null;
  private bus: GainNode | null = null;
  private output: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private element: HTMLAudioElement | null = null;
  private elementSource: MediaElementAudioSourceNode | null = null;
  private objectUrl: string | null = null;
  private captureStream: MediaStream | null = null;
  private captureSource: MediaStreamAudioSourceNode | null = null;
  private freq: Float32Array<ArrayBuffer> | null = null;
  private wave: Float32Array<ArrayBuffer> | null = null;
  private analyzer: MusicAnalyzer | null = null;
  private lastFrame: MusicFrame = SILENT_FRAME;
  private analysisTimer: ReturnType<typeof setInterval> | null = null;

  private status: EngineStatus = { state: 'idle', source: 'none', label: null };
  private listeners = new Set<(s: EngineStatus) => void>();

  static getInstance(): AudioEngine {
    if (!AudioEngine.instance) AudioEngine.instance = new AudioEngine();
    return AudioEngine.instance;
  }

  /** Create or resume the context. Must follow a user gesture (autoplay policy). */
  async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const bus = ctx.createGain();
      const output = ctx.createGain();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      // Light smoothing: the analyser does its own attack/release per feature.
      analyser.smoothingTimeConstant = 0.35;
      analyser.minDecibels = -110;
      analyser.maxDecibels = -10;
      bus.connect(analyser);
      output.connect(ctx.destination);
      output.gain.value = 0.85;
      this.ctx = ctx;
      this.bus = bus;
      this.output = output;
      this.analyser = analyser;
      this.freq = new Float32Array(new ArrayBuffer(analyser.frequencyBinCount * 4));
      this.wave = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
      this.analyzer = new MusicAnalyzer({ sampleRate: ctx.sampleRate, fftSize: analyser.fftSize });
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    return this.ctx;
  }

  getStatus(): EngineStatus {
    return this.status;
  }

  subscribe(listener: (s: EngineStatus) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private setStatus(patch: Partial<EngineStatus>) {
    this.status = { ...this.status, ...patch };
    // Analysis runs on its own ~60 Hz clock while audio plays, so beat detection
    // stays accurate even when rendering drops frames on a slow GPU.
    if (this.status.state === 'playing') this.startAnalysis();
    else this.stopAnalysis();
    this.listeners.forEach((l) => l(this.status));
  }

  private startAnalysis() {
    if (this.analysisTimer) return;
    this.analysisTimer = setInterval(() => this.analyse(performance.now() / 1000), 1000 / 60);
  }

  private stopAnalysis() {
    if (this.analysisTimer) clearInterval(this.analysisTimer);
    this.analysisTimer = null;
    this.lastFrame = SILENT_FRAME;
  }

  private analyse(nowSeconds: number) {
    if (!this.analyser || !this.freq || !this.wave || !this.analyzer) return;
    this.analyser.getFloatFrequencyData(this.freq);
    this.analyser.getFloatTimeDomainData(this.wave);
    this.lastFrame = this.analyzer.process(this.freq, this.wave, nowSeconds);
  }

  // ---------- Local files ----------

  async loadFile(file: File): Promise<void> {
    if (!ACCEPTED_AUDIO.test(file.type) && !/\.(mp3|wav|ogg|oga|m4a|aac|flac|webm|opus)$/i.test(file.name)) {
      throw new Error(`“${file.name}” is not an audio file this browser can play.`);
    }
    const ctx = await this.ensureContext();
    this.stopCapture();

    if (!this.element) {
      this.element = new Audio();
      this.element.preload = 'auto';
      this.element.addEventListener('ended', () => this.setStatus({ state: 'paused' }));
      // One element, one source node, for the lifetime of the app.
      this.elementSource = ctx.createMediaElementSource(this.element);
      this.elementSource.connect(this.bus!);
      this.elementSource.connect(this.output!);
    }
    this.element.pause();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = URL.createObjectURL(file);
    this.setStatus({ state: 'loading', source: 'file', label: file.name });

    const el = this.element;
    await new Promise<void>((resolve, reject) => {
      const ok = () => {
        cleanup();
        resolve();
      };
      const fail = () => {
        cleanup();
        reject(new Error(`This browser could not decode “${file.name}”. Try an MP3, WAV, OGG or M4A file.`));
      };
      const cleanup = () => {
        el.removeEventListener('canplay', ok);
        el.removeEventListener('error', fail);
      };
      el.addEventListener('canplay', ok);
      el.addEventListener('error', fail);
      el.src = this.objectUrl!;
      el.load();
    }).catch((err) => {
      this.setStatus({ state: 'error', source: 'none', label: null });
      throw err;
    });
    this.analyzer?.reset();
    this.setStatus({ state: 'paused' });
  }

  async play(): Promise<void> {
    await this.ensureContext();
    if (this.status.source !== 'file' || !this.element) return;
    await this.element.play();
    this.setStatus({ state: 'playing' });
  }

  pause(): void {
    if (this.status.source === 'file' && this.element) {
      this.element.pause();
      this.setStatus({ state: 'paused' });
    }
  }

  seek(seconds: number): void {
    if (this.element && Number.isFinite(this.element.duration)) {
      this.element.currentTime = Math.max(0, Math.min(seconds, this.element.duration));
    }
  }

  /** Speaker volume for file playback. Analysis level is unaffected. */
  setVolume(v: number): void {
    if (this.output && this.ctx) this.output.gain.setTargetAtTime(Math.max(0, Math.min(1, v)), this.ctx.currentTime, 0.02);
  }

  getCurrentTime(): number {
    return this.element?.currentTime ?? 0;
  }

  getDuration(): number {
    const d = this.element?.duration ?? 0;
    return Number.isFinite(d) ? d : 0;
  }

  // ---------- System / tab audio capture ----------

  static captureSupported(): boolean {
    return typeof navigator !== 'undefined' && !!navigator.mediaDevices && 'getDisplayMedia' in navigator.mediaDevices;
  }

  /**
   * Analyse the audio the computer is already playing (Spotify app, a Spotify web
   * player tab, anything), taken digitally through the browser's screen-share
   * picker. The user chooses what to share; we ask for audio with all voice
   * processing off and local playback left untouched. No microphone is ever used.
   */
  async startCapture(): Promise<void> {
    if (!AudioEngine.captureSupported()) {
      throw new CaptureError('unsupported', 'This browser cannot capture system or tab audio. Use Chrome or Edge on a computer.');
    }
    const ctx = await this.ensureContext();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        // Chrome requires video in the request; the video track is disabled below.
        video: { frameRate: 1, width: 320, height: 180 },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          // Keep the shared tab audible: capturing must not interrupt playback.
          suppressLocalAudioPlayback: false,
        } as MediaTrackConstraints,
        // Offer "Entire screen" with system audio and tab audio in the picker.
        systemAudio: 'include',
        surfaceSwitching: 'include',
        selfBrowserSurface: 'exclude',
      } as DisplayMediaStreamOptions);
    } catch (err) {
      const name = (err as DOMException)?.name;
      if (name === 'NotAllowedError' || name === 'AbortError') {
        throw new CaptureError('cancelled', 'Sharing was cancelled.');
      }
      throw new CaptureError('failed', err instanceof Error ? err.message : String(err));
    }

    const audio = stream.getAudioTracks();
    if (audio.length === 0) {
      stream.getTracks().forEach((t) => t.stop());
      throw new CaptureError(
        'no-audio',
        'Nothing to listen to: the share had no audio. Choose “Entire screen” and turn on “Share system audio”, or pick the Spotify tab and turn on “Share tab audio”.'
      );
    }
    stream.getVideoTracks().forEach((t) => (t.enabled = false));

    this.stopCapture();
    if (this.element && !this.element.paused) this.element.pause();
    this.captureStream = stream;
    this.captureSource = ctx.createMediaStreamSource(new MediaStream(audio));
    // Analysis only: never connected to the output, so nothing plays twice.
    this.captureSource.connect(this.bus!);
    audio[0].addEventListener('ended', () => this.stopCapture());
    this.analyzer?.reset();
    this.setStatus({ state: 'playing', source: 'capture', label: audio[0].label || 'System audio' });
  }

  stopCapture(): void {
    if (this.captureSource) {
      try {
        this.captureSource.disconnect();
      } catch {
        // already disconnected
      }
      this.captureSource = null;
    }
    if (this.captureStream) {
      this.captureStream.getTracks().forEach((t) => t.stop());
      this.captureStream = null;
      this.setStatus({ state: 'idle', source: 'none', label: null });
    }
  }

  // ---------- Analysis ----------

  setSensitivity(s: number): void {
    if (this.analyzer) this.analyzer.sensitivity = s;
  }

  /** Current musical features (the latest analysis; analysis runs on its own clock). */
  frame(_nowSeconds?: number): MusicFrame {
    return this.status.state === 'playing' ? this.lastFrame : SILENT_FRAME;
  }

  /** The most recent analysis, without running a new one (for UI readouts). */
  peek(): MusicFrame {
    return this.status.state === 'playing' ? this.lastFrame : SILENT_FRAME;
  }

  /** The node recordings should tap: carries whichever source is active. */
  getRecordingTap(): { ctx: AudioContext; node: AudioNode } | null {
    return this.ctx && this.bus ? { ctx: this.ctx, node: this.bus } : null;
  }

  /** Stop everything and forget the current source (back to the source chooser). */
  clearSource(): void {
    this.stopCapture();
    if (this.element) {
      this.element.pause();
      this.element.removeAttribute('src');
      this.element.load();
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    this.analyzer?.reset();
    this.setStatus({ state: 'idle', source: 'none', label: null });
  }

  /** Stop sound and capture when leaving Synesthesia; the context is kept for reuse. */
  release(): void {
    this.stopCapture();
    if (this.element) this.element.pause();
    if (this.status.source === 'file') this.setStatus({ state: 'paused' });
  }
}
