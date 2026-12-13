# Milestone 5B verification

[PR #8](https://github.com/moekaoui/empire-syndicate/pull/8) was reviewed and merged before 5B work began. The review corrected upgrade confirmation quotes that used the level-one recipe. The tested level-two logging camp now reports nine logs per cycle. The reviewed head was `915ec05`, and `main` merged at `1ddc3b7`. All 122 tests, the 11 real database checks, the approved annual report, linting, type checking, production builds and two-size browser regressions passed before merge.

## Scope and verification

- 130 Vitest tests in 18 files, 12 real Supabase integration checks, ESLint, TypeScript and both production bundles passed. The integration suite retained the authenticated 20-member workload and idempotent action checks.
- Mobile and desktop Chromium passed Journal navigation, archived articles, accessible quote data, briefing amounts and the prior gameplay flows. The competitive pass covered signup, confirmation, session renewal, lost-response recovery and cross-device progression. The solo pass covered purchase previews, upgrades, migration, concurrent tabs, capped offline production and offline PWA reload.

- The seven scheduled event types use configurable weights, durations, resource and freight modifiers and a minimum cooldown. The tests cover deterministic seeds, starting and ending boundaries, hidden events, announced changes, and published retention. Grid power, automatic orders and shipment fees use historical rates at their own execution times.
- The private calendar entropy and other players' visit records remain outside PostgREST. The local database suite exercises member-only access, cross-world separation, a rejected injected event seed, matching surprise publication across two real accounts, and exact historical electricity charges. It also verifies real briefing amounts, private reports, server timestamps and single-visit accounting.
- The Journal exposes current, announced and historical stories and seven-day sampled buy/sell charts. Historical charts have a data table. The CEO panel leaves missing financial or ranking comparisons empty and shows only actual portfolio data. No login rewards or contract mechanics were introduced.
- The existing economy report with events disabled matches the approved baseline byte for byte. See [living economy balance](BALANCING_5B.md) for active-event results.

## Screenshots

| View | Mobile | Desktop |
| --- | --- | --- |
| Journal | [390px](docs/milestone-5b/journal-mobile.png) | [1440px](docs/milestone-5b/journal-desktop.png) |
| CEO briefing | [390px](docs/milestone-5b/briefing-mobile.png) | [1440px](docs/milestone-5b/briefing-desktop.png) |

The screenshots use a disposable local estate at a fixed timestamp with a real seeded manufacturing event and cash flows calculated by the simulation.

## Limits

- Competitive notices arrive on the next snapshot or command. The API always enforces the applicable server price, including between browser refreshes. There are no push alerts or background jobs.
- The Journal shows 21 days of news and six-hour samples across the past seven days. The rank comparison requires two observed standings days and a recent latest sample. Unrecorded activity is not estimated.
- Local legacy estates can opt in without altering past prices. New competitive worlds and migrated competitive worlds start after the grace period. Production, freight and banking behavior outside active event effects follow the approved rules.
- Verification uses the real lean local Supabase stack and desktop/mobile Chromium viewports. No hosted services were provisioned. The owner-only playable preview runs solo play.

## Merge review

A failed briefing request previously waited for a tab visibility change. The client now retries an outstanding visit while visible. Successful requests stop the retry loop, and the database continues to coalesce repeat reads without moving the recorded visit boundary.
