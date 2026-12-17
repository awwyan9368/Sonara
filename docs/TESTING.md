# Testing SONARA

## Commands

```bash
npm test            # Vitest: unit and component tests (jsdom)
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint (next/core-web-vitals + typescript)
npm run test:e2e    # Playwright end-to-end, with axe accessibility scans
```

`npm run test:e2e` builds the app into `.next/e2e-build` (so it never disturbs a running dev server), starts it on port 3100 and drives your installed Chrome (`channel: 'chrome'`); no browser is downloaded. Fixtures (a library backup, a malformed file, a 30 s 120 BPM WAV) are generated in the OS temp folder by `tests/e2e/global-setup.ts`.

## Unit and component tests (`tests/`)

| Suite | Covers |
|---|---|
| `universeLayout` | Deterministic layout, no overlapping galaxies, artists inside their disc, related clusters closer, empty and single-artist libraries, planet orbits |
| `clustering` | Affinity graph, Louvain separation, determinism, one cluster per artist, recovery of the fixture's hand-made clusters, names from real genres, unconnected artists, empty library |
| `tastedna` | Simpson index, explicit denominators, shares summing to all artists, effective genres, bridges, discovery only along real edges, fingerprints, one snapshot per library state |
| `journeyPlanner` | Fewest vs strongest routes, explanations per hop, no invented routes, suggestions in other clusters, stale saved journeys, stable ids |
| `musicAnalyzer` | Pitch class of a tone and of a low chord, silence, brightness, kick detection, 120 BPM estimate, tempo folding |
| `importer` | CSV quoting, co-credits → links, name/accent merging, idempotent ids, skipped rows, malformed and oversized files, control characters, unsafe links, apply + export round trip |
| `spotifyAuth` | Opaque state, state mismatch / no pending sign-in rejected without a network call, verifier used once, PKCE-safe randomness |
| `spotifyCallback` | Escaping of `error`, no `</script>` break-out, normal code/state |
| `storageMigration` | v1 → v5 upgrade keeps records, fills preferences, maps retired presets; only `demo` records purged |
| `selectionHistory` | Back through galaxy → artist → track → overview |
| `feedback` | Confirm dialog (confirm, Escape, focus on Cancel), toasts |
| `graph`, `similarity`, `spotifyMapper` | Pathfinding, similarity normalisation, Spotify mapping |

## End-to-end tests (`tests/e2e/app.spec.ts`)

1. Opens without credentials; Connect Spotify leads to Settings with the redirect address. Axe scan.
2. Imports a library through the Library UI; 7 galaxy labels render; search opens an artist; Escape closes it.
3. TasteDNA reports the imported counts; cluster selection; "Show in the universe". Axe scan.
4. Plans a Cosmic Journey from a suggested destination, saves it, reloads, finds and replays it from the Library.
5. A malformed file is rejected with an error and nothing is imported.
6. Synesthesia plays a WAV, detects 120 BPM, pauses, and switches palette.
7. Settings (reduced motion, list view) persist across a reload; list view replaces the canvas. Axe scans.
8. Export backup downloads a readable SONARA JSON.
9. Phone viewport: bottom tab bar, no sideways scrolling in TasteDNA, Library, Settings.
10. OAuth callback escaping and security headers.

Axe checks fail on any serious or critical WCAG 2 A/AA violation.

## Manual checks still needed

These need a person, real hardware or a real account:

- **Spotify sign-in and sync** with a real account (development-mode user).
- **Live listening**: Synesthesia → "Listen to what's playing" with Spotify playing; choose Entire screen + Share system audio, or a tab + Share tab audio. Check kicks, snares, hats and tempo react.
- **Frame rate** on the target laptop (integrated GPU) in Chrome; the in-app browser pane and headless Chrome throttle or software-render, so their numbers are not representative. Headless runs at ~4–5 fps, which is why audio analysis runs on its own clock.
- **Touch**: pinch-zoom and drag on a phone or tablet.
- **Screen reader** pass (NVDA/VoiceOver) over navigation, search, panels and the Library.
- **Recording** in Firefox and Safari (codec availability differs).
