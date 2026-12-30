# Mentor Demo Script & Viva / Interview Prep

## 1. 5-Minute Live Demo Walkthrough
1. **Startup & reproducibility:** Show `docker compose ps` (`db` healthy, `api` healthy, `web` running) and open `http://localhost:4000/health` (`{ "status": "ok" }`).
2. **Super Admin (`super@demo.in`):**
   - Point out the marketplace topbar, indigo hero stats strip, and Account dropdown.
   - Open **Sellers** → show GSTIN/address editing and suspend/activate toggle.
   - Open **Activity** → show audit log with **Distributor** column across tenants.
3. **Distributor Admin (`admin1@demo.in`):**
   - Open **Dashboard** → KPIs, sales insights progress bars, low-stock alerts, category tiles.
   - Open **Products** → category grouping, search bar, upload a photo, open **Edit details** (visibility dropdown + description), open **Stock history** (`Opening stock` + movements).
   - Open **Settings** → show **Distributor Invoice Details** (`GSTIN` / `Address`).
4. **Buyer (`buyer1@demo.in`):**
   - Show buyer only sees **Southline Supplies** active products (zero visibility into other distributors).
   - Add items to **Cart** → show live header badge and exact paise-based GST summary.
   - Click **Place order** → order moves to `PLACED` with the next per-tenant number and stock `available` drops immediately.
5. **Order Lifecycle & Frozen Invoice:**
   - Switch back to `admin1@demo.in` → approve order → **View Invoice** → show the next consecutive invoice number, HSN codes, CGST/SGST split (IGST for `buyer2`), amount in words, frozen seller GSTIN/address, and print/PDF view.
   - Advance `PACKED → SHIPPED` → check product **Stock history** to confirm `-qty` deduction movement.
6. **Validation Evidence:**
   - Run `docker compose exec -T api node --test dist/rules.test.js` and `dist/integration.test.js` live to show all unit and integration tests (incl. the 12-vs-5 concurrency test) passing.

---

## 2. Viva / Interview Questions — Prepared Answers

**1. What business or user problem does the project solve, and how did you define success?**  
Small wholesale distributors manage orders manually via chat/spreadsheets, leading to overselling, price disputes, and inconsistent GST billing. B2Base centralizes catalogue, stock reservation, order approvals, and frozen invoices inside tenant-isolated workspaces. Success was defined strictly as: (a) zero overselling under concurrent orders, (b) zero cross-distributor data access, and (c) full mentor reproducibility from the README.

**2. Which design or technical decision had the biggest impact on the result?**  
Splitting inventory into `stock` and `reserved` and executing `UPDATE "Product" SET reserved = reserved + qty WHERE stock - reserved >= qty RETURNING id, name, price, "taxRate"` inside a single PostgreSQL transaction (sorted by `productId`). That single decision eliminated overselling, prevented deadlocks on multi-item carts, and guaranteed locked authoritative pricing in one round-trip.

**3. How did you validate the quality or correctness of your work?**  
Two layers: pure unit tests (`rules.test.ts`) for GST paise math and state transitions, plus an automated live integration test suite (`integration.test.ts`) against PostgreSQL testing RBAC, cross-distributor isolation, invalid inputs/uploads, DB `CHECK` constraints, invoice snapshot immutability, a 12-buyer simultaneous checkout race for 5 units (5 succeeded, 7 rejected), and a 5-way concurrent approval race (1 won, 1 invoice created).

**4. What edge cases, limitations or risks did you identify?**  
Key edge cases handled: floating-point GST drift (paise math), non-integer quantities rejected, concurrent price changes during checkout (`RETURNING`), distributor GSTIN edits mutating old invoices (snapshot columns on `Invoice`), CSV formula injection (`'`), fake image uploads (magic bytes), and stock dropping below reserved (`CHECK` constraint). Known limitations: in-memory login limiter, `take: 100` caps without cursor pagination, local disk photo storage, and no email/payment integrations.

**5. What would you change if this solution had to support 10× the users/data/workload?**  
Move login throttling & caching to Redis, add cursor pagination + composite/trigram indexes on Postgres with PgBouncer pooling, store product media in S3/CDN, add read-replica/materialized views for sales insights, and add structured logging + Prometheus/OpenTelemetry monitoring.

**6. How would you explain the project to a non-technical stakeholder?**  
"It's a private B2B ordering portal for wholesale distributors. Each distributor gets their own secure space where buyers can browse live stock, add items to a cart, and place orders online. Stock is held instantly so two buyers can't grab the last item twice, every step from approval to delivery is tracked, and a ready-to-print GST invoice is locked in automatically."

**7. Which part of the project required the most independent problem-solving?**  
Making multi-tenant ordering and invoicing concurrency-safe and historically accurate end to end—specifically migrating from global order numbering to atomic per-tenant `orderSeq`, backfilling existing orders/invoices safely in SQL, adding PostgreSQL `CHECK` constraints, and proving zero overselling with a real parallel checkout race test.
