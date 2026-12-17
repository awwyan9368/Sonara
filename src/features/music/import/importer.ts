import type { Album, Artist, Journey, MusicUniverseData, Relationship, Track } from '@/types';
import { hashString } from '@/lib/utilities/random';
import { safeSpotifyUrl } from '@/lib/utilities/format';

/**
 * Import pipeline: parse → validate → normalise → preview. Nothing touches storage
 * here; `buildImportPlan` returns exactly what would be written, so the user can
 * review it first. Imported content is only ever treated as text.
 *
 * Supported inputs
 * - SONARA backup JSON (from Export): { app: "SONARA", data: { artists, tracks, … } }
 * - Library JSON: { "tracks": [{ "title", "artists" | "artist", "album"?, "durationMs"?, "genres"? }],
 *                   "artists"?: [{ "name", "genres"? }] }
 * - CSV with a header row: title, artist (several separated by ";"), album, genres
 *   (separated by ";"), duration (m:ss or milliseconds). Column names are case-insensitive.
 *
 * Deduplication: artists match by name (case- and accent-insensitive), including
 * artists already in the library; tracks match by title + artist names; albums by
 * title + first artist. Ids for new records are hashes of those keys, so importing
 * the same file twice changes nothing.
 */

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_TRACKS = 20000;

export interface ImportPlan {
  format: 'sonara-backup' | 'library-json' | 'csv';
  fileName: string;
  /** Records to write. Existing artists that gain genres appear here too. */
  data: MusicUniverseData;
  journeys: Journey[];
  counts: { newArtists: number; matchedArtists: number; tracks: number; albums: number; relationships: number; journeys: number };
  warnings: string[];
}

export class ImportError extends Error {}

const clean = (v: unknown, max = 200): string =>
  typeof v === 'string' || typeof v === 'number'
    ? String(v)
        // Strip control characters; keep text as text.
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : '';

export const nameKey = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const splitList = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.map((x) => clean(x, 80)).filter(Boolean)
    : clean(v, 600)
        .split(/[;|]/)
        .map((x) => clean(x, 80))
        .filter(Boolean);

function parseDuration(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v < 10000 ? Math.round(v * 1000) : Math.round(v);
  const s = clean(v, 20);
  if (!s) return undefined;
  const mmss = /^(\d{1,3}):([0-5]\d)$/.exec(s);
  if (mmss) return (Number(mmss[1]) * 60 + Number(mmss[2])) * 1000;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? (n < 10000 ? Math.round(n * 1000) : Math.round(n)) : undefined;
}

