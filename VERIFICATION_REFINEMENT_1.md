# Gameplay Refinement Iteration 1

The Empire screen gives the isometric map the space between the persistent resource HUD and the six-destination navigation. The map canvas and camera stay mounted across screen changes. Plots open dismissible sheets for construction and site management. Finances, Market, Journal, Contracts and secondary controls each have a dedicated screen. The existing local and competitive modes share this interface.

The HUD shows cash, net worth, warehouse capacity and all eight resource quantities. Resource details identify the exact inventory, the unit, and any contract reservations. Power details distinguish stored electricity, ready generation per cycle and available grid backup. At 320 px the resource strip scrolls horizontally to maintain 44 px targets. The strip fits in one row at 390 px in Chromium. The installed PWA uses standalone display, viewport coverage and iOS safe-area insets.

## Verification

| Check | Result |
|---|---|
| Vitest | 142 tests across 22 files, including HUD units, abbreviations and reserved inventory |
| Real local Supabase integration | 18 tests using PostgreSQL, Auth, REST and the economic API, including a 20-player fixture |
| Local Chromium gameplay | 320×640, 390×844 and 1440×900. Verified exact quantities after a 90-second cycle, construction and upgrades with confirmation, staffing and equipment controls, pause and resume, demolition, mouse and touch panning, pinch zoom, screen selection and camera retention |
| Offline notification | Mobile and desktop concurrent-tab checks produced one 24-hour capped settlement and one notice, including stale local data and reloads |
| Standalone PWA | Chromium reported zero installability errors. The service worker served an offline reload with the playable map and HUD |
| Build verification | ESLint, TypeScript, Vite production build, Node bundle and Vercel entry test passed |

The economic engine, tuning, save schema, online transport, server and database migrations match the base branch. Hosted multiplayer acceptance is paused. Physical iPhone installation, Dynamic Island insets and hardware frame rate remain device checks. Hidden management destinations suspend map rendering. See the roadmap for the deferred Living World & Animations work.

## Browser regression commands

Run `npm run build` and serve `dist` on loopback. Set `EMPIRE_BROWSER_URL` to that URL. Run `node scripts/test-estate-ui.mjs` and `node scripts/test-offline-tabs.mjs` with Playwright and Chromium available. Use `EMPIRE_PLAYWRIGHT` to point to a separate installation if needed, `CHROMIUM_PATH` to select a browser binary, and `EMPIRE_SCREENSHOTS` to collect the gameplay screenshots.
