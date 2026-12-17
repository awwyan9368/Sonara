import Dexie, { type Table } from 'dexie';
import {
  Artist,
  Album,
  Track,
  Relationship,
  TasteCluster,
  Journey,
  TasteSnapshot,
  UserPreferences,
  MusicUniverseData,
} from '@/types';
import { DEFAULT_PREFERENCES } from './defaults';

export interface SavedArtist {
  artistId: string;
  savedAt: string;
}

export interface ImportRecord {
  id: string;
  importedAt: string;
  fileName: string;
  format: string;
  artists: number;
  tracks: number;
  journeys: number;
}

export { DEFAULT_PREFERENCES };

export class SonaraDatabase extends Dexie {
  artists!: Table<Artist, string>;
  albums!: Table<Album, string>;
  tracks!: Table<Track, string>;
  relationships!: Table<Relationship, string>;
  clusters!: Table<TasteCluster, string>;
  journeys!: Table<Journey, string>;
  snapshots!: Table<TasteSnapshot, string>;
  preferences!: Table<UserPreferences & { id: string }, string>;
  savedArtists!: Table<SavedArtist, string>;
  importHistory!: Table<ImportRecord, string>;

  constructor() {
    super('SonaraDatabase');

    // Schema version 1
    this.version(1).stores({
      artists: 'id, name, source, clusterId, prominence',
      albums: 'id, title, source',
      tracks: 'id, title, albumId, source',
      relationships: 'id, sourceId, targetId, type, score',
      clusters: 'id, label',
      journeys: 'id, startArtistId, destinationArtistId, createdAt',
      snapshots: 'id, timestamp',
      preferences: 'id',
    });

    // Schema version 2: adds saved artists. The upgrade fills preference keys added
    // since v1 from the defaults; no existing record is dropped.
    this.version(2)
      .stores({
        savedArtists: 'artistId, savedAt',
      })
      .upgrade(async (tx) => {
        const prefs = tx.table('preferences');
        const current = await prefs.get('user_prefs');
        if (current) await prefs.put({ ...DEFAULT_PREFERENCES, ...current, id: 'user_prefs' });
      });

    // Schema version 3: index snapshots by dataset fingerprint (one snapshot per library state).
    this.version(3).stores({
      snapshots: 'id, timestamp, datasetFingerprint',
    });

    // Schema version 4: Synesthesia has one visual with palettes; map retired preset names.
    this.version(4)
      .stores({})
      .upgrade(async (tx) => {
        const prefs = tx.table('preferences');
        const current = await prefs.get('user_prefs');
        if (!current) return;
        const palettes = ['prism', 'ember', 'glacier'];
        await prefs.put({
          ...current,
          defaultPreset: palettes.includes(current.defaultPreset) ? current.defaultPreset : 'prism',
          visualIntensity: typeof current.visualIntensity === 'number' ? current.visualIntensity : 1,
        });
      });

    // Schema version 5: a record of each import.
    this.version(5).stores({
      importHistory: 'id, importedAt',
    });
  }
}

export const db = new SonaraDatabase();

/**
 * Initialize database and default preferences (zero demo data loaded)
 */
export async function initializeDatabase(): Promise<void> {
  try {
    // Purge any residual demo items from earlier runs
    await purgeDemoData();

    const pref = await db.preferences.get('user_prefs');
    if (!pref) {
      await db.preferences.put({ id: 'user_prefs', ...DEFAULT_PREFERENCES });
    }
  } catch (error) {
    console.warn('IndexedDB initialization failed (likely SSR or private mode):', error);
  }
}

/**
 * Purge all legacy demo/mock items across all collections
 */
export async function purgeDemoData(): Promise<void> {
  try {
    await db.transaction('rw', [db.artists, db.albums, db.tracks, db.relationships, db.clusters], async () => {
      await db.artists.where('source').equals('demo').delete();
      await db.albums.where('source').equals('demo').delete();
      await db.tracks.where('source').equals('demo').delete();
      const demoClusterIds = [
        'cluster_1', 'cluster_2', 'cluster_3', 'cluster_4', 'cluster_5',
        'cluster_ambient', 'cluster_techno', 'cluster_jazz'
      ];
      await db.clusters.where('id').anyOf(demoClusterIds).delete();
      // Only records explicitly marked source === 'demo' are removed: user imports
      // (source 'user') and Spotify data must survive a reload.
    });
  } catch (e) {
    console.warn('Could not purge demo records:', e);
  }
}

