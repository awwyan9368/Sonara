'use client';

import { useEffect, useRef } from 'react';
import { db, initializeDatabase, saveSpotifyUniverseData } from '@/lib/storage/db';
import { SpotifyAdapter } from '@/features/music/spotify/spotifyAdapter';
import { alignUniverseToMasterSpiralGalaxy } from '@/features/music/spotify/spotifyMapper';
import { useSonaraStore, toast } from '@/store/useSonaraStore';
import type { MusicUniverseData } from '@/types';

function describeUniverse(data: MusicUniverseData): string {
  return `${data.artists.length} artists, ${data.tracks.length} tracks, ${data.clusters.length} galaxies.`;
}

/** Pulls a fresh universe from Spotify, persists it, and loads it into the store. */
export async function syncSpotifyUniverse(): Promise<boolean> {
  const adapter = new SpotifyAdapter();
  try {
    const universe = await adapter.getUniverseData(true);
    if (universe.artists.length === 0) {
      toast.error(
        'Spotify returned no artists',
        'This account has no top artists or recent plays yet. Listen for a while, then sync again.'
      );
      return false;
    }
    await saveSpotifyUniverseData(universe);
    useSonaraStore.getState().setUniverse(universe);
    useSonaraStore.getState().setSpotifyConnected(true);
    toast.success('Universe synced from Spotify', describeUniverse(universe));
    return true;
  } catch (err) {
    toast.error('Spotify sync failed', err instanceof Error ? err.message : String(err));
    return false;
  }
}

/** Re-reads the universe from IndexedDB into the store (after an import or a clear). */
export async function reloadUniverseFromDb(): Promise<void> {
  const [artists, tracks, relationships, clusters, albums] = await Promise.all([
    db.artists.toArray(),
    db.tracks.toArray(),
    db.relationships.toArray(),
    db.clusters.toArray(),
    db.albums.toArray(),
  ]);
  const aligned = artists.length > 0 ? alignUniverseToMasterSpiralGalaxy(artists, tracks, clusters) : { artists, tracks, clusters };
  useSonaraStore.getState().setUniverse({ ...aligned, relationships, albums });
}

/**
 * Loads the persisted universe and preferences from IndexedDB, checks the Spotify
 * session, and completes an OAuth redirect if one is in the URL. Mount once.
 */
export function useUniverseBootstrap() {
  const authHandled = useRef(false);

  useEffect(() => {
    // Spotify only accepts the loopback IP as a redirect URI, and IndexedDB is
    // per-origin, so keep the app on one origin in development.
    if (window.location.hostname === 'localhost') {
      window.location.replace(window.location.href.replace('//localhost:', '//127.0.0.1:'));
      return;
    }

    const store = useSonaraStore.getState();
    let cancelled = false;

    async function completeAuth(code: string, state: string) {
      if (authHandled.current) return;
      authHandled.current = true;
      try {
        const adapter = new SpotifyAdapter();
        await adapter.handleAuthCallback(code, state);
        useSonaraStore.getState().setSpotifyConnected(true);
        toast.success('Spotify connected', 'Mapping your universe…');
        await syncSpotifyUniverse();
      } catch (err) {
        toast.error('Spotify sign-in failed', err instanceof Error ? err.message : String(err));
      }
    }

    async function setup() {
      await initializeDatabase();
      try {
        const [artists, tracks, relationships, clusters, albums, prefRecord] = await Promise.all([
          db.artists.toArray(),
          db.tracks.toArray(),
          db.relationships.toArray(),
          db.clusters.toArray(),
          db.albums.toArray(),
          db.preferences.get('user_prefs'),
        ]);
        if (cancelled) return;

        if (prefRecord) {
          const { id: _id, ...prefs } = prefRecord;
          store.setPreferences({ ...store.preferences, ...prefs });
        }

        if (artists.length > 0) {
          const aligned = alignUniverseToMasterSpiralGalaxy(artists, tracks, clusters);
          store.setUniverse({
            artists: aligned.artists,
            tracks: aligned.tracks,
            clusters: aligned.clusters,
            relationships,
            albums,
          });
        }
        store.markUniverseLoaded();

        const status = await new SpotifyAdapter().getStatus();
        if (cancelled) return;
        store.setSpotifyConnected(status.connected);
        if (artists.length === 0 && status.connected) {
          await syncSpotifyUniverse();
        }
      } catch (err) {
        store.markUniverseLoaded();
        toast.error(
          'Local storage is unavailable',
          'SONARA could not open IndexedDB (private browsing can block it). Nothing will be saved.'
        );
        console.warn('Universe bootstrap failed:', err);
      }
    }

    setup();

    const params = new URLSearchParams(window.location.search);
    const code = params.get('spotify_code');
    const state = params.get('spotify_state');
    const authError = params.get('spotify_error');
    if (code || authError) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    if (code && state) completeAuth(code, state);
    if (authError) toast.error('Spotify sign-in was cancelled or failed', authError);

    function onMessage(e: MessageEvent) {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type === 'SPOTIFY_AUTH_SUCCESS' && e.data.code && e.data.state) {
        completeAuth(e.data.code, e.data.state);
      }
    }
    window.addEventListener('message', onMessage);
    return () => {
      cancelled = true;
      window.removeEventListener('message', onMessage);
    };
  }, []);
}
