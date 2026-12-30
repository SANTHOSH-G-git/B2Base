# Validation & Test Evidence

Date captured: **2026-12-30**  
Environment: Docker Compose stack (`postgres:16-alpine`, NestJS 11 / Node 22, Next.js 15.5.31)

## 1. Automated Test Summary

| Suite | Command | Result | Duration |
|---|---|---|---:|
| Unit tests ([rules.test.ts](../backend/src/rules.test.ts)) | `docker compose exec -T api node --test dist/rules.test.js` | **4 / 4 passed** | `109 ms` |
| Integration, security & concurrency ([integration.test.ts](../backend/src/integration.test.ts)) | `docker compose exec -T api node --test dist/integration.test.js` | **13 / 13 passed** | `6.0 s` |
| Production build (API + Web) | `docker compose up -d --build` | **Passed** (`db`, `api`, `web` healthy/started) | not re-timed |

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
| **Concurrency (No Overselling)** | 12 simultaneous buyers racing via `Promise.all` for `stock = 5` → **exactly 5 succeeded (`201`), 7 rejected (`400`) in 237 ms**; final `stock = 5, reserved = 5`; 5 unique sequential order numbers | ✅ Pass |
| **Concurrent Approval Race** | 5 simultaneous `APPROVED` transitions on the same `PLACED` order → **exactly 1 succeeded (`200`), exactly 1 invoice created** | ✅ Pass |
| **GST Rounding Rules** | Unit test verifies exact paise totals (`0.1 × 3 @ 18%` + `999.99 × 2 @ 5%` = `2000.28 + 100.05 = 2100.33`) | ✅ Pass |

## 3. Latest Run

Unit tests: **4 passed, 0 failed**. Integration tests: **13 passed, 0 failed** (about 6 s):

1. health and security headers
2. authentication and logout
3. role-based access
4. input validation
5. cross-distributor isolation
6. order lifecycle and invoice snapshot
7. database CHECK constraints
8. 12-buyer concurrency race
9. consecutive invoice numbers
10. HSN, buyer GSTIN and inter-state snapshot
11. hidden products
12. forged X-Forwarded-For cannot bypass the login limit
13. suspended distributor login

## 4. Test Cleanup & Data Safety
Every integration test creates two isolated temporary distributors (`Test Dist A/B <timestamp>`) with synthetic users, categories, products, orders, and invoices, and deletes them all in FK-safe order inside `after()`. Demo seed accounts (`super@demo.in`, `admin1-3@demo.in`, `buyer1-3@demo.in`) remain untouched.
