BEGIN;
ALTER TABLE "Question"
  ALTER COLUMN correct DROP NOT NULL,
  ADD COLUMN exam TEXT,
  ADD COLUMN "number1" INTEGER,
  ADD COLUMN "number2" INTEGER,
  ADD COLUMN "keyStatus" TEXT NOT NULL DEFAULT 'VALID',
  ADD CONSTRAINT exam_number CHECK (
    (exam IS NULL AND "number1" IS NULL AND "number2" IS NULL)
    OR (exam IS NOT NULL AND "number1" IS NOT NULL AND "number1" > 0 AND ("number2" IS NULL OR "number2" > 0))
  ),
  ADD CONSTRAINT question_key CHECK (
    ("keyStatus" = 'VALID' AND correct IS NOT NULL)
    OR (status = 'DRAFT' AND NOT demo AND
      (("keyStatus" IN ('ANNULLED','ADMIN_ANNULLED','PENDING') AND correct IS NULL)
       OR "keyStatus" = 'EXCLUDED'))
  );
CREATE UNIQUE INDEX "Question_exam_number1_key" ON "Question"(exam, "number1");
CREATE UNIQUE INDEX "Question_exam_number2_key" ON "Question"(exam, "number2");
CREATE TABLE "QuestionFigure" (
  "questionId" UUID PRIMARY KEY REFERENCES "Question"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  jpeg BYTEA NOT NULL CHECK (octet_length(jpeg) > 0)
);
ALTER TABLE "QuestionFigure" ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF current_schema() = 'medtrilha' THEN
    CREATE POLICY api_read ON medtrilha."QuestionFigure" FOR SELECT TO medtrilha_api USING (true);
    CREATE POLICY api_insert ON medtrilha."QuestionFigure" FOR INSERT TO medtrilha_api
      WITH CHECK (EXISTS (SELECT 1 FROM medtrilha."Question" WHERE id = "questionId" AND status = 'DRAFT'));
    GRANT SELECT, INSERT ON medtrilha."QuestionFigure" TO medtrilha_api;
  END IF;
END $$;
COMMIT;