/** RFC 4180-style CSV: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

interface RawTrack {
  title: string;
  artists: string[];
  album?: string;
  genres: string[];
  durationMs?: number;
}

function rowsFromCsv(text: string, warnings: string[]): RawTrack[] {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new ImportError('The CSV needs a header row and at least one track.');
  const header = rows[0].map((h) => nameKey(h));
  const col = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const iTitle = col('title', 'track', 'track name', 'song', 'name');
  const iArtist = col('artist', 'artists', 'artist name', 'artist name(s)');
  if (iTitle < 0 || iArtist < 0) throw new ImportError('The CSV header must include a "title" column and an "artist" column.');
  const iAlbum = col('album', 'album name');
  const iGenres = col('genres', 'genre', 'artist genres');
  const iDuration = col('duration', 'duration ms', 'duration (ms)', 'length');
  const out: RawTrack[] = [];
  rows.slice(1).forEach((r, n) => {
    const title = clean(r[iTitle]);
    const artists = splitList(r[iArtist]);
    if (!title || artists.length === 0) {
      warnings.push(`Row ${n + 2} skipped: it needs a title and an artist.`);
      return;
    }
    out.push({
      title,
      artists,
      album: iAlbum >= 0 ? clean(r[iAlbum]) || undefined : undefined,
      genres: iGenres >= 0 ? splitList(r[iGenres]) : [],
      durationMs: iDuration >= 0 ? parseDuration(r[iDuration]) : undefined,
    });
  });
  return out;
}

function rowsFromLibraryJson(json: Record<string, unknown>, warnings: string[]): { tracks: RawTrack[]; artistGenres: Map<string, string[]> } {
  const artistGenres = new Map<string, string[]>();
  if (Array.isArray(json.artists)) {
    json.artists.forEach((a, n) => {
      const rec = (a ?? {}) as Record<string, unknown>;
      const name = clean(rec.name);
      if (!name) {
        warnings.push(`Artist ${n + 1} skipped: it has no name.`);
        return;
      }
      artistGenres.set(nameKey(name), splitList(rec.genres));
    });
  }
  if (!Array.isArray(json.tracks) && artistGenres.size === 0) {
    throw new ImportError('This JSON has no "tracks" or "artists" list. See the import format in the Library.');
  }
  const tracks: RawTrack[] = [];
  (Array.isArray(json.tracks) ? json.tracks : []).forEach((t, n) => {
    const rec = (t ?? {}) as Record<string, unknown>;
    const title = clean(rec.title ?? rec.name);
    const artists = splitList(rec.artists ?? rec.artist);
    if (!title || artists.length === 0) {
      warnings.push(`Track ${n + 1} skipped: it needs a title and an artist.`);
      return;
    }
    tracks.push({ title, artists, album: clean(rec.album) || undefined, genres: splitList(rec.genres), durationMs: parseDuration(rec.durationMs ?? rec.duration) });
  });
  return { tracks, artistGenres };
}

/** Turns raw rows into library records, merging with existing artists by name. */
function normalise(
  rows: RawTrack[],
  artistGenres: Map<string, string[]>,
  existing: MusicUniverseData
): Pick<ImportPlan, 'data' | 'counts'> {
  const byName = new Map<string, Artist>();
  for (const a of existing.artists) byName.set(nameKey(a.name), a);
  const artists = new Map<string, Artist>();
  const matched = new Set<string>();
  const ensureArtist = (displayName: string, genres: string[]): Artist => {
    const key = nameKey(displayName);
    const known = artists.get(key) ?? byName.get(key);
    if (known) {
      if (byName.get(key) === known) matched.add(known.id);
      const merged = [...new Set([...known.genres, ...genres])];
      const next = merged.length === known.genres.length ? known : { ...known, genres: merged };
      artists.set(key, next);
      return next;
    }
    const created: Artist = {
      id: `imp_art_${hashString(key).toString(36)}`,
      name: displayName,
      genres: [...new Set(genres)],
      source: 'user',
      prominence: 0,
    };
    artists.set(key, created);
    return created;
  };

  for (const [key, genres] of artistGenres) {
    const display = rows.flatMap((r) => r.artists).find((n) => nameKey(n) === key) ?? key;
    ensureArtist(display, genres);
  }

  const tracks = new Map<string, Track>();
  const albums = new Map<string, Album>();
  const relationships = new Map<string, Relationship>();
  const trackCount = new Map<string, number>();
  for (const r of rows) {
    const artistIds = r.artists.map((n) => ensureArtist(n, r.genres.length && n === r.artists[0] ? r.genres : []).id);
    const key = `${nameKey(r.title)}|${r.artists.map(nameKey).join(',')}`;
    const id = `imp_trk_${hashString(key).toString(36)}`;
    let albumId: string | undefined;
    if (r.album) {
      const akey = `${nameKey(r.album)}|${nameKey(r.artists[0])}`;
      albumId = `imp_alb_${hashString(akey).toString(36)}`;
      if (!albums.has(albumId)) albums.set(albumId, { id: albumId, title: r.album, artistIds: [artistIds[0]], source: 'user' });
    }
    if (!tracks.has(id)) {
      tracks.set(id, { id, title: r.title, artistIds, albumId, durationMs: r.durationMs, source: 'user' });
      for (const a of artistIds) trackCount.set(a, (trackCount.get(a) ?? 0) + 1);
    }
    // Artists credited together on a track are a real, explainable link.
    for (let i = 0; i < artistIds.length; i++) {
      for (let j = i + 1; j < artistIds.length; j++) {
        const [s, t] = [artistIds[i], artistIds[j]].sort();
        const rid = `rel_imp_${hashString(`${s}|${t}`).toString(36)}`;
        if (!relationships.has(rid)) {
          relationships.set(rid, {
            id: rid,
            sourceId: s,
            targetId: t,
            type: 'collaborator',
            score: 0.9,
            provenance: 'imported_track_credits',
            explanation: `Credited together on “${r.title}”.`,
          });
        }
      }
    }
  }

  // Prominence for new artists: share of imported tracks, scaled to 1–100 (labelled “From your imported data”).
  const maxTracks = Math.max(1, ...trackCount.values());
  const artistList = [...artists.values()].map((a) =>
    a.id.startsWith('imp_art_') && a.prominence === 0 ? { ...a, prominence: Math.max(1, Math.round(((trackCount.get(a.id) ?? 0) / maxTracks) * 100)) } : a
  );

  return {
    data: { artists: artistList, tracks: [...tracks.values()], albums: [...albums.values()], relationships: [...relationships.values()], clusters: [] },
    counts: {
      newArtists: artistList.filter((a) => !matched.has(a.id)).length,
      matchedArtists: matched.size,
      tracks: tracks.size,
      albums: albums.size,
      relationships: relationships.size,
      journeys: 0,
    },
  };
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 300;
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

function validateBackup(json: Record<string, unknown>, warnings: string[]): { data: MusicUniverseData; journeys: Journey[] } {
  const d = (json.data ?? {}) as Record<string, unknown>;
  if (!Array.isArray(d.artists)) throw new ImportError('This SONARA backup has no artists list.');
  const keep = <T>(list: unknown, label: string, check: (x: Record<string, unknown>) => T | null): T[] => {
    if (!Array.isArray(list)) return [];
    const out: T[] = [];
    let dropped = 0;
    for (const raw of list) {
      const v = raw && typeof raw === 'object' ? check(raw as Record<string, unknown>) : null;
      if (v) out.push(v);
      else dropped++;
    }
    if (dropped) warnings.push(`${dropped} ${label} skipped because they were malformed.`);
    return out;
  };
  const source = (v: unknown): Artist['source'] => (v === 'spotify' ? 'spotify' : 'user');

  const artists = keep<Artist>(d.artists, 'artists', (a) =>
    isStr(a.id) && isStr(a.name)
      ? {
          id: a.id,
          name: clean(a.name),
          genres: isStrArr(a.genres) ? a.genres.map((g) => clean(g, 80)).filter(Boolean) : [],
          source: source(a.source),
          prominence: typeof a.prominence === 'number' && Number.isFinite(a.prominence) ? Math.max(0, Math.min(100, a.prominence)) : 0,
          externalUrls: safeSpotifyUrl((a.externalUrls as Record<string, string> | undefined)?.spotify)
            ? { spotify: safeSpotifyUrl((a.externalUrls as Record<string, string>).spotify)! }
            : undefined,
        }
      : null
  );
  const artistIds = new Set(artists.map((a) => a.id));
  const tracks = keep<Track>(d.tracks, 'tracks', (t) => {
    const ids = isStrArr(t.artistIds) ? t.artistIds.filter((id) => artistIds.has(id)) : [];
    return isStr(t.id) && isStr(t.title) && ids.length
      ? {
          id: t.id,
          title: clean(t.title),
          artistIds: ids,
          albumId: isStr(t.albumId) ? t.albumId : undefined,
          durationMs: typeof t.durationMs === 'number' && t.durationMs > 0 ? t.durationMs : undefined,
          popularity: typeof t.popularity === 'number' ? Math.max(0, Math.min(100, t.popularity)) : undefined,
          hasRings: t.hasRings === true,
          source: source(t.source),
          externalUrls: safeSpotifyUrl((t.externalUrls as Record<string, string> | undefined)?.spotify)
            ? { spotify: safeSpotifyUrl((t.externalUrls as Record<string, string>).spotify)! }
            : undefined,
        }
      : null;
  });
  const albums = keep<Album>(d.albums, 'albums', (a) =>
    isStr(a.id) && isStr(a.title)
      ? { id: a.id, title: clean(a.title), artistIds: isStrArr(a.artistIds) ? a.artistIds : [], releaseYear: typeof a.releaseYear === 'number' ? a.releaseYear : undefined, source: source(a.source) }
      : null
  );
  const types = ['collaborator', 'genre_kin', 'influence', 'era_contemporary', 'stylistic_sibling'];
  const relationships = keep<Relationship>(d.relationships, 'relationships', (r) =>
    isStr(r.id) && isStr(r.sourceId) && isStr(r.targetId) && artistIds.has(r.sourceId) && artistIds.has(r.targetId) && types.includes(r.type as string)
      ? {
          id: r.id,
          sourceId: r.sourceId,
          targetId: r.targetId,
          type: r.type as Relationship['type'],
          score: typeof r.score === 'number' ? Math.max(0, Math.min(1, r.score)) : 0.5,
          provenance: clean(r.provenance, 60) || 'backup',
          explanation: clean(r.explanation, 300),
        }
      : null
  );
  const journeys = keep<Journey>(d.journeys, 'journeys', (j) =>
    isStr(j.id) && isStr(j.startArtistId) && isStr(j.destinationArtistId) && isStrArr(j.orderedPath) && j.orderedPath.length >= 2
      ? {
          id: j.id,
          startArtistId: j.startArtistId,
          destinationArtistId: j.destinationArtistId,
          orderedPath: j.orderedPath,
          relationshipExplanations: Array.isArray(j.relationshipExplanations) ? (j.relationshipExplanations as Journey['relationshipExplanations']) : [],
          createdAt: isStr(j.createdAt) ? j.createdAt : new Date().toISOString(),
          title: isStr(j.title) ? clean(j.title, 120) : undefined,
        }
      : null
  );
  return { data: { artists, tracks, albums, relationships, clusters: [] }, journeys };
}

/** Parse and validate a file's text into an import plan. Throws ImportError with a readable message. */
export function buildImportPlan(fileName: string, text: string, existing: MusicUniverseData): ImportPlan {
  if (text.length > MAX_IMPORT_BYTES) throw new ImportError('That file is larger than 5 MB. Split it into smaller files.');
  const warnings: string[] = [];
  const isCsv = /\.csv$/i.test(fileName) || (!text.trimStart().startsWith('{') && !text.trimStart().startsWith('['));

  if (isCsv) {
    const rows = rowsFromCsv(text, warnings);
    if (rows.length > MAX_IMPORT_TRACKS) throw new ImportError(`That file has ${rows.length} tracks; the limit is ${MAX_IMPORT_TRACKS}.`);
    if (rows.length === 0) throw new ImportError('No valid tracks found in that CSV.');
    return { format: 'csv', fileName, journeys: [], warnings, ...normalise(rows, new Map(), existing) };
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ImportError('That file is not valid JSON or CSV.');
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new ImportError('Expected a JSON object at the top level.');
  const obj = json as Record<string, unknown>;

  if (obj.app === 'SONARA') {
    const { data, journeys } = validateBackup(obj, warnings);
    const existingIds = new Set(existing.artists.map((a) => a.id));
    return {
      format: 'sonara-backup',
      fileName,
      data,
      journeys,
      warnings,
      counts: {
        newArtists: data.artists.filter((a) => !existingIds.has(a.id)).length,
        matchedArtists: data.artists.filter((a) => existingIds.has(a.id)).length,
        tracks: data.tracks.length,
        albums: data.albums.length,
        relationships: data.relationships.length,
        journeys: journeys.length,
      },
    };
  }

  const { tracks, artistGenres } = rowsFromLibraryJson(obj, warnings);
  if (tracks.length > MAX_IMPORT_TRACKS) throw new ImportError(`That file has ${tracks.length} tracks; the limit is ${MAX_IMPORT_TRACKS}.`);
  if (tracks.length === 0 && artistGenres.size === 0) throw new ImportError('No valid tracks or artists found in that file.');
  return { format: 'library-json', fileName, journeys: [], warnings, ...normalise(tracks, artistGenres, existing) };
}
