'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { RotateCcw, Route, Sparkles } from 'lucide-react';
import { NavRail } from '@/components/navigation/NavRail';
import { GlobalSearch } from '@/components/controls/GlobalSearch';
import { ArtistDetailPanel } from '@/components/panels/ArtistDetailPanel';
import { TrackDetailPanel } from '@/components/panels/TrackDetailPanel';
import { CosmicLegend } from '@/components/controls/CosmicLegend';
import { Toaster } from '@/components/shared/Toaster';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { CosmicJourneyPanel } from '@/features/journeys/CosmicJourneyPanel';
import { TasteDnaView } from '@/features/tastedna/components/TasteDnaView';
import { SynesthesiaView } from '@/features/synesthesia/components/SynesthesiaView';
import { LibraryView } from '@/features/library/LibraryView';
import { SettingsView } from '@/features/settings/SettingsView';
import { useUniverseBootstrap, syncSpotifyUniverse } from '@/features/app/useUniverseBootstrap';
import { useDevHooks } from '@/features/app/useDevHooks';
import { useSonaraStore } from '@/store/useSonaraStore';
import { savePreferences } from '@/lib/storage/db';
import type { Artist, Track } from '@/types';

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
  const openJourney = useSonaraStore((s) => s.openJourney);
  const closeJourney = useSonaraStore((s) => s.closeJourney);
  const activeJourneyPath = useSonaraStore((s) => s.activeJourneyPath);
  const setActiveJourneyPath = useSonaraStore((s) => s.setActiveJourneyPath);
  const replayJourney = useSonaraStore((s) => s.replayJourney);
  const resetCameraNonce = useSonaraStore((s) => s.resetCameraNonce);
  const resetCamera = useSonaraStore((s) => s.resetCamera);
  const setUniverse = useSonaraStore((s) => s.setUniverse);
  const setSpotifyConnected = useSonaraStore((s) => s.setSpotifyConnected);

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
  const journeyStartArtist = useMemo(
    () => artists.find((a) => a.id === journeyStartArtistId) ?? selectedArtist,
    [artists, journeyStartArtistId, selectedArtist]
  );

  const onSelectArtist = (a: Artist) => selectArtist(a.id);
  const onSelectTrack = (t: Track) => selectTrack(t.id);

  // Escape closes the topmost universe panel.
  useEffect(() => {
    if (activeTab !== 'explore') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [role="dialog"], [role="alertdialog"]')) return;
      const s = useSonaraStore.getState();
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
  const showEmptyState = universeLoaded && artists.length === 0;

  return (
    <div className="relative flex h-[100dvh] w-screen overflow-hidden bg-background">
      <NavRail
        activeTab={activeTab}
        onTabChange={(tab) => {
          if (tab === 'journey') {
            openJourney();
          } else {
            setActiveTab(tab);
          }
        }}
        isSpotifyConnected={spotifyConnected}
      />

      <main className="relative h-full flex-1 overflow-hidden pl-16 md:pl-20">
        {/* SoundGalaxy stays mounted so the WebGL scene, its textures and the camera
            survive tab switches; it only stops rendering while hidden. */}
        <div
          className={`absolute inset-0 pl-16 md:pl-20 ${exploreActive ? '' : 'invisible pointer-events-none'}`}
          aria-hidden={!exploreActive}
          inert={!exploreActive}
        >
          <div className="relative h-full w-full">
            {/* Mount after IndexedDB has loaded so the saved camera pose is used at creation. */}
            {universeLoaded && (
            <UniverseCanvas
              active={exploreActive}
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
              onSelectArtist={onSelectArtist}
              onSelectCluster={(id) => selectCluster(id)}
              onSelectTrack={onSelectTrack}
              onCameraPoseSettled={(camera) => {
                const next = { ...useSonaraStore.getState().preferences, camera };
                setPreferences(next);
                savePreferences(next).catch((err) => console.warn('Could not save camera:', err));
              }}
            />
            )}

            {showEmptyState && (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-6">
                <div className="pointer-events-auto w-full max-w-md space-y-5 rounded-2xl border border-border-subtle bg-surface/90 p-8 text-center shadow-2xl backdrop-blur-xl">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#1DB954]/40 bg-[#1DB954]/15">
                    <Sparkles className="h-7 w-7 text-[#1DB954]" />
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold tracking-tight text-text-primary">
                      {spotifyConnected ? 'Your SoundGalaxy is ready to map' : 'Generate your SoundGalaxy'}
                    </h2>
                    <p className="mt-2 text-xs leading-relaxed text-text-secondary">
                      {spotifyConnected
                        ? 'Your Spotify account is connected. Sync your listening history to build your galaxies, stars and planets.'
                        : 'Connect your Spotify account in Settings to build your universe from your listening history.'}
                    </p>
                  </div>
                  {spotifyConnected ? (
                    <button
                      type="button"
                      onClick={handleSync}
                      disabled={isSyncing}
                      className="w-full cursor-pointer rounded-xl bg-[#1DB954] px-4 py-3 text-xs font-bold uppercase tracking-wider text-black transition-all hover:bg-[#1ed760] disabled:opacity-50"
                    >
                      {isSyncing ? 'Syncing your Spotify universe…' : 'Sync Spotify library now'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveTab('settings')}
                      className="w-full cursor-pointer rounded-xl bg-[#1DB954] px-4 py-3 text-xs font-bold uppercase tracking-wider text-black transition-all hover:bg-[#1ed760]"
                    >
                      Connect Spotify in Settings
                    </button>
                  )}
                </div>
              </div>
            )}

            <CosmicLegend />

            <div className="pointer-events-none absolute left-5 right-5 top-5 z-30 flex items-center justify-between">
              <div className="pointer-events-auto">
                <GlobalSearch
                  artists={artists}
                  tracks={tracks}
                  albums={albums}
                  clusters={clusters}
                  onSelectArtist={onSelectArtist}
                  onSelectTrack={onSelectTrack}
                  onSelectCluster={(id) => selectCluster(id)}
                />
              </div>
              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => (journeyPanelOpen ? closeJourney() : openJourney())}
                  className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-xs backdrop-blur-md transition-all ${
                    journeyPanelOpen
                      ? 'border-accent-cyan bg-accent-cyan/20 text-accent-cyan'
                      : 'border-border-subtle bg-surface/75 text-text-secondary hover:border-text-secondary/50 hover:text-text-primary'
                  }`}
                  aria-pressed={journeyPanelOpen}
                  aria-label="Toggle Cosmic Journey planner"
                >
                  <Route className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Cosmic Journey</span>
                </button>
                <button
                  type="button"
                  onClick={resetCamera}
                  className="flex cursor-pointer items-center gap-1.5 rounded-full border border-border-subtle bg-surface/75 px-3 py-1.5 font-mono text-xs text-text-secondary backdrop-blur-md transition-all hover:border-accent-cyan hover:text-text-primary"
                  title="Reset the camera to the whole universe"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Recenter</span>
                </button>
              </div>
            </div>

            {selectedArtist && !journeyPanelOpen && (
              <ArtistDetailPanel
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
                artists={artists}
                relationships={relationships}
                initialStartArtist={journeyStartArtist}
                onClose={closeJourney}
                onNavigateToArtist={onSelectArtist}
                onUpdateJourneyPath={setActiveJourneyPath}
              />
            )}
          </div>
        </div>

        {activeTab === 'tastedna' && (
          <TasteDnaView
            artists={artists}
            tracks={tracks}
            relationships={relationships}
            clusters={clusters}
            onFocusClusterInUniverse={(id) => selectCluster(id)}
            onSelectArtist={onSelectArtist}
          />
        )}

        {activeTab === 'synesthesia' && (
          <SynesthesiaView
            tracks={tracks}
            onReturnToUniverse={() => setActiveTab('explore')}
            reducedMotion={preferences.reducedMotion}
          />
        )}

        {activeTab === 'library' && (
          <LibraryView onReplayJourney={replayJourney} onSelectArtist={onSelectArtist} />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            preferences={preferences}
            onUpdatePreferences={setPreferences}
            onResetCamera={resetCamera}
            onSyncUniverse={(data) => {
              setUniverse(data);
              setSpotifyConnected(true);
            }}
          />
        )}
      </main>

      <Toaster />
      <ConfirmDialog />
    </div>
  );
}
