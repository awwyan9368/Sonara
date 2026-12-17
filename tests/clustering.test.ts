import { describe, it, expect } from 'vitest';
import {
  buildAffinityGraph,
  louvainCommunities,
  detectTasteClusters,
  applyTasteClusters,
  UNCONNECTED_CLUSTER_ID,
} from '@/features/tastedna/algorithms/clustering';
import { DEMO_UNIVERSE_DATA as D } from './fixtures/testUniverseData';
import type { Artist, Relationship } from '@/types';

const artist = (id: string, genres: string[], prominence = 50): Artist => ({ id, name: id, genres, source: 'user', prominence });
const rel = (s: string, t: string, score = 0.9): Relationship => ({
  id: `${s}-${t}`, sourceId: s, targetId: t, type: 'collaborator', score, provenance: 'test', explanation: '',
});

describe('affinity graph', () => {
  it('links artists by shared genres and by relationships, never by nothing', () => {
    const adj = buildAffinityGraph(
      [artist('a', ['shoegaze', 'dream pop']), artist('b', ['shoegaze', 'dream pop']), artist('c', ['techno'])],
      []
    );
    expect(adj.get('a')!.get('b')).toBeCloseTo(0.6);
    expect(adj.get('a')!.has('c')).toBe(false);
  });
});

describe('Louvain communities', () => {
  it('separates two dense groups joined by one weak link', () => {
    const adj = buildAffinityGraph(
      ['a1', 'a2', 'a3', 'b1', 'b2', 'b3'].map((id) => artist(id, [])),
      [rel('a1', 'a2'), rel('a2', 'a3'), rel('a1', 'a3'), rel('b1', 'b2'), rel('b2', 'b3'), rel('b1', 'b3'), rel('a3', 'b1', 0.35)]
    );
    const m = louvainCommunities(adj);
    expect(m.get('a1')).toBe(m.get('a2'));
    expect(m.get('a1')).toBe(m.get('a3'));
    expect(m.get('b1')).toBe(m.get('b3'));
    expect(m.get('a1')).not.toBe(m.get('b1'));
  });
});

describe('detectTasteClusters', () => {
  it('is deterministic regardless of input order', () => {
    const a = detectTasteClusters(D.artists, D.tracks, D.relationships);
    const b = detectTasteClusters([...D.artists].reverse(), D.tracks, [...D.relationships].reverse());
    expect(a.clusters.map((c) => [c.id, c.memberArtistIds.join()])).toEqual(b.clusters.map((c) => [c.id, c.memberArtistIds.join()]));
  });

  it('assigns every artist to exactly one cluster', () => {
    const { clusters, assignment } = detectTasteClusters(D.artists, D.tracks, D.relationships);
    expect(assignment.size).toBe(D.artists.length);
    const all = clusters.flatMap((c) => c.memberArtistIds);
    expect(new Set(all).size).toBe(all.length);
  });

  it('mostly recovers the hand-made clusters in the test library', () => {
    const { assignment } = detectTasteClusters(D.artists, D.tracks, D.relationships);
    // Purity: for each detected cluster, the share of members from its largest original cluster.
    const byDetected = new Map<string, string[]>();
    for (const a of D.artists) {
      const c = assignment.get(a.id)!;
      byDetected.set(c, [...(byDetected.get(c) ?? []), a.clusterId!]);
    }
    let majority = 0;
    for (const originals of byDetected.values()) {
      const counts = new Map<string, number>();
      for (const o of originals) counts.set(o, (counts.get(o) ?? 0) + 1);
      majority += Math.max(...counts.values());
    }
    expect(majority / D.artists.length).toBeGreaterThanOrEqual(0.7);
  });

  it('names clusters from shared genres in the data', () => {
    const { clusters } = detectTasteClusters(D.artists, D.tracks, D.relationships);
    const allGenres = new Set(D.artists.flatMap((a) => a.genres.map((g) => g.toLowerCase())));
    for (const c of clusters.filter((c) => c.id !== UNCONNECTED_CLUSTER_ID)) {
      const named = c.label.startsWith('Around ') ? [] : c.label.split(' & ');
      for (const g of named) expect(allGenres.has(g.toLowerCase())).toBe(true);
    }
  });

  it('groups artists with no shared genre or credit as unconnected instead of inventing a cluster', () => {
    const { clusters, assignment } = detectTasteClusters(
      [artist('x', ['polka']), artist('y', ['grindcore']), artist('p', ['shoegaze']), artist('q', ['shoegaze'])],
      [],
      []
    );
    expect(assignment.get('x')).toBe(UNCONNECTED_CLUSTER_ID);
    expect(assignment.get('y')).toBe(UNCONNECTED_CLUSTER_ID);
    expect(assignment.get('p')).toBe(assignment.get('q'));
    expect(clusters.find((c) => c.id === assignment.get('p'))!.label).toBe('Shoegaze');
  });

  it('handles an empty library and a single artist', () => {
    expect(applyTasteClusters({ ...D, artists: [], tracks: [], relationships: [], clusters: [] }).clusters).toEqual([]);
    const one = detectTasteClusters([artist('solo', ['jazz'])], [], []);
    expect(one.clusters).toHaveLength(1);
    expect(one.clusters[0].id).toBe(UNCONNECTED_CLUSTER_ID);
  });
});
