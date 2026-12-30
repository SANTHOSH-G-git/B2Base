# Deploying B2Base

For a single Linux server running Docker. The stack is three containers: `db` (PostgreSQL), `api` (NestJS) and `web` (Next.js).

## 1. What you need
- A Linux server, 2 GB RAM or more, with Docker Engine and the Compose plugin
- Outbound internet for the first build (npm packages and base images). It can take 20 minutes on a slow connection.
- For HTTPS: a domain name pointing at the server, with ports 80 and 443 open

## 2. Install
```bash
unzip b2base-final.zip
cd b2base
cp .env.example .env
```

Replace **every** secret in `.env`. The example values are public, and the API will accept them. Generate random ones:

```bash
sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 16)/" .env
sed -i "s/^JWT_SECRET=.*/JWT_SECRET=$(openssl rand -hex 32)/" .env
sed -i "s/^SEED_PASSWORD=.*/SEED_PASSWORD=$(openssl rand -hex 8)/" .env
chmod 600 .env
grep SEED_PASSWORD .env   # the password for all demo accounts
```

Do this **before the first start**. The database and seed passwords are fixed once the data volume exists.

## 3. Start
Choose one.

### A. With HTTPS (use this for anything public)
Add to `.env`:
```
COOKIE_SECURE=true
WEB_BIND=127.0.0.1
```
Start the app, then put a reverse proxy in front. With [Caddy](https://caddyserver.com/docs/install), which gets certificates automatically, `/etc/caddy/Caddyfile` is:
```
your-domain.example {
    reverse_proxy 127.0.0.1:3000
}
```
```bash
docker compose up -d --build --wait
sudo systemctl reload caddy
```

### B. Plain HTTP (local or private network demo only)
```bash
docker compose up -d --build --wait
```
Open `http://SERVER_IP:3000`. Passwords travel unencrypted.

Ports published by Docker bypass `ufw` rules. The API is bound to `127.0.0.1` and the database is not published.

## 4. Check it
```bash
docker compose ps                        # db and api healthy, web up
curl http://127.0.0.1:4000/health        # {"status":"ok"}
docker compose exec -T api node --test dist/rules.test.js
```
The integration tests (`dist/integration.test.js`) write temporary records and sign in as `super@demo.in` with `SEED_PASSWORD`. Run them before real use, not on live data.

## 5. Accounts
| Email | Role |
|---|---|
| `super@demo.in` | Super Admin |
| `admin1@demo.in`, `admin2@demo.in`, `admin3@demo.in` | Distributor Admin |
| `buyer1@demo.in`, `buyer2@demo.in`, `buyer3@demo.in` | Buyer |

All use `SEED_PASSWORD`. The first start always creates these demo accounts and sample data. Before real use, sign in to each and change its password under Settings, or suspend the accounts you don't need.

## 6. Backup and restore
```bash
# Backup database and product photos
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > db.dump
docker compose exec -T api tar czf - -C /app/uploads . > uploads.tgz

# Restore (overwrites current data)
docker compose stop api web
docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' < db.dump
docker compose up -d --wait
docker compose exec -T api tar xzf - -C /app/uploads < uploads.tgz
```
Keep `.env` and the backups somewhere safe, off the server.

## 7. Update
Back up first. Unzip the new version over the same folder (your `.env` is kept), then:
```bash
docker compose up -d --build --wait
```
Database migrations run automatically and only go forward. To roll back, restore the previous code and the backup.

## 8. Troubleshooting
| Symptom | Cause and fix |
|---|---|
| Port 3000 or 4000 already in use | Stop the other app, or set `WEB_PORT` / `API_PORT` in `.env` |
| Sign-in succeeds but returns to the login page | `COOKIE_SECURE=true` without HTTPS |
| API keeps restarting | `docker compose logs api`; check `.env` lengths (`JWT_SECRET` 32+) |
| Database authentication failed | `POSTGRES_PASSWORD` changed after first start |
| Start over, **deleting all data** | `docker compose down -v && docker compose up -d --build` |

## Before real business use
Read [docs/limitations-and-roadmap.md](docs/limitations-and-roadmap.md). In particular, invoices are not certified GST compliant, and the HSN codes and tax rates in the demo catalogue are unverified examples. The bundled product photos show third-party brands and have no recorded licence: replace them.
