# SONARA data model

Types live in `src/types/index.ts`. Everything is stored in IndexedDB (`SonaraDatabase`, Dexie schema v5).

## Entities

| Entity | Key fields | Notes |
|---|---|---|
| `Artist` | `id`, `name`, `genres[]`, `source`, `prominence` (0–100), `clusterId?`, `position?`, `externalUrls?` | `prominence` is Spotify's global popularity for Spotify artists, or a share of imported tracks for imports. `clusterId` and `position` are derived on load. |
| `Track` | `id`, `title`, `artistIds[]` (first = primary), `albumId?`, `durationMs?`, `popularity?`, `hasRings?`, `source` | Planet appearance is derived from the id; nothing claims to describe the sound. |
| `Album` | `id`, `title`, `artistIds[]`, `releaseYear?`, `source` | |
| `Relationship` | `id`, `sourceId`, `targetId`, `type`, `score` (0–1), `provenance`, `explanation` | Undirected. `type`: `collaborator`, `genre_kin`, `stylistic_sibling` (and legacy `influence`, `era_contemporary` from older imports). |
| `TasteCluster` | `id`, `label`, `color`, `memberArtistIds[]`, `metrics`, `algorithmVersion` | Derived by `detectTasteClusters`; `tc_unconnected` holds artists with no links. |
| `Journey` | `id`, `startArtistId`, `destinationArtistId`, `orderedPath[]`, `relationshipExplanations[]`, `createdAt`, `title?` | `id` is a hash of the route. |
| `TasteSnapshot` | `id`, `timestamp`, `datasetFingerprint`, `algorithmVersion`, `computedMetrics`, `clusterReferences[]` | One per distinct library state. |
| `UserPreferences` | quality, bloom, density, labels, camera, reduced motion, list mode, Synesthesia palette (`defaultPreset`), sensitivity, `visualIntensity`, `camera` pose | Stored under id `user_prefs`. |
| `SavedArtist` | `artistId`, `savedAt` | |
| `ImportRecord` | `id`, `importedAt`, `fileName`, `format`, counts | |

`source` is `spotify` or `user` (imports). Legacy `demo` records are removed at startup.

## Where relationships come from

- **Spotify:** artists credited together on a track (`collaborator`, provenance `spotify_track_credits`), and artists whose Spotify genre lists overlap with Jaccard ≥ 0.25 (`genre_kin` / `stylistic_sibling` ≥ 0.45, provenance `shared_spotify_genres`).
- **Imports:** artists credited together on a track (`collaborator`, provenance `imported_track_credits`), plus any relationships inside a SONARA backup.

Nothing else creates links.

## Import formats

Choose a file in Library → Imports (or Settings → Your data). The file is parsed, validated and previewed; nothing is written until you confirm. Limits: 5 MB, 20,000 tracks.

**SONARA backup** (from Export): `{ "app": "SONARA", "data": { artists, tracks, albums, relationships, journeys, … } }`. Records are validated one by one; malformed records, tracks or links pointing at unknown artists, and non-Spotify links are dropped with a note.

**Library JSON**
```json
{
  "tracks": [
    { "title": "Night Drive", "artists": ["Kaia", "Moro"], "album": "Lights", "genres": ["synthwave"], "durationMs": 225000 }
  ],
  "artists": [{ "name": "Kaia", "genres": ["darksynth"] }]
}
```
`artist` (a single string) is accepted for `artists`; `duration` may be seconds, milliseconds or `m:ss`.

**CSV**: header row, case-insensitive. Required: `title` (or track, song, name) and `artist` (or artists). Optional: `album`, `genres`, `duration`. Separate several artists or genres with `;`.
```csv
title,artist,album,genres,duration
Night Drive,Kaia; Moro,Lights,synthwave;darksynth,3:45
```

**Deduplication.** Artists match by name, ignoring case and accents, including artists already in the library (their genres are merged). New ids are hashes: `imp_art_<hash(name)>`, `imp_trk_<hash(title|artists)>`, `imp_alb_<hash(album|first artist)>`, so importing the same file twice writes the same records.

## Schema migrations

| Version | Change |
|---|---|
| 1 | Initial tables |
| 2 | `savedArtists`; fills preference keys added since v1 |
| 3 | `snapshots.datasetFingerprint` index |
| 4 | Synesthesia palette replaces retired preset names (→ `prism`), adds `visualIntensity` |
| 5 | `importHistory` |

Migrations only add or fill; they never delete user records.
