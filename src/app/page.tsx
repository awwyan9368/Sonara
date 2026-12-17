'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { ArrowLeft, Maximize2, Minus, Plus, Route } from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { NavRail } from '@/components/navigation/NavRail';
import { GlobalSearch } from '@/components/controls/GlobalSearch';
import { ArtistDetailPanel } from '@/components/panels/ArtistDetailPanel';
import { TrackDetailPanel } from '@/components/panels/TrackDetailPanel';
import { CosmicLegend } from '@/components/controls/CosmicLegend';
import { Toaster } from '@/components/shared/Toaster';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { CosmicJourneyPanel } from '@/features/journeys/CosmicJourneyPanel';
import { ErrorBoundary } from '@/components/shared/ErrorBoundary';
import { useUniverseBootstrap, syncSpotifyUniverse } from '@/features/app/useUniverseBootstrap';
import { useDevHooks } from '@/features/app/useDevHooks';
import { useSonaraStore } from '@/store/useSonaraStore';
import { savePreferences } from '@/lib/storage/db';
import type { Artist, Track } from '@/types';

/** Camera distance multipliers for one zoom step (button or key). */
const ZOOM_STEP_IN = 0.6;
const ZOOM_STEP_OUT = 1 / ZOOM_STEP_IN;

// Views load on first visit so the first paint only carries the universe.
const ViewLoading = () => <div className="h-full w-full" aria-busy="true" />;
const TasteDnaView = dynamic(() => import('@/features/tastedna/components/TasteDnaView').then((m) => m.TasteDnaView), {
  loading: ViewLoading,
});
const SynesthesiaView = dynamic(() => import('@/features/synesthesia/components/SynesthesiaView').then((m) => m.SynesthesiaView), {
  ssr: false,
  loading: ViewLoading,
});
const LibraryView = dynamic(() => import('@/features/library/LibraryView').then((m) => m.LibraryView), { loading: ViewLoading });
const SettingsView = dynamic(() => import('@/features/settings/SettingsView').then((m) => m.SettingsView), { loading: ViewLoading });

// The WebGL canvas only runs in the browser.
const UniverseCanvas = dynamic(
  () => import('@/features/universe/components/UniverseCanvas').then((mod) => mod.UniverseCanvas),
  { ssr: false }
);

