# Requirements & Problem Framing

## 1. Real-World Scenario & Business Use Case
Wholesale distributors routinely juggle orders across phone calls, spreadsheets, and chat threads—causing overselling, pricing disputes after rates change, missing GST records, and zero visibility into pending approvals.

**Order desk** digitizes that workflow into a multi-tenant B2B ordering platform where each distributor operates in an isolated workspace with real-time stock reservation, structured order progression, frozen GST invoicing, and auditable activity logs.

### Primary Stakeholders & Decisions Enabled
| Stakeholder | Role in System | Key Decisions Enabled | Measurable Benefit |
|---|---|---|---|
| **Platform Operator** (`SUPER_ADMIN`) | Onboards/suspends distributors, views platform audit log & order volume | Which distributors are active; spotting anomalous or suspended activity | Single console for multi-tenant governance |
| **Distributor Manager** (`DISTRIBUTOR_ADMIN`) | Manages catalogue, stock, buyers, order approvals, fulfillment, GST details | What to restock (low-stock alerts), which orders to approve/ship/cancel, top-moving SKUs | Prevents overselling & speeds order-to-invoice turnaround |
| **Retail / Business Buyer** (`BUYER`) | Browses own distributor's catalogue, manages cart, places orders, views invoices | What is in stock at exact GST-inclusive price; status of placed orders | Eliminates manual quote errors & gives instant invoice access |

## 2. Problem Statement
Deliver a reliable, reproducible, multi-role B2B ordering web application backed by a relational database and REST API that enforces tenant isolation, prevents overselling under concurrent checkouts, preserves historical price and invoice accuracy, and can be started and validated by a mentor directly from the README.

### Inputs, Outputs & Constraints
- **Inputs:** Authenticated user credentials; distributor/buyer profiles; categories, products (SKU, price, GST %, stock, description, JPG/PNG photo); cart quantities; order status transitions; stock adjustments with reasons; distributor GSTIN/address.
- **Outputs:** Scoped product catalogues; reserved/updated inventory balances; sequential per-distributor orders; frozen GST tax invoices (printable/PDF); CSV order exports; dashboard KPIs & top-selling insights; `AuditLog` and `StockMovement` trails.
- **Constraints:**
  - Out of scope: email/SMS notifications and live payment gateways.
  - All monetary values computed in integer paise to prevent floating-point drift.
  - Uploaded product photos restricted to real JPG/PNG magic bytes under 2 MB.
  - Tenant identity derived strictly from the server-verified JWT session cookie (never from client-supplied IDs).

## 3. Core Business Rules
1. **Strict tenant isolation:** Each distributor and its buyers can read/write only their own records.
2. **Order state machine:** `PLACED → APPROVED → PACKED → SHIPPED → DELIVERED`. No skipping or reversing steps.
3. **Cancellation rules:** Buyers may cancel only in `PLACED`. Distributor admins may cancel in `PLACED`, `APPROVED`, or `PACKED`. Nobody can cancel after `SHIPPED`.
4. **Stock accounting:**
   - Reserved (`reserved += qty`) atomically on order placement when `stock - reserved >= qty`.
   - Released (`reserved -= qty`) on cancellation.
   - Deducted (`stock -= qty, reserved -= qty`) on shipping, writing a `StockMovement` entry.
   - Manual stock adjustments cannot drop `stock` below `reserved`.
5. **Pricing & invoice immutability:** Line `name`, `unitPrice`, and `taxRate` freeze at order placement from the locked DB row. On approval, an `Invoice` is created with per-tenant sequential numbering (`INV-000001`) and frozen seller/buyer snapshots (`sellerName`, `sellerGstin`, `sellerAddress`, `buyerName`, `buyerEmail`).

## 4. Success Metrics
1. **Zero overselling under concurrency:** 12 simultaneous buyers racing for 5 units result in exactly 5 orders, 7 rejections, and `stock >= reserved` preserved.
2. **Zero cross-distributor access:** All cross-tenant read/write attempts return `400`/`404` and leak zero rows.
3. **Reproducibility:** A mentor can boot the full stack (`docker compose up -d --build`) and run unit + integration tests using only [README.md](../README.md).

## 5. Acceptance Criteria Checklist (Mapped to Evidence)

| Acceptance Criterion | Implementation | Evidence |
|---|---|---|
| Role-based access (`SUPER_ADMIN`, `DISTRIBUTOR_ADMIN`, `BUYER`) | `Auth` guard + `need()` in [backend/src/main.ts](../backend/src/main.ts) | Integration test #3 in [validation.md](validation.md) |
| Cross-distributor isolation | `scope(user)` derived from JWT user record | Integration test #5 in [validation.md](validation.md) |
| REST API integration (frontend ↔ backend) | Same-origin proxy [route.ts](../frontend/app/api/%5B...path%5D/route.ts) | All integration tests & live app |
| Relational DB with migrations & constraints | Prisma schema + `0001_init` + `0002_integrity` | Integration test #7 (`CHECK` constraints) |
| Validation & error handling | `text()`, `optText()`, `num()`, strict `whole()`, magic-byte upload check, `PrismaErrorFilter` | Integration test #4 |
| Concurrency-safe stock reservation | Atomic `UPDATE "Product" ... RETURNING` inside `$transaction` | Integration test #8 (12 vs 5 → 5/7) |
| Frozen prices & invoice snapshots | `OrderItem` snapshot + `Invoice` seller/buyer snapshot + per-tenant `orderSeq` | Integration test #6 |
| Audit-friendly activity & stock records | `AuditLog` (with distributor attribution) + `StockMovement` + UI history view | Integration test #6 + Activity/Stock history UI |
| Deployment-ready configuration | Multi-stage-clean Dockerfiles, non-root `USER node`, healthchecks, security headers, CI workflow | `docker compose up -d --build` + [.github/workflows/ci.yml](../.github/workflows/ci.yml) |
| Version control & traceable docs | Git repo on `main` with full `docs/` package | `git log` + [README.md](../README.md) |
