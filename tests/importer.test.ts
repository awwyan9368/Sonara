import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { buildImportPlan, parseCsv, ImportError, MAX_IMPORT_BYTES } from '@/features/music/import/importer';
import { db, applyImportPlan, exportDatabaseBackup } from '@/lib/storage/db';
import type { MusicUniverseData } from '@/types';

const EMPTY: MusicUniverseData = { artists: [], tracks: [], albums: [], relationships: [], clusters: [] };

describe('CSV parsing', () => {
  it('handles quotes, escaped quotes, commas and newlines inside fields', () => {
    const rows = parseCsv('title,artist\n"Hello, World","A ""B"""\r\n"Two\nLines",C\n');
    expect(rows).toEqual([['title', 'artist'], ['Hello, World', 'A "B"'], ['Two\nLines', 'C']]);
  });
});

describe('buildImportPlan', () => {
  it('imports CSV tracks, splits co-credited artists, and links them', () => {
    const csv = 'Title,Artist,Album,Genres,Duration\nNight Drive,Kaia; Moro,Lights,synthwave;darksynth,3:45\nAlone,Kaia,,,200000\n';
    const plan = buildImportPlan('mine.csv', csv, EMPTY);
    expect(plan.format).toBe('csv');
    expect(plan.counts.tracks).toBe(2);
    expect(plan.counts.newArtists).toBe(2);
    expect(plan.data.relationships).toHaveLength(1);
    expect(plan.data.relationships[0].provenance).toBe('imported_track_credits');
    const night = plan.data.tracks.find((t) => t.title === 'Night Drive')!;
    expect(night.durationMs).toBe(225000);
    expect(plan.data.artists.find((a) => a.name === 'Kaia')!.genres).toEqual(['synthwave', 'darksynth']);
  });

  it('merges artists already in the library by name, ignoring case and accents', () => {
    const existing: MusicUniverseData = {
      ...EMPTY,
      artists: [{ id: 'spot_art_1', name: 'Beyoncé', genres: ['pop'], source: 'spotify', prominence: 90 }],
    };
    const plan = buildImportPlan('x.json', JSON.stringify({ tracks: [{ title: 'Song', artist: 'BEYONCE', genres: ['r&b'] }] }), existing);
    expect(plan.counts.matchedArtists).toBe(1);
    expect(plan.counts.newArtists).toBe(0);
    expect(plan.data.tracks[0].artistIds).toEqual(['spot_art_1']);
    expect(plan.data.artists[0].genres).toEqual(['pop', 'r&b']);
  });

  it('gives the same ids when the same file is imported twice', () => {
    const csv = 'title,artist\nA,B\n';
    const a = buildImportPlan('a.csv', csv, EMPTY);
    const b = buildImportPlan('a.csv', csv, EMPTY);
    expect(a.data.tracks[0].id).toBe(b.data.tracks[0].id);
    expect(a.data.artists[0].id).toBe(b.data.artists[0].id);
  });

  it('skips incomplete rows with a warning instead of failing the file', () => {
    const plan = buildImportPlan('a.csv', 'title,artist\n,Nobody\nGood,Someone\n', EMPTY);
    expect(plan.counts.tracks).toBe(1);
    expect(plan.warnings[0]).toMatch(/Row 2 skipped/);
  });

  it('rejects malformed input with readable errors', () => {
    expect(() => buildImportPlan('a.json', '{not json', EMPTY)).toThrow(ImportError);
    expect(() => buildImportPlan('a.csv', 'name\nonly', EMPTY)).toThrow(/title|artist|header/i);
    expect(() => buildImportPlan('a.json', JSON.stringify({ foo: 1 }), EMPTY)).toThrow(/tracks/);
    expect(() => buildImportPlan('a.json', JSON.stringify({ app: 'SONARA', data: {} }), EMPTY)).toThrow(/artists/);
  });

  it('rejects files over the size limit', () => {
    expect(() => buildImportPlan('big.csv', 'x'.repeat(MAX_IMPORT_BYTES + 1), EMPTY)).toThrow(/5 MB/);
  });

  it('strips control characters and never keeps non-Spotify links', () => {
    const backup = {
      app: 'SONARA',
      data: {
        artists: [
          { id: 'a1', name: 'Evil\u0000Name', genres: [], source: 'user', prominence: 10, externalUrls: { spotify: 'javascript:alert(1)' } },
          { id: 'a2', name: 'Fine', genres: [], source: 'spotify', prominence: 10, externalUrls: { spotify: 'https://open.spotify.com/artist/x' } },
        ],
        tracks: [{ id: 't1', title: 'Orphan', artistIds: ['missing'] }],
        relationships: [{ id: 'r1', sourceId: 'a1', targetId: 'ghost', type: 'collaborator' }],
      },
    };
    const plan = buildImportPlan('b.json', JSON.stringify(backup), EMPTY);
    expect(plan.data.artists[0].name).toBe('Evil Name');
    expect(plan.data.artists[0].externalUrls).toBeUndefined();
    expect(plan.data.artists[1].externalUrls?.spotify).toBe('https://open.spotify.com/artist/x');
    expect(plan.data.tracks).toHaveLength(0); // references an unknown artist
    expect(plan.data.relationships).toHaveLength(0); // references an unknown artist
    expect(plan.warnings.length).toBeGreaterThanOrEqual(2);
  });
});

describe('applying and exporting', () => {
  it('writes a plan, records it, and round-trips through export', async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
    const plan = buildImportPlan('mine.csv', 'title,artist\nOne,Alpha; Beta\n', EMPTY);
    await applyImportPlan(plan);
    expect(await db.artists.count()).toBe(2);
    expect(await db.importHistory.count()).toBe(1);
    const exported = await exportDatabaseBackup();
    const again = buildImportPlan('backup.json', exported, EMPTY);
    expect(again.format).toBe('sonara-backup');
    expect(again.counts.tracks).toBe(1);
    expect(again.data.relationships).toHaveLength(1);
  });
});
