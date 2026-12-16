# Roadmap
1. Foundation: scaffold React/TypeScript, lint, typecheck, tests, mobile shell and versioned save.
2. Playable local vertical slice: five plots, construction, inventory, NPC buying/selling, production and operating costs, upgrades, map interactions. Test economy and save/load. Use provisional tuning.
3. Expand management: staffing, electricity, maintenance, land, loans, recovery and finance ledger.
   - **3.5. Economic balance and long-term progression:** run scheduled 365-day comparisons, tune growth, and verify freight, financing, and legacy saves.
4. Multiplayer
   - **4A. Backend foundation:** Supabase accounts, profiles, private worlds, invitations, server-created estates, and database isolation.
   - **4B. Authoritative economy:** shared simulation on a trusted service, atomic estate settlement and commands, server pricing, financial journal and opening-order enforcement.
   - **4C. Competition:** world-scoped standings, historical performance, host controls and full-world multiplayer playtesting.
5. Player experience and corporate strategy
   - **5A. Visual identity and player experience:** illustrated industrial district, mobile interface, staged feedback, display and sound preferences, guided opening and browser performance checks.
   - **5B. Living economy and CEO briefings:** shared economic events, the Syndicate Journal and data-backed return briefings.
   - **5C. Corporate contracts and competitive bidding:** optional NPC orders, sealed tenders, scheduled agreements, and corporate reputation.
   - **5C.5. Private alpha deployment readiness:** owner runbook, protected access, request limits, PWA verification, feedback, and recovery drills.
   - **5D. Corporate identity and headquarters.**
   - **5E. Research and specialization.**
   - **5F. Corporate rivalries and weekly challenges.**
6. **Hosted testing and private alpha.**
7. **Advanced industries, executive decisions and late-game investments.**
Acceptance: no inert core controls, no fake multiplayer, no negative inventory, no duplicate offline rewards, clear financial feedback. Record test results and remaining issues before each milestone.

## Gameplay refinement

1. **Full-screen empire and mobile interface.** Keep the estate map primary, with a compact inventory HUD, bottom navigation, and contextual plot sheets. Personal review precedes the next iteration.
2. **Living World & Animations.** Stage construction with foundations, vehicles, cranes, scaffolding, dust, and completion effects over roughly 3–5 seconds without delaying economic settlement. Include optional completion sounds and haptics, as well as animated upgrades, demolition, and land clearing. Animate machinery, conveyors, turbines, industry-specific smoke, sparks and furnaces, trucks, workers, mining, logging, farming, and manufacturing based on actual site status. Add day/night lighting, subtle weather, floating production indicators, and optional industrial ambience. Respect the reduced-motion, animation, sound, and haptic settings.

## Future industry tiers and capital investment

These are design candidates for later milestones.

| Tier | Industry opportunities | Capital decisions |
| --- | --- | --- |
| I · Foundations | The existing extraction, processing, agriculture, and power chains | Choose a viable mix of sites, workforce, power, and freight. |
| II · Fabrication | Construction materials, packaging, foundries, and machine parts | Pay for tooling, quality control, and capacity contracts. Balance domestic inputs with NPC imports. |
| III · Systems | Commercial vehicles, industrial electronics, and automated warehouse equipment | Invest in automation, regional depots, or dedicated power. Compare capital payback, reliability, and recurring demand. |
| IV · Advanced manufacturing | Precision robotics, specialty alloys, and aerospace components | Stage large projects, commit plant capacity to longer contracts, and budget for refurbishment and supply interruptions. |

Tie access to productive prerequisites and investments. Before implementing a tier, test payback and exit costs, estimate the time until choices repeat, and rerun the established progression profiles. Late-game capital design should keep multiple viable paths after the final logistics hub.

## Private alpha contract playtesting

Track how frequently humans encounter, accept, complete or default on each contract type. Compare realized contract profit and cash timing with ordinary NPC sales, including reserving inventory and reinvesting late. Include half-empty and full worlds, new estates, and players who voluntarily skip procurement. Use observed results before changing contract cadence, pricing, bonds or reputation thresholds.
