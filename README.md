# Paisa

A calm expense tracker that teaches spending and saving: accounts, budgets,
statements, goals, and a coach that answers "can I afford this?".

Everything works as a static site with data in `localStorage`. Add the bundled
Node server and it becomes a real multi-user product with sign-in, per-user
storage, and sync across devices.

---

## Two ways to run it

### 1. This device only (no server)

Open `index.html` — or host the folder anywhere static (GitHub Pages, S3,
Netlify). Data lives in the browser, the app installs as a PWA, and there are no
network calls at all.

### 2. With accounts and sync (the server)

```bash
npm start            # or: node server/index.js
```

Then open <http://127.0.0.1:8787>. The app checks for the server at boot:

- **No server / opened from disk** → local mode, exactly as above.
- **Server reachable, signed in** → cloud mode.
- **Server reachable, no session** → sign-in screen, with a
  *Continue on this device* escape hatch that keeps local mode working.

No dependencies, no build step, no `npm install`. Requirements: Node 22.13+ for
`node:sqlite`.

---

## How sync works

- Every write bumps a per-user `rev` and stamps the row it touched.
- The client diffs the in-memory store against its last synced snapshot, queues
  the changes in `localStorage`, and flushes them in order.
- Other devices call `GET /api/sync?since=<rev>` and receive changed rows plus
  the ids of deleted rows.
- Deletes are soft (`deleted_at`) so other devices learn about them.
- Offline edits survive a reload; entries carry a `clientId`, so a retried
  create cannot duplicate.
- If the server rejects a queued change (validation or ownership), the client
  drops it and re-reads the full state rather than retrying forever.

The first time you sign in on a account that is empty on the server, the data
already on that device is uploaded once, with fresh ids.

---

## API

All endpoints are JSON. Non-GET requests need `X-Paisa-Client: web` when no
`Origin` header is present (this is what the app sends).

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Liveness + schema version (public) |
| `POST` | `/api/auth/signup` | Create an account, start a session |
| `POST` | `/api/auth/login` | Sign in |
| `POST` | `/api/auth/logout` | End this session |
| `POST` | `/api/auth/logout-all` | End every session for the user |
| `POST` | `/api/auth/password` | Change password, revoke other sessions |
| `GET` | `/api/auth/me` | Current user or `null` |
| `GET` | `/api/state` | Full state for the signed-in user |
| `PATCH` | `/api/profile` | Name, income, payday, split, currency |
| `PUT` | `/api/rules` | Cooling-off hours and thresholds |
| `PATCH` | `/api/settings` | Theme and onboarding flag |
| `POST` | `/api/accounts` · `PATCH`/`DELETE` `/api/accounts/:id` | Accounts (`?force=1` deletes their entries too) |
| `GET`/`POST` | `/api/transactions` | List (filter by `from`, `to`, `accountId`) / create |
| `PATCH`/`DELETE` | `/api/transactions/:id` | Edit / soft delete |
| `POST` | `/api/bills` · `PATCH`/`DELETE` `/api/bills/:id` | Recurring bills |
| `POST` | `/api/goals` · `PATCH`/`DELETE` `/api/goals/:id` | Savings goals |
| `POST` | `/api/goals/:id/contribute` | Add to a goal |
| `PUT` | `/api/budgets` | Set per-category monthly budgets |
| `GET` | `/api/statement` | Statement with running balance |
| `GET` | `/api/export.json` · `/api/export.csv` | Backup / statement download |
| `POST` | `/api/import` | Restore a backup into the signed-in account |
| `GET` | `/api/sync?since=N` | Changes since a revision |

### Data conventions

- **Money is stored as integer minor units** (paise/cents) and exchanged with
  the UI as major units, so `₹0.07` is exactly 7 and never `0.07000000001`.
- Every row is scoped by `user_id`; ids from one account cannot be read, edited,
  or referenced by another.
- `name` lives on `users`, not `settings` — profile reads join them.

---

## Scripts

| Command | What it does |
| --- | --- |
| `npm start` | Run the server |
| `npm test` | API suite + store maths + headless app boot |
| `npm run test:cloud` | Real browser: signup → edit → reload → second device → second user |
| `npm run shots` | Screenshot every route at desktop and 390px, fail on console errors |
| `npm run backup` | Consistent snapshot + integrity check + retention |

`scripts/api-test.js` and `scripts/cloud-check.js` use temporary databases and
servers, so they never touch your real data. The browser checks need Chrome at
the path in `CHROME_PATH` (default: the standard Windows install location).

---

## Security notes

- Passwords are hashed with **scrypt** (64-byte key, 16-byte salt) and compared
  in constant time.
- Sessions are 32-byte random tokens; only their SHA-256 hash is stored, so a
  database leak does not hand out live sessions. Sessions expire after 30 days.
- The cookie is `HttpOnly; SameSite=Lax` and `Secure` when
  `PAISA_SECURE_COOKIES=1`. **Set that to 1 in production.**
- State-changing requests are rejected when `Origin` does not match the host.
- Login, signup, and password-change attempts are rate limited in memory.
- A strict CSP, `nosniff`, `X-Frame-Options`, and a static-file allow-list keep
  `/server`, `/scripts`, dotfiles, and `*.db` from ever being served.
- Changing your password signs every other device out.

## Backups

```bash
node scripts/backup.js [outputDir]
```

Uses `VACUUM INTO` for a consistent copy while the server keeps running, checks
`PRAGMA integrity_check`, reports row counts, and keeps the newest
`PAISA_BACKUP_KEEP` files (default 14). To restore: stop the server, replace
`PAISA_DB` with the snapshot, start the server.

For deployment, HTTPS, systemd, and restore drills, see
[docs/DEPLOY.md](docs/DEPLOY.md).

---

## Design limits (by choice)

- One Node process, one SQLite file. That is plenty for a household-to-small-team
  product and keeps the whole backend auditable in an afternoon.
- No email verification or password reset email — there is no mail provider in
  scope. Password changes require the current password.
- Sync is last-write-wins with a durable offline queue; it is not a CRDT. Two
  people editing the same field at the same moment converge on the later write.
