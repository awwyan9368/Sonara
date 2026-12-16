'use client';

import React, { useEffect, useState } from 'react';
import { Route, Bookmark, BookmarkCheck, ExternalLink } from 'lucide-react';
import type { Artist, Track, Relationship, TasteCluster } from '@/types';
import { db } from '@/lib/storage/db';
import { toast } from '@/store/useSonaraStore';
import { describeProminence, formatDuration, relationshipLabel, safeSpotifyUrl } from '@/lib/utilities/format';
import { paletteFor } from '@/features/universe/scene/PlanetSystem';
import { Plate, PlateSection } from './Plate';

interface ArtistDetailPanelProps {
  artist: Artist;
  tracks: Track[];
  relationships: Relationship[];
  allArtists: Artist[];
  clusters: TasteCluster[];
  onClose: () => void;
  onSelectArtist: (artist: Artist) => void;
  onSelectTrack: (track: Track) => void;
  onStartJourney: (startArtist: Artist) => void;
}

export function ArtistDetailPanel({
  artist,
  tracks,
  relationships,
  allArtists,
  clusters,
  onClose,
  onSelectArtist,
  onSelectTrack,
  onStartJourney,
}: ArtistDetailPanelProps) {
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let live = true;
    db.savedArtists
      .get(artist.id)
      .then((r) => live && setSaved(!!r))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [artist.id]);

  const toggleSaved = async () => {
    try {
      if (saved) {
        await db.savedArtists.delete(artist.id);
        setSaved(false);
        toast.info(`${artist.name} removed from your saved artists`);
      } else {
        await db.savedArtists.put({ artistId: artist.id, savedAt: new Date().toISOString() });
        setSaved(true);
        toast.success(`${artist.name} saved`, 'Find it in your Library.');
      }
    } catch {
      toast.error('Could not update saved artists', 'Browser storage is unavailable.');
    }
  };

  const cluster = clusters.find((c) => c.id === artist.clusterId);
  const artistTracks = tracks.filter((t) => t.artistIds[0] === artist.id);
  const byId = new Map(allArtists.map((a) => [a.id, a]));
  const connections = relationships
    .filter((r) => r.sourceId === artist.id || r.targetId === artist.id)
    .map((r) => ({ rel: r, other: byId.get(r.sourceId === artist.id ? r.targetId : r.sourceId) }))
    .filter((c): c is { rel: Relationship; other: Artist } => !!c.other)
    .sort((a, b) => b.rel.score - a.rel.score);
  const prominence = describeProminence(artist);
  const spotifyUrl = safeSpotifyUrl(artist.externalUrls?.spotify);

  return (
    <Plate
      label="Artist details"
      onClose={onClose}
      header={
        <>
          <h2 className="font-display text-[26px] leading-[1.1] text-text-primary [text-wrap:balance]">{artist.name}</h2>
          {cluster && (
            <p className="mt-1.5 flex items-center gap-2 text-[13px] text-text-secondary">
              <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: cluster.color }} />
              {cluster.label}
            </p>
          )}
        </>
      }
      footer={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onStartJourney(artist)}
            disabled={connections.length === 0}
            title={connections.length === 0 ? 'This artist has no known connections to travel along' : undefined}
            className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-text-primary text-[13px] font-medium text-background transition-[background-color,transform] hover:bg-white active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Route className="h-4 w-4" />
            Start a journey
          </button>
          <button
            type="button"
            onClick={toggleSaved}
            aria-pressed={saved}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-border-subtle text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary active:scale-[0.96]"
            aria-label={saved ? `Remove ${artist.name} from saved artists` : `Save ${artist.name}`}
          >
            {saved ? <BookmarkCheck className="h-4 w-4 text-accent-amber" /> : <Bookmark className="h-4 w-4" />}
          </button>
          {spotifyUrl && (
            <a
              href={spotifyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-border-subtle text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
              aria-label={`Open ${artist.name} in Spotify`}
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          )}
        </div>
      }
    >
      <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-border-subtle bg-border-subtle text-center">
        <div className="bg-surface px-2 py-2.5">
          <dt className="text-[11px] text-text-muted">Tracks</dt>
          <dd className="mt-0.5 font-mono text-[15px] text-text-primary tabular">{artistTracks.length}</dd>
        </div>
        <div className="bg-surface px-2 py-2.5">
          <dt className="text-[11px] text-text-muted">Connections</dt>
          <dd className="mt-0.5 font-mono text-[15px] text-text-primary tabular">{connections.length}</dd>
        </div>
        <div className="bg-surface px-2 py-2.5" title={prominence.note}>
          <dt className="text-[11px] text-text-muted">{artist.source === 'spotify' ? 'Popularity' : 'Prominence'}</dt>
          <dd className="mt-0.5 font-mono text-[15px] text-text-primary tabular">{prominence.value}</dd>
        </div>
      </dl>
      <p className="mt-2 text-[11px] leading-snug text-text-muted">{prominence.note}</p>

      {artist.genres.length > 0 && (
        <PlateSection title="Genres">
          <ul className="flex flex-wrap gap-1.5">
            {artist.genres.map((g) => (
              <li key={g} className="rounded-full border border-border-subtle px-2.5 py-0.5 text-[12px] text-text-secondary">
                {g}
              </li>
            ))}
          </ul>
        </PlateSection>
      )}

      {artistTracks.length > 0 && (
        <PlateSection title="Planets in orbit" count={artistTracks.length}>
          <ul className="-mx-2">
            {artistTracks.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => onSelectTrack(t)}
                  className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-white/[0.04]"
                >
                  <span
                    aria-hidden
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{
                      background: `radial-gradient(circle at 35% 35%, ${paletteFor(t.id).colors[2]}, ${paletteFor(t.id).colors[0]})`,
                    }}
                  />
                  <span className="min-w-0 flex-1 truncate text-[13px] text-text-primary">{t.title}</span>
                  {formatDuration(t.durationMs) && (
                    <span className="font-mono text-[11px] text-text-muted tabular">{formatDuration(t.durationMs)}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </PlateSection>
      )}

      <PlateSection title="Connections" count={connections.length}>
        {connections.length === 0 ? (
          <p className="text-[13px] leading-relaxed text-text-secondary">
            No known links to other artists in your library yet. Spotify only reports a link when two artists share a
            track credit or genres.
          </p>
        ) : (
          <ul className="-mx-2">
            {connections.map(({ rel, other }) => (
              <li key={rel.id}>
                <button
                  type="button"
                  onClick={() => onSelectArtist(other)}
                  className="w-full rounded-md px-2 py-2 text-left transition-colors hover:bg-white/[0.04]"
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-[13px] font-medium text-text-primary">{other.name}</span>
                    <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-text-muted">
                      <svg aria-hidden width="16" height="2" className="overflow-visible">
                        <line
                          x1="0"
                          y1="1"
                          x2="16"
                          y2="1"
                          stroke="currentColor"
                          strokeWidth="1.4"
                          strokeDasharray={rel.type === 'collaborator' ? undefined : '3 2'}
                        />
                      </svg>
                      {relationshipLabel(rel.type)}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[12px] leading-snug text-text-muted line-clamp-2">{rel.explanation}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PlateSection>
    </Plate>
  );
}
