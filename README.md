# Paisa

A personal expense-management app for tracking accounts, transactions, budgets,
bills and savings goals.

The current `supabase-migration` branch uses **Supabase Auth and Postgres** for
signed-in accounts and cross-device sync. The frontend is a static HTML, CSS
and JavaScript app; it does not need the bundled Node/SQLite server in
production.

## Production architecture

- Frontend: static files in this repository, hosted on Vercel.
- Authentication and database: Supabase.
- Browser connection: `js/supabase.js`, using the Supabase publishable key.
- Data isolation: Postgres Row Level Security policies scope records to the
  signed-in user.
- Offline edits: queued locally and synchronized when the connection returns.

See [docs/DEPLOY.md](docs/DEPLOY.md) for the Vercel and Supabase deployment
steps.

## Run locally

Serve the repository root with any local static web server, then open its local
URL in a browser. For example, with Python installed:

```bash
python -m http.server 8000
```

Open <http://localhost:8000>. The Supabase project URL and publishable key are
configured in `js/supabase.js`. Never place a Supabase `service_role` or
secret key in frontend code.

## Database

SQL migrations for the Supabase schema and access policies are in
`supabase/migrations/`. Apply migrations to the intended Supabase project
before deploying a fresh environment. Confirm Row Level Security is enabled
and policies restrict each user's rows to that user.

## Tests and legacy server

The repository still contains the original Node.js + SQLite server under
`server/`. It is retained for legacy/local testing and is **not** the backend
used by the Supabase production frontend.

The current npm scripts include legacy-server tests:

| Command | What it checks |
| --- | --- |
| `npm test` | Legacy Node/SQLite API tests and frontend smoke checks |
| `npm run test:cloud` | Legacy Node/SQLite browser sync flow; requires Chrome |
| `npm start` | Starts the legacy Node/SQLite server |
| `npm run backup` | Backs up the legacy SQLite database |

Passing these tests does not replace testing the Supabase-backed app. The
Supabase flow should also be checked in a browser: sign up/sign in, create and
edit records, sign out/in, verify account isolation, and verify offline edits
sync after reconnecting.

## Security reminders

- The Supabase publishable key is expected to be visible in browser code.
- Never expose a Supabase `service_role` key or secret key in the frontend,
  repository, or browser storage.
- Rely on Row Level Security for user-data access control; a visible publishable
  key is not a substitute for RLS.
- Keep production authentication redirect URLs configured in Supabase.
- Back up important data before schema changes or destructive tests.
