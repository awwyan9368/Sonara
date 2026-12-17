'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, BookmarkCheck, Download, Pencil, Play, Search, Trash2, Upload } from 'lucide-react';
import type { Artist, Journey, Track } from '@/types';
import { db, exportDatabaseBackup, applyImportPlan, type ImportRecord, type SavedArtist } from '@/lib/storage/db';
import { useSonaraStore, toast, confirmAction } from '@/store/useSonaraStore';
import { reloadUniverseFromDb } from '@/features/app/useUniverseBootstrap';
import { buildImportPlan, ImportError, type ImportPlan } from '@/features/music/import/importer';
import { journeyStillValid } from '@/features/journeys/journeyPlanner';
import { formatDuration } from '@/lib/utilities/format';

interface LibraryViewProps {
  onReplayJourney: (journey: Journey) => void;
  onSelectArtist: (artist: Artist) => void;
  onSelectTrack: (track: Track) => void;
}

type Tab = 'journeys' | 'artists' | 'tracks' | 'saved' | 'imports';

const dateFmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

function Toolbar({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}

function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="relative block w-full min-w-0 sm:w-auto sm:max-w-[320px] sm:flex-1">
      <span className="sr-only">{label}</span>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={label}
        className="h-9 w-full rounded-lg border border-border-subtle bg-surface pl-8 pr-3 text-[13px] text-text-primary placeholder:text-text-muted"
      />
    </label>
  );
}

function Select<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-9 rounded-lg border border-border-subtle bg-surface px-2 text-[13px] text-text-primary"
      >
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-border-subtle px-5 py-10 text-center text-[13px] leading-relaxed text-text-secondary">{children}</p>;
}

const iconButton =
  'flex h-8 w-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-white/5 hover:text-text-primary';

