# Online setup

Local game at `/` keeps its versioned save on the device. Online mode at `/?mode=online` uses Supabase Auth, PostgreSQL and the economy API. Each world starts each member with $25,000 and five plots. World economies settle on the server when players connect and send commands.

## Run the local services

Use a supported Node.js version from [README.md](README.md), a running Docker daemon and space for the Supabase images.

```sh
npm ci
npm run online:start
npx supabase status
cp .env.example .env.local
```

Copy the local **API URL** and **Publishable key** into `.env.local` as `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. A legacy public `anon` key also works. The API normally listens at `http://127.0.0.1:54321`. Apply pending migrations on an already-running local stack with `npx supabase migration up --local`. A local reset erases data.

Use the local administrative **DB URL** from status with `psql` to provision a dedicated login. Run the following from its interactive console. Generate a unique password and enter it at the prompt.

```sql
CREATE ROLE empire_economy_login LOGIN;
GRANT competitive_engine TO empire_economy_login;
\password empire_economy_login
```

Put the corresponding connection string in `.env.local` as `COMPETITIVE_DATABASE_URL`. The usual local URL has the form `postgresql://empire_economy_login:PASSWORD@127.0.0.1:54322/postgres`. URL-encode special characters in the password. Use this dedicated login for the service and keep the file private. The backend uses the same local public Auth configuration by default. It also accepts `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` on the server. The economy API has no service-role key requirement.

Use matching values for `COMPETITIVE_WEB_ORIGIN` and the origin in the browser. Accessing the frontend as `localhost` and as `127.0.0.1` produces distinct origins. The defaults in `.env.example` use `127.0.0.1`.

```sh
npm run build
npm run online:economy
```

In a second terminal, run:

```sh
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open `http://127.0.0.1:5173/?mode=online`. Create an account, then open the confirmation link from `http://127.0.0.1:54324` in the same browser profile. Save a player name, create or join a world, and select **Open competitive estate**. An invitation lasts seven days. Regeneration retires its previous code. The host counts toward world capacity.

The Vite production bundle reads its public configuration at build time. To use `npm run preview` for online play, set `COMPETITIVE_WEB_ORIGIN` to that preview server's exact origin and restart the API, then use the same origin in the browser. For local developer testing the dev server already matches the default.

## Validate

```sh
npm test
COMPETITIVE_TEST_URL=http://127.0.0.1:54336 npm run test:online
npm run lint
npm run typecheck
npm run build
```

The online suite uses real test accounts in the local Auth service and reads confirmation mail from the local inbox. It uses Docker's PostgreSQL console for temporary fixtures and cleans up its own test accounts and world data. With `COMPETITIVE_TEST_URL`, it also checks concurrent API actions, durable receipts and accounting. Without that variable it runs the lobby suite.

For a lean local stack, set `SUPABASE_TEST_URL` and `SUPABASE_TEST_INBOX_URL` to its loopback endpoints, `SUPABASE_TEST_PUBLIC_KEY` to its local public key, and `SUPABASE_TEST_DB_CONTAINER` to its disposable PostgreSQL Docker container. The test suite rejects non-loopback endpoints. See [VERIFICATION_4B.md](VERIFICATION_4B.md) for the local components and coverage.

The CLI applies versioned migrations from [supabase/migrations](supabase/migrations). After a public schema change, regenerate and verify `src/online/database.types.ts` using `npx supabase gen types typescript --schema public` against the migrated local stack. Leave `competitive_private` outside the PostgREST exposed schema list.

## Competitive API

`POST /v1/economy` takes an authenticated Supabase bearer token and a JSON object with `worldId`, `requestId` and `action`. IDs are UUIDs. An action contains only the relevant intent fields. `action: null` requests the current authoritative snapshot and settles anything due. An action that reaches the simulation returns the authoritative state and any domain error. HTTP 409 indicates that the same request ID was already used for a different action. Retry an ambiguous network failure with the same request ID and action.

The service listens on loopback and allows the configured frontend origin. The browser uses only a public key and transmits intent. A hosted environment will need separately approved Auth, database, TLS and API routing. Account deletion, password recovery, world departure and ownership transfer are outside this release.

## Hosted Supabase and Vercel after approval

Use a separate Supabase project for testing before using a live database. Keep hosted invitations private and use deployment access controls appropriate for the intended testers. Use an approved Vercel project and avoid automatically deploying branches or assigning a public domain before approval.

