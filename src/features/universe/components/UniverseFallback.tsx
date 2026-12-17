'use client';

import React from 'react';
import type { Artist, TasteCluster } from '@/types';

interface UniverseFallbackProps {
  artists: Artist[];
  clusters: TasteCluster[];
  selectedArtist: Artist | null;
  onSelectArtist: (artist: Artist) => void;
  onSelectCluster: (clusterId: string) => void;
}

/**
 * The universe as lists, for list mode (Settings → Accessibility) or when WebGL is
 * unavailable. Same clusters and artists, same panels, no 3D.
 */
export function UniverseFallback({ artists, clusters, selectedArtist, onSelectArtist }: UniverseFallbackProps) {
  const byId = new Map(artists.map((a) => [a.id, a]));
  return (
    <div className="h-full w-full overflow-y-auto bg-background">
      <div className="mx-auto max-w-[920px] px-5 pb-24 pt-20 md:px-10">
        <h1 className="font-display text-[34px] leading-none text-text-primary md:text-[44px]">Your universe, as lists</h1>
        <p className="mt-3 max-w-[60ch] text-[14px] text-text-secondary">
          {clusters.length} clusters and {artists.length} artists. Choose an artist to see its tracks and connections. Turn the 3D view back on in
          Settings → Accessibility.
        </p>
        <div className="mt-10 space-y-10">
          {clusters.map((c) => {
            const members = c.memberArtistIds
              .map((id) => byId.get(id))
              .filter((a): a is Artist => !!a)
              .sort((a, b) => a.name.localeCompare(b.name));
            return (
              <section key={c.id} aria-labelledby={`cl-${c.id}`}>
                <h2 id={`cl-${c.id}`} className="flex items-baseline gap-3 font-display text-[22px] text-text-primary">
                  <span aria-hidden className="h-2 w-2 shrink-0 translate-y-[-3px] rounded-full" style={{ background: c.color }} />
                  {c.label}
                  <span className="font-mono text-[12px] text-text-muted tabular">{members.length}</span>
                </h2>
                {c.metrics.dominantGenres.length > 0 && (
                  <p className="mt-1 text-[13px] text-text-muted">Mostly {c.metrics.dominantGenres.join(', ')}</p>
                )}
                <ul className="mt-3 grid gap-x-6 sm:grid-cols-2">
                  {members.map((a) => (
                    <li key={a.id} className="border-b border-border-subtle">
                      <button
                        type="button"
                        onClick={() => onSelectArtist(a)}
                        aria-current={selectedArtist?.id === a.id ? 'true' : undefined}
                        className={`flex w-full items-baseline justify-between gap-3 py-2 text-left text-[14px] transition-colors hover:text-white ${
                          selectedArtist?.id === a.id ? 'text-text-primary' : 'text-text-secondary'
                        }`}
                      >
                        <span className="truncate">{a.name}</span>
                        <span className="shrink-0 truncate text-[12px] text-text-muted">{a.genres[0] ?? ''}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
