import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import {
  calculateLibraryDiversity,
  analyzeTaste,
  discoverFrom,
  datasetFingerprint,
  toSnapshot,
} from '@/features/tastedna/algorithms/tasteEngine';
import { applyTasteClusters } from '@/features/tastedna/algorithms/clustering';
import { MusicGraph } from '@/lib/graph/pathfinding';
import { db, saveSnapshotIfNew } from '@/lib/storage/db';
import { DEMO_UNIVERSE_DATA } from './fixtures/testUniverseData';
import type { MusicUniverseData } from '@/types';

const D: MusicUniverseData = applyTasteClusters(DEMO_UNIVERSE_DATA);

describe('TasteDNA metrics', () => {
  it('calculates Simpson diversity correctly', () => {
    const counts = new Map([['Ambient', 10], ['Techno', 10], ['Jazz', 10], ['Folk', 10]]);
    // 1 - 4 * (10/40)^2 = 0.75
    expect(calculateLibraryDiversity(counts, 40)).toBe(0.75);
    expect(calculateLibraryDiversity(new Map([['Only', 5]]), 5)).toBe(0);
  });

  it('reports composition as exact counts with explicit denominators', () => {
    const a = analyzeTaste(D);
    expect(a.composition.artists).toBe(D.artists.length);
    expect(a.composition.tracks).toBe(D.tracks.length);
    expect(a.composition.artistsWithGenres.of).toBe(D.artists.length);
    expect(a.composition.connectedArtists.count).toBeLessThanOrEqual(D.artists.length);
  });

  it('gives each genre share as artists out of tagged artists', () => {
    const a = analyzeTaste(D);
    for (const g of a.genres) {
      expect(g.artists.of).toBe(a.composition.artistsWithGenres.count);
      expect(g.artists.ratio).toBeCloseTo(g.artists.count / g.artists.of);
    }
  });

  it('cluster shares add up to every artist', () => {
    const a = analyzeTaste(D);
    expect(a.clusters.reduce((s, c) => s + c.artists.count, 0)).toBe(D.artists.length);
  });

  it('effective genres equals the distinct genre count when all are equally common', () => {
    const data: MusicUniverseData = {
      ...D,
      artists: ['a', 'b', 'c'].map((id, i) => ({ id, name: id, genres: [`g${i}`], source: 'user' as const, prominence: 1 })),
      relationships: [],
      tracks: [],
      clusters: [],
    };
    const a = analyzeTaste(data);
    expect(a.diversity.effectiveGenres).toBe(3);
  });

  it('finds bridge artists whose links reach other clusters', () => {
    const a = analyzeTaste(D);
    expect(a.bridges.length).toBeGreaterThan(0);
    for (const b of a.bridges) expect(b.reaches.every((c) => c.id !== b.artist.clusterId)).toBe(true);
  });

  it('handles an empty library without dividing by zero', () => {
    const a = analyzeTaste({ artists: [], tracks: [], albums: [], relationships: [], clusters: [] });
    expect(a.composition.artistsWithGenres.ratio).toBe(0);
    expect(a.diversity.effectiveGenres).toBe(0);
  });
});

describe('discovery', () => {
  it('only suggests artists that are not direct neighbours, with paths along real edges', () => {
    const seed = D.artists.find((x) => x.id === 'art_vector_pulse')!;
    const graph = new MusicGraph(D.relationships);
    const neighbours = new Set(graph.getNeighbors(seed.id).map((n) => n.artistId));
    const found = discoverFrom(seed.id, D);
    expect(found.length).toBeGreaterThan(0);
    for (const d of found) {
      expect(neighbours.has(d.artist.id)).toBe(false);
      for (let i = 0; i + 1 < d.path.length; i++) {
        const exists = D.relationships.some(
          (r) =>
            (r.sourceId === d.path[i] && r.targetId === d.path[i + 1]) ||
            (r.targetId === d.path[i] && r.sourceId === d.path[i + 1])
        );
        expect(exists).toBe(true);
      }
    }
  });

  it('returns nothing for an unknown artist', () => {
    expect(discoverFrom('nope', D)).toEqual([]);
  });
});

describe('snapshots', () => {
  it('fingerprint ignores order and changes when the library changes', () => {
    const f1 = datasetFingerprint(D);
    expect(datasetFingerprint({ artists: [...D.artists].reverse(), relationships: D.relationships })).toBe(f1);
    expect(datasetFingerprint({ artists: D.artists.slice(1), relationships: D.relationships })).not.toBe(f1);
  });

  it('stores one snapshot per library state', async () => {
    await db.snapshots.clear();
    const snap = toSnapshot(analyzeTaste(D));
    expect(await saveSnapshotIfNew(snap)).toBe(true);
    expect(await saveSnapshotIfNew({ ...snap, id: 'other', timestamp: new Date().toISOString() })).toBe(false);
    expect(await db.snapshots.count()).toBe(1);
  });
});
