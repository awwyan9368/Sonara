import type { Artist, MusicUniverseData, Relationship, TasteCluster, Track } from '@/types';
import { calculateGenreJaccard } from '@/lib/graph/similarity';

/**
 * TasteDNA clustering.
 *
 * 1. Build an artist affinity graph from the two signals the data actually has:
 *    shared genres (Jaccard) and known relationships (track credits, curated links).
 *    weight = 0.6 · genreJaccard + 0.4 · relationshipScore, kept when ≥ MIN_EDGE.
 *    Signals the data lacks (audio features, listening history) are not invented.
 * 2. Find communities with Louvain modularity optimisation (local moves, then
 *    aggregation, repeated). Nodes are visited in id order and ties go to the
 *    smallest community id, so the result is deterministic.
 * 3. Artists with no edge, or alone in a community, are grouped honestly as
 *    "Unconnected artists" rather than forced into a cluster.
 */

export const CLUSTERING_VERSION = 'tastedna-louvain-v1';
export const UNCONNECTED_CLUSTER_ID = 'tc_unconnected';
const MIN_EDGE = 0.12;
const GENRE_WEIGHT = 0.6;
const RELATIONSHIP_WEIGHT = 0.4;

/** Restrained accents, assigned by cluster size so the largest galaxies get the clearest hues. */
export const CLUSTER_PALETTE = [
  '#8c6cff',
  '#64dfff',
  '#e8bc83',
  '#7fd1b9',
  '#e98aa6',
  '#9fb4ff',
  '#d9a86c',
  '#b9a3ea',
  '#6fb7e8',
  '#c6cf7e',
];
const UNCONNECTED_COLOR = '#8a90a2';

type Adjacency = Map<string, Map<string, number>>;

/** Undirected weighted affinity graph over artist ids. */
export function buildAffinityGraph(artists: Artist[], relationships: Relationship[]): Adjacency {
  const ids = new Set(artists.map((a) => a.id));
  const relScore = new Map<string, number>();
  for (const r of relationships) {
    if (!ids.has(r.sourceId) || !ids.has(r.targetId) || r.sourceId === r.targetId) continue;
    const key = r.sourceId < r.targetId ? `${r.sourceId}|${r.targetId}` : `${r.targetId}|${r.sourceId}`;
    relScore.set(key, Math.max(relScore.get(key) ?? 0, Math.max(0, Math.min(1, r.score))));
  }

  const adj: Adjacency = new Map(artists.map((a) => [a.id, new Map()]));
  const sorted = [...artists].sort((a, b) => a.id.localeCompare(b.id));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i];
      const b = sorted[j];
      const genre = calculateGenreJaccard(a.genres, b.genres).score;
      const rel = relScore.get(`${a.id}|${b.id}`) ?? 0;
      const w = GENRE_WEIGHT * genre + RELATIONSHIP_WEIGHT * rel;
      if (w >= MIN_EDGE) {
        adj.get(a.id)!.set(b.id, w);
        adj.get(b.id)!.set(a.id, w);
      }
    }
  }
  return adj;
}

