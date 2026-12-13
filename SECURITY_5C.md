# Milestone 5C security verification

## Authority and atomicity

- Commands accept only an offer identifier and a positive integer quantity or bid in cents where relevant. PostgreSQL supplies the estate, revision, membership and timestamp. The server computes every offer, payment, deadline, penalty, ranking input and reputation change.
- The estate lock serializes inventory, cash and commitment updates. The transaction commits the snapshot, financial journal, idempotency receipt and sealed bid together. Exact retries return the original receipt. The database also serializes bid insertion against resolution and enforces one bid per member per round.
- RLS and explicit access revocation deny direct browser access to bid tables and functions. The dedicated engine role can call the narrow functions and has no direct bid-table read access. Award resolution checks current membership and ignores attempts before the database deadline. Completed rankings project the same tender decision without overwriting members' estates.
- Sealed bid amounts appear only in the bidder's private estate state. The world sees the shared catalog, rules and standings. Hosts receive no additional procurement or settlement permissions. Equal prices are ranked by reputation at submission. Exact ties use a stable draw keyed by the private per-world seed.
- Reservations remove quantities from available inventory and preserve their production provenance. They occupy warehouse space and remain part of estate valuation. Purchases from the NPC marketplace have no qualifying provenance. The same goods cannot be delivered, sold or consumed while reserved. Returned escrow becomes available again if a fulfillment fails or the player releases it.
- Deadline settlement uses the original calendar time, including when a deadline falls outside the 24-hour production window. Unsuccessful bids release bonds once. Default forfeits the remaining bond and keeps the commitment limit for that round. Bankruptcy preserves reputation and commitment history. A pending refundable bond is credited against restart funding so recovery cannot turn it into free capital.

## Verification scope

The real Auth and PostgreSQL suite tests competing simultaneous acceptances, replayed delivery receipts, duplicate shipment prevention, NPC stock rejection, protected tender rows, cross-account prices, deterministic ties, membership, and concurrency at offline recurring deadlines. The inherited tests still check 20 independent accounts, world isolation, network replay, ranking settlement and account restrictions.

Economy actions and request receipts remain in the existing trust boundary. Hosted configuration must continue to keep `competitive_private` outside PostgREST and use the dedicated engine login. Tests used the real lean local stack. Hosted routing and capacity remain unmeasured.
