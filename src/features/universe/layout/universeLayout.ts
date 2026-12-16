import type { Artist, MusicUniverseData, Relationship, TasteCluster, Track } from '@/types';
import { randomFor } from '@/lib/utilities/random';

/**
 * SoundGalaxy layout.
 *
 * Each taste cluster becomes its own small galaxy. Galaxy centres are placed by a
 * deterministic force simulation over the cluster graph: clusters that share more
 * artist relationships pull closer together, and every pair of galaxies repels so
 * their discs never overlap. Inside a galaxy, artists sit in the galactic plane and
 * are placed by a second force simulation: related artists attract, all artists keep
 * a minimum spacing, and more prominent artists start nearer the core.
 *
 * Everything is seeded from entity ids, so the same library always produces the same
 * universe, and adding an artist only moves its own galaxy's members slightly.
 */

export const LAYOUT_VERSION = 'galaxy-layout-v1';
export const UNCLUSTERED_ID = '__unclustered';

export interface GalaxyFrame {
  clusterId: string;
  center: [number, number, number];
  /** Radius of the visible disc. Artists sit inside ~85% of it. */
  radius: number;
  /** Disc orientation as Euler X and Z tilt, radians. */
  tilt: [number, number];
  /** Spiral arm count (2 to 4) and twist, seeded per cluster for visual identity. */
  arms: number;
  twist: number;
  memberCount: number;
}

export interface UniverseLayout {
  galaxies: GalaxyFrame[];
  galaxyById: Map<string, GalaxyFrame>;
  artistPositions: Map<string, [number, number, number]>;
  /** Radius of a sphere that contains every galaxy, centred on the origin. */
  boundsRadius: number;
}

const MIN_GALAXY_GAP = 42;

export function galaxyRadiusFor(memberCount: number): number {
  return 9 + 4.2 * Math.sqrt(Math.max(1, memberCount));
}

function groupArtists(artists: Artist[], clusters: TasteCluster[]): Map<string, Artist[]> {
  const known = new Set(clusters.map((c) => c.id));
  const groups = new Map<string, Artist[]>();
  for (const artist of [...artists].sort((a, b) => a.id.localeCompare(b.id))) {
    const key = artist.clusterId && known.has(artist.clusterId) ? artist.clusterId : UNCLUSTERED_ID;
    const list = groups.get(key) ?? [];
    list.push(artist);
    groups.set(key, list);
  }
  return groups;
}

/** Sum of relationship scores between each pair of clusters. */
function clusterAffinity(
  relationships: Relationship[],
  clusterOf: Map<string, string>
): Map<string, number> {
  const affinity = new Map<string, number>();
  for (const rel of relationships) {
    const a = clusterOf.get(rel.sourceId);
    const b = clusterOf.get(rel.targetId);
    if (!a || !b || a === b) continue;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    affinity.set(key, (affinity.get(key) ?? 0) + Math.max(0.1, rel.score));
  }
  return affinity;
}

function placeGalaxies(
  ids: string[],
  radii: Map<string, number>,
  affinity: Map<string, number>
): Map<string, [number, number, number]> {
  const n = ids.length;
  const pos = new Map<string, [number, number, number]>();
  if (n === 0) return pos;
  if (n === 1) {
    pos.set(ids[0], [0, 0, 0]);
    return pos;
  }

  // Seed on a flattened shell, ordered by id so it does not depend on input order.
  const totalRadius = ids.reduce((s, id) => s + (radii.get(id) ?? 10), 0);
  const shell = Math.max(40, totalRadius * 0.55);
  ids.forEach((id, i) => {
    const rnd = randomFor(`galaxy:${id}`);
    const angle = (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.6;
    pos.set(id, [Math.cos(angle) * shell, (rnd() - 0.5) * shell * 0.35, Math.sin(angle) * shell]);
  });

  const maxAffinity = Math.max(1, ...affinity.values());
  for (let iter = 0; iter < 400; iter++) {
    const cooling = 1 - iter / 400;
    const force = new Map<string, [number, number, number]>(ids.map((id) => [id, [0, 0, 0]]));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = ids[i];
        const b = ids[j];
        const pa = pos.get(a)!;
        const pb = pos.get(b)!;
        const dx = pb[0] - pa[0];
        const dy = pb[1] - pa[1];
        const dz = pb[2] - pa[2];
        const dist = Math.max(0.01, Math.hypot(dx, dy, dz));
        const minDist = (radii.get(a) ?? 10) + (radii.get(b) ?? 10) + MIN_GALAXY_GAP;
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        const w = (affinity.get(key) ?? 0) / maxAffinity;

        // Repulsion grows sharply inside the minimum distance; attraction only from shared edges.
        let f = 0;
        if (dist < minDist) f -= (minDist - dist) * 0.5;
        else f -= (minDist * minDist) / (dist * dist) * 0.6;
        f += w * (dist - minDist) * 0.08;

        const ux = dx / dist;
        const uy = dy / dist;
        const uz = dz / dist;
        const fa = force.get(a)!;
        const fb = force.get(b)!;
        fa[0] += ux * f; fa[1] += uy * f; fa[2] += uz * f;
        fb[0] -= ux * f; fb[1] -= uy * f; fb[2] -= uz * f;
      }
    }
    for (const id of ids) {
      const p = pos.get(id)!;
      const f = force.get(id)!;
      // Gentle pull to the origin keeps unrelated galaxies from drifting away,
      // and vertical forces are damped so the universe reads as a broad field.
      p[0] += (f[0] - p[0] * 0.004) * cooling;
      p[1] += (f[1] * 0.5 - p[1] * 0.02) * cooling;
      p[2] += (f[2] - p[2] * 0.004) * cooling;
    }
  }

  // Recentre on the origin.
  const mean = [0, 0, 0];
  for (const p of pos.values()) {
    mean[0] += p[0] / n; mean[1] += p[1] / n; mean[2] += p[2] / n;
  }
  for (const p of pos.values()) {
    p[0] -= mean[0]; p[1] -= mean[1]; p[2] -= mean[2];
  }
  return pos;
}

