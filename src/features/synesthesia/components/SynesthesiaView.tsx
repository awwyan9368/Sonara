'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  AudioLines,
  Circle,
  FileAudio,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SlidersHorizontal,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useSonaraStore, toast } from '@/store/useSonaraStore';
import { savePreferences } from '@/lib/storage/db';
import { SpotifyAdapter, type SpotifyCurrentlyPlaying } from '@/features/music/spotify/spotifyAdapter';
import { AudioEngine, CaptureError, type EngineStatus } from '../audio/audioEngine';
import { BAND_NAMES, PITCH_CLASSES } from '../audio/musicAnalyzer';
import { SynesthesiaRecorder, pickRecordingMime } from '../recording/canvasRecorder';
import { PALETTES, type PrismPalette } from '../visuals/PrismWarp';

const SynesthesiaCanvas = dynamic(() => import('../visuals/SynesthesiaCanvas').then((m) => m.SynesthesiaCanvas), {
  ssr: false,
});

interface SynesthesiaViewProps {
  onReturnToUniverse: () => void;
}

const fmt = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

const BAND_LABELS = ['Sub', 'Bass', 'Low', 'Mid', 'High', 'Pres', 'Air'];

/** Live readout of what the analyser hears, updated without React re-renders. */
function SignalReadout() {
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const hits = useRef<(HTMLSpanElement | null)[]>([]);
  const tempo = useRef<HTMLSpanElement>(null);
  const note = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const f = AudioEngine.getInstance().peek();
      BAND_NAMES.forEach((name, i) => {
        const el = bars.current[i];
        if (el) el.style.transform = `scaleY(${0.06 + f.bands[name] * 0.94})`;
      });
      [f.kick, f.snare, f.hat].forEach((v, i) => {
        const el = hits.current[i];
        if (el) el.style.opacity = String(0.25 + v * 0.75);
      });
      if (tempo.current) tempo.current.textContent = f.tempoBpm ? `${f.tempoBpm}` : '—';
      if (note.current) note.current.textContent = f.pitchClass !== null && f.pitchStrength > 0.15 ? PITCH_CLASSES[f.pitchClass] : '—';
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="flex items-end gap-4" aria-label="What the analyser hears">
      <div className="flex h-8 items-end gap-[3px]" aria-hidden>
        {BAND_LABELS.map((l, i) => (
          <span
            key={l}
            ref={(el) => {
              bars.current[i] = el;
            }}
            title={l}
            className="block h-8 w-[5px] origin-bottom rounded-sm bg-text-secondary transition-transform duration-75"
            style={{ transform: 'scaleY(0.06)' }}
          />
        ))}
      </div>
      <div className="flex gap-2 text-[11px] text-text-muted" aria-hidden>
        {['Kick', 'Snare', 'Hat'].map((l, i) => (
          <span
            key={l}
            ref={(el) => {
              hits.current[i] = el;
            }}
            className="rounded border border-border-subtle px-1.5 py-0.5 text-text-primary"
            style={{ opacity: 0.25 }}
          >
            {l}
          </span>
        ))}
      </div>
      <dl className="flex gap-4 text-[11px] text-text-muted">
        <div>
          <dt>Tempo</dt>
          <dd className="font-mono text-[13px] text-text-primary tabular">
            <span ref={tempo}>—</span>
            <span className="text-text-muted"> bpm</span>
          </dd>
        </div>
        <div>
          <dt>Note</dt>
          <dd className="font-mono text-[13px] text-text-primary">
            <span ref={note}>—</span>
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function SynesthesiaView({ onReturnToUniverse }: SynesthesiaViewProps) {
  const engine = AudioEngine.getInstance();
  const preferences = useSonaraStore((s) => s.preferences);
  const setPreferences = useSonaraStore((s) => s.setPreferences);
  const spotifyConnected = useSonaraStore((s) => s.spotifyConnected);
  const reduce = useReducedMotion() || preferences.reducedMotion;

  const [status, setStatus] = useState<EngineStatus>(engine.getStatus());
  const [time, setTime] = useState({ current: 0, duration: 0 });
  const [volume, setVolume] = useState(0.85);
  const [showSettings, setShowSettings] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [recording, setRecording] = useState<{ startedAt: number } | null>(null);
  const [nowPlaying, setNowPlaying] = useState<SpotifyCurrentlyPlaying | null>(null);
  const [captureHelp, setCaptureHelp] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recorderRef = useRef(new SynesthesiaRecorder());

  useEffect(() => engine.subscribe(setStatus), [engine]);
  useEffect(() => engine.setSensitivity(preferences.audioSensitivity), [engine, preferences.audioSensitivity]);
  // Leaving Synesthesia stops sound and releases the capture.
  useEffect(() => () => engine.release(), [engine]);

  useEffect(() => {
    if (status.source !== 'file') return;
    const id = setInterval(() => setTime({ current: engine.getCurrentTime(), duration: engine.getDuration() }), 250);
    return () => clearInterval(id);
  }, [engine, status.source]);

  // What Spotify reports as playing, for context only (it is not where the audio comes from).
  useEffect(() => {
    if (!spotifyConnected) return;
    const adapter = new SpotifyAdapter();
    let live = true;
    const poll = async () => {
      try {
        const now = await adapter.getCurrentlyPlaying();
        if (live) setNowPlaying(now);
      } catch {
        if (live) setNowPlaying(null);
      }
    };
    poll();
    const id = setInterval(poll, 6000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [spotifyConnected]);

  // Hide the controls while music plays and the pointer is still.
  useEffect(() => {
    if (status.state !== 'playing') {
      setChromeVisible(true);
      return;
    }
    let timer = setTimeout(() => setChromeVisible(false), 3500);
    const wake = () => {
      setChromeVisible(true);
      clearTimeout(timer);
      timer = setTimeout(() => setChromeVisible(false), 3500);
    };
    window.addEventListener('pointermove', wake);
    window.addEventListener('keydown', wake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [status.state]);

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const update = useCallback(
    (patch: Partial<typeof preferences>) => {
      const next = { ...useSonaraStore.getState().preferences, ...patch };
      setPreferences(next);
      savePreferences(next).catch(() => undefined);
    },
    [setPreferences]
  );

  const loadFile = async (file: File) => {
    try {
      await engine.loadFile(file);
      await engine.play();
    } catch (err) {
      toast.error('Could not play that file', err instanceof Error ? err.message : String(err));
    }
  };

  const startCapture = async () => {
    try {
      await engine.startCapture();
      setCaptureHelp(false);
      toast.success('Listening to your computer’s audio', 'Analysed in this browser only. Nothing is recorded or uploaded.');
    } catch (err) {
      if (err instanceof CaptureError && err.reason === 'cancelled') return;
      if (err instanceof CaptureError && err.reason === 'no-audio') setCaptureHelp(true);
      toast.error('Could not listen to system audio', err instanceof Error ? err.message : String(err));
    }
  };

  const toggleRecording = async () => {
    const rec = recorderRef.current;
    if (recording) {
      try {
        await rec.stopRecording();
        rec.downloadRecording(`sonara-synesthesia-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${rec.getExtension()}`);
        toast.success('Recording saved', 'Downloaded to your device.');
      } catch (err) {
        toast.error('Recording failed', err instanceof Error ? err.message : String(err));
      } finally {
        setRecording(null);
      }
      return;
    }
    if (!canvasRef.current) return;
    if (!pickRecordingMime()) {
      toast.error('Recording is not supported in this browser', 'Try Chrome, Edge or Firefox on a computer.');
      return;
    }
    const ok = rec.startRecording({ canvas: canvasRef.current, audioTap: engine.getRecordingTap(), fps: 60 });
    if (ok) setRecording({ startedAt: Date.now() });
    else toast.error('Could not start recording', 'The browser refused to record this canvas.');
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    else rootRef.current?.requestFullscreen().catch(() => toast.error('Full screen is not available here'));
  };

  const [recElapsed, setRecElapsed] = useState(0);
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setRecElapsed((Date.now() - recording.startedAt) / 1000), 500);
    return () => clearInterval(id);
  }, [recording]);

  const hasSource = status.source !== 'none';
  const palette = preferences.defaultPreset as PrismPalette;

  return (
    <div
      ref={rootRef}
      className="relative h-full w-full overflow-hidden bg-[#030305]"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) loadFile(file);
      }}
      style={{ cursor: chromeVisible ? undefined : 'none' }}
    >
      <div className="absolute inset-0">
        <SynesthesiaCanvas
          quality={preferences.visualQuality}
          particleDensity={preferences.particleDensity}
          palette={palette}
          intensity={preferences.visualIntensity}
          reducedMotion={reduce}
          onCanvasReady={(c) => {
            canvasRef.current = c;
          }}
        />
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) loadFile(f);
          e.target.value = '';
        }}
      />

      {/* Top bar */}
      <div
        className={`absolute inset-x-3 top-3 z-20 flex items-center justify-between transition-opacity duration-500 md:inset-x-4 md:top-4 ${
          chromeVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <button
          type="button"
          onClick={onReturnToUniverse}
          className="flex h-9 items-center gap-2 rounded-lg border border-border-subtle bg-surface/70 px-3 text-[13px] text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Universe
        </button>
        <div className="flex items-center gap-2">
          {recording && (
            <span className="flex h-9 items-center gap-2 rounded-lg border border-danger/40 bg-danger/10 px-3 font-mono text-[12px] text-[#ff9b9e] tabular" role="status">
              <span className="h-2 w-2 rounded-full bg-danger" aria-hidden />
              {fmt(recElapsed)}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            aria-expanded={showSettings}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle bg-surface/70 text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
            aria-label="Visual settings"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle bg-surface/70 text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
            aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}
          >
            {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Source chooser */}
      <AnimatePresence>
        {!hasSource && (
          <motion.div
            key="chooser"
            className="absolute inset-0 z-10 flex items-center justify-center p-5"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
          >
            <div className="w-full max-w-[520px] text-center">
              <h1 className="font-display text-[40px] leading-none text-text-primary md:text-[52px]">Synesthesia</h1>
              <p className="mx-auto mt-4 max-w-[40ch] text-[15px] leading-relaxed text-text-secondary">
                Light that moves with the music: kicks, snares, hats, tempo, pitch and build-ups each drive their own part of it.
              </p>

              <div className="mt-8 grid gap-3 text-left sm:grid-cols-2">
                <button
                  type="button"
                  onClick={startCapture}
                  disabled={!AudioEngine.captureSupported()}
                  className="group rounded-xl border border-border-subtle bg-surface/80 p-4 text-left transition-colors hover:border-border-strong disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <AudioLines className="h-5 w-5 text-accent-amber" />
                  <span className="mt-3 block text-[15px] font-medium text-text-primary">Listen to what’s playing</span>
                  <span className="mt-1 block text-[12px] leading-snug text-text-secondary">
                    {AudioEngine.captureSupported()
                      ? 'Spotify or anything else on this computer. Taken digitally, not through a microphone.'
                      : 'Needs Chrome or Edge on a computer.'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="group rounded-xl border border-border-subtle bg-surface/80 p-4 text-left transition-colors hover:border-border-strong"
                >
                  <FileAudio className="h-5 w-5 text-text-secondary" />
                  <span className="mt-3 block text-[15px] font-medium text-text-primary">Play an audio file</span>
                  <span className="mt-1 block text-[12px] leading-snug text-text-secondary">MP3, WAV, OGG or M4A, or drop one anywhere here.</span>
                </button>
              </div>

              <details className="mt-5 text-left text-[12px] leading-relaxed text-text-secondary" open={captureHelp}>
                <summary className="cursor-pointer text-text-muted hover:text-text-secondary">How listening works</summary>
                <ol className="mt-2 list-decimal space-y-1 pl-5">
                  <li>Start your music in Spotify (the app, or the web player in another tab).</li>
                  <li>Press “Listen to what’s playing”. Your browser asks what to share.</li>
                  <li>
                    Choose <strong className="text-text-primary">Entire screen</strong> and switch on{' '}
                    <strong className="text-text-primary">Share system audio</strong>. Or choose the Spotify tab and switch on{' '}
                    <strong className="text-text-primary">Share tab audio</strong>.
                  </li>
                </ol>
                <p className="mt-2 text-text-muted">
                  The browser hands SONARA a digital copy of the sound already playing. Playback is not interrupted, nothing plays
                  twice, no microphone is used, and the audio is analysed here and never uploaded. Spotify does not let apps read
                  its audio directly, so this is the way in. If “Share system audio” is not offered on your computer, share the
                  Spotify web player tab instead.
                </p>
              </details>

              {nowPlaying?.isPlaying && nowPlaying.trackTitle && (
                <p className="mt-5 text-[12px] text-text-muted">
                  Spotify is playing <span className="text-text-secondary">{nowPlaying.trackTitle}</span>
                  {nowPlaying.artistName ? ` by ${nowPlaying.artistName}` : ''}
                  {nowPlaying.deviceName ? ` on ${nowPlaying.deviceName}` : ''}.
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dock */}
      {hasSource && (
        <div
          className={`absolute inset-x-3 bottom-3 z-20 transition-opacity duration-500 md:inset-x-auto md:bottom-5 md:left-1/2 md:w-[min(760px,calc(100%-2.5rem))] md:-translate-x-1/2 ${
            chromeVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        >
          <div className="rounded-xl border border-border-subtle bg-surface/85 p-3.5 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] backdrop-blur-md">
            <div className="flex flex-wrap items-center gap-3">
              {status.source === 'file' ? (
                <button
                  type="button"
                  onClick={() => (status.state === 'playing' ? engine.pause() : engine.play().catch(() => undefined))}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-text-primary text-background transition-transform active:scale-95"
                  aria-label={status.state === 'playing' ? 'Pause' : 'Play'}
                >
                  {status.state === 'playing' ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
                </button>
              ) : (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-accent-amber/40" aria-hidden>
                  <span className="h-2.5 w-2.5 rounded-full bg-accent-amber" />
                </span>
              )}

              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] text-text-primary">
                  {status.source === 'capture' ? 'Listening to your computer’s audio' : status.label}
                </p>
                <p className="truncate text-[12px] text-text-muted">
                  {status.source === 'capture'
                    ? nowPlaying?.isPlaying && nowPlaying.trackTitle
                      ? `Spotify: ${nowPlaying.trackTitle}${nowPlaying.artistName ? ` — ${nowPlaying.artistName}` : ''}`
                      : status.label ?? 'System audio'
                    : `${fmt(time.current)} / ${fmt(time.duration)}`}
                </p>
              </div>

              <div className="hidden md:block">
                <SignalReadout />
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleRecording}
                  className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] transition-colors ${
                    recording
                      ? 'border-danger/50 text-[#ff9b9e]'
                      : 'border-border-subtle text-text-secondary hover:border-border-strong hover:text-text-primary'
                  }`}
                  aria-pressed={!!recording}
                >
                  {recording ? <Square className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
                  {recording ? 'Stop' : 'Record'}
                </button>
                <button
                  type="button"
                  onClick={() => engine.clearSource()}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
                  aria-label={status.source === 'capture' ? 'Stop listening' : 'Choose another source'}
                  title={status.source === 'capture' ? 'Stop listening' : 'Choose another source'}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {status.source === 'file' && (
              <div className="mt-3 flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, time.duration)}
                  step={0.1}
                  value={time.current}
                  onChange={(e) => {
                    engine.seek(Number(e.target.value));
                    setTime((t) => ({ ...t, current: Number(e.target.value) }));
                  }}
                  aria-label="Seek"
                  className="h-1 flex-1 cursor-pointer accent-[rgb(var(--text-primary))]"
                />
                <label className="flex items-center gap-2 text-text-muted">
                  <Volume2 className="h-4 w-4" aria-hidden />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={volume}
                    onChange={(e) => {
                      setVolume(Number(e.target.value));
                      engine.setVolume(Number(e.target.value));
                    }}
                    aria-label="Volume"
                    className="h-1 w-20 cursor-pointer accent-[rgb(var(--text-primary))]"
                  />
                </label>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Settings */}
      <AnimatePresence>
        {showSettings && (
          <motion.div
            key="settings"
            role="dialog"
            aria-label="Visual settings"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            className="absolute right-3 top-14 z-30 w-[280px] rounded-xl border border-border-subtle bg-surface/95 p-4 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] md:right-4 md:top-16"
          >
            <fieldset>
              <legend className="text-[12px] font-medium text-text-secondary">Palette</legend>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {(Object.keys(PALETTES) as PrismPalette[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => update({ defaultPreset: p })}
                    aria-pressed={palette === p}
                    className={`rounded-lg border px-2 py-2 text-[12px] transition-colors ${
                      palette === p ? 'border-border-strong bg-white/[0.06] text-text-primary' : 'border-border-subtle text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    <span
                      aria-hidden
                      className="mx-auto mb-1.5 block h-2 w-full rounded-full"
                      style={{ background: `linear-gradient(90deg, ${PALETTES[p].warm}, ${PALETTES[p].cool})` }}
                    />
                    {PALETTES[p].label}
                  </button>
                ))}
              </div>
            </fieldset>
            {(
              [
                ['Sensitivity', 'audioSensitivity', 0.5, 2.5, 0.05, 'How strongly the visual reacts to the music.'],
                ['Motion', 'visualIntensity', 0.4, 1.6, 0.05, 'Streak length and energy.'],
                ['Density', 'particleDensity', 0.3, 2, 0.05, 'Number of streaks. Lower it if playback stutters.'],
              ] as const
            ).map(([label, key, min, max, step, hint]) => (
              <label key={key} className="mt-4 block">
                <span className="flex items-baseline justify-between text-[12px]">
                  <span className="font-medium text-text-secondary">{label}</span>
                  <span className="font-mono text-text-muted tabular">{(preferences[key] as number).toFixed(2)}×</span>
                </span>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={preferences[key] as number}
                  onChange={(e) => update({ [key]: Number(e.target.value) } as Partial<typeof preferences>)}
                  className="mt-1.5 h-1 w-full cursor-pointer accent-[rgb(var(--text-primary))]"
                />
                <span className="mt-1 block text-[11px] text-text-muted">{hint}</span>
              </label>
            ))}
            <button
              type="button"
              onClick={() => update({ defaultPreset: 'prism', audioSensitivity: 1.2, visualIntensity: 1, particleDensity: 1 })}
              className="mt-4 text-[12px] text-text-muted underline-offset-4 hover:text-text-secondary hover:underline"
            >
              Reset to defaults
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {dragging && (
        <div className="pointer-events-none absolute inset-3 z-40 flex items-center justify-center rounded-2xl border border-dashed border-border-strong bg-black/50">
          <p className="text-[15px] text-text-primary">Drop an audio file to play it</p>
        </div>
      )}
    </div>
  );
}
