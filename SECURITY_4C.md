# Milestone 4C security review

## Authentication and isolation

Both competitive endpoints verify the bearer token through Supabase Auth. They pass only the verified account ID into PostgreSQL. The database rechecks world membership before reading a cached board, loading estate inputs or returning history. Requests from unauthenticated accounts, expired tokens and valid accounts outside the tested world were denied. Requests with injected actor, timestamp, price or balance fields were rejected.

The browser's session recovery is scoped to the authenticated player and world. After a 401 it renews the session once and retries with the same action and request ID. A change of account prevents that retry. At the database boundary, each economic action takes an estate lock and stores its digest and receipt atomically with any progression. A replay returns the original result. A conflicting payload with the same ID fails. Chromium verified a successful retry after the browser lost a response to a committed purchase.

## What a world member can see

The standings expose the member identifier used by the roster, in-game display and empire names, host status, plot and site counts, and the ranked net worth, operating profit and revenue aggregates. Membership is necessary to get another member's aggregate standings. The requester can also read their own daily aggregate history. Hosted account email addresses, access and refresh tokens, exact cash, debt terms, bank and trading entries, detailed inventory and invoices remain outside the board response.

Ranking inputs and stored history live in `competitive_private`. Clients have no SELECT access to ranking history or EXECUTE access to the private lock and publication functions. The dedicated service login is limited to the economy and ranking RPCs and has no direct table grants. This service is a trusted boundary. Secure its database login and restrict the operator access that can manage the service. Neither the frontend nor the HTTP handler needs a service-role key.

## What a host can change

Hosts may name their world, set capacity within the current roster and the 20-player limit, and revoke or regenerate invitation codes. They cannot remove progress, hand out starting cash, change the seed, edit another estate or enter ranking scores. Database RPCs validate host identity and take the admission row lock. Integration tests exercised unauthorized changes and revocations, a capacity below the roster, old-code rejection after revocation and continued access for existing members.

A leaderboard refresh uses server time and the existing ruleset. It calculates a read-only settlement projection for each estate and writes only the leaderboard and daily history. The offline production cap and calendar debt apply even when players are inactive. Viewing or refreshing standings cannot advance another player's stored clock or credit cash.

## Operational limits

The verified environment used real Auth and PostgreSQL on loopback. Hosted TLS, SMTP, regional latency, connection budgets, infrastructure rate limiting and abuse detection need environment-specific verification. Keep the private schema out of PostgREST and use protected deployments and separate environment credentials where appropriate. See [hosted setup](ONLINE_SETUP.md) and [verification and benchmarks](VERIFICATION_4C.md).
