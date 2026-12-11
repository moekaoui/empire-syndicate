# Milestone 4B verification

[PR #5](https://github.com/moekaoui/empire-syndicate/pull/5) was reviewed and merged before 4B work began. The review fixed the concurrent join path by creating a world row version at admission. A join holding a stale snapshot under stricter transaction isolation must retry, preserving the capacity check. PR #5 passed 113 unit/regression tests, six lobby integration checks, lint, type checking, the production build and 390px and 1440px browser checks before merge. The resulting `main` commit was `0926bdc`.

## Authority and security

| Boundary | Verification |
| --- | --- |
| Identity and isolation | The service verifies real Supabase Auth bearer tokens and takes the actor from the verified user. PostgreSQL checks membership and locks only that actor's estate. Tests check anonymous and invalid tokens, an outsider, a member of another world, and a member attempting to supply another player's ID. |
| Browser and service permissions | Authenticated browsers can read member-visible data through RLS. Direct writes and access to private state are denied. The dedicated service role has execution rights on its two transaction functions. Tests verify its lack of direct table reads and writes, as well as the browser roles' lack of access to those functions. |
| Command validation | The strict request schema rejects balances, prices, timestamps, net worth, inventory and owner overrides. Affordability, warehouses, recipes, lending, staffing, construction, freight and automation use the existing integer-cent engine. The price limit is a user constraint on the server quote. |
| Retry and concurrency | Matching request IDs and normalized payloads replay the exact stored result. A different payload with that ID returns 409. Simultaneous purchases cannot spend the same cash, duplicate construction cannot build twice, and simultaneous reconnects settle a single offline window. A browser purchase committed just before its connection dropped and succeeded on retry with a single inventory credit. |
| Opening awards | The server tracks origin and accepts only eligible shipments of produced stock. SQL checks the number and amount of new journal awards against newly inserted claim rows. Replayed and concurrent sales, bought stock, and recovery preserve single-claim semantics. The integration fixture also attempts a duplicate credit at the database boundary and verifies rollback. |
| Lending and distress | Competing loans, origination fees, full repayment and simultaneous recovery were exercised. Competitive debt installments follow the calendar across gaps while production stays capped at 24 hours. Recovery clears the estate and preserves existing opening claims. |
| History | State, projected cash and net worth, owned plots, receipts, opening claims and raw financial events commit atomically. The UI reads its recent journal from the authoritative snapshot. |

## Regression and browser checks

- Vitest covered 117 tests across 12 files, including the full 365-day progression suite, strict request validation, shared-engine equivalence and a fully expanded estate.
- All 10 tests in the real Supabase suite passed, covering the lobby and economy with a 20-player join race, authenticated API requests, concurrent transactions, replay and rollback.
- ESLint, TypeScript, a local-only production PWA build, a public-key-configured PWA build and the production API bundle passed.
- Chromium at 390px and 1440px covered local construction, input shortages, buying, production, selling, finance, pause, upgrades, reload and demolition. It also checked migrations, map pan/zoom/reset and plot selection, the 24-hour offline cap, repeat reloads, concurrent local tabs and an offline PWA reload.
- Competitive Chromium checks covered actual email confirmation, login/logout, profiles, invite rotation, realm isolation, PixiJS map rendering, construction, a committed purchase with a dropped response and successful retry, selling, financial history, and reload. The preexisting local save remained separate.

## Performance

The pure engine processed 10,560 scheduled site cycles across 11 fully expanded level-10 sites in **340.8 ms** in one measured run. The scenario started seven days behind and applied the 24-hour window. It completed 552 cycles and recorded 720 financial events with automated trade and freight limits enabled. Inventory and production constraints blocked the remaining 10,008 cycles. The HTTP integration scenario processed the same 10,560 scheduled cycles and persisted 728 events in **133.1 ms** end to end. The integration test enforces a five-second budget. These are local samples and do not establish hosted concurrency or throughput.

## Balance comparison

The six approved portfolios and all eight checkpoints produced a byte-for-byte match with the finalized Milestone 3.5 report when run in local mode. The starting cash, upgrade tables, 90-second cycles, offline production window and freight values are unchanged. A separate 365-day run used competitive market seed 73 and calendar debt. Net worth is shown in rounded dollars.

| Profile | Day 30 approved local | Day 30 competitive | Day 365 approved local | Day 365 competitive |
| --- | ---: | ---: | ---: | ---: |
| Casual | $374,601 | $374,763 | $4,406,289 | $4,406,805 |
| Active | $423,901 | $424,675 | $11,085,123 | $11,079,301 |
| Optimized | $376,129 | $375,293 | $10,705,118 | $10,698,881 |
| Passive | $173,562 | $174,572 | $1,807,472 | $1,806,993 |
| Debt-heavy | $373,512 | $373,638 | $9,140,591 | $9,137,340 |
| Diversified | $401,072 | $401,312 | $13,553,354 | $13,548,846 |

The largest absolute day-365 difference was about 0.06%. This sample exercises a single seeded price path. The integration test separately verifies same-world price seeding and isolated progression.

```sh
EMPIRE_PROGRESSION_REPORT=/tmp/empire-local.json \
EMPIRE_COMPETITIVE_PROGRESSION_REPORT=/tmp/empire-competitive.json \
npm test -- src/simulation/progression.test.ts
```

## Environment and limitations

- The lean local stack used GoTrue 2.199.0, PostgREST 16.6, PostgreSQL 17.12 and Mailpit. It used a loopback HTTP gateway and local database forwarding. The browser and API used real Auth, PostgreSQL and versioned migrations. Hosted TLS, pooled connection behavior, email delivery, geographic latency, infrastructure rate limits and observability were outside the local checks.
- World settlements run when players connect, refresh or act. The full journal and action receipts are retained in the database. The game shows recent history and has no older-history pagination, retention policy or receipt compaction yet. Capacity testing covered world admission and per-estate settlement, with hosted multiworld load testing pending.
- Service reachability and auth are required for competitive actions. A pending action is retained in the tab's session storage when available. Local play continues independently through its existing save.
- Rankings, inter-player trading, and Milestone 4C are outside this release. The tested services ran locally. See [ONLINE_SETUP.md](ONLINE_SETUP.md) to run them.

## Merge review

The review fixed a session boundary in the competitive browser client. When Auth rejects an access token, the client refreshes the session once and resends the same command with the same request ID. Both the initial request and retry require the authenticated user to match the estate screen's player. This prevents an unresolved intent from crossing accounts if the session changes while the screen is open.
