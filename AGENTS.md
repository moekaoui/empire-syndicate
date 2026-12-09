# Empire Syndicate development rules
Use React, TypeScript, PixiJS, Supabase/PostgreSQL and Vercel. No Lovable. Mobile-first PWA; native packaging later.
Read GAME_DESIGN.md, ARCHITECTURE.md and ROADMAP.md before implementing.
Keep economic logic deterministic, testable and server-authoritative for multiplayer. Never trust client balances, timestamps or prices. Use integer monetary units, transactional mutations, idempotency and row-level security. Never commit credentials or personal data.
Implement small vertical slices with automated tests. Run typecheck, lint, tests and build before claiming completion. Document failures and unfinished features. No fake multiplayer or fabricated leaderboard entries. No paid services or public deployment without approval. Repository is currently public; keep secrets out.
