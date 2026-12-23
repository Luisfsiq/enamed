-- CreateTable
CREATE TABLE "Lesson" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceName" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Lesson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reading" (
    "userId" UUID NOT NULL,
    "lessonId" UUID NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "favorite" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Reading_pkey" PRIMARY KEY ("userId","lessonId")
);

-- CreateTable
CREATE TABLE "Flashcard" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "deck" TEXT NOT NULL,
    "front" TEXT NOT NULL,
    "back" TEXT NOT NULL,
    "suspended" BOOLEAN NOT NULL DEFAULT false,
    "due" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "interval" INTEGER NOT NULL DEFAULT 0,
    "ease" DOUBLE PRECISION NOT NULL DEFAULT 2.5,
    "repetitions" INTEGER NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Flashcard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rating" (
    "id" UUID NOT NULL,
    "cardId" UUID NOT NULL,
    "grade" INTEGER NOT NULL,
    "interval" INTEGER NOT NULL,
    "rule" TEXT NOT NULL DEFAULT 'sm2-v1',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Rating_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TutorReply" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "topic" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "reported" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TutorReply_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EditorialReview" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "itemId" UUID NOT NULL,
    "reviewer" TEXT NOT NULL,
    "credential" TEXT NOT NULL,
    "verdict" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EditorialReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Lesson_status_area_idx" ON "Lesson"("status", "area");

-- CreateIndex
CREATE INDEX "Flashcard_userId_suspended_due_idx" ON "Flashcard"("userId", "suspended", "due");

-- CreateIndex
CREATE INDEX "Rating_cardId_createdAt_idx" ON "Rating"("cardId", "createdAt");

-- CreateIndex
CREATE INDEX "TutorReply_userId_createdAt_idx" ON "TutorReply"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "EditorialReview_kind_itemId_key" ON "EditorialReview"("kind", "itemId");

-- AddForeignKey
ALTER TABLE "Reading" ADD CONSTRAINT "Reading_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reading" ADD CONSTRAINT "Reading_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Flashcard" ADD CONSTRAINT "Flashcard_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "Flashcard"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TutorReply" ADD CONSTRAINT "TutorReply_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Lesson" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Reading" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Flashcard" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Rating" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TutorReply" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EditorialReview" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Flashcard" ADD CHECK ("interval" >= 0 AND "ease" >= 1.3);
ALTER TABLE "Rating" ADD CHECK ("grade" BETWEEN 0 AND 3);
CREATE FUNCTION enforce_publication() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.status IN ('PUBLISHED','ARCHIVED') AND
 (to_jsonb(OLD)-'status' <> to_jsonb(NEW)-'status' OR NEW.status<>'ARCHIVED')
 THEN RAISE EXCEPTION 'immutable release'; END IF;
 IF NEW.status='PUBLISHED' AND (NEW.source NOT LIKE 'https://%' OR NOT EXISTS(
 SELECT FROM "EditorialReview" WHERE "itemId"=NEW.id AND kind=TG_TABLE_NAME AND length(verdict)>=20 AND length(credential)>=4))
 THEN RAISE EXCEPTION 'review required'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER gate_question BEFORE INSERT OR UPDATE ON "Question" FOR EACH ROW EXECUTE FUNCTION enforce_publication();
CREATE TRIGGER gate_lesson BEFORE INSERT OR UPDATE ON "Lesson" FOR EACH ROW EXECUTE FUNCTION enforce_publication();
