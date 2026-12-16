import type { Artist } from '@/types';

export function formatDuration(ms?: number): string | null {
  if (!ms || ms <= 0) return null;
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Only allow links to Spotify's own web player; anything else from stored data is dropped. */
export function safeSpotifyUrl(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'open.spotify.com' ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * What an artist's `prominence` number means depends on where it came from. Spotify
 * artists carry Spotify's global popularity, which is not the user's own listening.
 */
export function describeProminence(artist: Artist): { label: string; value: string; note: string } {
  if (artist.source === 'spotify') {
    return {
      label: 'Spotify popularity',
      value: `${Math.round(artist.prominence)}/100`,
      note: 'Spotify’s global score for this artist, not how often you listen.',
    };
  }
  return {
    label: 'Prominence',
    value: `${Math.round(artist.prominence)}/100`,
    note: 'From your imported data.',
  };
}

export function relationshipLabel(type: string): string {
  switch (type) {
    case 'collaborator':
      return 'Collaborated';
    case 'stylistic_sibling':
      return 'Close genre match';
    case 'genre_kin':
      return 'Shared genres';
    case 'influence':
      return 'Influence';
    case 'era_contemporary':
      return 'Contemporaries';
    default:
      return type.replace(/_/g, ' ');
  }
}
