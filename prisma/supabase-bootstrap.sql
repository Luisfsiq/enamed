-- Executar uma vez como administrador em um projeto novo.
-- Definir senhas diferentes para os dois logins em um canal privado.
CREATE ROLE medtrilha_migrate LOGIN NOINHERIT;
CREATE ROLE medtrilha_api LOGIN NOINHERIT;
CREATE SCHEMA medtrilha;
REVOKE ALL ON SCHEMA medtrilha FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE, CREATE ON SCHEMA medtrilha TO medtrilha_migrate;
GRANT USAGE ON SCHEMA medtrilha TO medtrilha_api;
ALTER ROLE medtrilha_api SET search_path = medtrilha;
ALTER ROLE medtrilha_migrate SET search_path = medtrilha;
