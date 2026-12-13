# Milestone 4C multiplayer verification

[PR #6](https://github.com/moekaoui/empire-syndicate/pull/6) was reviewed, corrected and merged before 4C began. The fix binds pending requests to their original authenticated player and refreshes an expired token once using the same request ID. The reviewed head was `9dd4402`, and the merge on `main` was `3f79947`. Before the merge, 117 Vitest tests, 10 online checks, lint, type checking, the production build, the approved annual simulation and both browser sizes passed.

## Results

| Check | Result |
| --- | --- |
| Vitest | 119 tests in 13 files passed, including four independent rank metrics, shared positions for ties, capped production and calendar debt when ranking inactive estates. |
| Economic regression | Replayed the six approved 365-day portfolios at all eight checkpoints. The local report matched the approved Milestone 3.5 report byte for byte. The shared production, pricing, finance and persistence rules stayed in use. |
| Real Supabase integration | 11 Node tests passed using real Auth, PostgREST and PostgreSQL. Fixtures created 22 independent authenticated accounts and filled a 20-player world through simultaneous joins. The suite also verified a signed expired token, cross-device estate access using a freshly authenticated client, live same-epoch prices, ranking isolation, per-player history, host permissions, replays and concurrent settlement. |
| Desktop and mobile Chromium | 1440px and 390px passed real email confirmation and login, world creation and joining, independent world saves, host settings and invitation rotation/revocation, server-authoritative construction, the existing interactive map, synchronized quotes, standings, public empire profiles, private history charts, another device using the same account, and recovery after token expiration and a dropped committed response. |
| Single-player Chromium | The production PWA passed build and production, trade, business management, plot selection, pan/zoom/reset, save migration, the 24-hour cap, repeat reloads, concurrent tabs, and an offline reload. Competitive sessions left the existing local save isolated. |
| Tooling | ESLint, TypeScript, the local production PWA and API bundles, a same-origin configured PWA build and the Vercel function entry bundle passed. |

## Local multiplayer benchmarks

These timings are one local sample. Every HTTP request used real Auth verification and PostgreSQL. The application used a 10-connection pool on a single Node process. The cold-board scenario included 20 estates, with one returning after three simulated days.

| Workload | Result |
| --- | ---: |
| 20 simultaneous purchases | 1,288 ms total and 1,284 ms action p95 |
| 20 simultaneous builds | 741 ms total and 738 ms action p95 |
| Cold ranking calculation, 20 members | 131 ms end to end |
| Concurrent cached ranking reads, 20 members | 826 ms total |
| 20 purchases and five ranking reads immediately after cache expiry | 927 ms total and 919 ms action p95 |
| Fully expanded estate with all 11 sites over the capped 24 hours | 339 ms end to end, 10,560 scheduled cycles and 713 journal entries persisted |

The cold calculation reused the same authoritative rules without writing to another member's economy. Subsequent readers saw the same timestamp and public board, plus their own history. The inactive estate's version stayed unchanged until its owner independently settled it. Benchmark fixture data used local SQL only to age a snapshot, add a prior history sample and expire a cache entry.

## Hosting and limitations

- Verification used a lean local stack with PostgreSQL 17, GoTrue, PostgREST, Mailpit and a loopback gateway. The browser fan-out used 390px and 1440px Chromium viewports, and the full-world workload used independently authenticated HTTP clients.
- Rankings refresh on demand, at most once per minute per world under ordinary use. A changed roster invalidates the cache. Charts show up to 90 UTC days with recorded snapshots, so quiet days can be missing. Viewing ranks does not save economic progress for inactive players. Operating profit and revenue reflect the current estate since its last recovery, while the chart retains earlier samples.
- The measurements do not establish hosted capacity. Multiple full worlds refreshing together, 20 fully expanded estates each catching up at once, hosted database connection limits, cold starts, SMTP delivery and regional latency remain unmeasured. The Vercel/Supabase sizing guidance starts with a small per-instance pool; validate total connections and function limits before wider access.
- A local preview is available by following the setup guide. Hosting was left unprovisioned, and work stopped at Milestone 4C.

See the [security report](SECURITY_4C.md) and [local and hosted setup instructions](ONLINE_SETUP.md).

## Merge review

Recovered commands now request a fresh estate immediately after acknowledging the original receipt. That covers a receipt from an older market epoch or an estate already changed on another device. The original request ID is used for the retry, and the refresh is a separate authenticated read with no user action.
