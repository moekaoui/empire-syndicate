# Milestone 5C verification

Milestone 5B was reviewed and merged in [PR #9](https://github.com/moekaoui/empire-syndicate/pull/9) after fixing retry of a CEO briefing interrupted by a network failure. The follow-up branch adds optional NPC procurement to competitive worlds with one or more members and leaves device-local play available.

## Gameplay

- Regional supply orders are independently available to every eligible estate. Industrial and strategic orders open at reputation 6 and 20. Reputation-zero orders remain available after defaults.
- Regional sealed tenders allow one award per world round. The published NPC ceiling gives a sole eligible bidder a meaningful choice without simulated human rivals. Each bidder sees their own result.
- Standing agreements pay on two scheduled tranches. Players can reserve inventory, release it, or ship portions of a tranche. A full reserved tranche ships at its deadline, including while offline. Each complete tranche earns its own payment and refunds its own bond share. A partial tranche remains unpaid if the deadline is missed.
- The Syndicate Journal publishes live offers and event links. The CEO briefing reports the caller's own deadlines and opportunities. The finances view shows contract proceeds, handling, and forfeitures.
- Company cash, inventory, reputation, and deadline progression on the competitive server persist across sessions and devices.

## Review artifacts

- [Mobile procurement screenshot](docs/milestone-5c/contracts-mobile.png)
- [Desktop procurement screenshot](docs/milestone-5c/contracts-desktop.png)
- [Database setup](ONLINE_SETUP.md#corporate-procurement)
- [Security verification](SECURITY_5C.md)
- [Economic balancing](BALANCING_5C.md)

## Known limitations

- An estate may hold one procurement commitment per four-day round. An agreement can remain active into the next round and prevent a second simultaneous contract.
- The catalog turns over on a four-day cadence and uses the event in effect at the round opening. The posted price and terms stay fixed even if market conditions change mid-round. Production estimates use current staffing, power and input quotes.
- Inventory reservation is deliberate. Automatic NPC sales and internal processes can continue to use unreserved stock. Completing the first installment early allows the second stock reservation immediately, while its shipment window opens after the first deadline.
- Tender resolution and standings are demand-driven. A quiet world can show an older chart until the next request. Closing rules and subsequent due dates still use historical server timestamps. Bidder identities and rival bid amounts stay confidential in the interface.
- Competitive browser checks used a real local Supabase stack. The private Cloud preview serves the device-local build. A playable competitive preview requires the real Auth, database, and economy service described in the setup guide.

## Commands and observations

| Check | Result |
| --- | --- |
| `npm test` | 137 tests passed across 20 files. |
| `npm run test:online` | 16 tests passed using real local Supabase Auth, PostgREST, PostgreSQL and the economy API. Includes the prior 20-member case. |
| `npm run lint`, `npm run typecheck`, `npm run build`, `git diff --check` | Passed. |
| Approved progression replay | Contracts-disabled 365-day output matched the approved 5B baseline byte for byte. |
| Procurement balancing | Eight paired 365-day runs completed. World net-worth changes ranged from −0.04% to +1.01%. |
| Authenticated Chromium at 390×844 and 1440×900 | Passed separate-account authentication and world management, competitive Pixi rendering, procurement acceptance, Journal and briefing links, shared quotes, stranded network retries, standings and cross-device state. |
| Single-player Chromium at 390×844 and 1440×900 | Passed construction, upgrades, production, trade, map navigation and selection, save migration, the offline cap and offline PWA reload. The first run displayed the same offline notice in both simultaneous tabs. The rerun displayed it once and confirmed a single saved settlement. |

On the lean local stack, the 11-plot settlement persisted 720 events in about 531 ms. The 20-member standings calculation took about 447 ms cold and 1.04 seconds for 20 concurrent cached reads. These wall-clock samples were taken alongside simulation and browser work on the same shared machine. They describe this local run.

## PR #10 concurrent-tab review

The browser's save lock serialized functions, while separate Chromium renderers could still read an old `localStorage` snapshot. Both renderers could independently compute the same offline interval and show its notice. Browser saves now settle from one IndexedDB read/write transaction. The previous key seeds existing saves and remains a compatibility mirror. The UI publishes a catch-up notice only after the transaction completes. Web Locks provide the previous fallback when IndexedDB cannot open.

`scripts/test-offline-tabs.mjs` forces one renderer to read the original browser storage value throughout a concurrent return and reload. At 390px and 1440px the fixed build displayed exactly one catch-up notice, committed 498 logs and 83 cycles of wages once, and showed no repeat notice or reward after simultaneous reload. The existing mobile, desktop, PWA and authenticated procurement gameplay checks also passed. Review verification passed 137 Vitest tests, 16 real database tests, lint, type checks and the production build.
