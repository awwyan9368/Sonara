import type {
  Artist,
  MusicUniverseData,
  Relationship,
  TasteCluster,
  TasteSnapshot,
  TasteInsightTopGenre,
  BridgeArtistInsight,
} from '@/types';
import { calculateGenreJaccard } from '@/lib/graph/similarity';
import { MusicGraph } from '@/lib/graph/pathfinding';
import { hashString } from '@/lib/utilities/random';
import { genreTally, CLUSTERING_VERSION, UNCONNECTED_CLUSTER_ID } from './clustering';

/**
 * TasteDNA metrics. Every number here is a count from the current library or a
 * ratio whose numerator and denominator are returned alongside it, so the
 * interface can always say what a figure is "out of". There is no comparison
 * population, so nothing is called "unique" or ranked against other listeners.
 */

export const TASTE_ENGINE_VERSION = `taste-metrics-v2+${CLUSTERING_VERSION}`;

export interface Share {
  count: number;
  of: number;
  /** count / of, 0 when `of` is 0. */
  ratio: number;
}

const share = (count: number, of: number): Share => ({ count, of, ratio: of > 0 ? count / of : 0 });

export interface GenreShare {
  genre: string;
  artists: Share; // artists tagged with this genre, out of artists that have any genre
}

export interface ClusterShare {
  cluster: TasteCluster;
  artists: Share; // members, out of all artists
  tracks: number;
  /** Links inside the cluster vs links leaving it. */
  internalLinks: number;
  externalLinks: number;
}

export interface BridgeArtist {
  artist: Artist;
  /** Clusters this artist has links into, other than its own. */
  reaches: TasteCluster[];
  links: number;
}

export interface GenreDiversity {
  /** Simpson index 1 − Σp², over genre tags on artists. 0 = one genre, toward 1 = spread out. */
  simpson: number;
  /** Inverse Simpson 1 / Σp²: the number of equally common genres that would give the same spread. */
  effectiveGenres: number;
  distinctGenres: number;
  genreTags: number;
}

export interface TasteAnalysis {
  fingerprint: string;
  composition: {
    artists: number;
    tracks: number;
    albums: number;
    clusters: number;
    relationships: number;
    collaborations: number;
    artistsWithGenres: Share;
    connectedArtists: Share;
  };
  genres: GenreShare[];
  clusters: ClusterShare[];
  diversity: GenreDiversity;
  bridges: BridgeArtist[];
}

/** Stable id for "this library": changes when its artists or links change. */
export function datasetFingerprint(data: Pick<MusicUniverseData, 'artists' | 'relationships'>): string {
  const ids = data.artists.map((a) => a.id).sort().join(',');
  const rels = data.relationships.map((r) => r.id).sort().join(',');
  return `fp_${hashString(ids).toString(36)}_${hashString(rels).toString(36)}`;
}

/** Simpson diversity over genre occurrence counts. */
export function calculateLibraryDiversity(genreCounts: Map<string, number>, totalGenreOccurrences: number): number {
  if (totalGenreOccurrences === 0 || genreCounts.size <= 1) return 0;
  let sumSq = 0;
  for (const count of genreCounts.values()) {
    const p = count / totalGenreOccurrences;
    sumSq += p * p;
  }
  return Math.round((1 - sumSq) * 1000) / 1000;
}

function genreDiversity(artists: Artist[]): GenreDiversity {
  const counts = new Map<string, number>();
  let tags = 0;
  for (const a of artists) {
    for (const g of new Set(a.genres.map((x) => x.toLowerCase().trim()).filter((x) => x && x !== 'unclassified'))) {
      counts.set(g, (counts.get(g) ?? 0) + 1);
      tags++;
    }
  }
  let sumSq = 0;
  for (const c of counts.values()) sumSq += (c / tags) ** 2;
  return {
    simpson: calculateLibraryDiversity(counts, tags),
    effectiveGenres: tags > 0 ? Math.round((1 / sumSq) * 10) / 10 : 0,
    distinctGenres: counts.size,
    genreTags: tags,
  };
}

