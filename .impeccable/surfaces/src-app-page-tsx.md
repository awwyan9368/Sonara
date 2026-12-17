---
version: 1
slug: "src-app-page-tsx"
primary_target: "src/app/page.tsx"
related_targets: []
---

# Surface: SONARA app shell + SoundGalaxy (src/app/page.tsx)

Scope: whole app shell (nav, panels, toasts, settings/library pages) and the Explore universe; TasteDNA and Synesthesia inherit.
Mode: Experience (the universe leads); panels and settings are Operate inside it.
Audience/job: see PRODUCT.md. Showcase reviewers and Spotify listeners, desktop and mobile.
Constraints: Spotify-only data; no invented metrics; reduced-motion and list mode; works on integrated GPUs.

## Direction contract

THESIS: A deep-field astronomical plate of your own listening — each taste cluster its own small stippled galaxy, placed by real relationships; refuses the neon-glass "AI cosmos dashboard" (glowing pills, rainbow particles, blown-out bloom).

OWN-WORLD: Ink-black field (#05060A) with cold navy undertone; stars as fine engraved points and diffraction spikes; galaxies as stippled white dust, each tinted faintly by its cluster accent (violet, cyan, amber, teal, rose); planets as marbled gas giants (domain-warped bands) after Sonara sources/. Interface = thin hairline instrument plates: near-opaque surface #0B0D14, 1px rgba(255,255,255,.09) rules, no glow borders, no glass decoration. Type: Bodoni Moda display (observatory-atlas plate titles, sparing), Geist UI, Geist Mono only for measurements/coordinates.

STORY: Visitor sees their whole universe at once, recognises clusters by name, taps a galaxy to fly in, taps a star to read the artist, follows a constellation to a related artist, launches a Cosmic Journey and saves it.

FIRST VIEWPORT: Full-bleed canvas; 5–9 galaxies spread in depth, labels as small set captions beside each galaxy (atlas style: name in Bodoni small caps, artist count in mono). Compact left rail (icons + labels), search top-left, camera tools top-right, empty state centered plate when no data with "Connect Spotify" as the one action.

FORM: seed: none (pinned) — "a premium, cinematic, scientifically inspired cosmic environment" / "a sophisticated astronomical exploration instrument built for music" / "Galaxy regions represent musical taste clusters. Stars represent artists. Planets represent tracks" (user spec + Sonara sources/ references + user choice "Galaxy per cluster").

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"

Signature interaction: fly-to-galaxy then star, with camera back-stack. Motion grammar: slow exponential ease-out camera travel; UI panels slide 12px + fade, 220ms.
