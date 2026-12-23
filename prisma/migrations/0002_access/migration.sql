CREATE UNIQUE INDEX single_owner ON "User"(role) WHERE role='OWNER';
ALTER TABLE invitation_tokens ADD CONSTRAINT valid_use CHECK (
 (status='REDEEMED')=("studentId" IS NOT NULL AND "redeemedAt" IS NOT NULL)
 AND (status='REVOKED')=("revokerId" IS NOT NULL AND "revokedAt" IS NOT NULL)
 AND (status NOT IN ('RESERVED','REDEEMED') OR "reservedAt" IS NOT NULL)
);
CREATE FUNCTION require_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS (SELECT FROM "User" WHERE id=NEW."creatorId" AND role='OWNER' AND NOT blocked)
 OR (NEW."revokerId" IS NOT NULL AND NEW."revokerId"<>NEW."creatorId")
 OR (NEW."studentId" IS NOT NULL AND NOT EXISTS (SELECT FROM "User" WHERE id=NEW."studentId" AND role='STUDENT'))
 THEN RAISE EXCEPTION 'invalid invitation actor'; END IF;
 IF TG_OP='UPDATE' AND (OLD.status IN ('REDEEMED','REVOKED') OR
 (OLD.status='AVAILABLE' AND NEW.status NOT IN ('RESERVED','REVOKED')) OR
 (OLD.status='RESERVED' AND NEW.status NOT IN ('REDEEMED','REVOKED'))) THEN RAISE EXCEPTION 'invalid transition'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER invitation_owner BEFORE INSERT OR UPDATE ON invitation_tokens FOR EACH ROW EXECUTE FUNCTION require_owner();
ALTER TABLE "Question" ADD CONSTRAINT four_options CHECK (cardinality(options)=4 AND correct BETWEEN 0 AND 3);
ALTER TABLE "Answer" ADD CONSTRAINT valid_selection CHECK (selected BETWEEN 0 AND 3);
DO $$ DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['User','Session','Code','invitation_tokens','invitation_redemptions','Audit','Question','Attempt','Answer','Review','Task','ExamEdition']
 LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t); END LOOP;
END $$;
