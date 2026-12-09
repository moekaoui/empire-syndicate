# Empire Syndicate

Empire Syndicate is a mobile-first industrial empire game. This milestone delivers the local application foundation.

## Run locally

Use Node.js 20.19+ on the Node 20 line, or 22.12 and later.

```sh
npm ci
npm run dev
```

To serve the production build locally, run `npm run build` followed by `npm run preview`. The installable app manifest and offline service worker are enabled in the production build. Visit it online once so the service worker can cache the app.

## Milestone 1

- React and TypeScript provide a responsive shell with Empire, Market, Build, Finance, and Ranks sections.
- The PixiJS territory map loads separately from the shell. It supports pointer and touch selection, drag panning, zoom, and view reset. The plot list provides a keyboard-accessible selection path and works when WebGL is unavailable.
- The local empire starts with five vacant plots and $25,000 stored as integer cents. Rename the empire or select a plot to create or update its device-local save. Finance displays the current cash balance.
- A versioned localStorage envelope holds the empire name, cash, and selected plot. Loading validates the schema and supports a temporary session when data is malformed, from another schema version, or inaccessible. Existing malformed and unsupported data is preserved. The save belongs to the browser profile and origin where it was created.

### Module boundaries

| Location | Responsibility |
| --- | --- |
| `src/domain` | Empire defaults, plot metadata, and input validation |
| `src/application` | Local session state and user actions |
| `src/persistence` | Storage adapter, version dispatch, and save validation |
| `src/map` | Isometric terrain and PixiJS camera |
| `src/ui` | React screens, navigation, and mobile-first styling |

### Verification

| Command | Result |
| --- | --- |
| `npm test` | Passed all 13 Vitest tests |
| `npm run lint` | Passed ESLint |
| `npm run typecheck` | Passed TypeScript checks |
| `npm run build` | Built the production bundle and PWA assets |
| Headless Chromium smoke check | Passed at 390 px and 1440 px. Covered plot selection, pan and zoom, section navigation, save reload, preservation of an unsupported save, and offline app reload. |

### Remaining work

Construction, inventory, NPC trading, production and upgrades are Milestone 2. Staffing, utilities, loans, and the ledger follow in Milestone 3. Server-authoritative saves, private worlds, offline economic settlement, and real rankings follow in Milestone 4. The PWA caches the app shell for offline use. Local saves have one supported schema, with migration and multi-tab coordination left for future save formats. Physical-device installation was outside this milestone's verification.
