'use client';

import { useEffect } from 'react';
import { saveSpotifyUniverseData } from '@/lib/storage/db';
import { useSonaraStore } from '@/store/useSonaraStore';
import type { MusicUniverseData } from '@/types';

declare global {
  interface Window {
    __sonara?: {
      loadUniverse: (data: MusicUniverseData) => Promise<void>;
      selectArtist: (id: string | null) => void;
      selectTrack: (id: string | null) => void;
      selectCluster: (id: string | null) => void;
    };
  }
}

/**
 * Development-only handles for browser QA (loading the test fixture universe,
 * driving selection). Not attached in production builds.
 */
export function useDevHooks() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    const store = useSonaraStore.getState;
    window.__sonara = {
      loadUniverse: async (data) => {
        await saveSpotifyUniverseData(data);
        store().setUniverse(data);
      },
      selectArtist: (id) => store().selectArtist(id),
      selectTrack: (id) => store().selectTrack(id),
      selectCluster: (id) => store().selectCluster(id),
    };
    return () => {
      delete window.__sonara;
    };
  }, []);
}
