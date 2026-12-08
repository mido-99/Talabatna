# طلباتنا

An Arabic family grocery cart: one Family, one shared Cart, no accounts. The product, vocabulary and design decisions live in `PRODUCT.md`, `GLOSSARY.md` and `docs/adr/`.

## Scripts

- `pnpm dev` starts Vite.
- `pnpm build` writes the production app to `dist/`.
- `pnpm seed` applies the bundled Catalog seed to the database in `DATABASE_URL`.
- `pnpm test` runs the Vitest unit and API tests; API tests need `TEST_DATABASE_URL`.
- `pnpm lint`, `pnpm typecheck` and `pnpm format:check` are the other gates.

Seed before traffic. Ops sent before the database is seeded are acked `dropped`, because their Catalog item slugs cannot be resolved yet.

## End-to-end tests

`pnpm exec playwright test --project=chromium` runs the Chromium specs in `e2e/`. It needs `TEST_DATABASE_URL`, a disposable Postgres URL: the suite builds and resets the `talabatna_test` schema, and without the variable every spec is skipped with that reason rather than failing. Once per machine, run `pnpm exec playwright install chromium`.

The specs talk to a test server (`e2e/server.ts`) that serves the built `dist/` app and maps `/api/<name>` to the handlers in `api/`, because Vercel functions cannot run locally without a login. It listens on `E2E_PORT` (default 4310) and Playwright never reuses an existing server. It also holds the `talabatna_test` advisory lock for its lifetime, so API tests against the same database block until the e2e run ends.

## Deploy

Deployed on Vercel (the `fra1` region is pinned in `vercel.json`) with a Render Postgres. Set `DATABASE_URL`, `SETUP_KEY`, `FLUSH_SECRET` and the `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` keys in the project environment (generate the VAPID pair with `web-push generate-vapid-keys`). Push batches are sent by a cron job that calls `POST /api/flush` every minute with the secret in the `x-flush-secret` header.
