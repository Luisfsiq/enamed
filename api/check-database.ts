import { Prisma, PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

// Independente do Supabase Auth para permitir validar o banco antes do login.
const db = new PrismaClient();
async function checkDatabase() {
  const [state] = await db.$queryRaw<{ ready: boolean; tables: number }[]>`
    SELECT current_user = 'medtrilha_api'
      AND current_schema() = 'medtrilha'
      AND (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid())
      AND NOT has_schema_privilege(current_user, 'medtrilha', 'CREATE')
      AND NOT has_schema_privilege('anon', 'medtrilha', 'USAGE')
      AND NOT has_schema_privilege('authenticated', 'medtrilha', 'USAGE')
      AND NOT has_table_privilege(current_user, 'medtrilha."Code"', 'SELECT')
      AND NOT has_table_privilege(current_user, 'medtrilha._prisma_migrations', 'UPDATE')
      AND NOT (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user)
      AND bool_and(rowsecurity AND (tablename = 'Code' OR
        has_table_privilege(current_user, format('%I.%I', schemaname, tablename), 'SELECT'))) AS ready,
      count(*)::int AS tables
    FROM pg_tables WHERE schemaname = 'medtrilha'
      AND tablename <> '_prisma_migrations'
  `;
  if (!state.ready || state.tables !== Object.keys(Prisma.ModelName).length)
    throw Error(
      "Confira TLS, migrações, permissões e RLS do esquema medtrilha.",
    );

  const id = randomUUID();
  const rollback = new Error("rollback");
  try {
    await db.$transaction(async (tx) => {
      await tx.lesson.findFirst({ select: { id: true } });
      await tx.audit.create({ data: { id, action: "Teste de conexão" } });
      await tx.audit.findUniqueOrThrow({ where: { id } });
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  if (await db.audit.findUnique({ where: { id } }))
    throw Error("A gravação de teste não foi revertida.");
  console.log(
    `PostgreSQL remoto · ${state.tables} tabelas com RLS · TLS, leitura, escrita e rollback verificados.`,
  );
}

checkDatabase()
  .catch((error) => {
    console.error(
      error instanceof Prisma.PrismaClientInitializationError ||
        error instanceof Prisma.PrismaClientKnownRequestError
        ? `Falha no Prisma (${"code" in error ? error.code : (error.errorCode ?? "inicialização")}). Confira a conexão e as migrações.`
        : error.message,
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