export default function SonaraMainPage() {
  useUniverseBootstrap();
  useDevHooks();

  const universe = useSonaraStore((s) => s.universe);
  const universeLoaded = useSonaraStore((s) => s.universeLoaded);
  const preferences = useSonaraStore((s) => s.preferences);
  const setPreferences = useSonaraStore((s) => s.setPreferences);
  const spotifyConnected = useSonaraStore((s) => s.spotifyConnected);
  const activeTab = useSonaraStore((s) => s.activeTab);
  const setActiveTab = useSonaraStore((s) => s.setActiveTab);
  const selectedArtistId = useSonaraStore((s) => s.selectedArtistId);
  const selectedClusterId = useSonaraStore((s) => s.selectedClusterId);
  const selectedTrackId = useSonaraStore((s) => s.selectedTrackId);
  const selectArtist = useSonaraStore((s) => s.selectArtist);
  const selectCluster = useSonaraStore((s) => s.selectCluster);
  const selectTrack = useSonaraStore((s) => s.selectTrack);
  const journeyPanelOpen = useSonaraStore((s) => s.journeyPanelOpen);
  const journeyStartArtistId = useSonaraStore((s) => s.journeyStartArtistId);
  const journeyDestArtistId = useSonaraStore((s) => s.journeyDestArtistId);
  const journeyReplay = useSonaraStore((s) => s.journeyReplay);
  const journeyNonce = useSonaraStore((s) => s.journeyNonce);
  const openJourney = useSonaraStore((s) => s.openJourney);
  const closeJourney = useSonaraStore((s) => s.closeJourney);
  const activeJourneyPath = useSonaraStore((s) => s.activeJourneyPath);
  const setActiveJourneyPath = useSonaraStore((s) => s.setActiveJourneyPath);
  const replayJourney = useSonaraStore((s) => s.replayJourney);
  const resetCameraNonce = useSonaraStore((s) => s.resetCameraNonce);
  const zoomRequest = useSonaraStore((s) => s.zoomRequest);
  const zoomCamera = useSonaraStore((s) => s.zoomCamera);
  const resetCamera = useSonaraStore((s) => s.resetCamera);
  const goBack = useSonaraStore((s) => s.goBack);
  const historyLength = useSonaraStore((s) => s.history.length);

  const { artists, tracks, albums, relationships, clusters } = universe;
  const [isSyncing, setIsSyncing] = useState(false);

  const selectedArtist = useMemo(
    () => artists.find((a) => a.id === selectedArtistId) ?? null,
    [artists, selectedArtistId]
  );
  const selectedTrack = useMemo(
    () => tracks.find((t) => t.id === selectedTrackId) ?? null,
    [tracks, selectedTrackId]
  );

  const onSelectArtist = (a: Artist) => selectArtist(a.id);
  const onSelectTrack = (t: Track) => selectTrack(t.id);

  // Escape closes the topmost universe panel; + and - zoom the camera.
  useEffect(() => {
    if (activeTab !== 'explore') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('input, textarea, select, [role="dialog"], [role="alertdialog"]')) return;
      const s = useSonaraStore.getState();
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        s.zoomCamera(ZOOM_STEP_IN);
        return;
      }
      if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        s.zoomCamera(ZOOM_STEP_OUT);
        return;
      }
      if (e.key !== 'Escape') return;
      if (s.journeyPanelOpen) s.closeJourney();
      else if (s.selectedTrackId) s.selectTrack(null);
      else if (s.selectedArtistId) s.selectArtist(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab]);

  const handleSync = async () => {
    setIsSyncing(true);
    await syncSpotifyUniverse();
    setIsSyncing(false);
  };

  const exploreActive = activeTab === 'explore';
  const listMode = preferences.explorationMode === 'accessible_list';
  const showEmptyState = universeLoaded && artists.length === 0;

  return (
    <div className="relative flex h-[100dvh] w-screen overflow-hidden bg-background">
      <NavRail
        activeTab={activeTab}
        onTabChange={setActiveTab}
        isSpotifyConnected={spotifyConnected}
      />

      <main className="relative h-full flex-1 overflow-hidden pb-16 md:pb-0 md:pl-20">
        {/* SoundGalaxy stays mounted so the WebGL scene, its textures and the camera
            survive tab switches; it only stops rendering while hidden. */}
        <div
          className={`absolute inset-0 md:pl-20 ${exploreActive ? '' : 'invisible pointer-events-none'}`}
          aria-hidden={!exploreActive}
          inert={!exploreActive}
        >
          <div className="relative h-full w-full">
            {/* Mount after IndexedDB has loaded so the saved camera pose is used at creation. */}
            {universeLoaded && (
            <ErrorBoundary area="The universe">
            <UniverseCanvas
              active={exploreActive}
              sidePanelOpen={!!selectedArtist || !!selectedTrack || journeyPanelOpen}
              artists={artists}
              clusters={clusters}
              relationships={relationships}
              tracks={tracks}
              selectedArtist={selectedArtist}
              selectedClusterId={selectedClusterId}
              selectedTrackId={selectedTrackId}
              activeJourneyPath={activeJourneyPath}
              preferences={preferences}
              resetCameraTrigger={resetCameraNonce}
              zoomRequest={zoomRequest}
              onSelectArtist={onSelectArtist}
              onSelectCluster={(id) => selectCluster(id)}
              onSelectTrack={onSelectTrack}
              onCameraPoseSettled={(camera) => {
                const next = { ...useSonaraStore.getState().preferences, camera };
                setPreferences(next);
                savePreferences(next).catch((err) => console.warn('Could not save camera:', err));
              }}
            />
            </ErrorBoundary>
            )}

            {showEmptyState && (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-6">
                <div className="pointer-events-auto w-full max-w-[420px] text-center">
                  <h1 className="font-display text-[34px] leading-[1.1] text-text-primary [text-wrap:balance] md:text-[40px]">
                    {spotifyConnected ? 'Your universe is ready to map' : 'Your music, as a universe'}
                  </h1>
                  <p className="mx-auto mt-4 max-w-[36ch] text-[15px] leading-relaxed text-text-secondary">
                    {spotifyConnected
                      ? 'Spotify is connected. Sync your top artists and tracks to chart your galaxies, stars and planets.'
                      : 'SONARA charts your Spotify library: each taste becomes a galaxy, each artist a star, each track a planet.'}
                  </p>
                  {spotifyConnected ? (
                    <button
                      type="button"
                      onClick={handleSync}
                      disabled={isSyncing}
                      className="mt-7 h-11 rounded-lg bg-text-primary px-6 text-[14px] font-medium text-background transition-[background-color,transform] hover:bg-white active:scale-[0.98] disabled:opacity-60"
                    >
                      {isSyncing ? 'Charting your universe…' : 'Sync from Spotify'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveTab('settings')}
                      className="mt-7 h-11 rounded-lg bg-text-primary px-6 text-[14px] font-medium text-background transition-[background-color,transform] hover:bg-white active:scale-[0.98]"
                    >
                      Connect Spotify
                    </button>
                  )}
                  <p className="mt-4 text-[12px] text-text-muted">Your data stays in this browser.</p>
                </div>
              </div>
            )}

            {artists.length > 0 && !listMode && (
              <>
                <CosmicLegend />
                <div
                  role="group"
                  aria-label="Zoom"
                  className="pointer-events-auto absolute bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] left-[4.25rem] z-30 flex overflow-hidden rounded-lg border border-border-subtle bg-surface/80 md:bottom-4 md:left-[4.75rem]"
                >
                  <button
                    type="button"
                    onClick={() => zoomCamera(ZOOM_STEP_OUT)}
                    className="flex h-9 w-9 items-center justify-center text-text-secondary transition-colors hover:bg-white/5 hover:text-text-primary"
                    aria-label="Zoom out"
                    aria-keyshortcuts="-"
                    title="Zoom out (-)"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span aria-hidden className="w-px bg-border-subtle" />
                  <button
                    type="button"
                    onClick={() => zoomCamera(ZOOM_STEP_IN)}
                    className="flex h-9 w-9 items-center justify-center text-text-secondary transition-colors hover:bg-white/5 hover:text-text-primary"
                    aria-label="Zoom in"
                    aria-keyshortcuts="+"
                    title="Zoom in (+)"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </>
            )}

            <div className="pointer-events-none absolute inset-x-3 top-3 z-30 flex items-center justify-between gap-2 md:inset-x-4 md:top-4">
              <div className="pointer-events-auto flex items-center gap-2">
                <GlobalSearch
                  artists={artists}
                  tracks={tracks}
                  albums={albums}
                  clusters={clusters}
                  onSelectArtist={onSelectArtist}
                  onSelectTrack={onSelectTrack}
                  onSelectCluster={(id) => selectCluster(id)}
                />
                {historyLength > 0 && (
                  <button
                    type="button"
                    onClick={goBack}
                    className="flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface/80 px-2.5 text-[13px] text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
                    aria-label="Back to the previous view"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span className="hidden sm:inline">Back</span>
                  </button>
                )}
              </div>
              {artists.length > 0 && (
                <div className="pointer-events-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => (journeyPanelOpen ? closeJourney() : openJourney())}
                    className={`flex h-9 items-center gap-2 rounded-lg border px-3 text-[13px] transition-colors ${
                      journeyPanelOpen
                        ? 'border-accent-amber/50 bg-accent-amber/10 text-accent-amber'
                        : 'border-border-subtle bg-surface/80 text-text-secondary hover:border-border-strong hover:text-text-primary'
                    }`}
                    aria-pressed={journeyPanelOpen}
                  >
                    <Route className="h-4 w-4" />
                    <span className="hidden sm:inline">Journey</span>
                  </button>
                  {!listMode && (
                  <button
                    type="button"
                    onClick={resetCamera}
                    className="flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface/80 px-3 text-[13px] text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
                    title="Show the whole universe"
                  >
                    <Maximize2 className="h-4 w-4" />
                    <span className="hidden sm:inline">Overview</span>
                  </button>
                  )}
                </div>
              )}
            </div>

            <AnimatePresence>
            {selectedArtist && !journeyPanelOpen && (
              <ArtistDetailPanel
                key={`artist-${selectedArtist.id}`}
                artist={selectedArtist}
                tracks={tracks}
                relationships={relationships}
                allArtists={artists}
                clusters={clusters}
                onClose={() => selectArtist(null)}
                onSelectArtist={onSelectArtist}
                onSelectTrack={onSelectTrack}
                onStartJourney={(a) => openJourney(a.id)}
              />
            )}

            {selectedTrack && !selectedArtist && !journeyPanelOpen && (
              <TrackDetailPanel
                key={`track-${selectedTrack.id}`}
                track={selectedTrack}
                artist={artists.find((a) => selectedTrack.artistIds.includes(a.id)) || null}
                album={albums.find((alb) => alb.id === selectedTrack.albumId) || null}
                cluster={clusters.find((c) => c.id === selectedTrack.parentClusterId) || null}
                onClose={() => selectTrack(null)}
                onSelectArtist={onSelectArtist}
              />
            )}

            {journeyPanelOpen && (
              <CosmicJourneyPanel
                key={`journey-${journeyNonce}`}
                universe={universe}
                initialStartId={journeyStartArtistId}
                initialDestId={journeyDestArtistId}
                replay={journeyReplay}
                reducedMotion={preferences.reducedMotion}
                onClose={closeJourney}
                onNavigateToArtist={onSelectArtist}
                onUpdateJourneyPath={setActiveJourneyPath}
              />
            )}
            </AnimatePresence>
          </div>
        </div>

        {activeTab === 'tastedna' && (
          <ErrorBoundary area="TasteDNA">
          <TasteDnaView
            onFocusClusterInUniverse={(id) => selectCluster(id)}
            onSelectArtist={onSelectArtist}
            onFollowPath={(path) => {
              setActiveJourneyPath(path);
              selectArtist(path[path.length - 1]);
            }}
          />
          </ErrorBoundary>
        )}

        {activeTab === 'synesthesia' && (
          <ErrorBoundary area="Synesthesia">
            <SynesthesiaView onReturnToUniverse={() => setActiveTab('explore')} />
          </ErrorBoundary>
        )}

        {activeTab === 'library' && (
          <ErrorBoundary area="The Library">
            <LibraryView onReplayJourney={replayJourney} onSelectArtist={onSelectArtist} onSelectTrack={onSelectTrack} />
          </ErrorBoundary>
        )}

        {activeTab === 'settings' && (
          <ErrorBoundary area="Settings">
            <SettingsView onOpenLibraryImports={() => setActiveTab('library')} />
          </ErrorBoundary>
        )}
      </main>

      <Toaster />
      <ConfirmDialog />
    </div>
  );
}
