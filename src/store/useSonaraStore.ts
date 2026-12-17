'use client';

import { create } from 'zustand';
import type { MusicUniverseData, UserPreferences, Journey } from '@/types';
import { DEFAULT_PREFERENCES } from '@/lib/storage/defaults';
import { applyUniverseLayout } from '@/features/universe/layout/universeLayout';
import { applyTasteClusters } from '@/features/tastedna/algorithms/clustering';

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
  journeyDestArtistId: string | null;
  /** A saved journey being replayed, shown as it was saved. */
  journeyReplay: Journey | null;
  /** Bumped every time the panel is (re)opened, so it starts fresh. */
  journeyNonce: number;
  activeJourneyPath: string[];
  resetCameraNonce: number;
  zoomRequest: { id: number; factor: number } | null;
  /** Previous selections, most recent last, for the Back control. */
  history: SelectionSnapshot[];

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
  openJourney: (startArtistId?: string | null, destArtistId?: string | null) => void;
  closeJourney: () => void;
  setActiveJourneyPath: (path: string[]) => void;
  replayJourney: (journey: Journey) => void;
  resetCamera: () => void;
  goBack: () => void;
  zoomCamera: (factor: number) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: number) => void;
  setConfirmRequest: (req: ConfirmRequest | null) => void;
}

let toastSeq = 0;

export interface SelectionSnapshot {
  artistId: string | null;
  clusterId: string | null;
  trackId: string | null;
}

const snapshotOf = (s: { selectedArtistId: string | null; selectedClusterId: string | null; selectedTrackId: string | null }): SelectionSnapshot => ({
  artistId: s.selectedArtistId,
  clusterId: s.selectedClusterId,
  trackId: s.selectedTrackId,
});

const sameSnapshot = (a: SelectionSnapshot, b: SelectionSnapshot) =>
  a.artistId === b.artistId && a.clusterId === b.clusterId && a.trackId === b.trackId;

/** Pushes the current selection onto history if the next one differs. */
function withHistory(state: SonaraState, next: SelectionSnapshot): SelectionSnapshot[] {
  const current = snapshotOf(state);
  if (sameSnapshot(current, next)) return state.history;
  return [...state.history, current].slice(-30);
}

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
  journeyDestArtistId: null,
  journeyReplay: null,
  journeyNonce: 0,
  activeJourneyPath: [],
  resetCameraNonce: 0,
  zoomRequest: null,
  history: [],

  toasts: [],
  confirmRequest: null,

  // Taste clusters and positions are always derived here from the graph, never
  // trusted from storage or from a provider's own grouping.
  setUniverse: (data) => set({ universe: applyUniverseLayout(applyTasteClusters(data)) }),
  markUniverseLoaded: () => set({ universeLoaded: true }),
  setPreferences: (prefs) => set({ preferences: prefs }),
  setSpotifyConnected: (connected) => set({ spotifyConnected: connected }),
  setActiveTab: (tab) => set({ activeTab: tab }),

  selectArtist: (artistId) => {
    const state = get();
    const artist = artistId ? state.universe.artists.find((a) => a.id === artistId) : null;
    const next = {
      artistId: artist?.id ?? null,
      clusterId: artist?.clusterId ?? state.selectedClusterId,
      trackId: null,
    };
    set({
      history: withHistory(state, next),
      selectedArtistId: next.artistId,
      selectedTrackId: null,
      selectedClusterId: next.clusterId,
      activeTab: 'explore',
    });
  },
  selectCluster: (clusterId) => {
    const state = get();
    const next = { artistId: null, clusterId, trackId: null };
    set({
      history: withHistory(state, next),
      selectedClusterId: clusterId,
      selectedArtistId: null,
      selectedTrackId: null,
      activeTab: 'explore',
    });
  },
  selectTrack: (trackId) => {
    const state = get();
    const track = trackId ? state.universe.tracks.find((t) => t.id === trackId) : null;
    const next = {
      artistId: null,
      clusterId: track?.parentClusterId ?? state.selectedClusterId,
      trackId: track?.id ?? null,
    };
    set({
      history: withHistory(state, next),
      selectedTrackId: next.trackId,
      selectedArtistId: null,
      selectedClusterId: next.clusterId,
      activeTab: 'explore',
    });
  },
  zoomCamera: (factor) => set((s) => ({ zoomRequest: { id: (s.zoomRequest?.id ?? 0) + 1, factor } })),
  goBack: () => {
    const { history } = get();
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    if (!prev.artistId && !prev.clusterId && !prev.trackId) {
      // Back to the overview: fly home.
      set((s) => ({
        history: history.slice(0, -1),
        selectedArtistId: null,
        selectedClusterId: null,
        selectedTrackId: null,
        resetCameraNonce: s.resetCameraNonce + 1,
      }));
      return;
    }
    set({
      history: history.slice(0, -1),
      selectedArtistId: prev.artistId,
      selectedClusterId: prev.clusterId,
      selectedTrackId: prev.trackId,
    });
  },

  openJourney: (startArtistId, destArtistId) =>
    set((s) => ({
      journeyPanelOpen: true,
      journeyStartArtistId: startArtistId ?? s.selectedArtistId,
      journeyDestArtistId: destArtistId ?? null,
      journeyReplay: null,
      journeyNonce: s.journeyNonce + 1,
      activeTab: 'explore',
    })),
  closeJourney: () => set({ journeyPanelOpen: false }),
  setActiveJourneyPath: (path) => set({ activeJourneyPath: path }),
  replayJourney: (journey) =>
    set((s) => ({
      journeyPanelOpen: true,
      journeyStartArtistId: journey.startArtistId,
      journeyDestArtistId: journey.destinationArtistId,
      journeyReplay: journey,
      journeyNonce: s.journeyNonce + 1,
      selectedArtistId: journey.startArtistId,
      selectedTrackId: null,
      activeTab: 'explore',
    })),

  resetCamera: () =>
    set((s) => ({
      selectedArtistId: null,
      selectedClusterId: null,
      selectedTrackId: null,
      activeJourneyPath: [],
      history: [],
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
