# Milestone 5C procurement balance

The approved economy remains the baseline. The existing 365-day progression output with procurement disabled matched the approved Milestone 5B output byte for byte. Starting capital is $25,000, production cycles are 90 seconds, and offline production remains capped at 24 hours.

## Terms that bound growth

| Mechanic | Provisional tuning |
| --- | --- |
| Contract access | One commitment per estate per four-day round. Standard orders stay available at zero reputation. |
| Standard supply | 36 logs or 40 grain at entry. Rotating orders of 96 and 144 units open at reputation 6 and 20. |
| Sealed tender | One 64-unit award per world, 36-hour bidding, posted NPC price bounds. Lowest qualifying price wins, then higher reputation, then a private stable draw. |
| Standing agreements | Two 44-unit deliveries, each due after 48 hours. |
| Payment | 4% handling. A completed tranche earns the agreed price and releases its proportional 20% bond. An incomplete tranche earns no payment and forfeits the remaining bond. |
| Event effects | The demand signal adjusts posted contract prices by at most four percentage points. Existing terms never reprice. |
| Reputation | Completions earn two to four points, defaults cost two, and the scale stays between 0 and 100. |

Only output made at an estate qualifies. NPC purchases remain unlimited and can feed normal production. The contract premium therefore rewards producing, reserving and delivering goods. Losing a tender returns the bond and consumes the round commitment. A player can decline procurement whenever the spot market or liquidity makes it a poor choice.

## Method

The seeded annual study compared the same estate portfolios with and without procurement in worlds of 1, 2, 5 and 20 players. Both runs used living economic events and the real production, freight, construction, upgrade, escrow and settlement logic. Standard suppliers checked immediate spot alternatives. Standing suppliers chose repeat orders. Tender specialists bid within posted bounds, while diversified operators could accept larger orders after earning reputation. Passive operators visited every third day and deliberately left commitments unmanaged to measure default exposure. The other schedules visited once per day with different hours, matching opportunities and consumption timing.

Net worth checkpoints were collected on days 1, 7, 30, 90 and 365. The modeled bid ordering matches the database criteria, while the study's synthetic identities use their own seeded tie keys. The real database tests separately exercise the production tie breaker. This study uses modest portfolios of up to four plots and level-five upgrades, so its absolute cash balances represent these management policies. The approved progression replay separately covers the broader Milestone 3.5 growth paths. No real player behavior or hosted performance is inferred from the model.

To reproduce the study:

```sh
EMPIRE_PROCUREMENT_REPORT=/tmp/procurement.json npx vitest run src/simulation/procurementBalance.test.ts
```
