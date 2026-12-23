BEGIN;

ALTER TABLE "Question" ADD COLUMN "inepOfficial" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Question" ADD CONSTRAINT official_inep_source CHECK (
  NOT "inepOfficial" OR (
    status IN ('PUBLISHED','ARCHIVED') AND NOT demo AND "keyStatus" = 'VALID'
    AND correct IS NOT NULL AND exam IS NOT NULL AND exam IN ('ENAMED 2025','ENAMED 2026')
    AND "number1" IS NOT NULL AND "number1" BETWEEN 1 AND 100
    AND "number2" IS NOT NULL AND "number2" BETWEEN 1 AND 100
    -- Gabaritos definitivos do caderno 1. Hífen bloqueia itens anulados e excluídos.
    AND correct BETWEEN 0 AND 3 AND substr('ABCD', correct+1, 1) = substr(
      CASE exam
        WHEN 'ENAMED 2025' THEN 'A-ADCB-B---DCBABDDDCAABDACDBACBDCBDCDDD-CD-BBCCDBCCACCADDABCABBDAACBCBBACAA-BDBADDBCBDB-ACBACABDCCA-'
        WHEN 'ENAMED 2026' THEN 'BCCDDDCCACA-BCCDAACADCABA-CBCABD-BADAABAABDCDBCACBABADCABBB-BBBABC-ABCCBBADBDAA-DCCDCDABCCDCADCABADD'
      END, "number1", 1)
    AND source = 'https://www.gov.br/inep/pt-br/areas-de-atuacao/avaliacao-e-exames-educacionais/enamed/provas-e-gabaritos'
  )
);

-- A exceção pertence somente à tabela de questões. O gatilho das aulas fica intacto.
CREATE FUNCTION enforce_question_publication() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status IN ('PUBLISHED','ARCHIVED') THEN
    IF NEW.status <> 'ARCHIVED' OR to_jsonb(OLD)-'status' <> to_jsonb(NEW)-'status' THEN
      RAISE EXCEPTION 'immutable release';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."inepOfficial" THEN
    -- Só o proprietário SQL da tabela pode liberar um lote conferido.
    -- A conta da API não pode transformar rascunhos em provas oficiais.
    IF TG_OP <> 'UPDATE' OR OLD.status <> 'DRAFT' OR NEW.status <> 'PUBLISHED'
       OR current_user IS DISTINCT FROM (SELECT pg_get_userbyid(relowner) FROM pg_catalog.pg_class WHERE oid = TG_RELID)
       OR to_jsonb(OLD) - 'status' - 'inepOfficial' <> to_jsonb(NEW) - 'status' - 'inepOfficial'
       OR EXISTS (SELECT 1 FROM "EditorialReview" WHERE kind='Question' AND "itemId"=NEW.id)
    THEN RAISE EXCEPTION 'invalid official release'; END IF;
  ELSIF NEW.status = 'PUBLISHED' AND (NEW.source NOT LIKE 'https://%' OR NOT EXISTS (
    SELECT 1 FROM "EditorialReview" WHERE kind='Question' AND "itemId"=NEW.id
      AND length(verdict)>=20 AND length(credential)>=4
  )) THEN RAISE EXCEPTION 'review required';
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER gate_question BEFORE INSERT OR UPDATE ON "Question"
  FOR EACH ROW EXECUTE FUNCTION enforce_question_publication();
COMMIT;
