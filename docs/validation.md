# Validation & Test Evidence

Date captured: **2026-12-30**  
Environment: Docker Compose stack (`postgres:16-alpine`, NestJS 11 / Node 22, Next.js 15.5.31)

## 1. Automated Test Summary

| Suite | Command | Result | Duration |
|---|---|---|---:|
| Unit tests ([rules.test.ts](../backend/src/rules.test.ts)) | `docker compose exec -T api node --test dist/rules.test.js` | **3 / 3 passed** | `48.8 ms` |
| Integration, security & concurrency ([integration.test.ts](../backend/src/integration.test.ts)) | `docker compose exec -T api node --test dist/integration.test.js` | **8 / 8 passed** | `3,235.7 ms` |
| Production build (API + Web) | `docker compose up -d --build` | **Passed** (`db`, `api`, `web` healthy/started) | `42 s` |

## 2. Test Coverage Matrix

| Area | What Was Tested | Outcome |
|---|---|---|
| **Health & Security Headers** | `GET /health` returns `{ status: "ok" }`, sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, removes `X-Powered-By` | ✅ Pass |
| **Authentication** | Unauthenticated requests return `401`; invalid password returns `401`; login sets `HttpOnly; SameSite=Strict` cookie; logout clears cookie | ✅ Pass |
| **RBAC** | Buyer blocked from creating products / reading audit (`403`); Distributor admin blocked from creating distributors (`403`); Super admin blocked from cart (`403`) | ✅ Pass |
| **Input Validation** | Negative price (`400`), float stock (`400`), duplicate SKU (`400`), float cart qty (`400`), fake PNG magic bytes (`400`), unknown distributor UUID (`404`, not `500`) | ✅ Pass |
| **Cross-Distributor Isolation** | Admin A cannot assign Cat B (`400`), edit/adjust/view movements of Prod B (`404`), view/approve Order B (`404`); Buyer A cannot add Prod B to cart (`404`) or cancel Order B (`404`) | ✅ Pass |
| **Order Lifecycle & Immutability** | Per-tenant order numbering starts at `#1` independently for Dist A & B; stock cannot drop below reserved; price edits after checkout do not alter frozen `OrderItem.unitPrice`; distributor GSTIN/address edits after approval do not alter frozen `Invoice` snapshot; shipping deducts stock + writes `StockMovement`; cancel after shipping rejected (`400`); cancel before shipping releases `reserved` | ✅ Pass |
| **DB `CHECK` Constraints** | Direct SQL `UPDATE` forcing `reserved > stock` and `stock = -1` rejected by PostgreSQL | ✅ Pass |
| **Concurrency (No Overselling)** | 12 simultaneous buyers racing via `Promise.all` for `stock = 5` → **exactly 5 succeeded (`201`), 7 rejected (`400`) in 51 ms**; final `stock = 5, reserved = 5`; 5 unique sequential order numbers | ✅ Pass |
| **Concurrent Approval Race** | 5 simultaneous `APPROVED` transitions on the same `PLACED` order → **exactly 1 succeeded (`200`), exactly 1 invoice created** | ✅ Pass |
| **GST Rounding Rules** | Unit test verifies exact paise totals (`0.1 × 3 @ 18%` + `999.99 × 2 @ 5%` = `2000.28 + 100.05 = 2100.33`) | ✅ Pass |

## 3. Captured Test Output

```text
=== UNIT TESTS ===
TAP version 13
# Subtest: totals include GST without rounding drift
ok 1 - totals include GST without rounding drift
# Subtest: orders move forward one step at a time
ok 2 - orders move forward one step at a time
# Subtest: cancel rules depend on role and status
ok 3 - cancel rules depend on role and status
1..3
# tests 3
# pass 3
# fail 0
# duration_ms 48.83582

=== INTEGRATION TESTS ===
TAP version 13
# Subtest: health endpoint returns ok with security headers
ok 1 - health endpoint returns ok with security headers
# Subtest: authentication enforces valid sessions and logout clears cookie
ok 2 - authentication enforces valid sessions and logout clears cookie
# Subtest: role-based access blocks unauthorized actions
ok 3 - role-based access blocks unauthorized actions
# Subtest: validation rejects malformed inputs, floats, bad uploads, and returns 404 on unknown IDs
ok 4 - validation rejects malformed inputs, floats, bad uploads, and returns 404 on unknown IDs
# Subtest: cross-distributor tenant isolation prevents reading or mutating another tenant data
ok 5 - cross-distributor tenant isolation prevents reading or mutating another tenant data
# Subtest: order lifecycle freezes prices & invoice snapshot, updates stock atomically, and logs movements
ok 6 - order lifecycle freezes prices & invoice snapshot, updates stock atomically, and logs movements
# Subtest: database CHECK constraints prevent invalid stock states directly
ok 7 - database CHECK constraints prevent invalid stock states directly
#   [concurrency] 12 simultaneous buyers vs 5 stock -> 5 succeeded, 7 rejected (51 ms)
# Subtest: concurrency: 12 simultaneous buyers racing for 5 units result in exactly 5 orders and 0 oversell
ok 8 - concurrency: 12 simultaneous buyers racing for 5 units result in exactly 5 orders and 0 oversell
1..8
# tests 8
# pass 8
# fail 0
# duration_ms 3235.733083
```

## 4. Test Cleanup & Data Safety
Every integration test creates two isolated temporary distributors (`Test Dist A/B <timestamp>`) with synthetic users, categories, products, orders, and invoices, and deletes them all in FK-safe order inside `after()`. Demo seed accounts (`super@demo.in`, `admin1-3@demo.in`, `buyer1-3@demo.in`) remain untouched.
