import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import Dexie from 'dexie';
import { SonaraDatabase, initializeDatabase, purgeDemoData, db } from '@/lib/storage/db';
import { DEFAULT_PREFERENCES } from '@/lib/storage/defaults';

async function resetDb() {
  db.close();
  await Dexie.delete('SonaraDatabase');
}

describe('IndexedDB schema migration', () => {
  beforeEach(resetDb);

  it('upgrades a v1 database to v2 without losing records and fills new preference keys', async () => {
    // Build a v1 database by hand, as an older SONARA would have left it.
    const v1 = new Dexie('SonaraDatabase');
    v1.version(1).stores({
      artists: 'id, name, source, clusterId, prominence',
      albums: 'id, title, source',
      tracks: 'id, title, albumId, source',
      relationships: 'id, sourceId, targetId, type, score',
      clusters: 'id, label',
      journeys: 'id, startArtistId, destinationArtistId, createdAt',
      snapshots: 'id, timestamp',
      preferences: 'id',
    });
    await v1.open();
    await v1.table('journeys').put({ id: 'j1', startArtistId: 'a', destinationArtistId: 'b', orderedPath: ['a', 'b'], relationshipExplanations: [], createdAt: '2026-01-01' });
    await v1.table('preferences').put({ id: 'user_prefs', visualQuality: 'performance', defaultPreset: 'nebula_flow' });
    v1.close();

    const upgraded = new SonaraDatabase();
    await upgraded.open();
    expect(upgraded.verno).toBe(5);
    expect(await upgraded.journeys.get('j1')).toMatchObject({ orderedPath: ['a', 'b'] });
    const prefs = await upgraded.preferences.get('user_prefs');
    expect(prefs?.visualQuality).toBe('performance'); // user value kept
    expect(prefs?.labelDensity).toBe(DEFAULT_PREFERENCES.labelDensity); // new key filled
    expect(prefs?.defaultPreset).toBe('prism'); // retired preset mapped to the new palette
    expect(await upgraded.savedArtists.count()).toBe(0);
    expect(await upgraded.importHistory.count()).toBe(0);
    upgraded.close();
  });

  it('keeps user-imported records on startup and only purges source "demo"', async () => {
    await db.open();
    await db.artists.bulkPut([
      { id: 'imported_1', name: 'Imported', genres: [], source: 'user', prominence: 10 },
      { id: 'old_demo_1', name: 'Old demo', genres: [], source: 'demo', prominence: 10 },
    ]);
    await purgeDemoData();
    await initializeDatabase();
    const ids = (await db.artists.toArray()).map((a) => a.id);
    expect(ids).toContain('imported_1');
    expect(ids).not.toContain('old_demo_1');
  });
});