export function analyzeTaste(data: MusicUniverseData): TasteAnalysis {
  const { artists, tracks, albums, relationships, clusters } = data;
  const clusterOf = new Map(artists.map((a) => [a.id, a.clusterId]));
  const tagged = artists.filter((a) => a.genres.some((g) => g && g.toLowerCase() !== 'unclassified'));
  const linked = new Set<string>();
  for (const r of relationships) {
    linked.add(r.sourceId);
    linked.add(r.targetId);
  }

  const genres: GenreShare[] = genreTally(artists).map((g) => ({ genre: g.genre, artists: share(g.count, tagged.length) }));

  const clusterShares: ClusterShare[] = clusters.map((c) => {
    const members = new Set(c.memberArtistIds);
    let internal = 0;
    let external = 0;
    for (const r of relationships) {
      const s = members.has(r.sourceId);
      const t = members.has(r.targetId);
      if (s && t) internal++;
      else if (s || t) external++;
    }
    return { cluster: c, artists: share(members.size, artists.length), tracks: c.metrics.trackCount, internalLinks: internal, externalLinks: external };
  });

  const byCluster = new Map(clusters.map((c) => [c.id, c]));
  const bridges: BridgeArtist[] = [];
  for (const a of artists) {
    const reach = new Map<string, number>();
    for (const r of relationships) {
      if (r.sourceId !== a.id && r.targetId !== a.id) continue;
      const other = r.sourceId === a.id ? r.targetId : r.sourceId;
      const oc = clusterOf.get(other);
      if (oc && oc !== a.clusterId && oc !== UNCONNECTED_CLUSTER_ID) reach.set(oc, (reach.get(oc) ?? 0) + 1);
    }
    if (reach.size > 0 && a.clusterId !== UNCONNECTED_CLUSTER_ID) {
      bridges.push({
        artist: a,
        reaches: [...reach.keys()].map((id) => byCluster.get(id)!).filter(Boolean),
        links: [...reach.values()].reduce((s, v) => s + v, 0),
      });
    }
  }
  bridges.sort((x, y) => y.reaches.length - x.reaches.length || y.links - x.links || x.artist.name.localeCompare(y.artist.name));

  return {
    fingerprint: datasetFingerprint(data),
    composition: {
      artists: artists.length,
      tracks: tracks.length,
      albums: albums.length,
      clusters: clusters.filter((c) => c.id !== UNCONNECTED_CLUSTER_ID).length,
      relationships: relationships.length,
      collaborations: relationships.filter((r) => r.type === 'collaborator').length,
      artistsWithGenres: share(tagged.length, artists.length),
      connectedArtists: share(artists.filter((a) => linked.has(a.id)).length, artists.length),
    },
    genres,
    clusters: clusterShares.sort((a, b) => b.artists.count - a.artists.count),
    diversity: genreDiversity(artists),
    bridges,
  };
}

export interface Discovery {
  artist: Artist;
  kind: 'linked' | 'two-steps' | 'shared-genres';
  /** Shared genres between the seed and the suggestion. */
  sharedGenres: string[];
  /** Ordered artist ids along real relationships, seed first. Empty when no path exists. */
  path: string[];
  explanation: string;
  score: number;
}

/**
 * What to explore next from one artist, using only links and genres in the library:
 * artists two steps away through a shared neighbour, then artists who share genres
 * but have no link yet. Direct neighbours are already visible in the universe and
 * are listed separately by the UI, so they are excluded here.
 */
export function discoverFrom(seedId: string, data: MusicUniverseData, limit = 6): Discovery[] {
  const seed = data.artists.find((a) => a.id === seedId);
  if (!seed) return [];
  const graph = new MusicGraph(data.relationships);
  const neighbours = new Set(graph.getNeighbors(seedId).map((n) => n.artistId));
  const byId = new Map(data.artists.map((a) => [a.id, a]));
  const out: Discovery[] = [];

  for (const a of data.artists) {
    if (a.id === seedId || neighbours.has(a.id)) continue;
    const genres = calculateGenreJaccard(seed.genres, a.genres);
    const route = graph.findShortestPath(seedId, a.id);
    if (route.found && route.path.length === 3) {
      const via = byId.get(route.path[1]);
      out.push({
        artist: a,
        kind: 'two-steps',
        sharedGenres: genres.shared,
        path: route.path,
        explanation: `Linked through ${via?.name ?? 'a shared neighbour'}${genres.shared.length ? `, and shares ${genres.shared.slice(0, 2).join(', ')}` : ''}.`,
        score: 0.6 + genres.score * 0.4,
      });
    } else if (genres.shared.length > 0) {
      out.push({
        artist: a,
        kind: 'shared-genres',
        sharedGenres: genres.shared,
        path: route.found ? route.path : [],
        explanation: `Shares ${genres.shared.slice(0, 3).join(', ')}${route.found ? `, ${route.path.length - 1} steps away` : ', with no link between them yet'}.`,
        score: genres.score * 0.6,
      });
    }
  }
  return out.sort((x, y) => y.score - x.score || x.artist.name.localeCompare(y.artist.name)).slice(0, limit);
}

/** A storable snapshot of the analysis, for the history view. */
export function toSnapshot(analysis: TasteAnalysis, now = new Date()): TasteSnapshot {
  const topGenres: TasteInsightTopGenre[] = analysis.genres.slice(0, 8).map((g) => ({
    name: g.genre,
    count: g.artists.count,
    percentage: Math.round(g.artists.ratio * 1000) / 10,
  }));
  const bridgeArtists: BridgeArtistInsight[] = analysis.bridges.slice(0, 5).map((b) => ({
    artistId: b.artist.id,
    artistName: b.artist.name,
    connectsClusters: b.reaches.map((c) => c.id),
    explanation: `${b.artist.name} has ${b.links} link${b.links === 1 ? '' : 's'} into ${b.reaches.map((c) => c.label).join(', ')}.`,
  }));
  return {
    id: `snap_${analysis.fingerprint}`,
    timestamp: now.toISOString(),
    datasetFingerprint: analysis.fingerprint,
    algorithmVersion: TASTE_ENGINE_VERSION,
    computedMetrics: {
      totalArtists: analysis.composition.artists,
      totalTracks: analysis.composition.tracks,
      totalGenres: analysis.diversity.distinctGenres,
      clusterCount: analysis.composition.clusters,
      diversityScore: analysis.diversity.simpson,
      topGenres,
      bridgeArtists,
    },
    clusterReferences: analysis.clusters.map((c) => c.cluster.id),
  };
}

/** Relationships touching an artist, for UI lists. */
export function linksOf(artistId: string, relationships: Relationship[]): Relationship[] {
  return relationships.filter((r) => r.sourceId === artistId || r.targetId === artistId);
}
