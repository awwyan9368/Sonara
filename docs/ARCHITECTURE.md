# SONARA architecture

SONARA is a single-page Next.js app with no backend. One music graph (artists, tracks, albums, relationships) feeds every view; clusters and positions are derived from it on load, never trusted from storage.

```mermaid
graph LR
  S[Spotify Web API] -->|SpotifyAdapter + mapper| U[MusicUniverseData]
  F[Imported file] -->|importer: validate, dedupe, preview| U
  U -->|Dexie| DB[(IndexedDB)]
  DB --> Store[Zustand store]
  Store -->|applyTasteClusters → applyUniverseLayout| G[Derived universe]
  G --> SG[SoundGalaxy]
  G --> T[TasteDNA]
  G --> J[Cosmic Journey]
  A[Audio file / system audio] --> E[AudioEngine → MusicAnalyzer] --> P[Prism Warp]
```

## Layers

| Layer | Where | Responsibility |
|---|---|---|
| Providers | `features/music/spotify`, `features/music/import` | Fetch or parse data, normalise it into `MusicUniverseData`. Spotify calls stay inside the adapter. |
| Persistence | `lib/storage/db.ts` | Dexie schema (v5), migrations, backup export, import apply, preference saving. |
| State | `store/useSonaraStore.ts` | Universe, preferences, selection and its history, journey panel, toasts, confirm dialog. `setUniverse` always re-derives clusters and layout. |
| Graph | `lib/graph` | `MusicGraph` (BFS, Dijkstra), genre Jaccard, modular similarity. |
| Taste | `features/tastedna/algorithms` | Affinity graph + Louvain clustering; metrics with explicit numerators and denominators; discovery; snapshots. |
| Universe | `features/universe` | Deterministic layout, scene components, camera shots and controller, DOM label layer. |
| Audio | `features/synesthesia/audio` | One AudioContext, one bus for file and capture, analyser on its own 60 Hz clock. |
| Views | `features/*/components`, `components/` | Presentation only; calculations live in the modules above. |

## Startup

`useUniverseBootstrap` opens IndexedDB, removes legacy `source: "demo"` records, loads preferences (first visit follows the OS reduced-motion setting) and the universe, checks the Spotify session, and completes an OAuth redirect if one is in the URL. The 3D canvas mounts after preferences load so the saved camera pose is used at creation.

## SoundGalaxy

- **Layout** (`universe/layout/universeLayout.ts`): one galaxy per cluster. Galaxy centres come from a seeded force simulation over cluster-to-cluster relationship weight, with a minimum gap so discs never overlap. Inside a galaxy, artists are placed in the disc by related-artist springs with minimum spacing. Deterministic for the same data.
- **Scene**: deep-field stars (one draw call), stippled galaxies (two draw calls each), artist stars (one draw call, state written to an attribute), constellation lines (solid = credits, dashed = genres), planets for the selected artist (domain-warped gas-giant shader), quality-tiered bloom.
- **Labels**: plain DOM buttons positioned every frame by `LabelProjector` (projection, distance bands, collision culling, edge flipping). No React re-render on camera motion. This replaced the forked drei `Html` and a global `createRoot` patch.
- **Camera**: shots per selection (`cameraTargets.ts`); eased flights; scroll/pinch zoom toward the pointer; a view offset keeps the focus clear of panels; the pose is saved after it settles.
- The canvas stays mounted across tabs (`frameloop="never"` while hidden).

## TasteDNA

`buildAffinityGraph` weights pairs as `0.6 · genre Jaccard + 0.4 · relationship score` (kept when ≥ 0.12). `louvainCommunities` optimises modularity with deterministic visiting order and tie-breaking. Artists with no edge, or alone in a community, form "Unconnected artists". Names come from genres shared by at least two members, otherwise "Around <central artist>".

## Cosmic Journey

`journeyPlanner.ts` wraps `MusicGraph`: *strongest* uses Dijkstra with cost `1 − score`, *fewest* uses BFS. Suggestions are reachable artists ≥ 2 steps away in other clusters. Saved journeys are re-validated against current relationships.

## Synesthesia

```
<audio> ─┬─▶ output ─▶ speakers
         └─▶ bus ─┬─▶ AnalyserNode (fft 2048) ─▶ MusicAnalyzer (60 Hz timer)
capture ─────▶ bus ┘                        └─▶ recorder tap
```

Captured audio is analysed only, never sent to the output. `getDisplayMedia` is requested with voice processing off and `suppressLocalAudioPlayback: false`; there is no microphone fallback. `MusicAnalyzer` is pure and unit-tested; `PrismWarp` reads its output each frame and maps each feature to one part of the image.

## Security

- OAuth: Authorization Code with PKCE (public client, no secret). The verifier stays in the browser; `state` is a random value that must match the one saved before the redirect. Randomness from `crypto.getRandomValues`.
- The callback page HTML-escapes its parameters and JSON-escapes `<` in inline script.
- Headers (all routes): CSP (Spotify API/accounts only, `frame-ancestors 'none'`), `nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy` (no camera or microphone; display capture for self).
- Imports are validated per record; text is stripped of control characters; only `https://open.spotify.com` links are kept.
- Access and refresh tokens are stored in `localStorage`, as is usual for a backend-less PKCE app; anything that can run script on this origin could read them, which the CSP is there to prevent.

## Persistence

Dexie schema versions: v1 initial · v2 saved artists, preference back-fill · v3 snapshot fingerprint index · v4 Synesthesia palette (maps retired preset names) · v5 import history. Migrations never drop user records; `tests/storageMigration.test.ts` upgrades a v1 database.
