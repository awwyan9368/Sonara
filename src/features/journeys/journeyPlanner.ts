import type { Artist, Journey, MusicUniverseData, Relationship } from '@/types';
import { MusicGraph, type PathResult } from '@/lib/graph/pathfinding';
import { hashString } from '@/lib/utilities/random';

export type RouteMode = 'fewest' | 'strongest';

/**
 * Cosmic Journey routes follow existing relationships only.
 * - fewest:    breadth-first search, the route with the fewest hops
 * - strongest: Dijkstra with cost 1 − score, the route through the strongest links
 */
export function planJourney(startId: string, destId: string, relationships: Relationship[], mode: RouteMode): PathResult {
  const graph = new MusicGraph(relationships);
  return mode === 'fewest' ? graph.findShortestPath(startId, destId) : graph.findOptimalAffinityPath(startId, destId);
}

/** Hop distance from one artist to every artist it can reach. */
export function reachable(startId: string, relationships: Relationship[]): Map<string, number> {
  const graph = new MusicGraph(relationships);
  const dist = new Map<string, number>([[startId, 0]]);
  const queue = [startId];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const n of graph.getNeighbors(cur)) {
      if (!dist.has(n.artistId)) {
        dist.set(n.artistId, dist.get(cur)! + 1);
        queue.push(n.artistId);
      }
    }
  }
  return dist;
}

/**
 * Destinations worth travelling to from an artist: reachable artists in other
 * clusters, at least two steps away, one per cluster, farthest first.
 */
export function suggestDestinations(startId: string, data: MusicUniverseData, limit = 4): { artist: Artist; steps: number }[] {
  const start = data.artists.find((a) => a.id === startId);
  if (!start) return [];
  const dist = reachable(startId, data.relationships);
  const seenClusters = new Set<string | undefined>([start.clusterId]);
  return data.artists
    .filter((a) => (dist.get(a.id) ?? 0) >= 2)
    .sort((a, b) => dist.get(b.id)! - dist.get(a.id)! || b.prominence - a.prominence || a.name.localeCompare(b.name))
    .filter((a) => {
      if (seenClusters.has(a.clusterId)) return false;
      seenClusters.add(a.clusterId);
      return true;
    })
    .slice(0, limit)
    .map((artist) => ({ artist, steps: dist.get(artist.id)! }));
}

/** Whether every hop of a saved journey still exists in the current library. */
export function journeyStillValid(journey: Journey, relationships: Relationship[]): boolean {
  const keys = new Set(relationships.map((r) => [r.sourceId, r.targetId].sort().join('|')));
  for (let i = 0; i + 1 < journey.orderedPath.length; i++) {
    if (!keys.has([journey.orderedPath[i], journey.orderedPath[i + 1]].sort().join('|'))) return false;
  }
  return true;
}

/** A journey record ready to store. The id is stable for the same route. */
export function toJourney(result: PathResult, title: string): Journey {
  const start = result.path[0];
  const dest = result.path[result.path.length - 1];
  return {
    id: `journey_${hashString(result.path.join('>')).toString(36)}`,
    startArtistId: start,
    destinationArtistId: dest,
    orderedPath: result.path,
    relationshipExplanations: result.explanations,
    createdAt: new Date().toISOString(),
    title: title.trim() || undefined,
  };
}
