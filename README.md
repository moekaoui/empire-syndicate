# Empire Syndicate

Empire Syndicate is a mobile-first industrial empire game. Play locally or sign in to a private competitive world with independent estates and server-calculated standings.

## Run locally

Use Node.js 20.19+ on the Node 20 line, or 22.12 and later.

```sh
npm ci
npm run dev
```

To serve the production build locally, run `npm run build` followed by `npm run preview`. Visit the production app online once so its service worker can cache it for offline use.

## Online setup

Use **Online mode** to access accounts and your competitive worlds. See [database and hosting setup](ONLINE_SETUP.md) and the [multiplayer verification report](VERIFICATION_4C.md).

## Play

Open the **Field guide** from Empire to follow construction, production, selling and reinvestment. Use **Game settings** for sound, vibration, map animation and reduced motion. These preferences stay on the device and are separate from the estate save. Construction previews show the industry, plot and remaining cash before confirmation.

[Asset sources and licenses](ASSETS.md) · [Milestone 5A verification](VERIFICATION_5A.md)

1. Start with $25,000 and five vacant plots. Opening orders pay a one-time $1,500 award for each of the first three distinct locally produced goods you ship in batches totaling 24 units. Select a plot on the pannable isometric map or in the accessible plot list. Build one of eight businesses. Logging camps and farms need electricity and cash, with no material inputs.
2. Open a business's workforce settings to choose staffing, wages, and automatic repair. A standard cycle takes 90 seconds. Low equipment condition reduces output, and work stops below 20% condition.
3. Buy and sell in Market. The NPC market has unlimited inventory. Quotes update every five minutes, with separate buy and sell prices. Businesses consume warehouse electricity before using NPC grid backup. Power plants convert coal into electricity for other sites or for sale.
4. Configure automatic buy and sell thresholds per resource. The five-minute scheduler uses available standard freight for surplus sales, then restocks within warehouse space, the configured daily budget, and the empire cash reserve. The spending day follows UTC.
5. Expand land or the logistics hub in Build. Land increases warehouse capacity, and hub tiers increase both storage and standard freight. The latest vacant parcel can be sold if the reduced warehouse still fits your stock. Finance shows borrowing terms, the repayment schedule, debt, and transaction history. If a distressed estate cannot fund recovery from available assets, bankruptcy can restart it with five plots and $8,000.

## Living economy

Open **Journal** for published market stories, upcoming announcements and seven-day price charts. Open **CEO briefing** from Empire for cash flows since the last comparable visit, site issues, loan payments and relevant market conditions. New local estates and competitive worlds have a calendar. Existing local saves keep baseline prices unless you enable the calendar from the Journal.

[5B balancing report](BALANCING_5B.md) · [5B verification](VERIFICATION_5B.md)

## Simulation rules

- Amounts are integer cents. The market midpoint ranges within 6% of its listed base. Quotes apply a 6% spread above and below that midpoint, with outward rounding.
- Cycles consume inputs, power, wages, and maintenance only when they can produce. Automatic repairs run before a funded cycle. One-time manual repairs restore full condition. Site analytics value output at the bid and inputs at replacement cost. Tracked warehouse output contributes revenue to its producing site when sold.
- Standard freight is shared across the estate and limited per resource. Automatic trades use a portion of standard capacity. Manual overflow remains available and pays higher handling fees. Routes renew at UTC midnight. Net worth includes cash, inventory after freight and booked asset resale value, less outstanding debt. Operating profit also deducts freight.
- Loans have a 2% origination fee and term-based daily interest on outstanding principal. The estate’s hard assets increase its credit limit. Daily repayments attempt to collect interest and principal from available cash. Missed amounts remain due. Bankruptcy clears debt, businesses, stock, land and trade policies, retaining the empire name and latest financial history.
- Debt, automation and production settle chronologically. The bank runs first when events tie, followed by market rules and then plot order. Actions settle due work before applying new settings or orders. A local catch-up processes the latest 24 hours of scheduled events and skips older cycles and due dates. Competitive loans still follow calendar days. Cash, stock, ledger and clocks commit together.
- The history retains 120 entries. Operating costs by site and trades with the same description are combined within each hour. Analytics retain current-site lifetime totals independently of the recent history.

## Architecture and saves

| Location | Responsibility |
| --- | --- |
| `src/domain` | Catalog, estate state, terrain ownership, and policy bounds |
| `src/simulation` | Pure timestamp settlement, transaction commands, power, workforce, banking, analytics, and ledger |
| `src/application` | Session coordination, browser clock, and save locking |
| `src/persistence` | Save validation and migration |
| `src/map` | Isometric terrain, building art, pointers and camera |
| `src/ui` | Responsive management screens |

Save version 4 adds freight usage, logistics investments, and booked construction costs. Version 3 carries forward its policies, debt and original loan rate, basis, and ownership. Version 2 retains cash, stock, plot selection, construction and the next scheduled cycle. Version 1 also migrates with its name, balance and selected plot. Missing management settings begin with standard staffing, full equipment condition, NPC backup enabled, and the starter freight tier. Unknown or malformed saves remain untouched. On supported browsers, Web Locks coordinate saves across tabs.

## Verification

| Check | Result |
| --- | --- |
| `npm test` | 130 tests passed, including disabled-baseline progression, event timing, briefing data and presentation preferences |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm run build` | Passed, including PWA assets |
| Headless Chromium, 390 px | Passed touch map selection, the opening orders, trade, and production loop, workforce settings, grid shortages, purchasing power, automated sales, repairs, analytics, freight quotes, and ledger |
| Headless Chromium, 1440 px | Passed map pan and zoom, v1–v3 save migration, land acquisition and resale, logistics upgrades, overflow freight, loans, bankruptcy recovery, and repeated and offline reloads |

The [balancing report](BALANCING.md) compares the same six portfolios from day 1 through day 365 before and after tuning. Economic parameters live in `src/domain/tuning.ts`.

## Known limitations

Timing and storage use the local browser. On browsers without Web Locks, use one active tab. Site sales attribution treats untracked inventory as sold first, followed by output from producers in plot order. Analytics estimates use current market assumptions for payback, which excludes future repair costs and does not guarantee profit. Save data stays in the browser profile and origin. Physical-device PWA installation, broad cross-browser verification and hosted load tests are future work.
