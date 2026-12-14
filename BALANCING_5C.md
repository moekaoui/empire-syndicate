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

## Seeded outcomes

| World size | Day 1 change | Day 7 change | Day 30 change | Day 90 change | Day 365 change | Completed | Defaults | Tender awards / bids |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | +0.25% | +0.43% | +0.83% | +0.93% | +0.96% | 184 | 0 | 0 / 0 |
| 2 | +0.13% | +0.19% | +0.26% | +0.45% | +0.43% | 269 | 1 | 86 / 88 |
| 5 | +0.19% | +0.05% | +0.10% | +0.16% | +0.03% | 633 | 181 | 86 / 88 |
| 20 | +0.18% | +0.07% | +0.06% | +0.06% | -0.03% | 2277 | 721 | 86 / 352 |

Net-worth changes compare total estate value against the paired no-procurement runs across both seeds. Awards count tenders resolved by a player visit by day 365. Bids near the final checkpoint can still be pending.

| Strategy | Avg. day 365 net worth without / with | Completed | Default rate | Median reputation | Net contract cash per estate | Estimated premium per estate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Standard | $719,526 / $726,518 | 1288 | 0.0% | 100 | $54,773 | $6,991 |
| Tender | $1,628,697 / $1,630,222 | 255 | 1.2% | 50 | $35,206 | $4,449 |
| Recurring | $813,242 / $810,963 | 910 | 0.0% | 100 | $113,857 | $12,607 |
| Diversified | $767,368 / $771,764 | 910 | 0.0% | 100 | $129,879 | $14,197 |
| Passive | $256,067 / $244,901 | 0 | 100.0% | 0 | −$11,166 | −$11,166 |

Net contract cash includes payments less handling and forfeitures. Estimated premium also subtracts the NPC quote for stock when reserved. That estimate is conservative when unused escrow is returned and sold later. The net-worth comparison captures production costs, reinvestment, missed visits and contract outcomes together.

The eight paired worlds had a day-365 net-worth change between -0.04% and +1.01%.


- Standard supply added about $7,000 per estate over a year in the modeled logging and farming portfolios. Estates could participate immediately at reputation zero.
- Recurring agreements earned the largest regular cash receipts, while that policy finished about $2,300 below its paired baseline. Reserved inventory and payout timing can delay reinvestment even when a delivery looks profitable on its own.
- The 20-player worlds produced 86 resolved awards from 352 bids. The smaller worlds with one bidding specialist produced the same number of awards with far fewer losing commitments. Database cases independently verified price, reputation and tie order.
- The passive stress policy accepted available contracts and left them unreserved. It earned no procurement cash and paid about $11,200 in forfeitures per estate. Skipping procurement avoids those losses altogether.
- No portfolio's contracts produced runaway growth in these seeds. Reserve eligibility, bonds and the round limit provide useful protections. The reputation cap was reachable for regular suppliers in these portfolios, so future procurement tiers should test whether another reputation unlock adds a decision before raising the cap.

## Private alpha playtesting priorities

Keep the existing provisional cadence and payouts during the first human playtests. Track offers seen, acceptance, completion and default by type and world size. Compare realized proceeds after handling, forfeitures and production against the NPC sale alternative and note reinvestment delayed by held stock. Ask testers what caused them to skip a contract or lose a delivery. Include new players and players who choose standard production and trade without procurement. Revisit frequency or profitability only once the observations explain the friction.
