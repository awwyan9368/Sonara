# SONARA

Your Spotify library as an explorable 3D universe. Each taste cluster becomes a galaxy, each artist a star, each track a planet, and the real links between artists become constellations. TasteDNA measures what the library is made of; Cosmic Journey travels between artists along those links; Synesthesia turns whatever is playing into light.

Everything runs in the browser. There is no backend and no account: data is stored in this browser's IndexedDB, and audio is analysed locally.

## What it does

- **SoundGalaxy (Explore).** Galaxies are placed by a force layout over shared relationships, so related tastes sit together. Click a galaxy, a star or a planet to fly there; Back retraces your path. Scroll or pinch zooms toward the pointer; `+`/`-` and the on-screen buttons also zoom. `/` or Ctrl/Cmd+K opens search across galaxies, artists, tracks, albums and genres.
- **TasteDNA.** Clusters come from Louvain community detection over an artist graph (shared genres + known relationships), named after the genres members actually share. Every figure states what it is out of. Includes a taste map, genre shares, a within-library diversity index (Simpson, and its "equally common genres" form), bridge artists, discovery from any artist along real links, and a snapshot history.
- **Cosmic Journey.** Routes between two artists along existing links only: *Strongest links* (Dijkstra) or *Fewest steps* (BFS). Travel the stops with the camera, save with a title, replay from the Library.
- **Synesthesia.** One visual, *Prism Warp*: light streaks along an hourglass sheet. A local analyser measures 7 frequency bands, loudness, brightness, kick/snare/hat onsets, tempo, pitch class, build-ups and drops, and each drives its own part of the image. Sources: a local audio file, or the sound your computer is already playing (system or tab audio through the browser's share picker; no microphone). Record to WebM/MP4.
- **Library.** Saved journeys (replay, rename, delete), artists and tracks (search, filter, sort), saved artists, and imports with a preview before anything is written. Export a full backup.
- **Settings.** Spotify connection, graphics quality, glow, density, labels, camera speed, Synesthesia palette and sensitivity, reduced motion, a list view instead of 3D, export/import, clear or delete local data. Every setting applies immediately and is saved.

### What it does not do

- There is **no demo universe**. The app is empty until you connect Spotify or import a file (a deliberate product decision).
- Spotify does not give apps track audio, audio features or "related artists" for new apps, so SONARA never claims sound-based similarity from Spotify data. Links are shared track credits and shared genres only. Artist size is Spotify's *global* popularity, not your play count, and the interface says so.
- Live listening needs Chrome or Edge on a computer (screen-share audio). Phones can use local files.

## Requirements

- Node.js 20 or newer (developed on Node 24)
- npm
- A browser with WebGL (Chrome, Edge, Firefox, Safari). Without WebGL the app shows the list view.
- For Spotify: a free app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard). See [docs/SPOTIFY-SETUP.md](docs/SPOTIFY-SETUP.md).

## Run it

```bash
npm install
npm run dev
```

Open **http://127.0.0.1:3000** (the app redirects `localhost` to `127.0.0.1`, because Spotify only accepts the loopback IP as a redirect address and browser storage is per address).

Production build:

```bash
npm run build
npm start
```

## Environment

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SPOTIFY_CLIENT_ID` | No | Spotify app Client ID. It is public by design (PKCE has no client secret). It can also be entered in Settings, where it is stored in the browser. |

Copy `.env.example` to `.env.local` to set it. There are no secrets in this project.

## Tests

```bash
npm test            # unit and component tests (Vitest)
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm run test:e2e    # end-to-end in your installed Chrome (Playwright + axe)
```

See [docs/TESTING.md](docs/TESTING.md) for what each suite covers and the manual checks that remain.

## Deploy

Any Node host that runs Next.js works; Vercel's free tier is the simplest:

1. Push the repository to GitHub and import it in Vercel (framework: Next.js, no settings needed).
2. Optionally set `NEXT_PUBLIC_SPOTIFY_CLIENT_ID` in the project's environment variables.
3. Add `https://<your-domain>/api/auth/spotify-callback` as a Redirect URI in the Spotify Developer Dashboard.
4. While the Spotify app is in development mode, only users you add in the dashboard can sign in.

## Project layout

```
src/
  app/                      Next.js App Router: page, layout, error screen, OAuth callback route
  components/               Navigation, search, panels, toasts, confirm dialog, error boundary
  store/                    Zustand app store (data, selection, history, feedback)
  features/
    universe/               SoundGalaxy: layout, scene (galaxies, stars, planets, lines), camera, labels
    tastedna/               Clustering (Louvain), taste metrics, discovery, TasteDNA view
    journeys/               Route planning and the Cosmic Journey panel
    synesthesia/            Audio engine, music analyser, Prism Warp visual, recorder, view
    library/  settings/     Library and Settings views
    music/                  Spotify adapter and mapper, file import
    app/                    Startup (IndexedDB load, Spotify callback), dev-only QA hooks
  lib/                      Graph algorithms, storage (Dexie), utilities
tests/                      Vitest suites and fixtures; tests/e2e for Playwright
docs/                       Architecture, data model, Spotify setup, testing, audit
```

More: [ARCHITECTURE](docs/ARCHITECTURE.md) · [DATA MODEL](docs/DATA-MODEL.md) · [SPOTIFY SETUP](docs/SPOTIFY-SETUP.md) · [TESTING](docs/TESTING.md) · [DESIGN](DESIGN.md) · [AUDIT](docs/AUDIT-2026-12.md)

## Troubleshooting

- **Spotify says "INVALID_CLIENT: Invalid redirect URI".** The Redirect URI in the dashboard must match exactly what Settings shows, including the port and `127.0.0.1`.
- **"This sign-in did not start here or has expired."** Press Connect Spotify again from the same address (127.0.0.1, not localhost).
- **Synesthesia hears nothing.** In the share picker, turn on "Share system audio" (Entire screen) or "Share tab audio" (a tab). If system audio is not offered, share the Spotify web player tab.
- **The universe stutters.** Settings → Universe: lower Graphics quality to Balanced or Performance, and Star density.
- **Everything is gone.** Data lives in this browser; clearing site data deletes it. Export a backup from the Library to keep a copy.
