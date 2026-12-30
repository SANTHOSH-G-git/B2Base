# B2Base — B2B Order Management Platform

A multi-tenant, role-based B2B wholesale ordering platform built with **Next.js 15**, **NestJS 11**, **PostgreSQL 16**, **Prisma 6**, **JWT HTTP-only cookies**, and **Docker Compose**.

Designed and built as **Project 1 (Foundation / Core Industry Task)** for the Arrowstack Full Stack Development Internship.

---

## Key Capabilities
- **Multi-role access & tenant isolation:** `SUPER_ADMIN`, `DISTRIBUTOR_ADMIN`, and `BUYER`, with every tenant query scoped strictly from the authenticated session.
- **Catalogue & inventory:** Categories, search, SKU uniqueness per distributor, descriptions, JPG/PNG photo uploads with magic-byte verification, low-stock alerts, stock adjustments (guarded against dropping below reserved stock), and per-product `StockMovement` history.
- **Cart & concurrency-safe ordering:** Transactional checkout locks product rows with `UPDATE ... RETURNING` so prices/tax are authoritative and stock is never oversold under concurrent orders.
- **GST-style tax invoices:** HSN codes, buyer GSTIN and billing address, CGST/SGST or IGST chosen from the two state codes, and the amount in words.
- **Order lifecycle & GST invoicing:** `PLACED → APPROVED → PACKED → SHIPPED → DELIVERED` (with role-based `CANCELLED`). Order and invoice numbers each have their own consecutive series **per distributor**. Invoices freeze seller GSTIN/address and buyer details as snapshots on approval and print cleanly to PDF.
- **Auditability & insights:** `AuditLog` (with distributor attribution for Super Admin), dashboard KPIs, sales/purchase insights, order status filters, and CSV export with formula-injection escaping.
- **Database integrity:** PostgreSQL `CHECK` constraints enforce non-negative prices/stock/reserved, `stock >= reserved`, tax rates in `[0, 100]`, and positive quantities.
- **Automated testing & CI:** Unit tests, live integration/security/concurrency test suite, and GitHub Actions CI workflow.

---

## Quick Start (Reproducible Setup)

**Prerequisites:** Docker and Docker Compose.

```bash
cp .env.example .env
# Edit .env:
#   - Set POSTGRES_PASSWORD (letters and numbers only, min 8 chars)
#   - Set JWT_SECRET (random string, 32+ characters)
#   - Set SEED_PASSWORD (min 8 characters)

docker compose up -d --build
```

- **Web app:** http://localhost:3000
- **API health:** http://localhost:4000/health (reachable from the host only)

To put it on a server, follow [DEPLOY.md](DEPLOY.md).

On startup, the API waits for PostgreSQL to become healthy, automatically runs `prisma migrate deploy`, seeds demo data once (3 distributors, 7 accounts, 29 products with photos from `backend/seed-assets/`, sample orders), and serves traffic. The web container waits until `/health` reports healthy.

---

## Demo Accounts

All demo accounts share `SEED_PASSWORD` from your `.env` file.

| Role | Email | Scope |
|---|---|---|
| Super Admin | `super@demo.in` | All distributors, platform audit logs |
| Distributor Admin 1 | `admin1@demo.in` | Southline Supplies |
| Distributor Admin 2 | `admin2@demo.in` | Metro Wholesale |
| Distributor Admin 3 | `admin3@demo.in` | Peak Peripherals |
| Buyer 1 | `buyer1@demo.in` | Southline Supplies catalogue & own orders |
| Buyer 2 | `buyer2@demo.in` | Metro Wholesale catalogue & own orders |
| Buyer 3 | `buyer3@demo.in` | Peak Peripherals catalogue & own orders |

A fresh database is seeded with delivered, approved and pending sample orders. `buyer2` is out of state, so that invoice shows IGST. Existing data is not reseeded.

---

## Verification & Tests

Run unit tests (pure business rules — GST rounding, transitions, cancellation rules):
```bash
docker compose exec -T api node --test dist/rules.test.js
```

