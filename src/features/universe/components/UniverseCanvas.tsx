'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import type { Artist, TasteCluster, Relationship, Track, UserPreferences, CameraPose } from '@/types';
import { computeUniverseLayout, computePlanetOrbits, UNCLUSTERED_ID } from '../layout/universeLayout';
import { homeShot, galaxyShot, artistShot, trackShot, type CameraShot } from '../camera/cameraTargets';
import { CameraController } from '../camera/CameraController';
import { ViewOffset } from '../camera/ViewOffset';
import { DeepField } from '../scene/DeepField';
import { Galaxy } from '../scene/Galaxy';
import { ArtistStarfield } from '../scene/ArtistStarfield';
import { ConstellationLines } from '../scene/ConstellationLines';
import { PlanetSystem } from '../scene/PlanetSystem';
import { createLabelBus, type LabelAnchor } from '../labels/labelBus';
import { LabelLayer } from '../labels/LabelLayer';
import { LabelProjector } from '../labels/LabelProjector';
import { UniverseFallback } from './UniverseFallback';

interface UniverseCanvasProps {
  /** False while another tab is shown: the scene stays mounted but stops rendering. */
  active?: boolean;
  /** A desktop side panel covers the right of the viewport. */
  sidePanelOpen?: boolean;
  artists: Artist[];
  clusters: TasteCluster[];
  relationships: Relationship[];
  tracks: Track[];
  selectedArtist: Artist | null;
  selectedClusterId: string | null;
  selectedTrackId: string | null;
  activeJourneyPath: string[];
  preferences: UserPreferences;
  resetCameraTrigger: number;
  cancelCameraTrigger?: number;
  /** Each new request zooms the camera by its factor (<1 in, >1 out). */
  zoomRequest?: { id: number; factor: number } | null;
  onSelectArtist: (artist: Artist) => void;
  onSelectCluster: (clusterId: string) => void;
  onSelectTrack: (track: Track) => void;
  onCameraPoseSettled?: (pose: CameraPose) => void;
}

const QUALITY_DENSITY: Record<UserPreferences['visualQuality'], number> = {
  performance: 0.4,
  balanced: 0.7,
  high: 1,
  ultra: 1.4,
};

const QUALITY_DPR: Record<UserPreferences['visualQuality'], [number, number]> = {
  performance: [1, 1],
  balanced: [1, 1.5],
  high: [1, 2],
  ultra: [1, 2],
};

function FirstFrame({ onReady }: { onReady: () => void }) {
  const frames = useRef(0);
  useFrame(() => {
    frames.current += 1;
    if (frames.current === 3) onReady();
  });
  return null;
}

