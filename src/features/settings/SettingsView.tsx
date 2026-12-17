'use client';

import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import type { UserPreferences } from '@/types';
import { clearUserImportedData, deleteAllLocalData, exportDatabaseBackup, savePreferences } from '@/lib/storage/db';
import { DEFAULT_PREFERENCES } from '@/lib/storage/defaults';
import { SpotifyAdapter } from '@/features/music/spotify/spotifyAdapter';
import type { ProviderAuthStatus } from '@/features/music/providers/musicProvider';
import { useSonaraStore, toast, confirmAction } from '@/store/useSonaraStore';
import { syncSpotifyUniverse, reloadUniverseFromDb } from '@/features/app/useUniverseBootstrap';
import { PALETTES, type PrismPalette } from '@/features/synesthesia/visuals/PrismWarp';

interface SettingsViewProps {
  onOpenLibraryImports: () => void;
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 border-t border-border-subtle py-8 md:grid-cols-[220px_minmax(0,1fr)] md:gap-10">
      <div>
        <h2 className="font-display text-[22px] leading-tight text-text-primary">{title}</h2>
        {note && <p className="mt-1.5 text-[13px] leading-relaxed text-text-muted">{note}</p>}
      </div>
      <div className="min-w-0 space-y-5">{children}</div>
    </section>
  );
}

function Row({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,240px)] sm:items-center sm:gap-6">
      <div>
        <label htmlFor={htmlFor} className="text-[14px] text-text-primary">
          {label}
        </label>
        {hint && <p className="mt-0.5 text-[12px] leading-snug text-text-muted">{hint}</p>}
      </div>
      <div>{children}</div>
    </div>
  );
}

function Slider({
  id,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  id: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
}) {
  return (
    <div className="flex items-center gap-3">
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 flex-1 cursor-pointer accent-[rgb(var(--text-primary))]"
      />
      <span className="w-12 text-right font-mono text-[12px] text-text-secondary tabular">{format(value)}</span>
    </div>
  );
}

function Toggle({ id, checked, onChange }: { id: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 rounded-full border transition-colors ${checked ? 'border-transparent bg-text-primary' : 'border-border-strong bg-surface-raised'}`}
    >
      <span
        aria-hidden
        className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full transition-[left,background-color] duration-200 ease-out ${
          checked ? 'left-[22px] bg-background' : 'left-1 bg-text-secondary'
        }`}
      />
    </button>
  );
}

const selectClass = 'h-9 w-full rounded-lg border border-border-subtle bg-surface px-2 text-[13px] text-text-primary';
const quietButton =
  'h-9 rounded-lg border border-border-subtle px-3 text-[13px] text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary disabled:opacity-50';

