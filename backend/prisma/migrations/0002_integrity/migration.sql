-- 1. Per-tenant order sequence counter on Distributor
ALTER TABLE "Distributor" ADD COLUMN "orderSeq" INTEGER NOT NULL DEFAULT 0;

-- 2. Snapshot & tenant fields on Invoice (added nullable first for safe backfill)
ALTER TABLE "Invoice"
  ADD COLUMN "distributorId" TEXT,
  ADD COLUMN "sellerName" TEXT,
  ADD COLUMN "sellerGstin" TEXT,
  ADD COLUMN "sellerAddress" TEXT,
  ADD COLUMN "buyerName" TEXT,
  ADD COLUMN "buyerEmail" TEXT;

-- 3. Switch Order.number from global sequence to per-distributor sequential numbering
DROP INDEX IF EXISTS "Order_number_key";
ALTER TABLE "Order" ALTER COLUMN "number" DROP DEFAULT;

WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY "distributorId" ORDER BY "createdAt", id) AS rn
  FROM "Order"
)
UPDATE "Order" o
SET "number" = ranked.rn
FROM ranked
WHERE o.id = ranked.id;

UPDATE "Distributor" d
SET "orderSeq" = COALESCE((SELECT MAX(o."number") FROM "Order" o WHERE o."distributorId" = d.id), 0);

-- 4. Backfill Invoice snapshots and per-distributor invoice numbers
UPDATE "Invoice" i
SET
  "distributorId" = o."distributorId",
  "sellerName" = d."name",
  "sellerGstin" = d."gstin",
  "sellerAddress" = d."address",
  "buyerName" = u."name",
  "buyerEmail" = u."email",
  "number" = 'INV-' || LPAD(o."number"::text, 6, '0')
FROM "Order" o
JOIN "Distributor" d ON d.id = o."distributorId"
JOIN "User" u ON u.id = o."buyerId"
WHERE i."orderId" = o.id;

-- 5. Tighten NOT NULL + tenant-scoped unique indexes + foreign key
ALTER TABLE "Invoice"
  ALTER COLUMN "distributorId" SET NOT NULL,
  ALTER COLUMN "sellerName" SET NOT NULL,
  ALTER COLUMN "buyerName" SET NOT NULL,
  ALTER COLUMN "buyerEmail" SET NOT NULL;

DROP INDEX IF EXISTS "Invoice_number_key";
CREATE UNIQUE INDEX "Order_distributorId_number_key" ON "Order"("distributorId", "number");
CREATE INDEX "Order_distributorId_createdAt_idx" ON "Order"("distributorId", "createdAt");
CREATE UNIQUE INDEX "Invoice_distributorId_number_key" ON "Invoice"("distributorId", "number");
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_distributorId_fkey"
  FOREIGN KEY ("distributorId") REFERENCES "Distributor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 6. Database-level data integrity CHECK constraints
ALTER TABLE "Product"
  ADD CONSTRAINT "Product_price_non_negative" CHECK ("price" >= 0),
  ADD CONSTRAINT "Product_taxRate_range" CHECK ("taxRate" >= 0 AND "taxRate" <= 100),
  ADD CONSTRAINT "Product_stock_non_negative" CHECK ("stock" >= 0),
  ADD CONSTRAINT "Product_reserved_non_negative" CHECK ("reserved" >= 0),
  ADD CONSTRAINT "Product_stock_gte_reserved" CHECK ("stock" >= "reserved"),
  ADD CONSTRAINT "Product_lowStockAt_non_negative" CHECK ("lowStockAt" >= 0);

ALTER TABLE "CartItem"
  ADD CONSTRAINT "CartItem_quantity_positive" CHECK ("quantity" > 0);

ALTER TABLE "OrderItem"
  ADD CONSTRAINT "OrderItem_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "OrderItem_unitPrice_non_negative" CHECK ("unitPrice" >= 0),
  ADD CONSTRAINT "OrderItem_taxRate_range" CHECK ("taxRate" >= 0 AND "taxRate" <= 100);

ALTER TABLE "Order"
  ADD CONSTRAINT "Order_amounts_non_negative" CHECK ("subtotal" >= 0 AND "tax" >= 0 AND "total" >= 0);
