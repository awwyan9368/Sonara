# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Today: reviewers, recruiters and clients seeing SONARA as a showcase piece, connecting their own Spotify account to explore it. Later: the general public with a Spotify account, using it as a full product. They use it on desktop and on phones, and both matter.

## Product Purpose
SONARA turns a listener's Spotify library into an explorable 3D universe. In the first five minutes someone should get three things: they recognise their own taste laid out as a universe and understand its shape (TasteDNA), they discover artists by following real connections (Cosmic Journey), and they have an immersive, shareable audio-visual experience (Synesthesia).

## Positioning
The universe's structure comes from the listener's own music graph. Taste clusters become galaxies, artists become stars, tracks become planets and real relationships become constellations. Every visual object stands for real data. It is not a Spotify clone, a stats dashboard, or a generic visualiser.

## Operating Context
Desktop browsers and mobile browsers. The user connects Spotify through OAuth PKCE (loopback 127.0.0.1 in development). Data is stored locally in IndexedDB, with no backend. Users can also play local audio files in Synesthesia.

## Capabilities and Constraints
- **Spotify only:** no bundled demo universe. The app stays empty until Spotify is connected or data is imported. (User decision, 2026-12-16.)
- Never invent data, play counts, relationships or analysis. Label any metric with its definition. Spotify's related-artists and audio-features endpoints aren't available to new apps.
- Sections: Explore (SoundGalaxy), TasteDNA, Synesthesia, Library, Settings. Cosmic Journey finds paths along real graph edges.
- Synesthesia has 4 presets: Gargantua, Nebula Flow, Stellar Geometry and Warp.
- Must stay smooth on ordinary laptops and phones, with quality tiers and a reduced-motion mode.
- Stack: Next.js 15 App Router, React 19, TypeScript, Tailwind, Three.js with React Three Fiber and drei, Dexie.

## Brand Commitments
- Name: SONARA. Section names: SoundGalaxy, TasteDNA, Synesthesia, Cosmic Journey.
- Binding visual references are in `Sonara sources/`: marbled gas giants (blue, violet, teal, gold), a black hole with a thin golden ring, a stippled white spiral galaxy, smoky translucent nebula ribbons, light-streak warp, and engraved starlight.

## Evidence on Hand
- The user's own Spotify data, after they connect. There are no testimonials, user numbers or press, so don't fabricate any.
- A fictional fixture universe in `tests/fixtures/testUniverseData.ts`, for tests and QA only.

## Product Principles
1. The data shapes the universe, and every visible object means something.
2. Honest by default: label metrics, and never fake a relationship, a result or a success state.
3. The universe is the focal point, and the interface stays out of its way.
4. Showcase-grade from the first second, while still growing into a real product.

## Accessibility & Inclusion
Keyboard-operable navigation, visible focus, reduced-motion support, a non-3D list mode, and text that stays legible over the 3D scene.
