# Private alpha owner runbook

Use a separate Supabase project and a protected Vercel Preview for the first alpha. Apply these instructions after the owner approves provisioning and confirms the plan and SMTP costs. Use the existing [online setup](ONLINE_SETUP.md) for local development.

## 1. Prepare Supabase

1. Create a dedicated project in a region close to the testers. Save the database password in your password manager. Record the project reference and copy the project URL and publishable key from **Connect**. Keep the service-role key out of this project’s application configuration.
2. Sign in with the Supabase CLI from an approved machine. From the repository, run `npm ci`, `npx supabase link --project-ref PROJECT_REF`, and `npx supabase db push --dry-run`. Confirm the target project and migration list. Run `npx supabase db push`. The versions in `supabase/migrations` create the initial five plots and $25,000 starter rules, the economic state and journals, rankings and calendars, procurement, and the alpha controls. The final alpha migration creates its single settings row. It leaves the gate off for local development.
3. In an administrative `psql` session connected to the project, run the setup below. Use `\password` interactively on a dedicated login you create once. If it already exists, inspect its grants, and rotate its password only if needed.

   ```sql
   CREATE ROLE empire_economy_login LOGIN;
   GRANT competitive_engine TO empire_economy_login;
   \password empire_economy_login
   UPDATE competitive_private.alpha_settings SET required = true, paused = true WHERE singleton;
   INSERT INTO competitive_private.alpha_testers (email) VALUES ('tester@example.com')
   ON CONFLICT DO NOTHING;
   ```

   Add only approved, lower-case addresses. To revoke access, delete the matching row. Existing sessions lose their future database and API access. Keep `competitive_private` out of **Data API → Exposed schemas**. Keep the owner credentials in an administrative password store.

