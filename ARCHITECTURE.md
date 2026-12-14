# Technical architecture
React + TypeScript UI, PixiJS map, Vite build tooling (proposed), Supabase Auth and PostgreSQL backend, Vercel hosting, PWA manifest and service worker; Capacitor later.
Separate pure economic simulation from UI and persistence. Suggested modules: domain, simulation, application, UI, map, persistence. Initial local prototype uses a versioned local save; never use local balances as multiplayer authority.
Proposed database entities: worlds, memberships, empires, plots, buildings, inventories, market price epochs, loans, ledger entries and action receipts. World membership and empire ownership enforced by RLS; privileged mutations through validated transactional RPCs. Use server time, row locks, idempotency keys, fixed-point money and explicit rounding. Shared prices derived from world seed and server epoch within configured bounds. Offline settlement advances from last settled timestamp at most 24 hours, atomically with actions; no double claims. Define deterministic ordering and shortage behavior. Never expose service-role credentials.
Test conservation of inventory, affordability, production constraints, offline caps, duplicate actions, concurrent mutations, world isolation and ranking accuracy. Use migrations and generated types. No external provisioning or deployment until approved.

## Milestone 4A transaction boundary

- Supabase Auth establishes player identity. Lobby RPCs derive the actor from `auth.uid()` and accept names, capacity, or an invitation code. Authoritative balances, plots, owner IDs, ruleset IDs, and timestamps come from PostgreSQL.
- Public tables expose the authenticated player's own profile and estate, with worlds and rosters restricted to members. Browser roles have no direct table writes. Definer RPCs use qualified relations and a fixed search path. Invite digests, starter presets, opening-order claims, and action receipts live in the non-API `competitive_private` schema.
- A host and initial estate are created in one transaction. Joining and rotating an invitation lock the same world row. A joining request rechecks the digest and server expiry after acquiring the lock, then checks capacity and creates the membership, estate, and plots atomically. A valid rejoin returns the existing world.

## Milestone 4B authoritative economy

- The browser submits intents to the Node.js economy service. The service verifies the Supabase access token with Auth. PostgreSQL rechecks membership and locks that player's estate in the requested world. The service's dedicated database role can execute only the two private economy functions involved in the transaction.
- The service loads the estate snapshot and revision, world seed, ruleset and time from PostgreSQL. It runs the same deterministic TypeScript engine used by local play. Settlement and mutations use integer cents, and the server derives prices for the current world epoch. User-entered price constraints bound a transaction at the authoritative quote.
- The PostgreSQL transaction keeps the estate lock through simulation and commit. The revision, state, public projection, financial events, opening-order claims and optional command receipt commit together. Matching request IDs and canonical action digests replay the stored result. A conflicting payload returns HTTP 409. A read-only command uses the same settlement lock and cursor.
- The last 24 hours can generate competitive production and automated trades. Loan installments continue over elapsed calendar time, with unpaid interest calculated on outstanding principal. Local settlement and save migration keep their previous rules. Recovery preserves world seed, historical events and opening claims.
- The browser only caches an unresolved intent and its ID in session storage. The interactive competitive estate renders the last confirmed server snapshot, including while disconnected. Auth and lobby remain separate from local saves and the economy API. Each competitive estate runs independently of the others.

## Milestone 4C competitive standings

- A ranking request authenticates as a world member. A shared database cache lets browsers reuse one calculation per world for up to a minute. Cache misses lock admission and read all estate rows under shared locks, then choose a single PostgreSQL timestamp for every participant. The ranking service projects the same validated settlement rules at that timestamp, including calendar debt and the 24-hour production cap.
- A ranking calculation never commits economic state, claim rows or transactions for another player. It writes only the allowlisted aggregate standings and per-player daily samples. An inactive player sees the ordinary catch-up at their next game request regardless of how often other members refresh standings.
- Ranks compare net worth, operating profit, revenue or built sites, with shared positions for ties. Public profiles show only member display names, estate names and rank aggregates inside the world. The API only returns the requesting member's history samples. World hosts can name the world, change capacity within valid roster limits and revoke or regenerate invitations without any authority over estates.
- The same authenticated HTTP handler serves the local Node process and the Vercel function. Vercel routes competitive requests on the application origin. Only the server receives the dedicated PostgreSQL connection string.

## Milestone 5B living economy

- A private PostgreSQL calendar row stores each competitive world's activation timestamp and independent entropy. The economy service derives the version-one schedule by HMAC. Identical world and server epoch inputs yield identical results. The public market seed continues to drive the original base fluctuation. It provides no information about the private event seed.
- The authenticated application publishes only events whose announcement timestamp has passed. Prices, grid purchases, freight fees, automated trades and ranking valuations all query the same calendar at the simulated event timestamp. The 24-hour production window and calendar debt remain in place. The persistence adapter removes the temporary calendar projection from saved economic states.
- Announced resource changes ramp in and all resource changes ease toward baseline before expiration. Surprise starts may move a quote immediately. Slot spacing and maximum event durations prevent stacked modifiers. Standard freight allowances and unlimited NPC availability remain in effect.
- The Journal reads published events and derives historical price samples from the shared quote function. Competitive visits request a personal briefing only after authoritative settlement. PostgreSQL measures journal revisions since the prior visit and returns ranks only when two observed daily samples are comparable. Briefings within a short window reuse the original report.
- Local saves may store their own event seed and activation time. Existing saves without these fields continue on baseline prices until the player enables the calendar from the Journal. Calendar internals and visit summaries for rival empires remain private.

## Corporate procurement

Competitive world rounds open on a PostgreSQL-owned epoch. The service derives the catalog from the world seed and the active economic event at each round's opening. The catalog remains fixed until the next round. TypeScript owns catalog values and fulfillment rules. The migration's round length and bid window must change with their TypeScript counterparts in a future ruleset revision.

Estate commands post an integer-cent performance bond, move estate-produced inventory into contract escrow, and update delivery and reputation under the existing estate row lock. Escrow occupies warehouse space and is unavailable to trades, recipes and electricity. Net worth includes reserved goods and refundable bonds. Borrowing and bankruptcy use immediately liquid resources. Recent private events feed the CEO briefing and finance history.

PostgreSQL stores sealed bids in a private schema. A tender row lock serializes submissions against awards. The final ordering uses lowest price, highest reputation at submission, then a stable draw keyed by the private world seed. The browser sees its own bid and award status. It has zero SQL privileges on bid rows and tender functions.

Settlement runs obligations at historical timestamps, including before the production cutoff. An already reserved shipment can clear while the player is away. The server creates no production outside the normal 24-hour catch-up window. Rankings project the same contracts at a shared cutoff without writing another player's estate. Tender decisions can be finalized on demand through either path.

## Private alpha

The deployment uses two access boundaries. Vercel protects the Preview itself. Supabase requires confirmed accounts whose email appears in an owner-managed table. Restrictive RLS gates direct reads and the lobby RPCs gate mutations. Private economic RPCs independently enforce the gate, including after an application rollback. Account approval and world membership are separate permissions. The owner can pause database access without deleting the allowlist.

Every competitive HTTP request uses Auth verification and a separate PostgreSQL admission transaction, with per-account windows shared by warm instances. The economy still owns its existing transaction and idempotency receipts. Feedback has an independent private table and idempotent IDs. Logs contain request references, endpoint classifications, timings and statuses. The PWA keeps its shell available offline and never substitutes that shell for API replies.

The device-local save uses an IndexedDB transaction for cross-tab settlement. The previous localStorage key remains a migration source and compatibility mirror. Only one committed return transaction emits the offline catch-up notice.
