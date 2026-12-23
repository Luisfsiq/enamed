BEGIN;
ALTER TABLE "Review"
  ALTER COLUMN mistakes SET DEFAULT 0,
  ADD COLUMN "interval" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN ease DOUBLE PRECISION NOT NULL DEFAULT 2.5,
  ADD COLUMN repetitions INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT valid_review CHECK ("interval" >= 0 AND ease >= 1.3 AND repetitions >= 0 AND mistakes >= 0);
ALTER TABLE "Answer"
  ADD COLUMN "nextDue" TIMESTAMP(3),
  ADD COLUMN "wasDue" BOOLEAN NOT NULL DEFAULT false;

-- Preserve outstanding deadlines. Give the last correct answer one initial
-- interval, including questions that never entered the old error notebook.
INSERT INTO "Review" ("userId", "questionId", due, resolved, "interval", repetitions)
SELECT "userId", "questionId", "finishedAt" + INTERVAL '1 day', true, 1, 1
FROM (
  SELECT DISTINCT ON (t."userId", a."questionId")
    t."userId", a."questionId", t."finishedAt", a.selected = q.correct AS correct
  FROM "Answer" a JOIN "Attempt" t ON t.id=a."attemptId"
    JOIN "Question" q ON q.id=a."questionId"
  WHERE t."finishedAt" IS NOT NULL AND a.selected IS NOT NULL
    AND q.status IN ('PUBLISHED','DEMO') AND q."keyStatus"='VALID'
  ORDER BY t."userId", a."questionId", t."finishedAt" DESC, t.id DESC
) last_answer WHERE correct
ON CONFLICT ("userId","questionId") DO UPDATE
  SET due = excluded.due, "interval" = 1, repetitions = 1 WHERE "Review".resolved;
CREATE INDEX "Review_userId_due_idx" ON "Review"("userId", due);
COMMIT;