4. In **Authentication → Sign In / Providers**, enable email/password and email confirmation. Disable anonymous sign-ins and unused providers. Set a 12-character minimum password. Under **Authentication → Hooks**, enable **Before User Created**, choose the PostgreSQL hook, select `public.alpha_before_user_created`, and save. The migration grants its execution only to the Auth role. The hook screens new registrations, and the database checks confirmed addresses again for direct application access. Account approval does not grant any world membership.
5. In **Authentication → SMTP Settings**, configure your approved sender and SMTP provider. Set the provider’s verified sender address, host, port and credentials. Keep credentials out of Vercel and Git. Use **Authentication → Rate Limits** to start with conservative signup and email quotas for your cohort. Check the provider’s own quotas. Supabase’s built-in mailer is intended for development and restricts recipients and send volume. Keep the default confirmation and recovery templates using `{{ .ConfirmationURL }}` unless you have tested an alternative end to end. Set the URL configuration in step 3 below before sending mail. [Supabase SMTP guide](https://supabase.com/docs/guides/auth/auth-smtp) · [Signup hook guide](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook)

## 2. Configure an undeployed Vercel project

1. Create or select the project without deploying. For CLI setup, authenticate with `npx vercel@latest login`, create the project with `npx vercel@latest project add PROJECT_NAME`, then link this repository with `npx vercel@latest link --project PROJECT_NAME`. A CLI Preview keeps the initial rollout separate from any Git production deployment.
2. In **Project Settings → Deployment Protection**, enable **Vercel Authentication** with **Standard Protection**. Verify Preview protection before running the deploy command. Use Vite, Node.js 22 or 24, build command `npm run build`, and output directory `dist`. Set the Functions region close to Supabase; leave the repository’s 30-second function budget in place. Labels and available regions can vary by plan.
3. Set these under **Project Settings → Environment Variables**, scoped to **Preview** for this alpha. A later approved Production environment needs its own values, origin and protection verification.

   | Variable | Preview value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | `https://PROJECT_REF.supabase.co` |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | The project publishable key (or legacy anon key) |
   | `VITE_COMPETITIVE_API_URL` | `same-origin` |
   | `VITE_PRIVATE_ALPHA` | `true` |
   | `PRIVATE_ALPHA` | `true` |
   | `COMPETITIVE_WEB_ORIGIN` | Exact HTTPS origin testers will open, with no path |
   | `COMPETITIVE_DATABASE_URL` | Dedicated role DSN using `sslmode=verify-full`, marked sensitive |
   | `COMPETITIVE_POOL_SIZE` | Start at `2` per warm instance |
   | `COMPETITIVE_DATABASE_CA` | Optional PEM from the trusted database endpoint, marked sensitive, only when its CA is needed |

   For IPv4 serverless access use the Supabase **Connect → Transaction pooler** parameters. The custom login username is normally `empire_economy_login.PROJECT_REF`, port `6543`. URL-encode the password. Confirm the endpoint and certificate chain. App queries use transactions and unnamed statements. Use a separate administrative DSN for migrations and backups. The hosted build rejects a public competitive configuration. The function requires verified TLS, the dedicated login and a live database alpha gate.

## 3. Publish and verify a protected Preview after approval

1. From the reviewed alpha commit, run `npx vercel@latest deploy` to create a **Preview**. Choose a protected stable Preview URL for testers. If the URL was unknown during the first upload, keep the database paused, set its exact `COMPETITIVE_WEB_ORIGIN` now, then redeploy. Confirm the new deployment is still protected. Keep testers on this one origin so email links, sessions and installed PWAs agree.
2. In **Supabase → Authentication → URL Configuration**, set **Site URL** to the exact Preview origin. Add both `https://YOUR-PROTECTED-PREVIEW/?mode=online` and `https://YOUR-PROTECTED-PREVIEW/?mode=online&recover=1` to **Redirect URLs**. Open the confirmation and password recovery emails from the same browser profile that initiated the flow. Vercel protection may require authenticating that browser first. Avoid wildcard redirect URLs.
3. Check a fresh browser without access and confirm the outer Vercel gate. Grant the minimum Vercel preview access your plan supports. Vercel also offers a protected share link, which is a bearer capability and should be kept private and revoked if forwarded. The app still requires an approved confirmed Supabase account. If your plan cannot supply the required private access for each tester, keep that cohort off the deployment until there is an approved way to grant it. [Deployment protection plans](https://vercel.com/docs/deployment-protection/usage-and-pricing)
4. In the SQL editor run `UPDATE competitive_private.alpha_settings SET paused = false WHERE singleton;`. As an approved tester, register, confirm email, create a world and exercise a production or procurement command. Sign into a second device, confirm the same server estate, and retry one interrupted action. Verify a second approved tester’s separate estate, an unapproved login or signup rejection, and an approved outsider’s inability to read that world. Test an invitation, feedback receipt and password recovery. Check the installed PWA on the actual devices used by the cohort. The browser menu offers **Install app**. On iOS use Safari **Share → Add to Home Screen**.

## 4. Review feedback and watch usage

Use administrative access for feedback. Review reports for personal information before sharing excerpts. Use a ticket reference when discussing a report.

```sql
SELECT submitted_at, report_id, category, message
FROM competitive_private.alpha_feedback
ORDER BY submitted_at DESC LIMIT 50;

SELECT pg_size_pretty(pg_database_size(current_database())) AS database_size;
SELECT relname, pg_size_pretty(pg_total_relation_size(relid)) AS total_size
FROM pg_stat_user_tables
WHERE schemaname IN ('public', 'competitive_private')
ORDER BY pg_total_relation_size(relid) DESC LIMIT 12;
```

Check Vercel **Usage** for invocations, active CPU, memory and transfer, **Logs** for HTTP 429 and 5xx and sampled request times, and Supabase **Usage** or **Reports** for database size, connection pressure, egress, and Auth volume. Match a support reference with the API’s `X-Request-Id`. App logs contain generated request IDs, known routes, statuses and duration. Keep PostgreSQL parameter logging off for errors (`SHOW log_parameter_max_length_on_error` should be 0), and keep provider logs private. Hobby runtime logs have short retention. Review them during scheduled testing.

Start with 5–10 testers and measure a week. Review usage before increasing the cohort if a quota reaches 70%, if sessions start hitting 429 during ordinary work, if the database shows connection pressure, or if command latency rises materially. The owner can pause access while investigating. The app limits each verified account to 120 economy requests and 30 standings, briefing or access requests per minute, and five feedback submissions per hour. These windows are shared across function instances. Vercel’s protected Preview and provider protections handle traffic before function authentication. Invite codes remain high-entropy and expire. Direct lobby RPC traffic is governed by Supabase and app membership checks.

## 5. Back up, rehearse recovery and roll back

**Backup.** Use a PostgreSQL client at least as new as the project and an administrative DSN over verified TLS. Run from a private directory outside the Git checkout. Load `ALPHA_SOURCE_DSN` securely from the password manager. Prefer a credential-free DSN and a mode-0600 `PGPASSFILE` for PostgreSQL tools so the password stays out of process arguments. The single dump takes a consistent snapshot of application and Auth data. Keep an encrypted copy in approved off-machine storage. Retain one before each migration and take daily copies while testers are active.

```sh
umask 077
backup="empire-alpha-$(date -u +%Y%m%d-%H%M%S)"
pg_dump --format=custom --schema=public --schema=competitive_private --schema=auth \
  --file="$backup.dump" --dbname="$ALPHA_SOURCE_DSN"
pg_restore --list "$backup.dump" > "$backup.toc"
gpg --symmetric --cipher-algo AES256 --output "$backup.dump.gpg" "$backup.dump"
```

Store the encryption passphrase separately. Remove plaintext copies using your organisation’s approved retention process. Auth users, password hashes, world seeds, invitation digests, competitive receipts and feedback are sensitive backup contents. Save the project reference, commit, applied migration versions and provider settings separately without recording passwords in the runbook. Free Supabase has no automatic backup entitlement. A daily manual schedule has a potential one-day recovery point. [Supabase backup guide](https://supabase.com/docs/guides/platform/backups)

**Restore rehearsal.** Use a disposable Supabase project or compatible isolated local stack on the same PostgreSQL major version. Prepare Auth and apply the exact source application migrations first. Confirm the destination is empty of tester accounts and application records. Leave its alpha gate required and paused. Decrypt the backup in a private directory, then inspect and filter its data restore list. The filtered list keeps Auth users and identities, application records and private economic/approval state. Seeded rules, the destination’s pause setting, and temporary rate windows are excluded. Existing sessions are deliberately omitted, so users sign in again.

```sh
gpg --output empire-alpha-restore.dump --decrypt "$ENCRYPTED_BACKUP"
pg_restore --list empire-alpha-restore.dump > restore.toc
awk -f scripts/alpha-restore-list.awk restore.toc > restore-data.toc
pg_restore --data-only --use-list=restore-data.toc --file=restore-data.sql empire-alpha-restore.dump
psql "$ALPHA_REHEARSAL_DSN" -X --single-transaction -v ON_ERROR_STOP=1 \
  -c 'SET CONSTRAINTS ALL DEFERRED' \
  -c 'ALTER TABLE public.worlds DISABLE TRIGGER initialize_world_market' \
  -f restore-data.sql \
  -c 'SET CONSTRAINTS ALL IMMEDIATE' \
  -c 'ALTER TABLE public.worlds ENABLE TRIGGER initialize_world_market'
```

Confirm the DSN belongs to the isolated destination before executing writes. The transaction keeps the restored market entropy and activates the normal initializer again before commit. Inspect restore output and verify account sign-in, memberships, a known estate balance, journal history, contract state, invite rotation and feedback. Use the destination’s own API keys, SMTP and approved origin. If managed Auth permissions or provider metadata block the rehearsal, stop and use Supabase’s supported migration path before relying on that backup for recovery. Never replace a live database during a rehearsal.

**Rollback.** First pause the application in SQL with `UPDATE competitive_private.alpha_settings SET paused = true WHERE singleton;`. Record the deployment ID, commit, migration version and time. Preserve the current database and take an encrypted backup. Redeploy the last known-good **alpha-compatible** commit as a protected Preview with the same exact origin, or revert the faulty commit on the protected preview branch and deploy that branch again. Restore the previous Preview environment variables if they changed, and confirm the Vercel gate and Supabase redirect. Keep forward-compatible migrations in place. Early API builds are also subject to the database gate. Avoid restoring a live snapshot for a frontend defect. If no compatible protected deployment exists, keep access paused and fix forward. Reopen only after real Auth, data and session checks. A data-loss incident requires a separately approved restore and informed choice of recovery point.