/** Places a galaxy's members in its disc plane (2D), returning [x, z] offsets. */
function placeMembers(
  members: Artist[],
  radius: number,
  relationships: Relationship[]
): Map<string, [number, number]> {
  const pos = new Map<string, [number, number]>();
  const n = members.length;
  if (n === 0) return pos;
  const memberIds = new Set(members.map((m) => m.id));

  // Initial placement: golden-angle spiral by prominence rank, jittered by id.
  const ranked = [...members].sort((a, b) => b.prominence - a.prominence || a.id.localeCompare(b.id));
  const usable = radius * 0.82;
  ranked.forEach((artist, rank) => {
    const rnd = randomFor(`artist:${artist.id}`);
    const t = n === 1 ? 0 : Math.sqrt((rank + 0.5) / n);
    const r = t * usable;
    const angle = rank * 2.399963 + rnd() * 0.5;
    pos.set(artist.id, [Math.cos(angle) * r, Math.sin(angle) * r]);
  });
  if (n === 1) return pos;

  const edges = relationships.filter((r) => memberIds.has(r.sourceId) && memberIds.has(r.targetId));
  const minSpacing = Math.min(5.5, (usable * 1.6) / Math.sqrt(n));
  const restLength = usable * 0.45;
  const ids = ranked.map((a) => a.id);

  for (let iter = 0; iter < 260; iter++) {
    const cooling = 1 - iter / 260;
    const force = new Map<string, [number, number]>(ids.map((id) => [id, [0, 0]]));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const pa = pos.get(ids[i])!;
        const pb = pos.get(ids[j])!;
        const dx = pb[0] - pa[0];
        const dz = pb[1] - pa[1];
        const dist = Math.max(0.01, Math.hypot(dx, dz));
        if (dist < minSpacing * 1.6) {
          const f = -(minSpacing * 1.6 - dist) * 0.35;
          const fa = force.get(ids[i])!;
          const fb = force.get(ids[j])!;
          fa[0] += (dx / dist) * f; fa[1] += (dz / dist) * f;
          fb[0] -= (dx / dist) * f; fb[1] -= (dz / dist) * f;
        }
      }
    }
    for (const e of edges) {
      const pa = pos.get(e.sourceId)!;
      const pb = pos.get(e.targetId)!;
      const dx = pb[0] - pa[0];
      const dz = pb[1] - pa[1];
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      const f = (dist - restLength) * 0.03 * Math.max(0.2, e.score);
      const fa = force.get(e.sourceId)!;
      const fb = force.get(e.targetId)!;
      fa[0] += (dx / dist) * f; fa[1] += (dz / dist) * f;
      fb[0] -= (dx / dist) * f; fb[1] -= (dz / dist) * f;
    }
    for (const id of ids) {
      const p = pos.get(id)!;
      const f = force.get(id)!;
      p[0] += f[0] * cooling;
      p[1] += f[1] * cooling;
      // Keep every artist inside the disc.
      const r = Math.hypot(p[0], p[1]);
      if (r > usable) {
        p[0] *= usable / r;
        p[1] *= usable / r;
      }
    }
  }
  return pos;
}

