import { describe, it, expect } from 'vitest';
import { planJourney, suggestDestinations, journeyStillValid, toJourney, reachable } from '@/features/journeys/journeyPlanner';
import { applyTasteClusters } from '@/features/tastedna/algorithms/clustering';
import { DEMO_UNIVERSE_DATA } from './fixtures/testUniverseData';
import type { Relationship } from '@/types';

const D = applyTasteClusters(DEMO_UNIVERSE_DATA);
const rel = (s: string, t: string, score: number): Relationship => ({
  id: `${s}-${t}`, sourceId: s, targetId: t, type: 'collaborator', score, provenance: 'test', explanation: `${s} with ${t}`,
});

describe('journey planning', () => {
  // a–b–d is 2 hops through weak links; a–c–e–d is 3 hops through strong links.
  const rels = [rel('a', 'b', 0.2), rel('b', 'd', 0.2), rel('a', 'c', 0.95), rel('c', 'e', 0.95), rel('e', 'd', 0.95)];

  it('fewest steps takes the shortest route', () => {
    expect(planJourney('a', 'd', rels, 'fewest').path).toEqual(['a', 'b', 'd']);
  });

  it('strongest links takes the route through the strongest relationships', () => {
    expect(planJourney('a', 'd', rels, 'strongest').path).toEqual(['a', 'c', 'e', 'd']);
  });

  it('explains every hop with the relationship that exists', () => {
    const r = planJourney('a', 'd', rels, 'strongest');
    expect(r.explanations.map((e) => e.explanation)).toEqual(['a with c', 'c with e', 'e with d']);
  });

  it('reports no route between disconnected artists instead of inventing one', () => {
    const r = planJourney('a', 'z', [...rels, rel('y', 'z', 0.9)], 'fewest');
    expect(r.found).toBe(false);
    expect(r.path).toEqual([]);
  });

  it('suggests reachable destinations in other clusters, two or more steps away', () => {
    const start = 'art_vector_pulse';
    const dist = reachable(start, D.relationships);
    const own = D.artists.find((a) => a.id === start)!.clusterId;
    const s = suggestDestinations(start, D);
    expect(s.length).toBeGreaterThan(0);
    for (const { artist, steps } of s) {
      expect(steps).toBeGreaterThanOrEqual(2);
      expect(dist.get(artist.id)).toBe(steps);
      expect(artist.clusterId).not.toBe(own);
    }
    expect(new Set(s.map((x) => x.artist.clusterId)).size).toBe(s.length);
  });

  it('detects saved journeys whose links no longer exist', () => {
    const j = toJourney(planJourney('a', 'd', rels, 'fewest'), 'Test');
    expect(journeyStillValid(j, rels)).toBe(true);
    expect(journeyStillValid(j, rels.filter((r) => r.id !== 'b-d'))).toBe(false);
  });

  it('gives the same id to the same route', () => {
    const r = planJourney('a', 'd', rels, 'fewest');
    expect(toJourney(r, 'x').id).toBe(toJourney(r, 'y').id);
  });
});
