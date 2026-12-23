-- O PostgreSQL local e os esquemas de teste não usam os papéis do Supabase.
DO $$
DECLARE
  t text;
BEGIN
  IF current_schema() <> 'medtrilha' THEN
    RETURN;
  END IF;
  IF current_user <> 'medtrilha_migrate' THEN
    RAISE EXCEPTION 'Use medtrilha_migrate para aplicar as migrações remotas';
  END IF;

  ALTER FUNCTION medtrilha.require_owner() SET search_path = medtrilha;
  ALTER FUNCTION medtrilha.enforce_publication() SET search_path = medtrilha;

  -- A API verifica a sessão e restringe cada consulta ao usuário autorizado.
  -- Sem BYPASSRLS, DDL, acesso ao histórico de migrações ou a códigos locais.
  FOREACH t IN ARRAY ARRAY[
    'User', 'Session', 'invitation_tokens', 'invitation_redemptions',
    'Audit', 'Question', 'Attempt', 'Answer', 'Review', 'Task', 'ExamEdition',
    'Lesson', 'Reading', 'Flashcard', 'Rating', 'TutorReply', 'EditorialReview'
  ] LOOP
    EXECUTE format('CREATE POLICY api_access ON medtrilha.%I
      TO medtrilha_api USING (true) WITH CHECK (true)', t);
    EXECUTE format('GRANT SELECT ON medtrilha.%I TO medtrilha_api', t);
    IF t <> 'ExamEdition' THEN
      EXECUTE format('GRANT INSERT ON medtrilha.%I TO medtrilha_api', t);
    END IF;
    IF t NOT IN ('ExamEdition','Audit','Rating','EditorialReview','Session') THEN
      EXECUTE format('GRANT UPDATE ON medtrilha.%I TO medtrilha_api', t);
    END IF;
  END LOOP;
  GRANT DELETE ON medtrilha."Session", medtrilha."Task", medtrilha."TutorReply" TO medtrilha_api;
END $$;
