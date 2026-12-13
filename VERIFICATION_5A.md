# Milestone 5A verification

[Milestone 4C PR #7](https://github.com/moekaoui/empire-syndicate/pull/7) was reviewed and merged before the presentation work began. The review fixed receipt recovery so the competitive client refreshes the live estate and market clock immediately after acknowledging an old response. The reviewed head was `368ca90`, and the merge was `e39289b`. The 4C review reran 119 unit and simulation tests, 11 real local integration checks, lint, type checking, the production build, the annual balance comparison, and multiplayer and local browser testing.

## Visual baseline and comparison

| Resolution | Before | After |
| --- | --- | --- |
| Mobile, 390 × 844 | [Baseline](docs/milestone-5a/before-mobile.png) | [Milestone 5A](docs/milestone-5a/after-mobile.png) |
| Desktop, 1440 × 900 | [Baseline](docs/milestone-5a/before-desktop.png) | [Milestone 5A](docs/milestone-5a/after-desktop.png) |

Both versions used the same disposable local save and frozen time. The estate includes all eight industries, different levels, a paused business, a blocked business and equipment wear. The screenshots use reduced motion so the comparison shows the art and layout at a stable frame. The fixture is for visual testing and does not ship in the game.

## Experience changes

- Original isometric artwork differentiates all eight industries. Roads, shoreline, trees, lamp posts, dock details and site markers support orientation. Level badges always reflect the actual site level. Higher stages add foundations, equipment and trim.
- Panning coalesces pointer movements to frame boundaries. Pinch zoom complements the existing zoom controls and plot list. Plot badges use different shapes and labels for ready, paused, blocked and worn equipment. Site effects show construction scaffolding, production signals, smoke and service traffic when enabled.
- Capital purchases open a preview with the plot or target tier, price and remaining cash. The model uses the same original geometry in a static Canvas 2D view. Success feedback follows confirmation from the existing simulation or competitive API. The guide follows actual construction, production, sales and reinvestment. Opening-order feedback uses the existing reward state.
- The scoped device preferences control sound, haptics, visual effects and reduced motion. Visual reductions also honor the operating system. Audio uses a short local synthesizer and supports the browser's gesture restrictions. Haptic output depends on device and browser support.
- Finance adds a revenue and expense comparison. Competitive charts retain tabular access to the exact sampled amounts. The presentation does not change economic rules, account permissions, saves or online authority.

## Renderer measurements

The paired sample used production builds, Chromium software WebGL, the same eight-industry fixture and a frozen simulation clock. The mobile profile used device pixel ratio 2. Desktop used 1. Map-ready time includes navigation through the first displayed controls. The idle frame value is the p95 `requestAnimationFrame` interval with reduced motion. It measures browser responsiveness in this sample and does not represent a hardware GPU or battery measurement.

| Measurement | Mobile before | Mobile after | Desktop before | Desktop after |
| --- | ---: | ---: | ---: | ---: |
| Map-ready time | 976 ms | 1,230 ms | 790 ms | 1,578 ms |
| Canvas buffer pixels | 356,000 | 252,720 | 354,320 | 396,921 |
| Idle frame interval, p95 | 17 ms | 17 ms | 17 ms | 17 ms |
| WebGL draw calls in one idle reduced-motion second | 0 | 0 | 0 | 0 |
| WebGL draw calls in one second with visible production effects | 0 | 312 | 0 | 312 |
| WebGL draw calls one second after leaving the map | 0 | 0 | 0 | 0 |

The mobile map moved from y=508 to y=275 CSS pixels in the screenshots. The mobile canvas used about 29% fewer backing pixels even though the visible map is taller, because the device-pixel-ratio cap fell from 2 to 1.5. The new desktop map used more backing pixels. Initial rendering was slower at both sizes in this software-rendered sample. The effects update at roughly 12 Hz and stop outside the visible map. Results are single local samples and timing varies with browser and machine load.

## Checks and limitations

A browser regression exposed a conflict when closing a second Pixi renderer during a live-map upgrade. Purchase blueprints now draw on Canvas 2D, and the dialog reserves the preview space during loading. This keeps the map renderer alive and the confirm button in place.

- 122 Vitest tests in 15 files passed. ESLint, TypeScript and the production PWA and API builds passed.
- The annual single-player simulation matched the finalized Milestone 3.5 report byte for byte. The shared game economy, persistence schema, data access and competitive API received no Milestone 5A changes.
- Real local Auth, PostgREST, PostgreSQL and the economy API passed the 11 integration checks, including a full authenticated 20-player world, ranking, private state, idempotency and settlement.
- Solo Chromium checks passed at 390px and 1440px for touch and mouse selection, pan, zoom, construction, upgrades, pause and resume, trading, demolition and save migration. The 48-hour reconnect applied the 24-hour cap once across simultaneous tabs and survived repeated reloads and an offline PWA reload.
- Chromium competitive checks passed at 390px and 1440px, including real confirmation, session renewal, invite management, server-authoritative construction, a lost committed response, market quotes, profiles, charts and cross-device play. The targeted mobile experience checks passed purchase cancellation, pinch zoom, saved settings, producing and selling, the opening award, and the finance chart.
- Sampled core color pairs measured 7.98:1 for muted copy, 8.79:1 for gold financial values, and 7.72:1 for text on the emerald primary button. The map also distinguishes statuses by shape and text.
- Sound and vibration controls were exercised in Chromium with instrumented vibration support. Physical output, battery draw, iOS Safari, standalone mobile installation and a representative low-end-device matrix remain unmeasured.
- The private Cloud preview runs the solo build. Competitive gameplay was verified separately on loopback with real services. Hosted accounts and a public deployment were outside the work.

See [asset sources and licenses](ASSETS.md) and [local multiplayer setup](ONLINE_SETUP.md).

## Merge review

The upgrade quote previously described the level-one recipe. It now calculates the proposed level's per-cycle output and inputs using the same production plan as gameplay, including the site's staffing and condition.
