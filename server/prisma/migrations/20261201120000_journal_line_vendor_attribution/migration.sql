ALTER TABLE "journal_lines"
ADD COLUMN "vendorId" TEXT;

CREATE INDEX "journal_lines_vendorId_idx"
ON "journal_lines"("vendorId");

ALTER TABLE "journal_lines"
ADD CONSTRAINT "journal_lines_vendorId_fkey"
FOREIGN KEY ("vendorId") REFERENCES "vendors"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
