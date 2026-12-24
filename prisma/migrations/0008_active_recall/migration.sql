BEGIN;
ALTER TABLE "Answer"
  ADD COLUMN "errorReason" TEXT,
  ADD COLUMN "errorNote" TEXT,
  ADD COLUMN "errorCardId" UUID,
  ADD CONSTRAINT "Answer_errorCardId_fkey" FOREIGN KEY ("errorCardId") REFERENCES "Flashcard"(id) ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Answer_errorCardId_idx" ON "Answer"("errorCardId");
COMMIT;
