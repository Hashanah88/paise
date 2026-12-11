# Deploying Paisa

Paisa is one Node process and one SQLite file. A ₹400/month VPS is enough for a
small team; the important parts are HTTPS, backups, and keeping the database off
the public web root.

---

## 1. Requirements

- Node **22.13+** (`node:sqlite` is built in; no `npm install` needed).
- A domain name and TLS. Use Caddy, nginx, or your platform's proxy.
- Writable directory for the database and backups.

```bash
git clone <your-repo> /srv/paisa
cd /srv/paisa
```

There are no dependencies to install. Do not run `npm install` — there is
nothing to fetch.

---

## 2. Configuration

Set these in the service, not in the repo:

| Variable | Production value |
| --- | --- |
| `HOST` | `127.0.0.1` (let the proxy terminate TLS) |
| `PORT` | `8787` |
| `PAISA_DB` | `/var/lib/paisa/paisa.db` |
| `PAISA_SECURE_COOKIES` | `1` |
| `PAISA_LOG_LEVEL` | `info` |

`PAISA_SECURE_COOKIES=1` is required behind HTTPS. Without it the session cookie
is sent over plain HTTP too.

Create the data directory owned by the service user:

```bash
sudo install -d -o paisa -g paisa /var/lib/paisa /var/backups/paisa
```

---

## 3. systemd

`/etc/systemd/system/paisa.service`:

```ini
[Unit]
Description=Paisa
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=paisa
WorkingDirectory=/srv/paisa
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=8787
Environment=PAISA_DB=/var/lib/paisa/paisa.db
Environment=PAISA_SECURE_COOKIES=1
Environment=PAISA_LOG_LEVEL=info
ExecStart=/usr/bin/node server/index.js
Restart=always
RestartSec=3

# Hardening
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/paisa /var/backups/paisa
CapabilityBoundingSet=

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now paisa
sudo systemctl status paisa
journalctl -u paisa -f          # structured JSON lines
```

The process handles `SIGINT`/`SIGTERM` by closing the HTTP server and the
database, so `systemctl restart` is safe.

---

## 4. TLS and reverse proxy

### Caddy (simplest)

```caddyfile
paisa.example.com {
    reverse_proxy 127.0.0.1:8787
}
```

Caddy obtains and renews certificates automatically. Paisa sets `Secure` cookies
from the environment variable, not from the proxy.

### nginx

```nginx
server {
    listen 443 ssl http2;
    server_name paisa.example.com;

    ssl_certificate     /etc/letsencrypt/live/paisa.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/paisa.example.com/privkey.pem;

    client_max_body_size 2m;   # backups are imported as JSON

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}

server {
    listen 80;
    server_name paisa.example.com;
    return 301 https://$host$request_uri;
}
```

`X-Forwarded-For` matters: login rate limiting keys on it.

Behind a proxy, `Origin` still carries the public host, and Paisa compares it to
the `Host` header the proxy forwards. **Pass `Host` through unchanged** or
state-changing requests will be rejected with 403.

---

## 5. Backups

Snapshot without downtime, verify, and keep the newest 14:

```bash
PAISA_DB=/var/lib/paisa/paisa.db \
PAISA_BACKUP_KEEP=14 \
node /srv/paisa/scripts/backup.js /var/backups/paisa
```

Nightly cron:

```cron
15 2 * * * paisa PAISA_DB=/var/lib/paisa/paisa.db PAISA_BACKUP_KEEP=14 /usr/bin/node /srv/paisa/scripts/backup.js /var/backups/paisa >> /var/log/paisa-backup.log 2>&1
```

Copy backups off the machine (object storage, another host). A backup on the
same disk survives a bad migration, not a dead server.

### Restore drill

Rehearse this before you need it:

```bash
sudo systemctl stop paisa
cp /var/backups/paisa/paisa-2026-01-01_02-15-00-000.db /var/lib/paisa/paisa.db
sudo chown paisa:paisa /var/lib/paisa/paisa.db
sudo systemctl start paisa
curl -fsS http://127.0.0.1:8787/api/health
```

Two people can be signed in while you restore — they will simply re-fetch on
their next request.

---

## 6. Schema changes

Migrations are append-only in `server/db.js`:

```js
const MIGRATIONS = [
  { version: 1, sql: SCHEMA_V1 },
  // { version: 2, sql: "ALTER TABLE ..." },
];
```

The runner records progress in `meta.schema_version` and wraps each step in a
transaction. Ship a backup first; the migration applies automatically on the
next boot and is logged as `migration_applied`.

Never edit a migration that has run in production. Add a new one.

---

## 7. Monitoring

Every request to `/api/*` logs one JSON line:

```json
{"at":"2026-01-01T02:15:00.000Z","level":"info","event":"request","method":"POST","path":"/api/auth/login","status":200,"ms":41,"ip":"203.0.113.9","userId":"usr_…"}
```

Useful signals:

- `status >= 500` or `event:"request_failed"` — look at the stack in the same line.
- A burst of `event:"login_failed"` — guessing attempt; the limiter returns 429.
- `event:"migration_applied"` — expected once per release.
- Container/platform health check: `GET /api/health` returns
  `{"ok":true,"service":"paisa","schema":2}`.

Rate limits are in-memory and per process. If you ever run more than one
instance, move them to a shared store first.

---

## 8. Security checklist

- [ ] `PAISA_SECURE_COOKIES=1` and the site is only reachable over HTTPS.
- [ ] `HOST=127.0.0.1`; only the proxy is public.
- [ ] Database and backups are outside any served directory (they are blocked
      by the static allow-list anyway, but keep them out).
- [ ] Nightly backups leave the machine.
- [ ] Restore drill performed at least once.
- [ ] `PAISA_LOG_LEVEL=info`; alert on `request_failed`.
- [ ] Node stays on a supported release.
- [ ] `/api/health` is monitored externally.

---

## 9. Scaling

SQLite with WAL mode handles thousands of writes per second on a single box, far
beyond this app's needs. If you outgrow one process:

1. Move the database to Postgres and keep the same route handlers.
2. Replace the in-memory rate limiter with a shared store.
3. Serve the static shell from a CDN; keep `/api/*` on the app.

Do that only when measurements say you must — the single-file design is a
feature, not a shortcut.
