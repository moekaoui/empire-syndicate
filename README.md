# Empire Syndicate

Empire Syndicate is a mobile-first industrial empire game. Milestone 3 adds advanced management to the single-player economy.

## Run locally

Use Node.js 20.19+ on the Node 20 line, or 22.12 and later.

```sh
npm ci
npm run dev
```

To serve the production build locally, run `npm run build` followed by `npm run preview`. Visit the production app online once so its service worker can cache it for offline use.

## Play

1. Start with $25,000 and five vacant plots. Select a plot on the pannable isometric map or in the accessible plot list. Build one of eight businesses. Logging camps and farms need electricity and cash, with no material inputs.
2. Open a business's workforce settings to choose staffing, wages, and automatic repair. A standard cycle takes 90 seconds. Low equipment condition reduces output, and work stops below 20% condition.
3. Buy and sell in Market. The NPC market has unlimited inventory. Quotes update every five minutes, with separate buy and sell prices. Businesses consume warehouse electricity before using NPC grid backup. Power plants convert coal into electricity for other sites or for sale.
4. Configure automatic buy and sell thresholds per resource. The five-minute scheduler sells surplus first, then restocks within warehouse space, the configured daily budget, and the empire cash reserve. The spending day follows UTC.
5. Buy the next expansion in Build. Each new plot increases warehouse capacity by 100 units. Expand with cash or borrow in Finance, which also shows the repayment schedule, debt, and transaction history. If a distressed estate cannot fund recovery from available assets, bankruptcy can restart it with five plots and $8,000.

## Simulation rules

- Amounts are integer cents. The market midpoint ranges within 6% of its listed base. Quotes apply a 6% spread above and below that midpoint, with outward rounding.
- Cycles consume inputs, power, wages, and maintenance only when they can produce. Automatic repairs run before a funded cycle. One-time manual repairs restore full condition. Site analytics value output at the bid and inputs at replacement cost. Tracked warehouse output contributes revenue to its producing site when sold.
- Net worth is cash, inventory at bid, land and building resale value, less principal and accrued interest. Operating profit deducts resource purchases and operating costs from sales, with capital and banking tracked separately.
- Loans have a 2% origination fee and 1% daily simple interest on outstanding principal. Daily repayments attempt to collect interest and principal from available cash. Missed amounts remain due. Bankruptcy clears debt, businesses, stock, land and trade policies, retaining the empire name and latest financial history.
- Debt, automation and production settle chronologically. The bank runs first when events tie, followed by market rules and then plot order. Actions settle due work before applying new settings or orders. A single catch-up processes the latest 24 hours of scheduled events. Old cycles and old due events outside that window are skipped. Cash, stock, ledger and clocks commit in the same local save.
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

Save version 3 adds advanced settings, analytics, debt and ownership. Version 2 retains cash, stock, plot selection, construction and the next scheduled cycle. Version 1 also migrates with its name, balance and selected plot. New fields begin with standard staffing, full equipment condition and NPC backup enabled. Unknown or malformed saves remain untouched. On supported browsers, Web Locks coordinate saves across tabs.

## Verification

| Check | Result |
| --- | --- |
| `npm test` | 86 tests passed, including all original gameplay behaviors, both legacy save formats, and the new economy |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm run build` | Passed, including PWA assets |
| Headless Chromium, 390 px | Passed touch map selection, the opening trade and production loop, workforce settings, grid shortages, purchasing power, automated sales, repairs, analytics, and ledger |
| Headless Chromium, 1440 px | Passed map pan and zoom, v1 and v2 save migration, land acquisition, internal power, loans, bankruptcy recovery, and repeated and offline reloads |

The [balancing report](BALANCING.md) records the 24-hour, 7-day, and 30-day runs, their tuning changes and remaining risks.

## Known limitations

Timing and storage use the local browser. On browsers without Web Locks, use one active tab. Site sales attribution treats untracked inventory as sold first, followed by output from producers in plot order. Analytics estimates use current market assumptions for payback, which excludes future repair costs and does not guarantee profit. Save data stays in the browser profile and origin. Multiplayer, physical-device PWA installation and broad cross-browser verification are future work.
