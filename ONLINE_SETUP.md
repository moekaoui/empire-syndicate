# Milestone 4A online setup

The game has two independent modes. **Local game** runs browser-local single-player at `/`. **Online mode** at `/?mode=online` uses Supabase Auth and PostgreSQL. Each competitive estate starts at $25,000 and five plots through a server transaction. The lobby has read-only balances and plots. Competitive commands and rankings are separate milestones.

## Start Supabase locally

Use the Node.js versions in [README.md](README.md), a running local Docker daemon, and disk space for the Supabase images. The project's CLI uses `supabase/config.jsonc`.

```sh
npm ci
npm run online:start
npx supabase status
cp .env.example .env.local
```

Put the **API URL** and **Publishable key** from the local status into `.env.local` as `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. A legacy public `anon` key also works. The typical local API URL is `http://127.0.0.1:54321`. The Vite build rejects privileged browser keys, unknown Supabase browser variables, and incomplete configuration. Use the example as the set of allowed browser variables.

```sh
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open `http://127.0.0.1:5173/?mode=online`. Create an account and open the confirmation link from the local email inbox at `http://127.0.0.1:54324` using the same browser profile. After confirmation, save a player display name. Create a world and copy its invitation, or join using a code from a host. Each code lasts seven days. Regeneration immediately retires the previous code. The host counts toward the selected capacity.

The CLI applies versioned migrations under [supabase/migrations](supabase/migrations). To regenerate the frontend contract after a migration, run `npx supabase gen types typescript --schema public` and write the verified output to `src/online/database.types.ts`. If a running local stack needs new migrations, use `npx supabase migration up --local`. For a disposable database only, `npx supabase db reset` rebuilds it and deletes its current local data.

## Validate

```sh
npm test
npm run test:online
npm run lint
npm run typecheck
npm run build
```

The online suite uses the local CLI status, the local inbox, Docker's local PostgreSQL console for temporary SQL fixtures, and real public-key SDK clients. It creates and confirms 22 unique local accounts, tests simultaneous joins, and cleans up the database rows created by that run. Leave the test inbox and PostgreSQL container running. Repeated tests share local Auth limits. Wait for those limits to clear if the test service reports throttling.

A smaller local Supabase-compatible stack can use the same suite. Supply `SUPABASE_TEST_URL` and `SUPABASE_TEST_INBOX_URL` as loopback URLs, `SUPABASE_TEST_PUBLIC_KEY` as the local publishable or anon key, and `SUPABASE_TEST_DB_CONTAINER` as the Docker name of the disposable PostgreSQL instance. The suite rejects non-loopback endpoints. See [VERIFICATION_4A.md](VERIFICATION_4A.md) for the tested setup.

## When an approved hosted project is available

1. Select the authorized Supabase project. Sign in with the CLI, then run `npx supabase link --project-ref YOUR_PROJECT_REF`. Confirm the selected project before any database write.
2. Review `npx supabase db push --dry-run`. With approval for that database, apply the migrations using `npx supabase db push`.
3. In Supabase Auth settings, enable email/password signup and email confirmation, keep anonymous sign-ins disabled, and allow the exact app origin and its `/?mode=online` callback. Configure an approved email provider before inviting real players. Use production rate limits for hosted Auth.
4. Set only the project URL and browser publishable key in the frontend environment. Keep `competitive_private` outside the API's exposed schemas. Keep administrative credentials on the approved server side.

Online play on a hosted frontend requires that approved project, a browser-reachable API, and its matching public key. Local single-player runs with both Supabase variables empty.

## Boundaries

The lobby supports account creation, sign-in, sign-out on this device, profiles, world creation, invitations, and separate starter estates. Account deletion, password recovery, world departure, kicking, and ownership transfer are outside this release. The local testing inbox accepts fixture mail only. The online UI has no save import or economy-command endpoint.