/** Rotates a disc-plane offset by the galaxy tilt (X then Z). */
export function applyTilt(x: number, y: number, z: number, tilt: [number, number]): [number, number, number] {
  const [rx, rz] = tilt;
  const y1 = y * Math.cos(rx) - z * Math.sin(rx);
  const z1 = y * Math.sin(rx) + z * Math.cos(rx);
  const x2 = x * Math.cos(rz) - y1 * Math.sin(rz);
  const y2 = x * Math.sin(rz) + y1 * Math.cos(rz);
  return [x2, y2, z1];
}

export function computeUniverseLayout(
  artists: Artist[],
  clusters: TasteCluster[],
  unorderedRelationships: Relationship[]
): UniverseLayout {
  // Fixed iteration order: float sums must not depend on input order.
  const relationships = [...unorderedRelationships].sort((a, b) => a.id.localeCompare(b.id));
  const groups = groupArtists(artists, clusters);
  const clusterOf = new Map<string, string>();
  for (const [cid, members] of groups) for (const m of members) clusterOf.set(m.id, cid);

  const ids = [...groups.keys()].sort();
  const radii = new Map(ids.map((id) => [id, galaxyRadiusFor(groups.get(id)!.length)]));
  const centers = placeGalaxies(ids, radii, clusterAffinity(relationships, clusterOf));

  const galaxies: GalaxyFrame[] = [];
  const artistPositions = new Map<string, [number, number, number]>();
  let boundsRadius = 0;

  for (const id of ids) {
    const members = groups.get(id)!;
    const radius = radii.get(id)!;
    const center = centers.get(id)!;
    const rnd = randomFor(`frame:${id}`);
    // Discs lean toward the default viewing direction (+Z, from above) so none reads
    // edge-on from the overview, with a little seeded variation for character.
    const tilt: [number, number] = [0.6 + (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5];
    const frame: GalaxyFrame = {
      clusterId: id,
      center,
      radius,
      tilt,
      arms: 2 + Math.floor(rnd() * 3),
      twist: 2.2 + rnd() * 1.6,
      memberCount: members.length,
    };
    galaxies.push(frame);
    boundsRadius = Math.max(boundsRadius, Math.hypot(...center) + radius);

    const disc = placeMembers(members, radius, relationships);
    for (const m of members) {
      const [dx, dz] = disc.get(m.id)!;
      const lift = (randomFor(`lift:${m.id}`)() - 0.5) * 1.6;
      const [ox, oy, oz] = applyTilt(dx, lift, dz, tilt);
      artistPositions.set(m.id, [center[0] + ox, center[1] + oy, center[2] + oz]);
    }
  }

  return {
    galaxies,
    galaxyById: new Map(galaxies.map((g) => [g.clusterId, g])),
    artistPositions,
    boundsRadius: Math.max(60, boundsRadius),
  };
}

export interface PlanetOrbit {
  trackId: string;
  position: [number, number, number];
  radius: number;
  size: number;
}

/**
 * Planet placement for an artist's tracks: each track gets its own orbit ring around
 * the artist star, spaced outward, in the artist's galaxy plane.
 */
export function computePlanetOrbits(
  artistPosition: [number, number, number],
  tracks: Track[],
  tilt: [number, number] = [0, 0]
): PlanetOrbit[] {
  const ordered = [...tracks].sort((a, b) => a.id.localeCompare(b.id));
  return ordered.map((track, i) => {
    const rnd = randomFor(`orbit:${track.id}`);
    const radius = 2.4 + i * 1.35;
    const angle = i * 2.399963 + rnd() * 0.6;
    const size = 0.32 + Math.min(0.38, ((track.popularity ?? 40) / 100) * 0.38);
    const [ox, oy, oz] = applyTilt(Math.cos(angle) * radius, 0, Math.sin(angle) * radius, tilt);
    return {
      trackId: track.id,
      radius,
      size,
      position: [artistPosition[0] + ox, artistPosition[1] + oy, artistPosition[2] + oz],
    };
  });
}

/** Returns the universe with `artist.position` and `cluster.center/radius` filled from the layout. */
export function applyUniverseLayout(data: MusicUniverseData): MusicUniverseData {
  const layout = computeUniverseLayout(data.artists, data.clusters, data.relationships);
  return {
    ...data,
    artists: data.artists.map((a) => ({ ...a, position: layout.artistPositions.get(a.id) })),
    clusters: data.clusters.map((c) => {
      const g = layout.galaxyById.get(c.id);
      return g ? { ...c, center: g.center, radius: g.radius } : c;
    }),
  };
}
