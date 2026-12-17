'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Compass, Route } from 'lucide-react';
import type { Artist, TasteSnapshot } from '@/types';
import { useSonaraStore } from '@/store/useSonaraStore';
import { db, saveSnapshotIfNew } from '@/lib/storage/db';
import { analyzeTaste, discoverFrom, toSnapshot, type Share } from '../algorithms/tasteEngine';
import { UNCONNECTED_CLUSTER_ID } from '../algorithms/clustering';
import { TasteMap } from './TasteMap';

interface TasteDnaViewProps {
  onFocusClusterInUniverse: (clusterId: string) => void;
  onSelectArtist: (artist: Artist) => void;
  onFollowPath: (path: string[]) => void;
}

const pct = (s: Share) => `${Math.round(s.ratio * 100)}%`;
const Num = ({ children }: { children: React.ReactNode }) => (
  <span className="font-mono text-text-primary tabular">{children}</span>
);

function Section({ title, note, children, className = '' }: { title: string; note?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 ${className}`}>
      <h2 className="font-display text-[22px] leading-tight text-text-primary">{title}</h2>
      {note && <p className="mt-1 max-w-[60ch] text-[13px] leading-relaxed text-text-secondary">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function ArtistLink({ artist, onSelect }: { artist: Artist; onSelect: (a: Artist) => void }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(artist)}
      className="text-left text-text-primary underline-offset-4 transition-colors hover:text-white hover:underline"
    >
      {artist.name}
    </button>
  );
}

export function TasteDnaView({ onFocusClusterInUniverse, onSelectArtist, onFollowPath }: TasteDnaViewProps) {
  const universe = useSonaraStore((s) => s.universe);
  const analysis = useMemo(() => analyzeTaste(universe), [universe]);
  const byId = useMemo(() => new Map(universe.artists.map((a) => [a.id, a])), [universe.artists]);

  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const selected =
    analysis.clusters.find((c) => c.cluster.id === selectedClusterId) ??
    analysis.clusters.find((c) => c.cluster.id !== UNCONNECTED_CLUSTER_ID) ??
    null;

  const [seedId, setSeedId] = useState<string>('');
  const seed = byId.get(seedId) ?? [...universe.artists].sort((a, b) => b.prominence - a.prominence)[0];
  const discoveries = useMemo(() => (seed ? discoverFrom(seed.id, universe) : []), [seed, universe]);

  const [history, setHistory] = useState<TasteSnapshot[]>([]);
  useEffect(() => {
    if (universe.artists.length === 0) return;
    let live = true;
    (async () => {
      try {
        await saveSnapshotIfNew(toSnapshot(analysis));
        const all = await db.snapshots.orderBy('timestamp').reverse().limit(12).toArray();
        if (live) setHistory(all);
      } catch {
        // Storage unavailable: history simply stays empty.
      }
    })();
    return () => {
      live = false;
    };
  }, [analysis, universe.artists.length]);

  if (universe.artists.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center">
        <div className="max-w-[44ch]">
          <h1 className="font-display text-[34px] text-text-primary">TasteDNA</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-text-secondary">
            Once your Spotify library is synced, this page measures what it is made of: its taste clusters, genres, the
            artists that bridge them, and where to go next.
          </p>
        </div>
      </div>
    );
  }

  const c = analysis.composition;
  const d = analysis.diversity;
  const topGenres = analysis.genres.slice(0, 10);
  const maxGenre = topGenres[0]?.artists.count ?? 1;
  const members = selected ? selected.cluster.memberArtistIds.map((id) => byId.get(id)).filter((a): a is Artist => !!a) : [];
  const memberIds = new Set(members.map((m) => m.id));
  const clusterGenres = selected
    ? (() => {
        const counts = new Map<string, number>();
        for (const m of members) for (const g of new Set(m.genres)) counts.set(g, (counts.get(g) ?? 0) + 1);
        return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 6);
      })()
    : [];
  const clusterBridges = analysis.bridges.filter((b) => memberIds.has(b.artist.id));

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-5 pb-24 pt-8 md:px-10 md:pt-12">
        <header>
          <h1 className="font-display text-[40px] leading-none text-text-primary md:text-[52px]">TasteDNA</h1>
          <p className="mt-4 max-w-[62ch] text-[15px] leading-relaxed text-text-secondary">
            What your library is made of, measured from its <Num>{c.artists}</Num> artists, <Num>{c.tracks}</Num> tracks and{' '}
            <Num>{c.relationships}</Num> known links (<Num>{c.collaborations}</Num> shared track credits). Artists form{' '}
            <Num>{c.clusters}</Num> taste {c.clusters === 1 ? 'cluster' : 'clusters'}. <Num>{pct(c.artistsWithGenres)}</Num> of artists
            have genre tags; <Num>{pct(c.connectedArtists)}</Num> have at least one link.
          </p>
        </header>

        {/* Map and the selected cluster */}
        <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="rounded-xl border border-border-subtle bg-surface/60 p-3 md:p-5">
            <TasteMap data={universe} selectedId={selected?.cluster.id ?? null} onSelect={setSelectedClusterId} />
            <p className="px-2 pt-2 text-[12px] text-text-muted">
              Your universe from above. Disc size is the number of artists; lines are links between clusters.
            </p>
          {/* Cluster list: keyboard- and screen-reader-friendly alternative to the map */}
          <nav aria-label="All clusters" className="mt-4 px-1">
            <ul className="flex flex-wrap gap-2">
              {analysis.clusters.map((cs) => (
                <li key={cs.cluster.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedClusterId(cs.cluster.id)}
                    aria-pressed={cs.cluster.id === selected?.cluster.id}
                    className={`flex h-8 items-center gap-2 rounded-full border px-3 text-[12px] transition-colors ${
                      cs.cluster.id === selected?.cluster.id
                        ? 'border-border-strong bg-white/[0.06] text-text-primary'
                        : 'border-border-subtle text-text-secondary hover:border-border-strong hover:text-text-primary'
                    }`}
                  >
                    <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: cs.cluster.color }} />
                    {cs.cluster.label}
                    <span className="font-mono text-text-muted tabular">{cs.artists.count}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          </div>

          {selected && (
            <section aria-label="Selected cluster" className="min-w-0">
              <p className="flex items-center gap-2 text-[13px] text-text-secondary">
                <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: selected.cluster.color }} />
                <Num>{selected.artists.count}</Num> of <Num>{selected.artists.of}</Num> artists ({pct(selected.artists)})
              </p>
              <h2 className="mt-1 font-display text-[30px] leading-[1.1] text-text-primary [text-wrap:balance]">{selected.cluster.label}</h2>
              <p className="mt-2 text-[13px] leading-relaxed text-text-secondary">{selected.cluster.description}</p>

              <dl className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-border-subtle bg-border-subtle text-center">
                {[
                  ['Tracks', selected.tracks],
                  ['Links inside', selected.internalLinks],
                  ['Links out', selected.externalLinks],
                ].map(([k, v]) => (
                  <div key={k} className="bg-surface px-2 py-2.5">
                    <dt className="text-[11px] text-text-muted">{k}</dt>
                    <dd className="mt-0.5 font-mono text-[15px] text-text-primary tabular">{v}</dd>
                  </div>
                ))}
              </dl>

              {clusterGenres.length > 0 && (
                <div className="mt-5">
                  <h3 className="text-[12px] font-medium text-text-secondary">Genres in this cluster</h3>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {clusterGenres.map(([g, n]) => (
                      <li key={g} className="rounded-full border border-border-subtle px-2.5 py-0.5 text-[12px] text-text-secondary">
                        {g} <span className="font-mono text-text-muted tabular">{n}/{members.length}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-5">
                <h3 className="text-[12px] font-medium text-text-secondary">Artists</h3>
                <ul className="mt-2 columns-2 gap-4 text-[13px] leading-7">
                  {members.map((m) => (
                    <li key={m.id} className="break-inside-avoid truncate">
                      <ArtistLink artist={m} onSelect={onSelectArtist} />
                    </li>
                  ))}
                </ul>
              </div>

              {clusterBridges.length > 0 && (
                <p className="mt-4 text-[13px] leading-relaxed text-text-secondary">
                  Bridges out: {clusterBridges.slice(0, 3).map((b, i) => (
                    <React.Fragment key={b.artist.id}>
                      {i > 0 && ', '}
                      <ArtistLink artist={b.artist} onSelect={onSelectArtist} /> to {b.reaches.map((r) => r.label).join(' and ')}
                    </React.Fragment>
                  ))}
                  .
                </p>
              )}

              <button
                type="button"
                onClick={() => onFocusClusterInUniverse(selected.cluster.id)}
                className="mt-6 flex h-10 items-center gap-2 rounded-lg bg-text-primary px-4 text-[13px] font-medium text-background transition-[background-color,transform] hover:bg-white active:scale-[0.98]"
              >
                <Compass className="h-4 w-4" />
                Show in the universe
              </button>
            </section>
          )}
        </div>

        <div className="mt-16 grid grid-cols-[minmax(0,1fr)] gap-14 lg:grid-cols-2">
          <Section
            title="Genres"
            note={`Share of the ${analysis.composition.artistsWithGenres.count} artists that have genre tags. An artist can carry several genres, so shares add up to more than 100%.`}
          >
            {topGenres.length === 0 ? (
              <p className="text-[13px] text-text-secondary">None of your artists have genre tags, so there is nothing to measure here.</p>
            ) : (
              <ol className="space-y-2.5">
                {topGenres.map((g) => (
                  <li key={g.genre} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-[13px]">
                    <span className="truncate text-text-primary" title={g.genre}>
                      {g.genre}
                    </span>
                    <span className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                      <span
                        className="block h-full rounded-full bg-text-secondary"
                        style={{ width: `${(g.artists.count / maxGenre) * 100}%` }}
                      />
                    </span>
                    <span className="font-mono text-[12px] text-text-muted tabular">
                      {g.artists.count}/{g.artists.of}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Section>

          <Section
            title="Diversity"
            note="Measured within your library only. There is no comparison with other listeners, so this says how spread out your genres are, not how unusual your taste is."
          >
            {d.genreTags === 0 ? (
              <p className="text-[13px] text-text-secondary">Needs genre tags to measure.</p>
            ) : (
              <div>
                <p className="text-[15px] leading-relaxed text-text-secondary">
                  Your <Num>{d.genreTags}</Num> genre tags across <Num>{d.distinctGenres}</Num> distinct genres are spread like{' '}
                  <span className="font-display text-[28px] italic text-text-primary">{d.effectiveGenres}</span> equally common genres.
                </p>
                <dl className="mt-5 divide-y divide-border-subtle border-y border-border-subtle text-[13px]">
                  <div className="flex items-baseline justify-between gap-4 py-2.5">
                    <dt className="text-text-secondary">Simpson diversity index</dt>
                    <dd className="font-mono text-text-primary tabular">{d.simpson.toFixed(3)}</dd>
                  </div>
                  <div className="py-2.5 text-[12px] leading-relaxed text-text-muted">
                    The chance that two genre tags picked at random from your library are different genres. 0 means every artist
                    shares one genre; closer to 1 means genres are spread evenly. The “equally common genres” figure is its inverse
                    form, 1 / Σp², where p is each genre’s share of all tags.
                  </div>
                </dl>
              </div>
            )}
          </Section>

          <Section
            title="Bridges"
            note="Artists with links into a cluster other than their own. They are how one part of your taste leads to another."
          >
            {analysis.bridges.length === 0 ? (
              <p className="text-[13px] text-text-secondary">No artist links two clusters yet.</p>
            ) : (
              <ul className="divide-y divide-border-subtle border-y border-border-subtle">
                {analysis.bridges.slice(0, 8).map((b) => {
                  const own = universe.clusters.find((cl) => cl.id === b.artist.clusterId);
                  return (
                    <li key={b.artist.id} className="flex items-baseline justify-between gap-4 py-2.5 text-[13px]">
                      <span className="min-w-0">
                        <ArtistLink artist={b.artist} onSelect={onSelectArtist} />
                        <span className="block truncate text-[12px] text-text-muted">
                          {own?.label} <ArrowRight className="inline h-3 w-3" aria-label="to" /> {b.reaches.map((r) => r.label).join(', ')}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[12px] text-text-muted tabular">
                        {b.links} {b.links === 1 ? 'link' : 'links'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          <Section
            title="Where to go next"
            note="From one artist, the artists in your library you have not connected to directly: two steps away through a shared neighbour, or sharing genres with no link yet. Suggestions only use links and genres in your library."
          >
            <label className="flex items-center gap-3 text-[13px] text-text-secondary">
              Start from
              <select
                value={seed?.id ?? ''}
                onChange={(e) => setSeedId(e.target.value)}
                className="h-9 min-w-0 flex-1 rounded-lg border border-border-subtle bg-surface px-2 text-[13px] text-text-primary"
              >
                {[...universe.artists]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </label>
            {discoveries.length === 0 ? (
              <p className="mt-4 text-[13px] leading-relaxed text-text-secondary">
                Nothing new from {seed?.name}: every artist that shares a genre or a link with it is already a direct
                neighbour.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-border-subtle border-y border-border-subtle">
                {discoveries.map((dsc) => (
                  <li key={dsc.artist.id} className="py-3 text-[13px]">
                    <div className="flex items-baseline justify-between gap-4">
                      <ArtistLink artist={dsc.artist} onSelect={onSelectArtist} />
                      <span className="shrink-0 text-[11px] text-text-muted">
                        {dsc.kind === 'two-steps' ? 'Two steps away' : 'Shared genres'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] leading-snug text-text-muted">{dsc.explanation}</p>
                    {dsc.path.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onFollowPath(dsc.path)}
                        className="mt-1.5 flex items-center gap-1.5 text-[12px] text-accent-amber underline-offset-4 hover:underline"
                      >
                        <Route className="h-3.5 w-3.5" />
                        Follow the path: {dsc.path.map((id) => byId.get(id)?.name).join(' → ')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        {history.length > 0 && (
          <Section
            className="mt-16"
            title="History"
            note="A snapshot is kept each time your library changes, so you can see how your taste moves over time."
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-[13px]">
                <thead className="text-[12px] text-text-muted">
                  <tr className="border-b border-border-subtle">
                    <th className="py-2 font-normal">Date</th>
                    <th className="py-2 text-right font-normal">Artists</th>
                    <th className="py-2 text-right font-normal">Clusters</th>
                    <th className="py-2 text-right font-normal">Genres</th>
                    <th className="py-2 text-right font-normal">Simpson</th>
                    <th className="py-2 pl-4 font-normal">Top genre</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h, i) => (
                    <tr key={h.id} className="border-b border-border-subtle">
                      <td className="py-2 text-text-secondary">
                        {new Date(h.timestamp).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                        {i === 0 && <span className="ml-2 text-[11px] text-text-muted">latest</span>}
                      </td>
                      <td className="py-2 text-right font-mono text-text-primary tabular">{h.computedMetrics.totalArtists}</td>
                      <td className="py-2 text-right font-mono text-text-primary tabular">{h.computedMetrics.clusterCount}</td>
                      <td className="py-2 text-right font-mono text-text-primary tabular">{h.computedMetrics.totalGenres}</td>
                      <td className="py-2 text-right font-mono text-text-primary tabular">{h.computedMetrics.diversityScore.toFixed(3)}</td>
                      <td className="py-2 pl-4 text-text-secondary">{h.computedMetrics.topGenres[0]?.name ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        )}
      </div>
    </div>
  );
}
