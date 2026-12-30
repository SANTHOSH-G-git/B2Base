# Engineering Decision Log (ADRs)

Documenting the major design choices, alternatives considered, and trade-offs.

---

### ADR-01: Reserve Stock on Order Placement, Deduct on Shipping
- **Context:** Multiple buyers may order the same limited-stock SKU simultaneously, while orders can still be cancelled before dispatch.
- **Decision:** Track `stock` (physical on-hand) and `reserved` separately. Atomically increment `reserved` when placing an order (`WHERE stock - reserved >= qty`), decrement `reserved` on cancellation, and decrement both on shipping.
- **Why:** Prevents overselling immediately at checkout while keeping physical warehouse counts accurate until goods leave the building.
- **Trade-off:** Slightly more complex state accounting, mitigated by PostgreSQL `CHECK (stock >= reserved)` and `StockMovement` logs.

### ADR-02: `UPDATE ... RETURNING` Inside Transactions for Checkout
- **Context:** Under PostgreSQL `READ COMMITTED`, reading a product price in `cartItem.findMany` and later updating stock leaves a window where a concurrent admin price edit causes a mismatch.
- **Decision:** Capture `id`, `name`, `price`, and `taxRate` directly from `UPDATE "Product" ... RETURNING` inside `db.$transaction`, sorted by `productId ASC`.
- **Why:** Guarantees locked, authoritative pricing at the instant stock is reserved and prevents deadlocks on multi-item carts.

### ADR-03: Integer Paise Arithmetic for GST Totals
- **Context:** Floating-point arithmetic produces rounding drift (e.g., `0.1 * 3 = 0.30000000000000004`).
- **Decision:** Compute line subtotals and per-line GST in integer paise (`Math.round(price * 100)`) in both [backend/src/rules.ts](../backend/src/rules.ts) and cart preview [frontend/app/page.tsx](../frontend/app/page.tsx).
- **Why:** Exact rupee/paisa match between cart preview, persisted order totals, and tax invoices.

### ADR-04: Per-Tenant Sequential Order & Invoice Numbers + Immutable Snapshots
- **Context:** A global `autoincrement()` leaks order volume across competing distributors. Reading live distributor GSTIN/address onto invoices mutates historical records whenever a business updates its profile.
- **Decision:** Maintain `Distributor.orderSeq` (incremented at checkout) and `Distributor.invoiceSeq` (incremented at approval, so cancellations leave no invoice gaps), enforce `UNIQUE (distributorId, number)` on both `Order` and `Invoice`, and snapshot `sellerName`, `sellerGstin`, `sellerAddress`, `buyerName`, and `buyerEmail` directly on `Invoice`.
- **Why:** Preserves business confidentiality across tenants and keeps issued tax invoices historically immutable.

### ADR-05: Session-Scoped JWT in `HttpOnly; SameSite=Strict` Cookies + Same-Origin Proxy
- **Context:** Storing JWTs in `localStorage` exposes them to XSS. Passing `distributorId` from the client invites tenant-spoofing bugs.
- **Decision:** Issue `HttpOnly; SameSite=Strict` cookies via NestJS, proxy browser calls through Next.js `/api/[...path]`, and derive `distributorId` exclusively from the database-verified user record.
- **Why:** Stronger CSRF/XSS posture, zero CORS configuration headaches, and instant revocation when a user or distributor is suspended.

### ADR-06: Database `CHECK` Constraints as Defense-in-Depth
- **Context:** Application checks alone can be bypassed by future bugs or manual SQL edits.
- **Decision:** Enforce invariants directly in PostgreSQL (`0002_integrity/migration.sql`): `stock >= reserved`, `reserved >= 0`, `price >= 0`, `taxRate` in `[0, 100]`, `quantity > 0`.
- **Why:** Guarantees impossible inventory states can never be persisted.

### ADR-07: Marketplace UI System Without Heavy Component Libraries
- **Context:** The platform serves wholesale buyers and distributors daily and benefits from familiar Indian B2B marketplace ergonomics (sticky search bar + category selector, indigo hero/banners, crisp card grids, structured Account dropdown).
- **Decision:** Build a cohesive CSS custom-property design system (`globals.css`) and tiny inline SVG icons (`icons.tsx`) with zero extra npm dependencies.
- **Why:** Fast Docker builds, tiny bundle size, consistent look across every view, and clean `@media print` invoice output.

### ADR-08: Idempotent One-Time Seeding
- **Context:** Re-running bcrypt hashing and demo buyer upserts on every container boot wastes CPU and resurrects deleted demo buyers.
- **Decision:** Exit `seed.ts` immediately if `db.user.count() > 0`; keep `npm run seed` available for explicit manual seeding.
- **Why:** Faster container restarts and safer behavior after initial setup.
