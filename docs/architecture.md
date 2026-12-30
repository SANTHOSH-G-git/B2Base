# Architecture & Technical Reference

## 1. System Overview

```mermaid
flowchart LR
  Browser["Browser (Next.js Client UI)"]
  Proxy["Next.js Route Handler (/api/*)"]
  API["NestJS 11 REST API (:4000)"]
  DB[("PostgreSQL 16 (Prisma 6)")]
  FS[("Uploads Volume (/app/uploads)")]

  Browser -->|"Same-origin cookies + JSON/multipart"| Proxy
  Proxy -->|"Proxies headers, cookies & body"| API
  API -->|"Parameterized queries & transactions"| DB
  API -->|"UUID-named JPG/PNG files"| FS
```

**Why same-origin `/api/*` proxying?** The browser talks only to `http://localhost:3000`, so `HttpOnly; SameSite=Strict` JWT cookies work cleanly without cross-origin CORS complexity.

## 2. Relational Data Model (ER Diagram)

```mermaid
erDiagram
  DISTRIBUTOR ||--o{ USER : employs
  DISTRIBUTOR ||--o{ CATEGORY : defines
  DISTRIBUTOR ||--o{ PRODUCT : owns
  DISTRIBUTOR ||--o{ ORDER : fulfills
  DISTRIBUTOR ||--o{ INVOICE : issues
  CATEGORY ||--o{ PRODUCT : groups
  PRODUCT ||--o{ PRODUCT_IMAGE : has
  PRODUCT ||--o{ STOCK_MOVEMENT : tracks
  PRODUCT ||--o{ CART_ITEM : added_to
  PRODUCT ||--o{ ORDER_ITEM : referenced_by
  USER ||--o{ CART_ITEM : owns
  USER ||--o{ ORDER : places
  ORDER ||--|{ ORDER_ITEM : contains
  ORDER ||--o| INVOICE : generates
```

### Key Database Constraints (`0002_integrity`)
- `Order`: `UNIQUE (distributorId, number)` — sequential per tenant via atomic `Distributor.orderSeq`
- `Invoice`: numbered from `Distributor.invoiceSeq` inside the approval transaction; `UNIQUE (distributorId, number)`, `UNIQUE (orderId)`, `buyerGstin`, `buyerAddress`, `interState`, plus frozen `sellerName`, `sellerGstin`, `sellerAddress`, `buyerName`, `buyerEmail`
- `Product`: `UNIQUE (distributorId, sku)`, `CHECK (price >= 0)`, `CHECK (taxRate BETWEEN 0 AND 100)`, `CHECK (stock >= 0)`, `CHECK (reserved >= 0)`, `CHECK (stock >= reserved)`, `CHECK (lowStockAt >= 0)`
- `CartItem` / `OrderItem`: `CHECK (quantity > 0)`
- `Order`: `CHECK (subtotal >= 0 AND tax >= 0 AND total >= 0)`
- `AuditLog`: `INDEX (distributorId, createdAt)`

## 3. REST API Summary

All private endpoints require a valid JWT cookie (`token`). Unauthorized requests return `401`; unauthorized roles return `403`; out-of-tenant resource IDs return `404` or `400`.

| Method & Path | Allowed Roles | Purpose |
|---|---|---|
| `GET /health` | Public | Liveness & PostgreSQL `SELECT 1` readiness check |
| `POST /auth/login` | Public | Verify credentials, rate-limit `(socket address, email)`, set `HttpOnly` JWT cookie |
| `POST /auth/logout` | Public | Clear session cookie |
| `GET /me`, `PATCH /me` | All signed-in | Read profile / update display name or password |
| `GET /me/distributor`, `PATCH /me/distributor` | `DISTRIBUTOR_ADMIN` | View & update own distributor GSTIN and address |
| `GET /dashboard` | All signed-in | Counts (products, orders, distributors) & low-stock alerts |
| `GET /insights` | All signed-in | Approved-order value, pending count, top 5 products |
| `GET /distributors`, `POST /distributors`, `PATCH /distributors/:id` | `SUPER_ADMIN` | List, onboard, suspend/activate, or edit distributors |
| `GET /buyers`, `POST /buyers`, `PATCH /buyers/:id` | `DISTRIBUTOR_ADMIN` | Manage buyer accounts in own tenant |
| `GET /categories`, `POST /categories` | Signed-in / Admin | Tenant-scoped product categories |
| `GET /products?q=&category=` | All signed-in | Search & filter products (buyers see active only) |
| `POST /products`, `PATCH /products/:id` | `DISTRIBUTOR_ADMIN` | Create/edit product (SKU, description, price, GST, visibility) |
| `POST /products/:id/photo`, `GET /images/:id` | Admin / Scoped | Upload JPG/PNG (magic-byte validated) & serve tenant-scoped image |
| `POST /products/:id/stock` | `DISTRIBUTOR_ADMIN` | Atomic stock adjustment (`stock + change >= reserved`) + movement log |
| `GET /products/:id/movements` | Super / Admin | Recent stock movement history with actor names |
| `GET /cart`, `POST /cart` | `BUYER` | View cart / set quantity (`0` removes item) |
| `POST /orders` | `BUYER` | Atomic checkout: reserve stock, return locked prices, increment tenant `orderSeq` |
| `GET /orders` | All signed-in | List orders with items & frozen invoice snapshot (scoped to buyer or tenant) |
| `PATCH /orders/:id` | Admin / Buyer (cancel `PLACED`) | Advance status or cancel atomically; creates invoice on `APPROVED`, deducts stock on `SHIPPED` |
| `GET /audit` | Super / Admin | Recent 100 audit records with actor & distributor names |

## 4. Security & Multi-Tenancy Model
- **Password hashing:** `bcryptjs` cost factor 12.
- **Session management:** JWT signed with `JWT_SECRET` (minimum 32 chars enforced at startup), stored in `HttpOnly; SameSite=Strict` cookie (`Secure` toggleable via `COOKIE_SECURE=true`).
- **Tenant scoping:** `scope(user)` returns `{}` only for `SUPER_ADMIN`; otherwise `{ distributorId: user.distributorId }`. Active status of both the user *and* their distributor is checked on every request inside `Auth.canActivate`.
- **Hardened HTTP headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `X-Powered-By` disabled.
- **File uploads:** 2 MB limit, JPG/PNG verified via file header magic bytes (`ffd8ff` / `89504e47`), stored under random UUID filenames outside the public directory, served only through tenant-scoped `GET /images/:id`.
- **CSV injection defense:** Formula-leading cells (`=`, `+`, `-`, `@`) are prefixed with `'` during export.
- **Login throttling:** Per `(IP, email)` limiter (5 attempts per 15 min) with automatic pruning of expired entries.
