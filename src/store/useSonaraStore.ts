'use client';

import { create } from 'zustand';
import type { MusicUniverseData, UserPreferences, Journey } from '@/types';
import { DEFAULT_PREFERENCES } from '@/lib/storage/defaults';

export type ActiveTab = 'explore' | 'tastedna' | 'synesthesia' | 'library' | 'settings';

export interface ToastMessage {
  id: number;
  tone: 'info' | 'success' | 'error';
  title: string;
  description?: string;
}

export interface ConfirmRequest {
  title: string;
  description?: string;
  confirmLabel?: string;
  tone?: 'danger' | 'default';
  resolve: (ok: boolean) => void;
}

const EMPTY_UNIVERSE: MusicUniverseData = {
  artists: [],
  albums: [],
  tracks: [],
  relationships: [],
  clusters: [],
};

interface SonaraState {
  // Data
  universe: MusicUniverseData;
  universeLoaded: boolean;
  preferences: UserPreferences;
  spotifyConnected: boolean;

  // Navigation and selection (IDs, resolved against `universe` by readers)
  activeTab: ActiveTab;
  selectedArtistId: string | null;
  selectedClusterId: string | null;
  selectedTrackId: string | null;
  journeyPanelOpen: boolean;
  journeyStartArtistId: string | null;
  activeJourneyPath: string[];
  resetCameraNonce: number;

  // Feedback
  toasts: ToastMessage[];
  confirmRequest: ConfirmRequest | null;

  // Actions
  setUniverse: (data: MusicUniverseData) => void;
  markUniverseLoaded: () => void;
  setPreferences: (prefs: UserPreferences) => void;
  setSpotifyConnected: (connected: boolean) => void;
  setActiveTab: (tab: ActiveTab) => void;
  selectArtist: (artistId: string | null) => void;
  selectCluster: (clusterId: string | null) => void;
  selectTrack: (trackId: string | null) => void;
  openJourney: (startArtistId?: string | null) => void;
  closeJourney: () => void;
  setActiveJourneyPath: (path: string[]) => void;
  replayJourney: (journey: Journey) => void;
  resetCamera: () => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: number) => void;
  setConfirmRequest: (req: ConfirmRequest | null) => void;
}

let toastSeq = 0;

export const useSonaraStore = create<SonaraState>((set, get) => ({
  universe: EMPTY_UNIVERSE,
  universeLoaded: false,
  preferences: DEFAULT_PREFERENCES,
  spotifyConnected: false,

  activeTab: 'explore',
  selectedArtistId: null,
  selectedClusterId: null,
  selectedTrackId: null,
  journeyPanelOpen: false,
  journeyStartArtistId: null,
  activeJourneyPath: [],
  resetCameraNonce: 0,

  toasts: [],
  confirmRequest: null,

  setUniverse: (data) => set({ universe: data }),
  markUniverseLoaded: () => set({ universeLoaded: true }),
  setPreferences: (prefs) => set({ preferences: prefs }),
  setSpotifyConnected: (connected) => set({ spotifyConnected: connected }),
  setActiveTab: (tab) => set({ activeTab: tab }),

  selectArtist: (artistId) => {
    const artist = artistId ? get().universe.artists.find((a) => a.id === artistId) : null;
    set({
      selectedArtistId: artist?.id ?? null,
      selectedTrackId: null,
      selectedClusterId: artist?.clusterId ?? get().selectedClusterId,
      activeTab: 'explore',
    });
  },
  selectCluster: (clusterId) =>
    set({ selectedClusterId: clusterId, selectedArtistId: null, selectedTrackId: null, activeTab: 'explore' }),
  selectTrack: (trackId) => {
    const track = trackId ? get().universe.tracks.find((t) => t.id === trackId) : null;
    set({
      selectedTrackId: track?.id ?? null,
      selectedArtistId: null,
      selectedClusterId: track?.parentClusterId ?? get().selectedClusterId,
      activeTab: 'explore',
    });
  },

  openJourney: (startArtistId) =>
    set({
      journeyPanelOpen: true,
      journeyStartArtistId: startArtistId ?? get().selectedArtistId,
      activeTab: 'explore',
    }),
  closeJourney: () => set({ journeyPanelOpen: false }),
  setActiveJourneyPath: (path) => set({ activeJourneyPath: path }),
  replayJourney: (journey) =>
    set({
      activeJourneyPath: journey.orderedPath,
      selectedArtistId: journey.startArtistId,
      selectedTrackId: null,
      activeTab: 'explore',
    }),

  resetCamera: () =>
    set((s) => ({
      selectedArtistId: null,
      selectedClusterId: null,
      selectedTrackId: null,
      activeJourneyPath: [],
      resetCameraNonce: s.resetCameraNonce + 1,
    })),

  pushToast: (toast) => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  setConfirmRequest: (req) => set({ confirmRequest: req }),
}));

/** Non-blocking notifications, callable from anywhere (event handlers, async flows). */
export const toast = {
  info: (title: string, description?: string) =>
    useSonaraStore.getState().pushToast({ tone: 'info', title, description }),
  success: (title: string, description?: string) =>
    useSonaraStore.getState().pushToast({ tone: 'success', title, description }),
  error: (title: string, description?: string) =>
    useSonaraStore.getState().pushToast({ tone: 'error', title, description }),
};

/** Promise-based replacement for window.confirm, rendered by <ConfirmDialog />. */
export function confirmAction(options: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    const previous = useSonaraStore.getState().confirmRequest;
    previous?.resolve(false);
    useSonaraStore.getState().setConfirmRequest({ ...options, resolve });
  });
}
