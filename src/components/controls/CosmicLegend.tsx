'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

const ENTRIES: { glyph: React.ReactNode; title: string; body: string }[] = [
  {
    glyph: (
      <svg viewBox="0 0 24 24" className="h-6 w-6">
        {Array.from({ length: 22 }).map((_, i) => {
          const a = i * 0.9;
          const r = 2 + i * 0.42;
          return <circle key={i} cx={12 + Math.cos(a) * r} cy={12 + Math.sin(a) * r * 0.7} r={0.55} fill="currentColor" />;
        })}
      </svg>
    ),
    title: 'Galaxy = taste cluster',
    body: 'Artists grouped by genre. Galaxies that share more links sit closer together.',
  },
  {
    glyph: (
      <svg viewBox="0 0 24 24" className="h-6 w-6">
        <circle cx="12" cy="12" r="1.8" fill="currentColor" />
        <path d="M12 4v16M4 12h16" stroke="currentColor" strokeWidth="0.6" opacity="0.7" />
      </svg>
    ),
    title: 'Star = artist',
    body: 'Size follows the artist’s Spotify popularity, a global score, not your play count.',
  },
  {
    glyph: (
      <svg viewBox="0 0 24 24" className="h-6 w-6">
        <circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" strokeWidth="1" />
        <path d="M7.5 10.5c3 1 6 1 9 0M7.6 13.4c3 1 6 1 8.8 0" stroke="currentColor" strokeWidth="0.6" fill="none" opacity="0.7" />
      </svg>
    ),
    title: 'Planet = track',
    body: 'Shown when you open an artist. Colours and rings are a signature, not a sound analysis.',
  },
  {
    glyph: (
      <svg viewBox="0 0 24 24" className="h-6 w-6">
        <path d="M3 8h18" stroke="currentColor" strokeWidth="1.2" />
        <path d="M3 16h18" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 2" />
      </svg>
    ),
    title: 'Lines = known links',
    body: 'Solid: credited together on a track. Dashed: shared genres. Nothing is inferred beyond that.',
  },
];

/** A small, truthful key to the universe's visual metaphors. */
export function CosmicLegend() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="pointer-events-auto absolute bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] left-3 z-30 md:bottom-4 md:left-4">
      <AnimatePresence>
        {open && (
          <motion.div
            id="universe-key"
            role="region"
            aria-label="Key to the universe"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="mb-2 w-[300px] rounded-xl border border-border-subtle bg-surface/[0.96] p-4 shadow-[0_16px_40px_-16px_rgba(0,0,0,0.9)]"
          >
            <ul className="space-y-3.5">
              {ENTRIES.map((e) => (
                <li key={e.title} className="flex gap-3">
                  <span className="mt-0.5 shrink-0 text-text-secondary">{e.glyph}</span>
                  <span>
                    <span className="block text-[13px] font-medium text-text-primary">{e.title}</span>
                    <span className="block text-[12px] leading-snug text-text-secondary">{e.body}</span>
                  </span>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="universe-key"
        className="flex h-9 items-center gap-2 rounded-lg border border-border-subtle bg-surface/80 px-3 text-[13px] text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
      >
        Key
      </button>
    </div>
  );
}
