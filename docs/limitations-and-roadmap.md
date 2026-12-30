# Known Limitations & Production-Readiness Roadmap

## 1. Current Known Limitations (Honest Disclosure)
1. **In-memory login rate limiter:** Tracked per process in a `Map`. Resets on container restart and does not coordinate across multiple API replicas. It keys on the socket address and email, so behind the web proxy it is effectively per account: forged headers cannot bypass it, but someone can lock another user out for 15 minutes. A trusted reverse proxy supplying the client IP would fix that.
2. **List caps without cursor pagination:** `GET /products`, `GET /orders`, and `GET /audit` cap at `take: 100`. Order search, status filtering, and CSV export run client-side over those 100 rows.
3. **Local disk image storage:** Uploaded product photos live on the Docker `uploads` volume; multiple uploads keep older files on disk with no delete/reorder endpoint yet.
4. **Single-file modules:** Core API routes live in [backend/src/main.ts](../backend/src/main.ts) and UI screens live in [frontend/app/page.tsx](../frontend/app/page.tsx). Clean for MVP scope, but worth splitting before expanding further.
5. **No refresh-token revocation store / MFA:** JWT sessions expire after 8 hours; suspending a user or distributor blocks access immediately via the DB lookup on every request, though password-change does not invalidate already-issued JWTs until expiry.
6. **Out-of-scope integrations:** No email/SMS notifications or live payment gateway webhooks (intentionally excluded per [requirements.md](requirements.md)).
7. **Automated browser E2E not yet added:** API/concurrency flows are automated, while visual UI flows were verified manually/build-checked rather than via Playwright.
8. **Invoices are not certified GST compliant:** no e-invoicing (IRN/QR), credit notes, financial-year numbering reset or place-of-supply override. A buyer without a GSTIN is treated as intra-state, and GSTIN checks cover format only, not the checksum.

## 2. What Changes at 10× Scale (Viva Question Prep)
1. **Database:** Add composite indexes (`Order(distributorId, status, createdAt)`, `Product(distributorId, active, categoryId)`), enable connection pooling (PgBouncer), and move read-heavy dashboards/insights to materialized views or cached aggregates.
2. **Pagination & server-side search:** Cursor pagination on `orders`, `products`, and `audit`; PostgreSQL `tsvector` or trigram (`pg_trgm`) indexes for fast SKU/name search.
3. **Horizontal API scaling:** Move login rate limiting & short-lived session caches to **Redis**; offload uploaded product images to **S3/GCS/Cloudflare R2** behind a CDN with signed URLs or public thumbnails.
4. **Concurrency hotspot on `Distributor.orderSeq`:** Fine for tens of orders/sec per tenant; at extreme throughput, switch to Redis-backed batched sequences or per-tenant advisory/chunked sequence blocks.
5. **Observability:** Structured JSON logs (Pino), OpenTelemetry tracing, Prometheus metrics (checkout latency, 400/401/403/500 rates, stock rejection count), and alerting.

## 3. Production-Readiness Roadmap
| Phase | Items |
|---|---|
| **Short-term** | Split `main.ts` into NestJS feature modules (`auth`, `distributors`, `catalog`, `orders`, `audit`); split `page.tsx` into route-based components; add image deletion (`DELETE /images/:id`); add Playwright E2E smoke tests in CI |
| **Mid-term** | Server-side filtering & cursor pagination; date-range sales reports; password-changed-at JWT revocation; Redis rate limiting; `COOKIE_SECURE=true` behind TLS reverse proxy (Caddy/Nginx) |
| **Long-term** | Object storage for product media; email/WhatsApp order notifications via background queue (BullMQ); payment reconciliation / credit-limit ledger; automated daily Postgres backups with restore drills |