/** One level of Louvain local moving. Returns node → community. */
function localMoving(nodes: string[], adj: Adjacency, selfLoops: Map<string, number>): Map<string, string> {
  const degree = new Map<string, number>();
  let m2 = 0; // 2m: sum of all degrees
  for (const n of nodes) {
    let k = (selfLoops.get(n) ?? 0) * 2;
    for (const w of adj.get(n)!.values()) k += w;
    degree.set(n, k);
    m2 += k;
  }
  const community = new Map(nodes.map((n) => [n, n]));
  if (m2 === 0) return community;
  const tot = new Map(nodes.map((n) => [n, degree.get(n)!]));

  for (let pass = 0; pass < 30; pass++) {
    let moved = false;
    for (const n of nodes) {
      const current = community.get(n)!;
      const ki = degree.get(n)!;
      // Weights from n to each neighbouring community.
      const toCommunity = new Map<string, number>();
      for (const [nb, w] of adj.get(n)!) {
        const c = community.get(nb)!;
        toCommunity.set(c, (toCommunity.get(c) ?? 0) + w);
      }
      // Remove n from its community.
      tot.set(current, tot.get(current)! - ki);
      let best = current;
      let bestGain = (toCommunity.get(current) ?? 0) - (tot.get(current)! * ki) / m2;
      const candidates = [...toCommunity.keys()].sort();
      for (const c of candidates) {
        const gain = toCommunity.get(c)! - (tot.get(c)! * ki) / m2;
        if (gain > bestGain + 1e-12 || (Math.abs(gain - bestGain) <= 1e-12 && c < best)) {
          best = c;
          bestGain = gain;
        }
      }
      tot.set(best, tot.get(best)! + ki);
      if (best !== current) {
        community.set(n, best);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return community;
}

/** Full Louvain: local moving and aggregation until communities stop merging. */
export function louvainCommunities(adj: Adjacency): Map<string, string> {
  const nodes = [...adj.keys()].sort();
  // membership[original node] = current super-node
  const membership = new Map(nodes.map((n) => [n, n]));
  let graph = adj;
  let selfLoops = new Map<string, number>();

  for (let level = 0; level < 12; level++) {
    const levelNodes = [...graph.keys()].sort();
    const community = localMoving(levelNodes, graph, selfLoops);
    const distinct = new Set(community.values());
    if (distinct.size === levelNodes.length) break;

    for (const [orig, sup] of membership) membership.set(orig, community.get(sup)!);

    // Aggregate: one super-node per community.
    const next: Adjacency = new Map([...distinct].sort().map((c) => [c, new Map()]));
    const nextSelf = new Map<string, number>();
    for (const n of levelNodes) {
      const cn = community.get(n)!;
      nextSelf.set(cn, (nextSelf.get(cn) ?? 0) + (selfLoops.get(n) ?? 0));
      for (const [nb, w] of graph.get(n)!) {
        if (nb < n) continue; // each undirected edge once
        const cb = community.get(nb)!;
        if (cn === cb) nextSelf.set(cn, (nextSelf.get(cn) ?? 0) + w);
        else {
          next.get(cn)!.set(cb, (next.get(cn)!.get(cb) ?? 0) + w);
          next.get(cb)!.set(cn, (next.get(cb)!.get(cn) ?? 0) + w);
        }
      }
    }
    graph = next;
    selfLoops = nextSelf;
  }
  return membership;
}

function titleCase(genre: string): string {
  return genre.replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

/** Genres held by members, most common first; ties by name. */
export function genreTally(members: Artist[]): { genre: string; count: number }[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const a of members) {
    for (const g of new Set(a.genres.map((x) => x.trim()).filter(Boolean))) {
      const key = g.toLowerCase();
      if (key === 'unclassified') continue;
      const entry = counts.get(key) ?? { label: g, count: 0 };
      entry.count += 1;
      counts.set(key, entry);
    }
  }
  return [...counts.values()]
    .map((e) => ({ genre: e.label, count: e.count }))
    .sort((a, b) => b.count - a.count || a.genre.localeCompare(b.genre));
}

/** A cluster is named after its most shared genres, or after its central artist if it has none. */
function nameCluster(members: Artist[], adj: Adjacency): { label: string; basis: 'genres' | 'artist' } {
  const tally = genreTally(members);
  const shared = tally.filter((t) => t.count >= 2);
  if (shared.length >= 2) return { label: `${titleCase(shared[0].genre)} & ${titleCase(shared[1].genre)}`, basis: 'genres' };
  if (shared.length === 1) return { label: titleCase(shared[0].genre), basis: 'genres' };
  const memberIds = new Set(members.map((m) => m.id));
  const central = [...members].sort((a, b) => {
    const da = [...adj.get(a.id)!.keys()].filter((k) => memberIds.has(k)).length;
    const db = [...adj.get(b.id)!.keys()].filter((k) => memberIds.has(k)).length;
    return db - da || b.prominence - a.prominence || a.id.localeCompare(b.id);
  })[0];
  return { label: `Around ${central.name}`, basis: 'artist' };
}

export interface ClusteringResult {
  clusters: TasteCluster[];
  assignment: Map<string, string>;
}

export function detectTasteClusters(artists: Artist[], tracks: Track[], relationships: Relationship[]): ClusteringResult {
  const adj = buildAffinityGraph(artists, relationships);
  const membership = louvainCommunities(adj);
  const byId = new Map(artists.map((a) => [a.id, a]));

  const groups = new Map<string, Artist[]>();
  const unconnected: Artist[] = [];
  for (const a of artists) {
    if (adj.get(a.id)!.size === 0) {
      unconnected.push(a);
      continue;
    }
    const c = membership.get(a.id)!;
    groups.set(c, [...(groups.get(c) ?? []), a]);
  }
  for (const [c, members] of [...groups]) {
    if (members.length < 2) {
      unconnected.push(...members);
      groups.delete(c);
    }
  }

  const ordered = [...groups.values()]
    .map((members) => members.sort((a, b) => b.prominence - a.prominence || a.id.localeCompare(b.id)))
    .sort((a, b) => b.length - a.length || a[0].id.localeCompare(b[0].id));

  const trackCount = (members: Artist[]) => {
    const ids = new Set(members.map((m) => m.id));
    return tracks.filter((t) => t.artistIds.some((id) => ids.has(id))).length;
  };
  const avg = (members: Artist[]) =>
    Math.round(members.reduce((s, m) => s + (m.prominence || 0), 0) / Math.max(1, members.length));

  const clusters: TasteCluster[] = ordered.map((members, i) => {
    const { label, basis } = nameCluster(members, adj);
    const genres = genreTally(members);
    const anchor = members[0];
    return {
      // Named after the cluster's most prominent artist so the id survives small membership changes.
      id: `tc_${anchor.id}`,
      label,
      color: CLUSTER_PALETTE[i % CLUSTER_PALETTE.length],
      description:
        basis === 'genres'
          ? `${members.length} artists who share genres or credits, most often ${genres
              .slice(0, 3)
              .map((g) => g.genre)
              .join(', ')}.`
          : `${members.length} artists linked by track credits with no shared genre data.`,
      memberArtistIds: members.map((m) => m.id),
      center: [0, 0, 0],
      radius: 10,
      metrics: {
        avgProminence: avg(members),
        dominantGenres: genres.slice(0, 3).map((g) => g.genre),
        artistCount: members.length,
        trackCount: trackCount(members),
      },
      algorithmVersion: CLUSTERING_VERSION,
    };
  });

  if (unconnected.length > 0) {
    unconnected.sort((a, b) => b.prominence - a.prominence || a.id.localeCompare(b.id));
    clusters.push({
      id: UNCONNECTED_CLUSTER_ID,
      label: 'Unconnected artists',
      color: UNCONNECTED_COLOR,
      description: 'Artists that share no genre and no track credit with anyone else in your library.',
      memberArtistIds: unconnected.map((m) => m.id),
      center: [0, 0, 0],
      radius: 10,
      metrics: {
        avgProminence: avg(unconnected),
        dominantGenres: genreTally(unconnected).slice(0, 3).map((g) => g.genre),
        artistCount: unconnected.length,
        trackCount: trackCount(unconnected),
      },
      algorithmVersion: CLUSTERING_VERSION,
    });
  }

  const assignment = new Map<string, string>();
  for (const c of clusters) for (const id of c.memberArtistIds) if (byId.has(id)) assignment.set(id, c.id);
  return { clusters, assignment };
}

/** Returns the universe with clusters recomputed from the graph and every artist assigned. */
export function applyTasteClusters(data: MusicUniverseData): MusicUniverseData {
  if (data.artists.length === 0) return { ...data, clusters: [] };
  const { clusters, assignment } = detectTasteClusters(data.artists, data.tracks, data.relationships);
  const clusterOfArtist = (id: string) => assignment.get(id);
  return {
    ...data,
    clusters,
    artists: data.artists.map((a) => ({ ...a, clusterId: clusterOfArtist(a.id) })),
    tracks: data.tracks.map((t) => ({ ...t, parentClusterId: clusterOfArtist(t.artistIds[0]) ?? t.parentClusterId })),
  };
}