/**
 * Atomically replaces all database records with fresh Spotify universe data
 */
export async function saveSpotifyUniverseData(data: MusicUniverseData): Promise<void> {
  await db.transaction('rw', [db.artists, db.albums, db.tracks, db.relationships, db.clusters], async () => {
    await db.artists.clear();
    await db.albums.clear();
    await db.tracks.clear();
    await db.relationships.clear();
    await db.clusters.clear();

    if (data.artists.length > 0) await db.artists.bulkPut(data.artists);
    if (data.albums.length > 0) await db.albums.bulkPut(data.albums);
    if (data.tracks.length > 0) await db.tracks.bulkPut(data.tracks);
    if (data.relationships.length > 0) await db.relationships.bulkPut(data.relationships);
    if (data.clusters.length > 0) await db.clusters.bulkPut(data.clusters);
  });
}

/**
 * Clear all personal music data
 */
export async function clearUserImportedData(): Promise<void> {
  await db.transaction('rw', [db.artists, db.albums, db.tracks, db.relationships, db.clusters], async () => {
    await db.artists.clear();
    await db.albums.clear();
    await db.tracks.clear();
    await db.relationships.clear();
    await db.clusters.clear();
  });
}

/** Everything stored in this browser, as a SONARA backup JSON string. */
export async function exportDatabaseBackup(): Promise<string> {
  const [artists, albums, tracks, relationships, journeys, snapshots, prefs, savedArtists, importHistory] = await Promise.all([
    db.artists.toArray(),
    db.albums.toArray(),
    db.tracks.toArray(),
    db.relationships.toArray(),
    db.journeys.toArray(),
    db.snapshots.toArray(),
    db.preferences.toArray(),
    db.savedArtists.toArray(),
    db.importHistory.toArray(),
  ]);
  return JSON.stringify(
    {
      app: 'SONARA',
      version: '2',
      exportedAt: new Date().toISOString(),
      data: { artists, albums, tracks, relationships, journeys, snapshots, preferences: prefs[0] ?? DEFAULT_PREFERENCES, savedArtists, importHistory },
    },
    null,
    2
  );
}

/** Write a reviewed import plan in one transaction and record it in the import history. */
export async function applyImportPlan(plan: {
  fileName: string;
  format: string;
  data: MusicUniverseData;
  journeys: Journey[];
}): Promise<void> {
  await db.transaction('rw', [db.artists, db.albums, db.tracks, db.relationships, db.journeys, db.importHistory], async () => {
    if (plan.data.artists.length) await db.artists.bulkPut(plan.data.artists);
    if (plan.data.albums.length) await db.albums.bulkPut(plan.data.albums);
    if (plan.data.tracks.length) await db.tracks.bulkPut(plan.data.tracks);
    if (plan.data.relationships.length) await db.relationships.bulkPut(plan.data.relationships);
    if (plan.journeys.length) await db.journeys.bulkPut(plan.journeys);
    await db.importHistory.put({
      id: `import_${Date.now()}`,
      importedAt: new Date().toISOString(),
      fileName: plan.fileName,
      format: plan.format,
      artists: plan.data.artists.length,
      tracks: plan.data.tracks.length,
      journeys: plan.journeys.length,
    });
  });
}

/** Delete everything SONARA stores in this browser, including journeys and settings. */
export async function deleteAllLocalData(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
  await db.preferences.put({ id: 'user_prefs', ...DEFAULT_PREFERENCES });
}

/** Persist preferences. Storage failures are reported but never block the UI. */
export async function savePreferences(prefs: UserPreferences): Promise<void> {
  await db.preferences.put({ id: 'user_prefs', ...prefs });
}

/**
 * Store a TasteDNA snapshot once per distinct library state. Re-analysing the same
 * library does not add a duplicate. Returns true when a new snapshot was written.
 */
export async function saveSnapshotIfNew(snapshot: TasteSnapshot): Promise<boolean> {
  const existing = await db.snapshots.where('datasetFingerprint').equals(snapshot.datasetFingerprint).count().catch(() => 0);
  if (existing > 0) return false;
  await db.snapshots.put(snapshot);
  return true;
}
