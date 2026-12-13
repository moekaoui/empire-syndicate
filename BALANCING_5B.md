# Milestone 5B living economy balance

## Configuration

The version-one calendar uses 36-hour slots and a seven-hour minimum quiet period between events. The categories occupy 6,880 of 10,000 weighted outcomes per slot. Starts are jittered by five-minute epochs and each world has private independent entropy. A new calendar opens after 12 hours. There is at most one economically active event at a time. Resource effects are bounded at 13% and freight fee increases at 23%. NPC stock remains unlimited. Market participants cannot move prices.

Construction and manufacturing booms lift industrial inputs and material bids. Agricultural surpluses, recessions and energy expansion soften selected quotes. An energy crisis raises grid purchase costs and fuel prices, while a freight disruption changes fees without reducing shipping allowances. These effects expire. Announced resource impacts build gradually over the first hour. All resource impacts ease back before expiration, limiting predictable short-horizon flips. A surprise may still change the first active quote immediately.

## Method

The annual experiment repeats the six approved portfolios using the existing login cadence, industry sequences, reinvestment, opening orders, cash reserves, shipping budgets and financing. The comparison runs three private event seeds and an events-disabled control with the same public price seed and competitive calendar debt policy. All portfolios begin with $25,000. Cycles stay at 90 seconds and offline production stays capped at 24 hours. These are simulated strategies, with no event-specific policy optimization or fixed prediction of live results.

Volatility measures the standard deviation of daily net-worth percentage changes between observed simulation checkpoints. It includes genuine idle days and normal investment decisions. Bankruptcy frequency uses recorded estate recoveries. The resale probe compares an immediate resell and a buy/sell across the first and last event epoch. The boundary probe deducts standard freight per unit and reports surprise starts separately from boundaries already knowable through publication.

```sh
EMPIRE_LIVING_REPORT=/tmp/living-economy.json npm test -- src/simulation/livingBalance.test.ts
EMPIRE_PROGRESSION_REPORT=/tmp/events-disabled.json npm test -- src/simulation/progression.test.ts
```

## Results

Each cell shows the events-disabled control followed by the minimum and maximum across the three event seeds. Values are rounded net worth.

| Portfolio | Day 1 | Day 7 | Day 30 | Day 90 | Day 365 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Casual | $30,772 / $30,772 | $80,553 / $80,259–$81,337 | $374,763 / $372,659–$375,742 | $1,092,347 / $1,088,053–$1,096,882 | $4,406,805 / $4,405,690–$4,417,786 |
| Active | $30,590 / $30,590–$30,645 | $88,477 / $86,831–$89,191 | $424,675 / $354,061–$422,633 | $1,556,162 / $1,553,532–$1,574,088 | $11,079,301 / $11,106,516–$11,127,541 |
| Optimized | $32,311 / $32,311–$32,329 | $103,091 / $101,335–$103,051 | $375,293 / $372,417–$380,607 | $1,173,577 / $1,172,666–$1,177,325 | $10,698,881 / $10,727,004–$10,739,124 |
| Passive | $26,471 / $26,471 | $56,443 / $55,713–$56,443 | $174,572 / $173,838–$175,053 | $469,059 / $468,293–$469,169 | $1,806,993 / $1,804,439–$1,805,457 |
| Debt-heavy | $24,607 / $24,607–$24,900 | $67,362 / $65,728–$68,005 | $373,638 / $370,982–$379,418 | $1,348,293 / $1,348,019–$1,365,191 | $9,137,340 / $9,148,965–$9,180,915 |
| Diversified | $36,209 / $36,209–$36,249 | $105,571 / $103,899–$105,408 | $401,312 / $395,903–$406,895 | $1,806,886 / $1,798,623–$1,837,369 | $13,548,846 / $13,558,675–$13,608,764 |

| Portfolio | Daily volatility, control | Daily volatility, events enabled |
| --- | ---: | ---: |
| Casual | 3.76% | 3.71%–3.77% |
| Active | 4.23% | 4.21%–4.22% |
| Optimized | 4.65% | 4.63%–4.64% |
| Passive | 4.34% | 4.31%–4.34% |
| Debt-heavy | 4.48% | 4.40%–4.47% |
| Diversified | 3.93% | 3.90%–3.94% |

- The three seeded calendars generated 161, 165, 162 events. The 18 event-enabled portfolio-years recorded 0 bankruptcy recoveries.
- The largest absolute year-end net-worth change against the control was 0.48%. The largest month-one change was -16.6% for the active portfolio, which reached $354,061 in that seed. Temporary input and sale-price changes can shift when an otherwise identical strategy reaches its next investment.
- Passive strategies ended with $1,801,611–$1,802,630 in cash across the seeds. They remained behind portfolios that expanded and reinvested. Diversification finished strongest in these schedules, while its absolute lead also reflects a different industry mix and visit schedule. The experiment cannot isolate diversification as the cause.
- The best immediate resale margin before freight was -$1.30 per unit. At an announced start or known expiration, the best one-epoch resale net of standard freight was -$0.13 per unit. Including undisclosed surprise starts, the best hindsight boundary margin was $2.79 per unit. Stock held for longer can benefit from a move and remains subject to cash, storage, freight and selling costs.

The earlier step-change trial allowed a positive one-epoch gain at published boundaries. Version one now ramps in announced moves and ramps out all resource moves. The probe covers observed boundaries in these seeds. It does not rule out all adaptive strategies or replace live alpha monitoring.
