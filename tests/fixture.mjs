import "dotenv/config";
import { randomBytes } from "node:crypto";
import { readFileSync, readdirSync, existsSync, unlinkSync } from "node:fs";
import { execFileSync } from "node:child_process";
import pg from "pg";
import { TOTP } from "otpauth";
export const officialExample = {
  area: "Pediatria",
  topic: "Teste",
  prompt: "Exemplo sintético de questão de prova",
  options: ["A", "B", "C", "D"],
  correct: 0,
  exam: "ENAMED 2025",
  number1: 1,
  number2: 51,
  source:
    "https://www.gov.br/inep/pt-br/areas-de-atuacao/avaliacao-e-exames-educacionais/enamed/provas-e-gabaritos",
  explanation: "Questão apenas para teste.",
};

export async function fixture(t, port) {
  const origin = "http://127.0.0.1:" + port;
  const url = new URL(process.env.DATABASE_URL);
  if (
    url.hostname !== "127.0.0.1" ||
    url.port !== "55437" ||
    process.env.AUTH_MODE !== "local"
  )
    throw Error("Use o banco local de testes.");
  const schema = "test_" + randomBytes(12).toString("hex");
  const pgClient = new pg.Client({ connectionString: url.href });
  await pgClient.connect();
  await pgClient.query("CREATE SCHEMA " + schema);
  const files = [];
  t.after(async () => {
    for (const file of files) if (existsSync(file)) unlinkSync(file);
    await pgClient.query("DROP SCHEMA " + schema + " CASCADE");
    await pgClient.end();
  });
  await pgClient.query("SET search_path TO " + schema);
  for (const name of readdirSync("prisma/migrations")
    .filter((n) => /^\d+_/.test(n))
    .sort())
    await pgClient.query(
      readFileSync("prisma/migrations/" + name + "/migration.sql", "utf8"),
    );
  url.searchParams.set("schema", schema);
  Object.assign(process.env, {
    DATABASE_URL: url.href,
    APP_ORIGIN: origin,
    OPENAI_API_KEY: "",
    OPENAI_MODEL: "",
    PORT: String(port),
  });
  execFileSync(process.execPath, ["dist/api/seed.js"]);
  const { bootstrap } = await import("../dist/api/main.js");
  const { db, password, token } = await import("../dist/api/core.js");
  const otp = new TOTP();
  const secret = token();
  const owner = { email: "owner@example.test", password: secret };
  await db.user.create({
    data: {
      email: owner.email,
      name: "Teste",
      role: "OWNER",
      password: await password(secret),
      verified: true,
      mfa: otp.secret.base32,
    },
  });
  const app = await bootstrap();
  t.after(async () => {
    await app.close();
    await db.$disconnect();
  });
  const code = (id, purpose = "verify") => {
    const path = ".local/mail/" + id + "-" + purpose + ".txt";
    files.push(path);
    return readFileSync(path, "utf8").trim().split("\n")[1];
  };
  return { origin, owner, otp, db, code, secret, pgClient, schema };
}