function downloadBackup(json: string) {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `sonara-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SettingsView({ onOpenLibraryImports }: SettingsViewProps) {
  const preferences = useSonaraStore((s) => s.preferences);
  const setPreferences = useSonaraStore((s) => s.setPreferences);
  const resetCamera = useSonaraStore((s) => s.resetCamera);
  const setSpotifyConnected = useSonaraStore((s) => s.setSpotifyConnected);
  const universe = useSonaraStore((s) => s.universe);

  const [adapter] = useState(() => new SpotifyAdapter());
  const [status, setStatus] = useState<ProviderAuthStatus | null>(null);
  const [clientId, setClientId] = useState('');
  const [busy, setBusy] = useState<'connect' | 'sync' | null>(null);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState('');

  useEffect(() => {
    setOrigin(window.location.origin);
    adapter.getStatus().then(setStatus).catch(() => setStatus(null));
    const id = adapter.getClientId() ?? '';
    setClientId(id === 'your_spotify_client_id_here' ? '' : id);
  }, [adapter]);

  const update = (patch: Partial<UserPreferences>) => {
    const next = { ...useSonaraStore.getState().preferences, ...patch };
    setPreferences(next);
    savePreferences(next).catch(() => toast.error('Could not save settings', 'Browser storage is unavailable.'));
  };

  const redirectUri = `${origin}/api/auth/spotify-callback`;

  const connect = async () => {
    const id = clientId.trim();
    if (!id) {
      toast.error('Enter your Spotify Client ID first', 'Copy it from your app in the Spotify Developer Dashboard.');
      return;
    }
    setBusy('connect');
    try {
      adapter.setClientId(id);
      const { redirectUrl } = await adapter.connect();
      if (redirectUrl) window.location.href = redirectUrl;
    } catch (e) {
      toast.error('Could not start Spotify sign-in', e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };

  const sync = async () => {
    setBusy('sync');
    await syncSpotifyUniverse();
    setBusy(null);
  };

  const disconnect = async () => {
    const ok = await confirmAction({
      title: 'Disconnect Spotify?',
      description: 'SONARA forgets your Spotify sign-in on this browser. Your universe stays until you clear it.',
      confirmLabel: 'Disconnect',
      tone: 'danger',
    });
    if (!ok) return;
    await adapter.disconnect();
    setStatus(await adapter.getStatus());
    setSpotifyConnected(false);
    toast.info('Spotify disconnected');
  };

  const clearUniverse = async () => {
    const ok = await confirmAction({
      title: 'Clear your universe?',
      description:
        'Deletes the artists, tracks and links stored in this browser. Journeys, saved artists and settings stay. You can sync or import again at any time.',
      confirmLabel: 'Clear universe',
      tone: 'danger',
    });
    if (!ok) return;
    await clearUserImportedData();
    await reloadUniverseFromDb();
    toast.info('Universe cleared');
  };

  const deleteEverything = async () => {
    const ok = await confirmAction({
      title: 'Delete everything?',
      description:
        'Removes your universe, journeys, saved artists, snapshots, import history and settings from this browser. This cannot be undone. Export a backup first if you might want it back.',
      confirmLabel: 'Delete everything',
      tone: 'danger',
    });
    if (!ok) return;
    await deleteAllLocalData();
    await adapter.disconnect().catch(() => undefined);
    setPreferences(DEFAULT_PREFERENCES);
    setSpotifyConnected(false);
    setStatus(await adapter.getStatus());
    await reloadUniverseFromDb();
    toast.info('All local data deleted');
  };

  const exportAll = async () => {
    try {
      downloadBackup(await exportDatabaseBackup());
      toast.success('Backup downloaded', 'It holds your universe, journeys, saved artists and settings.');
    } catch (err) {
      toast.error('Export failed', err instanceof Error ? err.message : String(err));
    }
  };

  const p = preferences;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[920px] px-5 pb-24 pt-8 md:px-10 md:pt-12">
        <h1 className="font-display text-[40px] leading-none text-text-primary md:text-[52px]">Settings</h1>
        <p className="mt-3 text-[15px] text-text-secondary">Saved in this browser and applied straight away.</p>

        <div className="mt-8">
          <Section title="Spotify" note="SONARA reads your top artists, top tracks, recent plays and playlists. It never changes anything in your account.">
            {status?.connected ? (
              <>
                <p className="flex items-center gap-2 text-[14px] text-text-primary">
                  <span aria-hidden className="h-2 w-2 rounded-full bg-[#1DB954]" />
                  Connected{status.userName ? ` as ${status.userName}` : ''}
                </p>
                <p className="text-[13px] text-text-secondary">
                  Your universe holds <span className="font-mono tabular text-text-primary">{universe.artists.length}</span> artists. Sync
                  to bring in what you have listened to since.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={sync}
                    disabled={busy !== null}
                    className="h-9 rounded-lg bg-text-primary px-4 text-[13px] font-medium text-background transition-colors hover:bg-white disabled:opacity-60"
                  >
                    {busy === 'sync' ? 'Syncing…' : 'Sync now'}
                  </button>
                  <button type="button" onClick={disconnect} className={quietButton}>
                    Disconnect
                  </button>
                </div>
              </>
            ) : (
              <>
                <Row label="Client ID" hint="From your app in the Spotify Developer Dashboard. Stored in this browser only." htmlFor="client-id">
                  <input
                    id="client-id"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    placeholder="32-character Client ID"
                    autoComplete="off"
                    spellCheck={false}
                    className="h-9 w-full rounded-lg border border-border-subtle bg-surface px-3 font-mono text-[12px] text-text-primary placeholder:text-text-muted"
                  />
                </Row>
                <div className="rounded-lg border border-border-subtle bg-surface/60 p-3 text-[12px] leading-relaxed text-text-secondary">
                  <p>Add this exact Redirect URI to your Spotify app’s settings:</p>
                  <div className="mt-2 flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate rounded bg-surface-raised px-2 py-1.5 font-mono text-[12px] text-text-primary">{redirectUri}</code>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(redirectUri);
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1500);
                        } catch {
                          toast.error('Could not copy', 'Select the address and copy it by hand.');
                        }
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-md border border-border-subtle text-text-secondary hover:text-text-primary"
                      aria-label="Copy redirect URI"
                    >
                      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="mt-2 text-text-muted">Spotify accepts the loopback address 127.0.0.1, not “localhost”, for local development.</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={connect}
                    disabled={busy !== null}
                    className="h-9 rounded-lg bg-[#1DB954] px-4 text-[13px] font-semibold text-black transition-colors hover:bg-[#1ed760] disabled:opacity-60"
                  >
                    {busy === 'connect' ? 'Opening Spotify…' : 'Connect Spotify'}
                  </button>
                  <a
                    href="https://developer.spotify.com/dashboard"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-[13px] text-text-secondary underline-offset-4 hover:text-text-primary hover:underline"
                  >
                    Spotify Developer Dashboard <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </>
            )}
          </Section>

          <Section title="Universe" note="Lower quality and density on older or battery-powered computers.">
            <Row label="Graphics quality" hint="Bloom, star counts and resolution." htmlFor="quality">
              <select
                id="quality"
                value={p.visualQuality}
                onChange={(e) => update({ visualQuality: e.target.value as UserPreferences['visualQuality'] })}
                className={selectClass}
              >
                <option value="performance">Performance</option>
                <option value="balanced">Balanced</option>
                <option value="high">High</option>
                <option value="ultra">Ultra</option>
              </select>
            </Row>
            <Row label="Glow" hint="Bloom strength. Off at Performance quality." htmlFor="bloom">
              <Slider id="bloom" value={p.bloomIntensity} min={0} max={1} step={0.05} onChange={(v) => update({ bloomIntensity: v })} format={(v) => `${Math.round(v * 100)}%`} />
            </Row>
            <Row label="Star density" hint="Galaxy dust and background stars." htmlFor="density">
              <Slider id="density" value={p.particleDensity} min={0.3} max={2} step={0.05} onChange={(v) => update({ particleDensity: v })} format={(v) => `${v.toFixed(2)}×`} />
            </Row>
            <Row label="Labels" hint="How many artist names show at once." htmlFor="labels">
              <select
                id="labels"
                value={p.labelDensity}
                onChange={(e) => update({ labelDensity: e.target.value as UserPreferences['labelDensity'] })}
                className={selectClass}
              >
                <option value="minimal">Selected and related only</option>
                <option value="balanced">Nearby artists</option>
                <option value="all">As many as fit</option>
              </select>
            </Row>
            <Row label="Camera speed" hint="Rotate, pan and zoom sensitivity." htmlFor="camera">
              <Slider id="camera" value={p.cameraSensitivity} min={0.5} max={2} step={0.05} onChange={(v) => update({ cameraSensitivity: v })} format={(v) => `${v.toFixed(2)}×`} />
            </Row>
            <Row label="Twinkle and drift" hint="Background star motion." htmlFor="motion">
              <Toggle id="motion" checked={p.backgroundMotion} onChange={(v) => update({ backgroundMotion: v })} />
            </Row>
            <div>
              <button
                type="button"
                onClick={() => {
                  resetCamera();
                  toast.info('Camera reset', 'The universe opens on the full overview.');
                }}
                className={quietButton}
              >
                Reset the camera
              </button>
            </div>
          </Section>

          <Section title="Synesthesia" note="The same controls as the sliders button inside Synesthesia.">
            <Row label="Palette">
              <div className="grid grid-cols-3 gap-1.5">
                {(Object.keys(PALETTES) as PrismPalette[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={p.defaultPreset === key}
                    onClick={() => update({ defaultPreset: key })}
                    className={`rounded-lg border px-2 py-2 text-[12px] transition-colors ${
                      p.defaultPreset === key ? 'border-border-strong bg-white/[0.06] text-text-primary' : 'border-border-subtle text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    <span aria-hidden className="mb-1.5 block h-1.5 rounded-full" style={{ background: `linear-gradient(90deg, ${PALETTES[key].warm}, ${PALETTES[key].cool})` }} />
                    {PALETTES[key].label}
                  </button>
                ))}
              </div>
            </Row>
            <Row label="Sensitivity" hint="How strongly the visual reacts to the music." htmlFor="sens">
              <Slider id="sens" value={p.audioSensitivity} min={0.5} max={2.5} step={0.05} onChange={(v) => update({ audioSensitivity: v })} format={(v) => `${v.toFixed(2)}×`} />
            </Row>
            <Row label="Motion" hint="Streak length and energy." htmlFor="vint">
              <Slider id="vint" value={p.visualIntensity} min={0.4} max={1.6} step={0.05} onChange={(v) => update({ visualIntensity: v })} format={(v) => `${v.toFixed(2)}×`} />
            </Row>
          </Section>

          <Section title="Accessibility">
            <Row label="Reduce motion" hint="Calmer camera, no flashes or twinkle, instant transitions." htmlFor="rm">
              <Toggle id="rm" checked={p.reducedMotion} onChange={(v) => update({ reducedMotion: v })} />
            </Row>
            <Row label="List view instead of 3D" hint="Browse clusters and artists as lists, without WebGL." htmlFor="list">
              <Toggle id="list" checked={p.explorationMode === 'accessible_list'} onChange={(v) => update({ explorationMode: v ? 'accessible_list' : '3d' })} />
            </Row>
          </Section>

          <Section title="Your data" note="Everything lives in this browser. Clearing browser data for this site deletes it.">
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={exportAll} className={quietButton}>
                Export backup
              </button>
              <button type="button" onClick={onOpenLibraryImports} className={quietButton}>
                Import a file
              </button>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-border-subtle pt-5">
              <button type="button" onClick={clearUniverse} className={`${quietButton} hover:border-danger/60 hover:text-[#ff9b9e]`}>
                Clear universe
              </button>
              <button type="button" onClick={deleteEverything} className={`${quietButton} hover:border-danger/60 hover:text-[#ff9b9e]`}>
                Delete everything
              </button>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
