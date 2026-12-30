ALTER TABLE "Distributor" ADD COLUMN "invoiceSeq" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN "gstin" TEXT, ADD COLUMN "address" TEXT;
ALTER TABLE "Product" ADD COLUMN "hsn" TEXT;
ALTER TABLE "OrderItem" ADD COLUMN "hsn" TEXT;
ALTER TABLE "Invoice"
  ADD COLUMN "buyerGstin" TEXT,
  ADD COLUMN "buyerAddress" TEXT,
  ADD COLUMN "interState" BOOLEAN NOT NULL DEFAULT false;

-- Continue each distributor's series after the highest number already issued.
UPDATE "Distributor" d
SET "invoiceSeq" = COALESCE(
  (SELECT MAX(SUBSTRING(i."number" FROM '[0-9]+$')::int) FROM "Invoice" i WHERE i."distributorId" = d.id), 0);
