# Empire Syndicate

Empire Syndicate is a mobile-first industrial empire game. Milestone 2 delivers the playable single-player economy.

## Run locally

Use Node.js 20.19+ on the Node 20 line, or 22.12 and later.

```sh
npm ci
npm run dev
```

To serve the production build locally, run `npm run build` followed by `npm run preview`. The production build includes the installable app manifest and service worker. Visit it online once so the service worker can cache the app.

## Play

1. Start with $25,000 and five vacant plots. Select a plot on the isometric map or from the keyboard-accessible list.
2. Build a logging camp, sawmill, iron mine, coal mine, steel mill, farm, food processing plant, or power plant. The selected plot shows its recipe, operating costs, next cycle, and any shortage. Businesses can reach level 10, pause and resume, or be demolished for half of the cash invested in construction and upgrades.
3. Use the NPC market to buy inputs and sell output. Each resource has a separate buy and sell quote. Quotes move every five minutes independently of player orders. The shared warehouse holds up to 500 units across eight resources.
4. Check Finance for cash, net worth, sales revenue, expenses, and cash-basis operating profit. Profit subtracts resource purchases and completed-cycle costs from sales. Finance tracks construction and demolition proceeds separately. Net worth includes goods at their NPC sell prices and buildings at salvage value.

### Production and balance

- Each active business attempts a cycle every 30 seconds. A completed cycle consumes inputs and charges wages, a grid electricity fee, and maintenance in integer cents. A blocked cycle consumes no inputs and charges no operating costs. Level increases scale throughput and cost. Upgrades and resuming start a fresh cycle timer.
- Businesses that share a due time settle in plot-list order. Processors can use output from earlier plots. Every action settles due work first, so later purchases cannot supply an elapsed cycle.
- The market midpoint moves within 6% of its base value. Buy and sell quotes sit 6% above and below the midpoint with outward cent rounding. The starting businesses have different capital requirements and input chains. Tests sample a full price day to check that standalone producers and processors can earn comparable per-cycle margins before capital payback.
- A return after a long absence settles at most the latest 24 hours. Production still stops at the warehouse, cash, and input limits. A successful local save commits stock, cash, and cycle cursors in one write. Repeated settlement at the same timestamp gives no extra output.

### Saves and module boundaries

Version 2 saves store buildings, inventory, financial totals, and production timestamps under the existing browser storage key. Version 1 saves retain the empire name, cash, and selected plot. Migration starts the economy at the time of the upgrade. Malformed and unsupported saves stay intact and open a temporary session. Origin-scoped Web Locks serialize settlement and actions across tabs on browsers that provide them.

| Location | Responsibility |
| --- | --- |
| `src/domain` | Plots, resource and business catalog, initial state, and integer cost rules |
| `src/simulation` | Deterministic production, market quotes, transactions, and finance calculations |
| `src/application` | Timestamp and session coordination, browser locking, and state updates |
| `src/persistence` | Save validation, version migration, and localStorage serialization |
| `src/map` | Isometric terrain, building art, selection, and PixiJS camera |
| `src/ui` | Management screens, navigation, and responsive styling |

## Verification

| Check | Result |
| --- | --- |
| `npm test` | 63 Vitest tests passed, including all eight recipes, market transactions, affordability, operating costs, storage, elapsed production, and migration |
| `npm run lint` | Passed ESLint |
| `npm run typecheck` | Passed TypeScript |
| `npm run build` | Built the production bundle and PWA assets |
| Chromium, 390 px | Passed touch selection, construction, input shortages, buying, timed production, selling, finance, pause, upgrades, reload, and demolition |
| Chromium, 1440 px | Passed map pan, zoom and building selection, v1 migration, 24-hour cap after a simulated 48-hour absence, two-tab settlement, reload without duplicate production, and offline app reload |

## Remaining work

Advanced staffing and utility management, land expansion, loans, bankruptcy recovery, and a detailed transaction ledger are Milestone 3 work. Multiplayer, server-authoritative time and saves, and rankings are later milestones. Tuning remains provisional and has not been playtested across long sessions. Saves are specific to the browser profile and origin. On browsers without Web Locks, use a single active tab. Physical-device installation and cross-browser gameplay remain unverified.
