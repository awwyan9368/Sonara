import { describe, it, expect } from 'vitest';
import {
  computeUniverseLayout,
  computePlanetOrbits,
  UNCLUSTERED_ID,
} from '@/features/universe/layout/universeLayout';
import { DEMO_UNIVERSE_DATA as D } from './fixtures/testUniverseData';
import type { Artist, Relationship, TasteCluster } from '@/types';

const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function cluster(id: string, members: string[]): TasteCluster {
  return {
    id, label: id, color: '#fff', description: '', memberArtistIds: members, center: [0, 0, 0], radius: 10,
    metrics: { avgProminence: 50, dominantGenres: [], artistCount: members.length, trackCount: 0 },
    algorithmVersion: 'test',
  };
}
const artist = (id: string, clusterId?: string, prominence = 50): Artist => ({
  id, name: id, genres: [], source: 'user', prominence, clusterId,
});

describe('computeUniverseLayout', () => {
  it('is deterministic for the same data, regardless of input order', () => {
    const a = computeUniverseLayout(D.artists, D.clusters, D.relationships);
    const b = computeUniverseLayout([...D.artists].reverse(), [...D.clusters].reverse(), [...D.relationships].reverse());
    for (const art of D.artists) {
      expect(a.artistPositions.get(art.id)).toEqual(b.artistPositions.get(art.id));
    }
  });

  it('gives every artist a position and keeps galaxies from overlapping', () => {
    const layout = computeUniverseLayout(D.artists, D.clusters, D.relationships);
    expect(layout.artistPositions.size).toBe(D.artists.length);
    for (let i = 0; i < layout.galaxies.length; i++) {
      for (let j = i + 1; j < layout.galaxies.length; j++) {
        const g1 = layout.galaxies[i];
        const g2 = layout.galaxies[j];
        expect(dist(g1.center, g2.center)).toBeGreaterThan(g1.radius + g2.radius);
      }
    }
  });

  it('keeps each artist inside its own galaxy disc', () => {
    const layout = computeUniverseLayout(D.artists, D.clusters, D.relationships);
    for (const art of D.artists) {
      const g = layout.galaxyById.get(art.clusterId ?? UNCLUSTERED_ID)!;
      expect(dist(layout.artistPositions.get(art.id)!, g.center)).toBeLessThanOrEqual(g.radius);
    }
  });

  it('pulls galaxies that share relationships closer than galaxies that share none', () => {
    const artists = ['a1', 'a2', 'b1', 'b2', 'c1', 'c2'].map((id) => artist(id, `c_${id[0]}`));
    const clusters = ['c_a', 'c_b', 'c_c'].map((id) => cluster(id, []));
    const rel = (s: string, t: string): Relationship => ({
      id: `${s}-${t}`, sourceId: s, targetId: t, type: 'collaborator', score: 1, provenance: 'test', explanation: '',
    });
    const relationships = [rel('a1', 'b1'), rel('a2', 'b2'), rel('a1', 'b2')];
    const layout = computeUniverseLayout(artists, clusters, relationships);
    const ab = dist(layout.galaxyById.get('c_a')!.center, layout.galaxyById.get('c_b')!.center);
    const ac = dist(layout.galaxyById.get('c_a')!.center, layout.galaxyById.get('c_c')!.center);
    expect(ab).toBeLessThan(ac);
  });

  it('handles an empty library and a single artist', () => {
    expect(computeUniverseLayout([], [], []).galaxies).toHaveLength(0);
    const one = computeUniverseLayout([artist('solo')], [], []);
    expect(one.galaxies[0].clusterId).toBe(UNCLUSTERED_ID);
    expect(one.artistPositions.get('solo')).toBeDefined();
  });

  it('places artists whose cluster does not exist in a separate unclustered galaxy', () => {
    const layout = computeUniverseLayout([artist('x', 'missing_cluster')], [cluster('real', [])], []);
    expect(layout.galaxyById.has(UNCLUSTERED_ID)).toBe(true);
  });
});

describe('computePlanetOrbits', () => {
  it('spaces planets on distinct, increasing orbits around the star', () => {
    const tracks = D.tracks.filter((t) => t.artistIds.includes('art_vector_pulse'));
    const orbits = computePlanetOrbits([10, 0, 10], tracks);
    expect(orbits).toHaveLength(tracks.length);
    const radii = orbits.map((o) => o.radius);
    expect(new Set(radii).size).toBe(radii.length);
    for (const o of orbits) expect(dist(o.position, [10, 0, 10])).toBeCloseTo(o.radius, 5);
  });
});