1. In Supabase, enable email/password signup and email confirmation, disable anonymous sign-ins, and configure approved SMTP for invitations to testers. Set **Site URL** to the exact intended application origin, for example `https://empire.example.com`. Add the corresponding `https://empire.example.com/?mode=online` callback to **Redirect URLs**. Authorize a separate exact URL for a protected preview if used. Keep PostgREST configured to expose `public` and leave `competitive_private` out.
2. With an authorized Supabase CLI session, link the verified project with `npx supabase link --project-ref PROJECT_REF`. Review `npx supabase db push --dry-run` first. After approval for that database, apply the pending migrations with `npx supabase db push`. Use an administrative connection only for migrations and role setup.
3. Create the dedicated database login described above. Give it membership in `competitive_engine`. Use a TLS-verified connection string for that login. For serverless IPv4 connectivity, use the project's Supavisor transaction pooler connection details from **Connect**, its pooler region and transaction-mode port (typically 6543). The username for a custom pooler role has the form `empire_economy_login.PROJECT_REF`. Set `sslmode=verify-full` and configure the provider CA if the chosen endpoint's certificate needs it. A direct TLS connection can be used if routing and connection limits allow it. The API uses actual SQL transactions and no named prepared statements.
4. In Vercel, use the repository root, Vite preset, a supported Node runtime (22 or 24), build command `npm run build` and output directory `dist`. The checked-in `vercel.json` routes `/v1/economy` and `/v1/rankings` to the Node function. Configure the function near the Supabase database region. The hosted entry uses the same request handler as the loopback service.
5. In the chosen Vercel environment, set the following values. Use the exact origin that the tester opens. Preview and production need separate origins, Supabase redirects and secrets.

| Variable | Hosted value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://PROJECT_REF.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The corresponding Supabase publishable key or legacy anon key |
| `VITE_COMPETITIVE_API_URL` | `same-origin` |
| `COMPETITIVE_WEB_ORIGIN` | The exact authorized HTTPS app origin |
| `COMPETITIVE_DATABASE_URL` | Dedicated login DSN from step 3, stored as a server-only secret |
| `COMPETITIVE_POOL_SIZE` | Start with 2 connections per warm function instance and size the overall connection budget after load verification |

6. For an approved protected deployment, verify email confirmation in the same browser, account isolation, a world with two real accounts, a retried command and the standings before allowing wider access. Inspect Auth, function and database logs for errors and verify pool utilization. Never place database, administrative or service-role secrets in browser variables. No hosted service was provisioned for this milestone.

Standings are generated on authorized demand and cached for 60 seconds per world. They apply the current simulation to every member at one database timestamp. Their snapshots and each player's daily history record the projected financial comparisons. Reading rankings leaves the players' saved production and loan cursors untouched. Players settle their own saved progress when they connect or act, with loan obligations measured on calendar time. Quiet worlds have gaps in their chart history.

For local legacy HS256 Auth, `SUPABASE_TEST_JWT_SECRET` can optionally enable an integration check with an expired signed token. Supply it only from the disposable local Auth service, keep it out of browser configuration, and omit it for Auth instances using asymmetric signing keys.

## Living economy and briefings

Apply the 5B migration before running the new API bundle. Existing and newly created competitive worlds receive an independent calendar with a 12-hour opening grace. Production projections use the server calendar even while the player is away. Journal responses include only events already published. No scheduled jobs, model credentials or additional environment variables are required.

`POST /v1/briefing` accepts a Supabase bearer token and `{"worldId":"…"}`. It settles the caller's own estate, then returns a personal cash-flow report and a rank comparison when recent samples exist. Reports requested within 30 minutes reuse the same visit. The same-origin Vercel route forwards this path alongside economy and rankings. Keep the private calendar and visit tables outside PostgREST.

## Corporate procurement

Apply `20261213073000_corporate_procurement.sql` before rolling out the API bundle. No additional service or browser key is required. The migration sets the initial procurement round for existing worlds and initializes future worlds when their market row is created. Leave the `competitive_private` schema outside PostgREST. The database login continues using only the existing `competitive_engine` role and its narrow function grants.

Start a private world with one player or join one with several members, then open **Contracts** in the estate. Choose a producer before committing. `COMPETITIVE_PROCUREMENT_ENABLED=false` pauses new offers and bids. Existing commitments continue settling under their original terms. Set the flag on the economy service or Vercel function, then restart or redeploy that service. Existing single-player saves are unchanged and contain no imported contract progression.
