# Milestone 5C.5 deployment readiness

[PR #10](https://github.com/moekaoui/empire-syndicate/pull/10) was reviewed and merged at `c4045ab`. A forced stale-cache browser fixture reproduced two notices on the prior build. The merged fix committed one offline return, 498 logs and 83 cycles of wages, displayed one notice across two tabs, and displayed no repeat notice after they reloaded. Verified at 390px and 1440px. The readiness branch keeps this regression reproducible through `scripts/test-offline-tabs.mjs`.

## Release checks

| Check | Evidence |
| --- | --- |
| Automated tests | 139 Vitest cases cover the prior economy, progression, maintenance, finance, procurement and the alpha configuration validator. |
| Real Supabase and PostgreSQL | 18 tests with Auth, email confirmation, PostgREST and the private API. Includes 20 simultaneous players, cross-world and account isolation, unapproved signup, allowlist revocation, pause controls, older API entry guards, atomic contracts, idempotent feedback and concurrent rate limits. |
| Build and lint | Type checking, ESLint, Vite PWA build and the Node backend build passed. Vite’s hosted configuration was also built with placeholder public variables under the Vercel flag. |
| Browser gameplay | Real Auth and database at 390px and 1440px through the compiled frontend and same-origin routing, including session refresh, cross-device estate state, procurement, world isolation and feedback replay. A separate browser run confirmed password recovery, re-login with the new password and revocation of an existing authorized session. The local gameplay and PWA suites cover migration, map input, production, trade, the offline cap and offline reload. |
| Installability | Manifest start URL, scope, icons and service-worker registration were checked. Chromium installability was tested in a persistent profile. Apple hardware installation remains a tester acceptance check. |
| Restore rehearsal | Applied every migration to an isolated PostgreSQL database and restored a filtered logical snapshot in dependency order. Source and destination matched 38 Auth users and identities, 54 estates, 50 action receipts and 64 financial rows. The captured backup had zero sealed bids and feedback rows. Managed Supabase restore privileges and password sign-in on a restored hosted project remain acceptance checks. |
| Security review | Credential signature scan of source files found no matches. Production dependency audit found zero vulnerabilities. The review cleared all four moderate advisories in the build-only Workbox glob/minimatch chain. The full npm audit now reports zero vulnerabilities. |
| Economy | The approval controls, logging and feedback do not change prices, production, starting capital, freight, deadlines or contract terms. The regenerated 365-day progression output matched the approved baseline byte for byte. Human contract cadence and profitability are alpha study priorities. |

The lean local 20-player stress run measured about 2.45 seconds total for 20 concurrent purchases, 1.32 seconds for simultaneous builds, 124 ms for a cold leaderboard, and 252 ms for the 11-plot capped offline settlement. Under the local proxy these are diagnostic wall times. They do not estimate production capacity.

## Initial hosting budget

| Area | Published limit or estimate |
| --- | --- |
| Supabase Free | 500 MB database, 5 GB uncached and 5 GB cached egress, 50,000 monthly active users, shared compute and possible pause after one inactive week. Automatic backups and point-in-time recovery are outside Free. |
| Vercel Hobby | 1 million function invocations, 4 active CPU hours, 360 GB-hours provisioned memory, 100 GB fast data transfer and 10 GB fast origin transfer per month. Verify plan eligibility and how testers will access the protected Preview. Hobby protection lists one shareable link per account. |
| Example alpha traffic | 20 testers × 60 foreground minutes/day × 30 days at a 15-second economy poll yields about 144,000 polls per month. Another 20 actions per player per day add 12,000 requests before rankings, briefing, feedback, retries and assets. These are counts, independent of actual CPU time and payload size. |
| Likely pressure points | Active CPU, warm function connection count, receipt and journal growth, and SMTP deliverability. At roughly 160,000 requests, the 4-hour Vercel active-CPU budget averages about 90 active-CPU ms per request across the project. On-demand rankings and catch-up bursts are more expensive than an idle poll. Database logs and storage should be measured before increasing the cohort. |
| Likely paid options if needed | Supabase Pro starts at $25/month. Vercel Pro starts at $20/month before additional seats, add-ons, usage or taxes. External SMTP may have its own pricing. There is no measured bill for this release. |

Check the live plan terms, regions and protection behavior before authorizing accounts. A small free pilot is plausible using an approved SMTP service and a private access arrangement. Quota headroom and external email delivery are deployment acceptance gates for a larger cohort. [Supabase pricing](https://supabase.com/pricing) · [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Vercel Pro](https://vercel.com/docs/plans/pro-plan) · [Deployment protection](https://vercel.com/docs/deployment-protection/usage-and-pricing)

## Owner acceptance

The implementation and local acceptance suite are ready for a protected owner-run deployment. The target Supabase project and Vercel environment still need approval, private routing, SMTP validation, an isolated managed restore and measurement against the chosen free plan. The owner runbook contains the migration, rollout, monitoring, backup and rollback steps. [Owner runbook](PRIVATE_ALPHA_SETUP.md) · [Security checklist](SECURITY_5C5.md) · [Human playtesting priorities](BALANCING_5C.md#private-alpha-playtesting-priorities)

## PR #11 dependency review

All four advisories were on the `vite-plugin-pwa → workbox-build → glob → minimatch` build path. Workbox calls `globSync` against the generated output directory with checked-in patterns and ignores. Hosted HTTP requests, feedback, tester input and economic actions cannot reach this filesystem scan. The advisories concern the build environment.

| Advisory | Exposure in this project |
| --- | --- |
| [Glob cancellation bypass](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) | Workbox uses the synchronous scanner with no abort signal. The application does not depend on the affected cancellation behavior. |
| [Glob absolute ignore handling](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) | The scanner operates on the prebuilt output under the build job's directory. The configured precache patterns and ignores come from source and plugin defaults. |
| [Minimatch pattern amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249) | Players cannot supply patterns to Workbox. The build enumerates generated files with a fixed extension pattern. |
| [Minimatch escaping mismatch](https://github.com/advisories/GHSA-c859-jr93-m5j4) | The build does not construct a pattern by escaping a player's literal input or rely on the scanner for an authorization decision. |

The override targets only Workbox's `glob`, selects patched 14.0.6 and resolves to patched `minimatch` 11.0.13. It preserves the Vite and PWA plugin versions and Workbox's synchronous glob API. Remove the override once Workbox declares a patched version and a clean install and PWA regression check confirm it. Both full and production-only audits passed.

The rebuilt production web manifest and service-worker code were byte-for-byte identical to the previous build. The patch changes the dependency lock and Workbox's build-time file scanner.
