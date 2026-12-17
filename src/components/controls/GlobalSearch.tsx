'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Search, X } from 'lucide-react';
import type { Artist, Track, Album, TasteCluster } from '@/types';

interface GlobalSearchProps {
  artists: Artist[];
  tracks: Track[];
  albums: Album[];
  clusters: TasteCluster[];
  onSelectArtist: (artist: Artist) => void;
  onSelectTrack: (track: Track) => void;
  onSelectCluster: (clusterId: string) => void;
}

type Result =
  | { kind: 'Galaxy'; id: string; title: string; detail: string; run: () => void }
  | { kind: 'Artist' | 'Track' | 'Album' | 'Genre'; id: string; title: string; detail: string; run: () => void };

const GROUP_ORDER: Result['kind'][] = ['Galaxy', 'Artist', 'Track', 'Album', 'Genre'];

function matches(haystack: string | undefined, q: string) {
  return !!haystack && haystack.toLowerCase().includes(q);
}

/** Global search over the universe. Opens with "/" or Ctrl/Cmd+K. */
export function GlobalSearch({ artists, tracks, albums, clusters, onSelectArtist, onSelectTrack, onSelectCluster }: GlobalSearchProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]');
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
    else {
      setQuery('');
      setActive(0);
    }
  }, [open]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const results = useMemo<Result[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const artistById = new Map(artists.map((a) => [a.id, a]));
    const out: Result[] = [];

    for (const c of clusters.filter((c) => matches(c.label, q)).slice(0, 3)) {
      out.push({ kind: 'Galaxy', id: c.id, title: c.label, detail: `${c.memberArtistIds.length} artists`, run: () => onSelectCluster(c.id) });
    }
    for (const a of artists.filter((a) => matches(a.name, q)).slice(0, 6)) {
      const cluster = clusters.find((c) => c.id === a.clusterId);
      out.push({ kind: 'Artist', id: a.id, title: a.name, detail: cluster?.label ?? a.genres.slice(0, 2).join(', '), run: () => onSelectArtist(a) });
    }
    for (const t of tracks.filter((t) => matches(t.title, q)).slice(0, 6)) {
      out.push({ kind: 'Track', id: t.id, title: t.title, detail: artistById.get(t.artistIds[0])?.name ?? '', run: () => onSelectTrack(t) });
    }
    for (const al of albums.filter((al) => matches(al.title, q)).slice(0, 4)) {
      const artist = artistById.get(al.artistIds[0]);
      out.push({
        kind: 'Album',
        id: al.id,
        title: al.title,
        detail: artist?.name ?? '',
        // Albums are not drawn in the universe; open the album's first track, or its artist.
        run: () => {
          const first = tracks.find((t) => t.albumId === al.id);
          if (first) onSelectTrack(first);
          else if (artist) onSelectArtist(artist);
        },
      });
    }
    const genreCounts = new Map<string, Map<string, number>>();
    for (const a of artists) {
      for (const g of a.genres) {
        if (!matches(g, q) || !a.clusterId) continue;
        const byCluster = genreCounts.get(g) ?? new Map<string, number>();
        byCluster.set(a.clusterId, (byCluster.get(a.clusterId) ?? 0) + 1);
        genreCounts.set(g, byCluster);
      }
    }
    for (const [g, byCluster] of [...genreCounts].slice(0, 4)) {
      // A genre opens the galaxy where it is most represented.
      const [topCluster, n] = [...byCluster].sort((a, b) => b[1] - a[1])[0];
      const total = [...byCluster.values()].reduce((s, v) => s + v, 0);
      const label = clusters.find((c) => c.id === topCluster)?.label ?? '';
      out.push({ kind: 'Genre', id: g, title: g, detail: `${total} artists, ${n} in ${label}`, run: () => onSelectCluster(topCluster) });
    }
    return out.sort((a, b) => GROUP_ORDER.indexOf(a.kind) - GROUP_ORDER.indexOf(b.kind));
  }, [query, artists, tracks, albums, clusters, onSelectArtist, onSelectTrack, onSelectCluster]);

  useEffect(() => setActive(0), [query]);

  const choose = (r: Result) => {
    r.run();
    setOpen(false);
  };

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && results[active]) {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };

  useEffect(() => {
    document.getElementById(`search-opt-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 items-center gap-2 rounded-lg border border-border-subtle bg-surface/80 pl-2.5 pr-2 text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
        aria-label="Search your universe"
        aria-keyshortcuts="/ Control+K"
      >
        <Search className="h-4 w-4" />
        <span className="hidden text-[13px] sm:inline">Search</span>
        <kbd className="ml-3 hidden rounded border border-border-subtle px-1.5 font-mono text-[10px] text-text-muted sm:inline">/</kbd>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-[60] flex items-start justify-center bg-black/55 px-3 pt-[12vh]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) close();
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Search"
              className="w-full max-w-[560px] overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-[0_24px_64px_-16px_rgba(0,0,0,0.9)]"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6, transition: { duration: 0.12, ease: 'easeIn' } }}
              transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            >
              <div className="flex items-center gap-3 border-b border-border-subtle px-4">
                <Search className="h-4 w-4 shrink-0 text-text-muted" />
                <input
                  ref={inputRef}
                  type="text"
                  role="combobox"
                  aria-expanded={results.length > 0}
                  aria-controls="search-results"
                  aria-activedescendant={results.length ? `search-opt-${active}` : undefined}
                  aria-autocomplete="list"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={onInputKey}
                  placeholder="Artists, tracks, albums, genres, galaxies"
                  className="h-12 w-full bg-transparent text-[15px] text-text-primary placeholder:text-text-muted focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      inputRef.current?.focus();
                    }}
                    className="rounded p-1 text-text-muted hover:text-text-primary"
                    aria-label="Clear search"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="max-h-[56vh] overflow-y-auto p-1.5">
                {!query.trim() && (
                  <p className="px-3 py-6 text-center text-[13px] text-text-muted">
                    Type a name. Arrow keys move, Enter opens it in the universe.
                  </p>
                )}
                {query.trim() && results.length === 0 && (
                  <p className="px-3 py-6 text-center text-[13px] text-text-muted">
                    Nothing in your universe matches “{query.trim()}”.
                  </p>
                )}
                <ul id="search-results" role="listbox" aria-label="Results">
                  {results.map((r, i) => {
                    const newGroup = i === 0 || results[i - 1].kind !== r.kind;
                    return (
                      <React.Fragment key={`${r.kind}-${r.id}`}>
                        {newGroup && (
                          <li role="presentation" className="px-3 pb-1 pt-2.5 text-[11px] font-medium text-text-muted">
                            {r.kind === 'Galaxy' ? 'Galaxies' : `${r.kind}s`}
                          </li>
                        )}
                        <li
                          id={`search-opt-${i}`}
                          role="option"
                          aria-selected={i === active}
                          onMouseEnter={() => setActive(i)}
                          onClick={() => choose(r)}
                          className={`flex cursor-pointer items-baseline justify-between gap-4 rounded-md px-3 py-2 ${
                            i === active ? 'bg-white/[0.06]' : ''
                          }`}
                        >
                          <span className="min-w-0 truncate text-[14px] text-text-primary">{r.title}</span>
                          <span className="shrink-0 truncate text-[12px] text-text-muted">{r.detail}</span>
                        </li>
                      </React.Fragment>
                    );
                  })}
                </ul>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
