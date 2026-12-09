# Milestone 3 economic balance

## Method

Six portfolios each began with $25,000 and four level-one businesses. They used standard staffing and wages, automatic repair, grid backup, and five-minute market rules. Owned production fed processors before surplus sales. Importers stocked ten cycles of the required input flow per resource. The power portfolio kept 50 electricity units before selling surplus.

The harness advances the actual command and settlement engine in 24-hour increments. The final run buys every affordable expansion at the end of a day while retaining $10,000 cash. It leaves the additional plots empty, which isolates the portfolio comparison from additional hiring and reinvestment choices. Reported net worth includes cash, inventory at the current bid, and land and buildings at half investment. The simulation uses the same deterministic quote epochs, warehouse constraints, power sourcing, maintenance costs and automation as gameplay.

To reproduce the tables, point the report at an existing directory and run the balance suite.

```sh
mkdir -p /tmp/empire-balance
EMPIRE_BALANCE_DIR=/tmp/empire-balance npm test -- src/simulation/balance.test.ts
```

## Results

| Portfolio | Businesses | 24h net worth | 7d net worth | 30d net worth | 30d operating profit |
| --- | --- | ---: | ---: | ---: | ---: |
| Timber | Two logging camps, two sawmills | $75,574 | $522,685 | $2,846,951 | $3,425,098 |
| Agriculture | Two farms, two food plants | $89,960 | $619,847 | $3,261,137 | $3,839,561 |
| Steel | Iron mine, two coal mines, steel mill | $97,992 | $413,000 | $2,382,677 | $2,961,295 |
| Utilities | Two coal mines, power plant, iron mine | $107,102 | $477,422 | $2,656,006 | $3,231,938 |
| Commodity | Four logging camps | $72,312 | $482,940 | $2,688,789 | $3,265,200 |
| Importers | Sawmill, food plant, steel mill, power plant | $97,768 | $434,657 | $2,494,222 | $3,069,123 |

By hour 24, three portfolios had bought two expansions and three had bought three. All had bought five by day 7 and all six by day 30. Earlier spending explains why some portfolios show less net worth at hour 24 despite generating more operating profit. The importer portfolio missed 46 cycles before its first automatic orders filled and finished 115,154 of 115,200 cycles. The other five finished all scheduled cycles under the harness policies.

### Standalone level-one margin

These estimates assume NPC inputs, grid electricity, market sale of all output, and standard workforce and maintenance. They exclude capital payback and periodic repairs. The sample covers 288 price epochs.

| Industry | Average per cycle | Lowest sampled | Loss-making epochs |
| --- | ---: | ---: | ---: |
| Logging camp | $28.86 | $22.47 | 0 |
| Sawmill | $20.52 | $1.18 | 0 |
| Iron mine | $24.68 | $13.41 | 0 |
| Coal mine | $18.71 | $9.50 | 0 |
| Steel mill | $20.04 | -$11.52 | 28 |
| Farm | $27.92 | $21.06 | 0 |
| Food processing plant | $29.28 | $8.06 | 0 |
| Power plant | $22.47 | $6.19 | 0 |

### Findings and tuning

- The first advanced-management run made standalone power the strongest opportunity at $64.65 per cycle, while coal earned $1.82 on average and lost money in 100 of 288 epochs. Four-site portfolios reached $4.94M–$10.79M net worth in 30 days, and every portfolio completed tier 6 of land by day 7 even when purchasing was artificially limited to one plot per day. Automatic disposal of inventory removed the warehouse bottleneck.
- The final pass changed production from 30 to 90 seconds, lowered the base electricity quote from $30 to $26, raised coal from $18 to $19.50, reduced grain and logs by $0.50 each, and increased power plant wages and maintenance. A 125% crew now costs 160% of standard crew wages before the selected pay adjustment and wears equipment twice as quickly as a standard crew. The first expansion still costs $6,500, while the last costs $600,000.
- Agriculture leads the final 30-day portfolio comparison by 37% over steel. Commodity extraction remains competitive with utilities and timber. Steel can lose money on imported inputs during unfavorable price epochs. On-site sourcing, power reserves, and automation buffers are especially valuable there. Importers need enough starting cash and material stock to bridge the first automatic restock.
- Prices stayed inside their deterministic bands. For each resource, the lowest possible ask covers the highest possible bid after rounding. Same-resource buy/hold/sell therefore cannot generate risk-free cash across price epochs. Trade rules prevent overlapping buy and sell thresholds, retain daily spending across edits, and leave a configurable cash reserve. Loans charge an upfront fee, and bankruptcy clears land and other assets along with the debt.
- The cash supply can still grow over long unattended runs. This reflects profitable NPC sales at fixed bounded prices. Fixed-size midgame demand, broad playtesting with upgrades and lending, and long-session progression are still balance work. The run excludes player-controlled prices and makes no forecast for competitive worlds.
