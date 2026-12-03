ALTER TABLE "assets" ADD COLUMN "purchaseLineId" TEXT;

ALTER TABLE "assets"
ADD CONSTRAINT "assets_purchaseLineId_fkey"
FOREIGN KEY ("purchaseLineId") REFERENCES "purchase_lines"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "assets_purchaseLineId_idx" ON "assets"("purchaseLineId");