export function LibraryView({ onReplayJourney, onSelectArtist, onSelectTrack }: LibraryViewProps) {
  const universe = useSonaraStore((s) => s.universe);
  const { artists, tracks, clusters, albums } = universe;
  const artistById = useMemo(() => new Map(artists.map((a) => [a.id, a])), [artists]);
  const clusterById = useMemo(() => new Map(clusters.map((c) => [c.id, c])), [clusters]);

  const [tab, setTab] = useState<Tab>('journeys');
  const [query, setQuery] = useState('');
  const [clusterFilter, setClusterFilter] = useState('all');
  const [sort, setSort] = useState('name');
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [saved, setSaved] = useState<SavedArtist[]>([]);
  const [imports, setImports] = useState<ImportRecord[]>([]);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const [j, s, i] = await Promise.all([
        db.journeys.orderBy('createdAt').reverse().toArray(),
        db.savedArtists.orderBy('savedAt').reverse().toArray(),
        db.importHistory.orderBy('importedAt').reverse().toArray(),
      ]);
      setJourneys(j);
      setSaved(s);
      setImports(i);
    } catch {
      toast.error('Could not read your library', 'Browser storage is unavailable.');
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setQuery('');
    setClusterFilter('all');
    setSort(tab === 'artists' ? 'name' : tab === 'tracks' ? 'title' : 'recent');
  }, [tab]);

  const q = query.trim().toLowerCase();
  const tracksByArtist = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tracks) for (const id of t.artistIds) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [tracks]);

  const artistRows = useMemo(() => {
    const list = artists.filter(
      (a) => (clusterFilter === 'all' || a.clusterId === clusterFilter) && (!q || a.name.toLowerCase().includes(q) || a.genres.some((g) => g.toLowerCase().includes(q)))
    );
    return list.sort((a, b) =>
      sort === 'tracks'
        ? (tracksByArtist.get(b.id) ?? 0) - (tracksByArtist.get(a.id) ?? 0) || a.name.localeCompare(b.name)
        : sort === 'popularity'
          ? b.prominence - a.prominence || a.name.localeCompare(b.name)
          : a.name.localeCompare(b.name)
    );
  }, [artists, clusterFilter, q, sort, tracksByArtist]);

  const trackRows = useMemo(() => {
    const albumById = new Map(albums.map((a) => [a.id, a]));
    const list = tracks
      .map((t) => ({ t, artist: artistById.get(t.artistIds[0]), album: t.albumId ? albumById.get(t.albumId) : undefined }))
      .filter(
        ({ t, artist, album }) =>
          (clusterFilter === 'all' || artist?.clusterId === clusterFilter) &&
          (!q || t.title.toLowerCase().includes(q) || artist?.name.toLowerCase().includes(q) || album?.title.toLowerCase().includes(q))
      );
    return list.sort((a, b) =>
      sort === 'artist'
        ? (a.artist?.name ?? '').localeCompare(b.artist?.name ?? '') || a.t.title.localeCompare(b.t.title)
        : sort === 'length'
          ? (b.t.durationMs ?? 0) - (a.t.durationMs ?? 0)
          : a.t.title.localeCompare(b.t.title)
    );
  }, [tracks, albums, artistById, clusterFilter, q, sort]);

  const journeyRows = useMemo(() => {
    const list = journeys.filter((j) => {
      if (!q) return true;
      const names = j.orderedPath.map((id) => artistById.get(id)?.name ?? '').join(' ');
      return (j.title ?? '').toLowerCase().includes(q) || names.toLowerCase().includes(q);
    });
    return sort === 'title' ? [...list].sort((a, b) => (a.title ?? '').localeCompare(b.title ?? '')) : list;
  }, [journeys, q, sort, artistById]);

  const deleteJourney = async (j: Journey) => {
    const ok = await confirmAction({
      title: 'Delete this journey?',
      description: `“${j.title ?? 'Untitled journey'}” is removed from this browser and cannot be recovered.`,
      confirmLabel: 'Delete journey',
      tone: 'danger',
    });
    if (!ok) return;
    await db.journeys.delete(j.id);
    toast.info('Journey deleted');
    load();
  };

  const saveRename = async () => {
    if (!renaming) return;
    const title = renaming.title.trim().slice(0, 120);
    await db.journeys.update(renaming.id, { title: title || undefined });
    setRenaming(null);
    load();
  };

  const toggleSaved = async (artist: Artist) => {
    if (saved.some((s) => s.artistId === artist.id)) await db.savedArtists.delete(artist.id);
    else await db.savedArtists.put({ artistId: artist.id, savedAt: new Date().toISOString() });
    load();
  };

  const exportAll = async () => {
    try {
      const json = await exportDatabaseBackup();
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `sonara-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success('Backup downloaded', 'It holds your universe, journeys, saved artists and settings.');
    } catch (err) {
      toast.error('Export failed', err instanceof Error ? err.message : String(err));
    }
  };

  const chooseFile = async (file: File) => {
    try {
      const text = await file.text();
      setPlan(buildImportPlan(file.name, text, useSonaraStore.getState().universe));
      setTab('imports');
    } catch (err) {
      setPlan(null);
      toast.error('That file cannot be imported', err instanceof ImportError ? err.message : 'It could not be read.');
    }
  };

  const confirmImport = async () => {
    if (!plan) return;
    setImporting(true);
    try {
      await applyImportPlan(plan);
      await reloadUniverseFromDb();
      toast.success('Imported into your universe', `${plan.counts.tracks} tracks, ${plan.counts.newArtists} new artists.`);
      setPlan(null);
      load();
    } catch (err) {
      toast.error('Import failed', err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  };

  const tabs: [Tab, string, number][] = [
    ['journeys', 'Journeys', journeys.length],
    ['artists', 'Artists', artists.length],
    ['tracks', 'Tracks', tracks.length],
    ['saved', 'Saved', saved.length],
    ['imports', 'Imports', imports.length],
  ];
  const clusterOptions: [string, string][] = [['all', 'All clusters'], ...clusters.map((c) => [c.id, c.label] as [string, string])];

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1080px] px-5 pb-24 pt-8 md:px-10 md:pt-12">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-[40px] leading-none text-text-primary md:text-[52px]">Library</h1>
            <p className="mt-3 text-[15px] text-text-secondary">Everything SONARA keeps in this browser.</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex h-9 items-center gap-2 rounded-lg border border-border-subtle px-3 text-[13px] text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
            >
              <Upload className="h-4 w-4" />
              Import
            </button>
            <button
              type="button"
              onClick={exportAll}
              className="flex h-9 items-center gap-2 rounded-lg border border-border-subtle px-3 text-[13px] text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
            >
              <Download className="h-4 w-4" />
              Export backup
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.csv,application/json,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) chooseFile(f);
              e.target.value = '';
            }}
          />
        </header>

        <div role="tablist" aria-label="Library sections" className="mt-8 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border-subtle">
          {tabs.map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              onClick={() => setTab(id)}
              className={`relative -mb-px flex h-10 shrink-0 items-center gap-2 border-b px-3 text-[13px] transition-colors ${
                tab === id ? 'border-text-primary text-text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'
              }`}
            >
              {label}
              <span className="font-mono text-[11px] text-text-muted tabular">{n}</span>
            </button>
          ))}
        </div>

        <section id={`panel-${tab}`} role="tabpanel" className="mt-6">
          {tab === 'journeys' && (
            <>
              <Toolbar>
                <SearchBox value={query} onChange={setQuery} label="Search journeys or artists" />
                <Select value={sort} onChange={setSort} label="Sort journeys" options={[['recent', 'Newest first'], ['title', 'By title']]} />
              </Toolbar>
              <div className="mt-4">
                {journeys.length === 0 ? (
                  <Empty>No saved journeys yet. Open Journey in the universe, pick two artists and press Save.</Empty>
                ) : journeyRows.length === 0 ? (
                  <Empty>No journeys match “{query}”.</Empty>
                ) : (
                  <ul className="divide-y divide-border-subtle border-y border-border-subtle">
                    {journeyRows.map((j) => {
                      const valid = journeyStillValid(j, universe.relationships);
                      const names = j.orderedPath.map((id) => artistById.get(id)?.name ?? 'Unknown artist');
                      return (
                        <li key={j.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                          <div className="min-w-0 flex-1">
                            {renaming?.id === j.id ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  saveRename();
                                }}
                                className="flex gap-2"
                              >
                                <input
                                  autoFocus
                                  value={renaming.title}
                                  onChange={(e) => setRenaming({ ...renaming, title: e.target.value })}
                                  onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)}
                                  maxLength={120}
                                  aria-label="Journey title"
                                  className="h-8 min-w-0 flex-1 rounded-md border border-border-strong bg-surface px-2 text-[14px] text-text-primary"
                                />
                                <button type="submit" className="h-8 rounded-md bg-text-primary px-3 text-[12px] font-medium text-background">
                                  Save
                                </button>
                              </form>
                            ) : (
                              <p className="truncate text-[14px] text-text-primary">{j.title ?? `${names[0]} to ${names[names.length - 1]}`}</p>
                            )}
                            <p className="mt-0.5 truncate text-[12px] text-text-muted">
                              {names.join(' → ')} · {j.orderedPath.length - 1} {j.orderedPath.length - 1 === 1 ? 'step' : 'steps'} · {dateFmt(j.createdAt)}
                              {!valid && <span className="text-accent-amber"> · some links changed</span>}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onReplayJourney(j)}
                              className="flex h-8 items-center gap-1.5 rounded-md border border-border-subtle px-2.5 text-[12px] text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
                            >
                              <Play className="h-3.5 w-3.5" />
                              Replay
                            </button>
                            <button type="button" onClick={() => setRenaming({ id: j.id, title: j.title ?? '' })} className={iconButton} aria-label={`Rename ${j.title ?? 'journey'}`}>
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button type="button" onClick={() => deleteJourney(j)} className={iconButton} aria-label={`Delete ${j.title ?? 'journey'}`}>
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          )}

          {tab === 'artists' && (
            <>
              <Toolbar>
                <SearchBox value={query} onChange={setQuery} label="Search artists or genres" />
                <Select value={clusterFilter} onChange={setClusterFilter} label="Filter by cluster" options={clusterOptions} />
                <Select
                  value={sort}
                  onChange={setSort}
                  label="Sort artists"
                  options={[['name', 'A–Z'], ['tracks', 'Most tracks'], ['popularity', 'Popularity']]}
                />
              </Toolbar>
              <div className="mt-4">
                {artists.length === 0 ? (
                  <Empty>Your library is empty. Connect Spotify in Settings, or import a file.</Empty>
                ) : artistRows.length === 0 ? (
                  <Empty>No artists match.</Empty>
                ) : (
                  <ul className="divide-y divide-border-subtle border-y border-border-subtle">
                    {artistRows.map((a) => {
                      const c = clusterById.get(a.clusterId ?? '');
                      const isSaved = saved.some((s) => s.artistId === a.id);
                      return (
                        <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_4rem_4.5rem_auto]">
                          <button type="button" onClick={() => onSelectArtist(a)} className="min-w-0 text-left">
                            <span className="block truncate text-[14px] text-text-primary hover:underline">{a.name}</span>
                            <span className="block truncate text-[12px] text-text-muted">{a.genres.slice(0, 3).join(', ') || 'No genre tags'}</span>
                          </button>
                          <span className="hidden min-w-0 items-center gap-2 truncate text-[12px] text-text-secondary sm:flex">
                            <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: c?.color }} />
                            <span className="truncate">{c?.label}</span>
                          </span>
                          <span className="hidden text-right font-mono text-[12px] text-text-muted tabular sm:block" title="Tracks in your library">
                            {tracksByArtist.get(a.id) ?? 0} trk
                          </span>
                          <span
                            className="hidden text-right font-mono text-[12px] text-text-muted tabular sm:block"
                            title={a.source === 'spotify' ? 'Spotify popularity (global)' : 'Prominence from your imported data'}
                          >
                            {Math.round(a.prominence)}/100
                          </span>
                          <button type="button" onClick={() => toggleSaved(a)} className={iconButton} aria-pressed={isSaved} aria-label={isSaved ? `Unsave ${a.name}` : `Save ${a.name}`}>
                            {isSaved ? <BookmarkCheck className="h-4 w-4 text-accent-amber" /> : <Bookmark className="h-4 w-4" />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          )}

          {tab === 'tracks' && (
            <>
              <Toolbar>
                <SearchBox value={query} onChange={setQuery} label="Search tracks, artists, albums" />
                <Select value={clusterFilter} onChange={setClusterFilter} label="Filter by cluster" options={clusterOptions} />
                <Select value={sort} onChange={setSort} label="Sort tracks" options={[['title', 'A–Z'], ['artist', 'By artist'], ['length', 'Longest']]} />
              </Toolbar>
              <div className="mt-4">
                {tracks.length === 0 ? (
                  <Empty>No tracks yet.</Empty>
                ) : trackRows.length === 0 ? (
                  <Empty>No tracks match.</Empty>
                ) : (
                  <ul className="divide-y divide-border-subtle border-y border-border-subtle">
                    {trackRows.map(({ t, artist, album }) => (
                      <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_3.5rem]">
                        <button type="button" onClick={() => onSelectTrack(t)} className="min-w-0 truncate text-left text-[14px] text-text-primary hover:underline">
                          {t.title}
                        </button>
                        <span className="hidden truncate text-[13px] text-text-secondary sm:block">{artist?.name}</span>
                        <span className="hidden truncate text-[13px] text-text-muted sm:block">{album?.title ?? '—'}</span>
                        <span className="text-right font-mono text-[12px] text-text-muted tabular">{formatDuration(t.durationMs) ?? '—'}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}

          {tab === 'saved' && (
            <div>
              {saved.length === 0 ? (
                <Empty>Artists you save from the universe or the Artists tab appear here.</Empty>
              ) : (
                <ul className="divide-y divide-border-subtle border-y border-border-subtle">
                  {saved.map((s) => {
                    const a = artistById.get(s.artistId);
                    return (
                      <li key={s.artistId} className="flex items-center justify-between gap-3 py-2.5">
                        {a ? (
                          <button type="button" onClick={() => onSelectArtist(a)} className="min-w-0 truncate text-left text-[14px] text-text-primary hover:underline">
                            {a.name}
                          </button>
                        ) : (
                          <span className="text-[14px] text-text-muted">An artist no longer in your library</span>
                        )}
                        <span className="flex items-center gap-3">
                          <span className="text-[12px] text-text-muted">Saved {dateFmt(s.savedAt)}</span>
                          <button
                            type="button"
                            onClick={async () => {
                              await db.savedArtists.delete(s.artistId);
                              load();
                            }}
                            className={iconButton}
                            aria-label={`Remove ${a?.name ?? 'artist'} from saved`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {tab === 'imports' && (
            <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
              <div>
                {plan ? (
                  <div className="rounded-xl border border-border-strong bg-surface p-5">
                    <h2 className="font-display text-[22px] text-text-primary">Review the import</h2>
                    <p className="mt-1 text-[13px] text-text-secondary">
                      {plan.fileName} ·{' '}
                      {plan.format === 'sonara-backup' ? 'SONARA backup' : plan.format === 'csv' ? 'CSV' : 'Library JSON'}. Nothing has
                      been written yet.
                    </p>
                    <dl className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-border-subtle bg-border-subtle text-center">
                      {(
                        [
                          ['New artists', plan.counts.newArtists],
                          ['Already in library', plan.counts.matchedArtists],
                          ['Tracks', plan.counts.tracks],
                          ['Albums', plan.counts.albums],
                          ['Links', plan.counts.relationships],
                          ['Journeys', plan.counts.journeys],
                        ] as const
                      ).map(([k, v]) => (
                        <div key={k} className="bg-surface px-2 py-2.5">
                          <dt className="text-[11px] text-text-muted">{k}</dt>
                          <dd className="mt-0.5 font-mono text-[15px] text-text-primary tabular">{v}</dd>
                        </div>
                      ))}
                    </dl>
                    {plan.data.tracks.length > 0 && (
                      <>
                        <h3 className="mt-5 text-[12px] font-medium text-text-secondary">First tracks</h3>
                        <ul className="mt-2 space-y-1 text-[13px]">
                          {plan.data.tracks.slice(0, 6).map((t) => (
                            <li key={t.id} className="truncate text-text-primary">
                              {t.title}{' '}
                              <span className="text-text-muted">
                                — {t.artistIds.map((id) => plan.data.artists.find((a) => a.id === id)?.name ?? artistById.get(id)?.name).join(', ')}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                    {plan.warnings.length > 0 && (
                      <details className="mt-4 text-[12px] text-accent-amber">
                        <summary className="cursor-pointer">
                          {plan.warnings.length} {plan.warnings.length === 1 ? 'note' : 'notes'} about skipped records
                        </summary>
                        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-text-secondary">
                          {plan.warnings.slice(0, 30).map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                    <div className="mt-5 flex gap-2">
                      <button
                        type="button"
                        onClick={confirmImport}
                        disabled={importing}
                        className="h-10 rounded-lg bg-text-primary px-4 text-[13px] font-medium text-background transition-colors hover:bg-white disabled:opacity-60"
                      >
                        {importing ? 'Importing…' : 'Add to my library'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlan(null)}
                        className="h-10 rounded-lg border border-border-subtle px-4 text-[13px] text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const f = e.dataTransfer.files?.[0];
                      if (f) chooseFile(f);
                    }}
                    className="flex w-full flex-col items-center rounded-xl border border-dashed border-border-strong px-5 py-10 text-center transition-colors hover:bg-white/[0.02]"
                  >
                    <Upload className="h-5 w-5 text-text-secondary" />
                    <span className="mt-3 text-[14px] text-text-primary">Choose or drop a file</span>
                    <span className="mt-1 text-[12px] text-text-muted">SONARA backup, library JSON or CSV, up to 5 MB. You review it before anything changes.</span>
                  </button>
                )}

                <h2 className="mt-10 font-display text-[22px] text-text-primary">History</h2>
                {imports.length === 0 ? (
                  <p className="mt-2 text-[13px] text-text-secondary">No imports yet.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-border-subtle border-y border-border-subtle">
                    {imports.map((r) => (
                      <li key={r.id} className="flex items-baseline justify-between gap-4 py-2.5 text-[13px]">
                        <span className="min-w-0 truncate text-text-primary">{r.fileName}</span>
                        <span className="shrink-0 text-[12px] text-text-muted">
                          {r.artists} artists · {r.tracks} tracks · {dateFmt(r.importedAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <aside className="text-[13px] leading-relaxed text-text-secondary">
                <h2 className="font-display text-[22px] text-text-primary">File formats</h2>
                <h3 className="mt-4 text-[12px] font-medium text-text-primary">CSV</h3>
                <p className="mt-1">A header row with <code className="font-mono text-[12px] text-text-primary">title</code> and{' '}
                  <code className="font-mono text-[12px] text-text-primary">artist</code>, and optionally album, genres and duration (m:ss or ms). Separate several artists or genres with “;”.</p>
                <pre className="mt-2 overflow-x-auto rounded-lg border border-border-subtle bg-surface p-3 font-mono text-[11px] text-text-secondary">{`title,artist,album,genres,duration
Night Drive,Kaia; Moro,Lights,synthwave;darksynth,3:45`}</pre>
                <h3 className="mt-4 text-[12px] font-medium text-text-primary">Library JSON</h3>
                <pre className="mt-2 overflow-x-auto rounded-lg border border-border-subtle bg-surface p-3 font-mono text-[11px] text-text-secondary">{`{ "tracks": [
  { "title": "Night Drive", "artists": ["Kaia", "Moro"],
    "album": "Lights", "genres": ["synthwave"], "durationMs": 225000 }
], "artists": [ { "name": "Kaia", "genres": ["darksynth"] } ] }`}</pre>
                <p className="mt-3">
                  Artists are matched by name with ones already in your library. Artists credited together on a track become a link.
                  Importing the same file twice changes nothing.
                </p>
              </aside>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
