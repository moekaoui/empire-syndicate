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
