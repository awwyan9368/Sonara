'use client';

import React from 'react';
import { ExternalLink } from 'lucide-react';
import type { Track, Artist, TasteCluster, Album } from '@/types';
import { formatDuration, safeSpotifyUrl } from '@/lib/utilities/format';
import { paletteFor } from '@/features/universe/scene/PlanetSystem';
import { Plate, PlateSection } from './Plate';

interface TrackDetailPanelProps {
  track: Track;
  artist: Artist | null;
  album?: Album | null;
  cluster?: TasteCluster | null;
  onClose: () => void;
  onSelectArtist: (artist: Artist) => void;
}

export function TrackDetailPanel({ track, artist, album, cluster, onClose, onSelectArtist }: TrackDetailPanelProps) {
  const spotifyUrl = safeSpotifyUrl(track.externalUrls?.spotify);
  const palette = paletteFor(track.id);
  const rows: [string, React.ReactNode][] = [];
  if (album) rows.push(['Album', album.title]);
  if (album?.releaseYear) rows.push(['Released', <span key="y" className="font-mono tabular">{album.releaseYear}</span>]);
  if (formatDuration(track.durationMs)) rows.push(['Length', <span key="d" className="font-mono tabular">{formatDuration(track.durationMs)}</span>]);
  if (track.popularity !== undefined && track.source === 'spotify')
    rows.push(['Spotify popularity', <span key="p" className="font-mono tabular">{track.popularity}/100</span>]);
  if (cluster) rows.push(['Galaxy', cluster.label]);

  return (
    <Plate
      label="Track details"
      onClose={onClose}
      header={
        <>
          <h2 className="font-display text-[24px] leading-[1.15] text-text-primary [text-wrap:balance]">{track.title}</h2>
          {artist && (
            <button
              type="button"
              onClick={() => onSelectArtist(artist)}
              className="mt-1 text-[13px] text-text-secondary underline-offset-4 transition-colors hover:text-text-primary hover:underline"
            >
              {artist.name}
            </button>
          )}
        </>
      }
      footer={
        spotifyUrl ? (
          <a
            href={spotifyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-text-primary text-[13px] font-medium text-background transition-colors hover:bg-white"
          >
            <ExternalLink className="h-4 w-4" />
            Listen on Spotify
          </a>
        ) : undefined
      }
    >
      {rows.length > 0 && (
        <dl className="divide-y divide-border-subtle border-y border-border-subtle">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 py-2">
              <dt className="text-[12px] text-text-muted">{k}</dt>
              <dd className="min-w-0 truncate text-right text-[13px] text-text-primary">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {track.source === 'spotify' && (
        <p className="mt-2 text-[11px] leading-snug text-text-muted">
          Popularity is Spotify’s global score. Spotify does not share how often you played a track.
        </p>
      )}

      <PlateSection title="Planet">
        <p className="flex items-center gap-2.5 text-[13px] text-text-secondary">
          <span
            aria-hidden
            className="h-4 w-4 shrink-0 rounded-full"
            style={{ background: `radial-gradient(circle at 35% 35%, ${palette.colors[2]}, ${palette.colors[0]})` }}
          />
          {palette.name}
          {track.hasRings ? ', ringed' : ''}
        </p>
        <p className="mt-1.5 text-[11px] leading-snug text-text-muted">
          Planet size follows popularity where it is known. Colours and rings are a visual signature generated from
          the track’s id; they do not describe how it sounds.
        </p>
      </PlateSection>
    </Plate>
  );
}