Run live integration, RBAC, tenant isolation, DB constraint, and concurrency tests (cleans up all synthetic records automatically):
```bash
docker compose exec -T api node --test dist/integration.test.js
```

Latest captured results: **4/4 unit tests** and **13/13 integration tests** passing, including **12 simultaneous buyers competing for 5 units → exactly 5 orders created, 7 rejected, 0 oversell**. See [docs/validation.md](docs/validation.md).

---

## Screenshots

See [docs/screenshots/](docs/screenshots/README.md) for the suggested screenshot list. Once you drop PNGs into `docs/screenshots/`, uncomment the lines below so they render here on GitHub:

<!--
### Login & Dashboard
![B2Base Login](docs/screenshots/01-login.png)
![B2Base Dashboard](docs/screenshots/02-dashboard.png)

### Product Catalogue & Orders
![B2Base Products](docs/screenshots/03-products.png)
![B2Base Orders](docs/screenshots/04-orders.png)

### GST Tax Invoice & Super Admin
![B2Base Tax Invoice](docs/screenshots/05-invoice.png)
![B2Base Super Admin](docs/screenshots/06-super-admin.png)

### Automated CI Verification
![B2Base GitHub Actions CI](docs/screenshots/07-ci-green.png)
-->

---

## Project Documentation

| Document | Purpose |
|---|---|
| [DEPLOY.md](DEPLOY.md) | Server setup, HTTPS, backups, updates and troubleshooting |
| [docs/requirements.md](docs/requirements.md) | Stakeholders, business use case, scope, constraints, acceptance criteria mapped to evidence |
| [docs/architecture.md](docs/architecture.md) | System diagram, Mermaid ER diagram, API reference, security & tenancy model |
| [docs/decisions.md](docs/decisions.md) | Decision log (ADRs) explaining key engineering choices and trade-offs |
| [docs/validation.md](docs/validation.md) | Test matrix, captured test output, concurrency benchmark, edge-case coverage |
| [docs/limitations-and-roadmap.md](docs/limitations-and-roadmap.md) | Known limitations, 10× scaling plan, production-readiness roadmap |
| [docs/demo-and-viva.md](docs/demo-and-viva.md) | Step-by-step mentor demo walkthrough and interview/viva answers |

---

## Troubleshooting

- **`JWT_SECRET must be at least 32 characters`:** Generate a longer value in `.env` and restart `api`.
- **`SEED_PASSWORD must be at least 8 characters`:** Update `SEED_PASSWORD` in `.env` before first boot.
- **Database connection failure:** Ensure `POSTGRES_PASSWORD` uses letters/numbers only (special characters such as `@`, `:`, `/` break the unencoded URL in `docker-compose.yml`).
- **Fresh reset (deletes local data):** `docker compose down -v && docker compose up -d --build`.

---

## Stack & Structure

```text
.
├── .github/workflows/ci.yml      # Automated backend build/tests + frontend build
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma         # Relational schema (11 models, 2 enums)
│   │   └── migrations/           # 0001_init, 0002_integrity, 0003_gst_invoicing
│   ├── seed-assets/              # 23 bundled product JPEGs for offline first-boot seed
│   └── src/
│       ├── main.ts               # NestJS controllers, auth, guards, security headers
│       ├── rules.ts              # Pure business rules (transitions, cancel, paise GST)
│       ├── rules.test.ts         # Unit tests
│       ├── integration.test.ts   # API, RBAC, isolation, CHECK, concurrency tests
│       └── seed.ts               # Idempotent one-time demo seed
├── frontend/
│   └── app/
│       ├── api/[...path]/route.ts # Same-origin proxy forwarding cookies to NestJS
│       ├── icons.tsx              # Lightweight SVG icon set & BrandMark
│       ├── layout.tsx             # Root HTML & Inter font loading
│       ├── globals.css            # Marketplace design system & print invoice styles
│       ├── money.ts               # Indian-grouping rupee amount-in-words helper
│       └── page.tsx               # Multi-role B2B web workspace
├── docs/                          # Internship documentation, evidence & screenshots/
└── docker-compose.yml             # db + api + web with healthchecks & named volumes
```