export function UniverseCanvas({
  active = true,
  sidePanelOpen = false,
  artists,
  clusters,
  relationships,
  tracks,
  selectedArtist,
  selectedClusterId,
  selectedTrackId,
  activeJourneyPath,
  preferences,
  resetCameraTrigger,
  cancelCameraTrigger,
  zoomRequest,
  onSelectArtist,
  onSelectCluster,
  onSelectTrack,
  onCameraPoseSettled,
}: UniverseCanvasProps) {
  const [hasWebGL, setHasWebGL] = useState<boolean | null>(null);
  const [ready, setReady] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [hovered, setHovered] = useState<Artist | null>(null);
  const bus = useMemo(() => createLabelBus(), []);

  useEffect(() => {
    try {
      const canvas = document.createElement('canvas');
      setHasWebGL(Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl')));
    } catch {
      setHasWebGL(false);
    }
  }, []);

  const layout = useMemo(
    () => computeUniverseLayout(artists, clusters, relationships),
    [artists, clusters, relationships]
  );
  const [aspect, setAspect] = useState(16 / 9);
  useEffect(() => {
    const update = () => setAspect(window.innerWidth / Math.max(1, window.innerHeight));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  const home = useMemo(() => homeShot(layout, aspect), [layout, aspect]);
  const clusterColor = useMemo(() => new Map(clusters.map((c) => [c.id, c.color])), [clusters]);
  const clusterById = useMemo(() => new Map(clusters.map((c) => [c.id, c])), [clusters]);

  const tracksByArtist = useMemo(() => {
    const m = new Map<string, Track[]>();
    for (const t of tracks) {
      const primary = t.artistIds[0];
      if (!primary) continue;
      const list = m.get(primary) ?? [];
      list.push(t);
      m.set(primary, list);
    }
    return m;
  }, [tracks]);

  const selectedTrack = useMemo(() => tracks.find((t) => t.id === selectedTrackId) ?? null, [tracks, selectedTrackId]);
  // The planet system shown: the selected artist's, or the selected track's artist.
  const systemArtist = useMemo(
    () => selectedArtist ?? (selectedTrack ? artists.find((a) => a.id === selectedTrack.artistIds[0]) ?? null : null),
    [selectedArtist, selectedTrack, artists]
  );
  const focusClusterId = systemArtist?.clusterId ?? selectedClusterId;

  const relatedIds = useMemo(() => {
    const s = new Set<string>();
    if (!selectedArtist) return s;
    for (const r of relationships) {
      if (r.sourceId === selectedArtist.id) s.add(r.targetId);
      if (r.targetId === selectedArtist.id) s.add(r.sourceId);
    }
    for (const id of activeJourneyPath) s.add(id);
    return s;
  }, [relationships, selectedArtist, activeJourneyPath]);

  const frameFor = useCallback(
    (artist: Artist) => layout.galaxyById.get(artist.clusterId && layout.galaxyById.has(artist.clusterId) ? artist.clusterId : UNCLUSTERED_ID),
    [layout]
  );

  // Camera destination for the current selection.
  const shot: CameraShot | null = useMemo(() => {
    if (selectedTrack && systemArtist) {
      return trackShot(selectedTrack, systemArtist, tracksByArtist.get(systemArtist.id) ?? [], frameFor(systemArtist));
    }
    if (selectedArtist) {
      return artistShot(selectedArtist, tracksByArtist.get(selectedArtist.id)?.length ?? 0, frameFor(selectedArtist));
    }
    if (selectedClusterId) {
      const frame = layout.galaxyById.get(selectedClusterId);
      return frame ? galaxyShot(frame) : null;
    }
    return null;
  }, [selectedTrack, systemArtist, selectedArtist, selectedClusterId, layout, tracksByArtist, frameFor]);

  const labelDensity = preferences.labelDensity;
  const anchors: LabelAnchor[] = useMemo(() => {
    const list: LabelAnchor[] = [];
    for (const g of layout.galaxies) {
      const cluster = clusterById.get(g.clusterId);
      list.push({
        id: `g:${g.clusterId}`,
        kind: 'galaxy',
        text: cluster?.label ?? 'Unmapped artists',
        detail: `${g.memberCount} ${g.memberCount === 1 ? 'artist' : 'artists'}`,
        position: g.center,
        offsetRadius: g.radius * 0.8,
        priority: 200 + g.memberCount,
        pinned: true,
        minDistance: g.radius * 1.05,
      });
    }
    const artistRange = labelDensity === 'all' ? 400 : labelDensity === 'balanced' ? 70 : 0;
    for (const a of artists) {
      if (!a.position) continue;
      const isSelected = a.id === selectedArtist?.id;
      const isHovered = a.id === hovered?.id;
      const isRelated = relatedIds.has(a.id);
      if (labelDensity === 'minimal' && !isSelected && !isHovered && !isRelated) continue;
      list.push({
        id: `a:${a.id}`,
        kind: 'artist',
        text: a.name,
        position: a.position,
        priority: isSelected || isHovered ? 1000 : isRelated ? 500 : 100 + a.prominence,
        pinned: isSelected || isHovered || isRelated,
        maxDistance: artistRange * (0.5 + a.prominence / 100),
        tone: isSelected || isHovered ? 'active' : isRelated ? 'related' : 'default',
      });
    }
    if (systemArtist?.position) {
      const sysTracks = tracksByArtist.get(systemArtist.id) ?? [];
      const frame = frameFor(systemArtist);
      // Same orbits as PlanetSystem.
      for (const o of computePlanetOrbits(systemArtist.position, sysTracks, frame?.tilt)) {
        const t = sysTracks.find((x) => x.id === o.trackId)!;
        list.push({
          id: `p:${t.id}`,
          kind: 'planet',
          text: t.title,
          position: o.position,
          offsetRadius: o.size * 1.1,
          priority: t.id === selectedTrackId ? 900 : 300,
          pinned: true,
          maxDistance: 60,
          tone: t.id === selectedTrackId ? 'active' : 'default',
        });
      }
    }
    return list;
  }, [layout, clusterById, artists, selectedArtist, hovered, relatedIds, labelDensity, systemArtist, tracksByArtist, frameFor, selectedTrackId]);

  const onLabel = useCallback(
    (a: LabelAnchor) => {
      const [kind, ...rest] = a.id.split(':');
      const id = rest.join(':');
      if (kind === 'g' && id !== UNCLUSTERED_ID) onSelectCluster(id);
      if (kind === 'a') {
        const artist = artists.find((x) => x.id === id);
        if (artist) onSelectArtist(artist);
      }
      if (kind === 'p') {
        const track = tracks.find((x) => x.id === id);
        if (track) onSelectTrack(track);
      }
    },
    [artists, tracks, onSelectArtist, onSelectCluster, onSelectTrack]
  );

  if (preferences.explorationMode === 'accessible_list' || hasWebGL === false) {
    return (
      <UniverseFallback
        artists={artists}
        clusters={clusters}
        selectedArtist={selectedArtist}
        onSelectArtist={onSelectArtist}
        onSelectCluster={onSelectCluster}
      />
    );
  }

  const quality = preferences.visualQuality;
  const density = QUALITY_DENSITY[quality] * preferences.particleDensity;
  const animate = !preferences.reducedMotion && preferences.backgroundMotion;
  const bloom = quality !== 'performance' && preferences.bloomIntensity > 0;

  return (
    <div className="relative h-full w-full select-none overflow-hidden bg-background">
      {hasWebGL && (
        <Canvas
          frameloop={active ? 'always' : 'never'}
          dpr={QUALITY_DPR[quality]}
          camera={{ position: preferences.camera?.position ?? home.position, fov: 45, near: 0.1, far: 4000 }}
          gl={{ antialias: quality !== 'performance', alpha: false, powerPreference: 'high-performance' }}
          onCreated={(state) => {
            const { gl } = state;
            bus.canvas = gl.domElement;
            // Dev-only handle for browser QA of camera and controls.
            if (process.env.NODE_ENV === 'development') (window as unknown as { __sonaraR3F?: unknown }).__sonaraR3F = state;
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            gl.toneMappingExposure = 1.0;
            gl.outputColorSpace = THREE.SRGBColorSpace;
            gl.domElement.addEventListener('webglcontextlost', (e) => {
              e.preventDefault();
              setContextLost(true);
            });
            gl.domElement.addEventListener('webglcontextrestored', () => setContextLost(false));
          }}
          onPointerMissed={() => setHovered(null)}
        >
          <color attach="background" args={['#05060a']} />
          <FirstFrame onReady={() => setReady(true)} />

          <DeepField count={Math.round(4200 * density)} innerRadius={layout.boundsRadius} animate={animate} />

          {layout.galaxies.map((g) => (
            <Galaxy
              key={g.clusterId}
              frame={g}
              color={clusterColor.get(g.clusterId) ?? '#a0a6b5'}
              density={density}
              emphasis={!focusClusterId || focusClusterId === g.clusterId ? 1 : 0.45}
              animate={animate}
            />
          ))}

          <ConstellationLines
            artists={artists}
            relationships={relationships}
            selectedId={selectedArtist?.id ?? null}
            journeyPath={activeJourneyPath}
            showAll={quality !== 'performance'}
          />

          <ArtistStarfield
            artists={artists}
            clusterColor={clusterColor}
            selectedId={selectedArtist?.id ?? null}
            hoveredId={hovered?.id ?? null}
            relatedIds={relatedIds}
            animate={animate}
            onHover={setHovered}
            onSelect={onSelectArtist}
          />

          {systemArtist && (
            <PlanetSystem
              artist={systemArtist}
              tracks={tracksByArtist.get(systemArtist.id) ?? []}
              tilt={frameFor(systemArtist)?.tilt ?? [0, 0]}
              selectedTrackId={selectedTrackId}
              animate={animate}
              onSelectTrack={onSelectTrack}
            />
          )}

          <ambientLight intensity={0.2} />

          <CameraController
            shot={shot}
            home={home}
            resetTrigger={resetCameraTrigger}
            cancelTrigger={cancelCameraTrigger}
            zoomRequest={zoomRequest}
            sensitivity={preferences.cameraSensitivity}
            reducedMotion={preferences.reducedMotion}
            maxDistance={layout.boundsRadius * 4}
            initialTarget={preferences.camera?.target}
            onPoseSettled={onCameraPoseSettled}
          />

          {/* Centre the focus in the area a panel leaves visible. */}
          <ViewOffset panelOpen={sidePanelOpen} />
          <LabelProjector bus={bus} />

          {bloom && (
            <EffectComposer multisampling={0}>
              <Bloom
                mipmapBlur
                intensity={0.35 + preferences.bloomIntensity * 0.9}
                luminanceThreshold={0.6}
                luminanceSmoothing={0.2}
                radius={0.7}
              />
            </EffectComposer>
          )}
        </Canvas>
      )}

      <LabelLayer bus={bus} anchors={anchors} onActivate={onLabel} />

      {/* Loading and recovery states sit over the canvas. */}
      <div
        className={`pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-background transition-opacity duration-700 ease-out ${
          ready && artists.length > 0 ? 'opacity-0' : artists.length === 0 ? 'opacity-0' : 'opacity-100'
        }`}
        aria-hidden={ready}
      >
        <p className="font-display text-[17px] italic text-text-secondary">Charting your universe…</p>
      </div>
      {contextLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-background/90 p-6" role="alert">
          <div className="max-w-sm text-center">
            <p className="text-[15px] font-medium text-text-primary">The graphics context was lost</p>
            <p className="mt-2 text-[13px] text-text-secondary">
              Your browser reclaimed the GPU, which can happen after sleep or with many tabs open. Reload to restore the universe.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 h-9 rounded-md bg-text-primary px-4 text-[13px] font-medium text-background"
            >
              Reload
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
