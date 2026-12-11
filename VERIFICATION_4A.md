# Milestone 4A verification

Started from the approved Milestone 3.5 merge at `d523bf0`. The local simulation, tuning, save format, and opening-order behavior were carried forward intact.

| Check | Result |
| --- | --- |
| Unit and regression tests | 113 passed, including all 102 existing tests and 11 public-key and endpoint configuration tests |
| 365-day balance replay | Passed. The six-profile report matched the approved Milestone 3.5 run byte for byte. |
| Real Supabase API integration | 6 passed, including the suite wrapper. Exercised email confirmation, password login and logout, profile isolation, private-world visibility, initial estates, invalid and expired codes, owner-only rotation, unauthorized writes, reward constraints, and save-upload rejection. |
| Concurrent membership | Four simultaneous replays by one player produced one member estate. Twenty-one concurrent applicants for nineteen remaining slots produced exactly 20 memberships, 20 empires, and 100 starter plots. |
| Chromium, 390 px and 1440 px | Passed actual browser signup with PKCE email confirmation, sign-in and sign-out, profiles, world creation, rotation and joining, separate estates, persisted sessions, and local-save isolation. |
| Single-player production build | Passed the existing mobile and desktop trade, construction, map, migration, offline PWA, and duplicate-settlement regression checks with Supabase settings empty. |
| Lint, typecheck, and production build | Passed. A separate build rejected a synthetic privileged key before bundling. |
| Database type contract | Generated from the migrated PostgreSQL `public` schema using Supabase CLI. |

The full Supabase CLI stack could not unpack its PostgreSQL image on this Cloud executor because the rootless Docker filesystem ran out of space. Verification used a smaller, disposable local stack with PostgreSQL 17.12, official Supabase Auth v2.199.0, PostgREST v16.6, and Mailpit v1.31.3. A loopback-only gateway routed the standard Auth and REST paths. Both checked-in migrations were applied through PostgreSQL. The test suite used real email confirmations and signed user sessions, with no hosted infrastructure or administrative frontend keys.

The foundation has no competitive production, market, debt, rankings, or reward-claim API. The private claim table caps slots and prevents duplicate products. Qualification and atomic crediting belong to the later authoritative transaction. For environment configuration, test commands, and approved-host prerequisites, see [ONLINE_SETUP.md](ONLINE_SETUP.md).
