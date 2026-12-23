import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { parse } from "dotenv";

const action = process.argv[2];
const commands = {
  migrate: ["node_modules/prisma/build/index.js", "migrate", "deploy"],
  status: ["node_modules/prisma/build/index.js", "migrate", "status"],
  db: ["--import", "tsx", "api/check-database.ts"],
  check: ["--import", "tsx", "api/supabase.ts"],
  owner: ["--import", "tsx", "api/owner.ts"],
  preview: ["dist/api/main.js", "--preview"],
  start: ["dist/api/main.js"],
};
if (!Object.hasOwn(commands, action)) throw Error("Comando remoto inválido.");
const migration = action === "migrate" || action === "status";
const file = migration ? ".local/supabase-migrate.env" : ".local/supabase.env";
const config = parse(readFileSync(file));
const url = new URL(config.DATABASE_URL);
const role = migration ? "medtrilha_migrate" : "medtrilha_api";
const project = /^db\.([a-z0-9]+)\.supabase\.co$/.exec(url.hostname)?.[1];
if (
  !project ||
  url.protocol !== "postgresql:" ||
  url.username !== role ||
  url.pathname !== "/postgres" ||
  url.searchParams.get("schema") !== "medtrilha" ||
  url.searchParams.get("sslmode") !== "require" ||
  url.searchParams.get("sslaccept") !== "strict" ||
  !url.searchParams.get("sslcert") ||
  (!migration &&
    (config.AUTH_MODE !== "supabase" ||
      config.SUPABASE_URL !== `https://${project}.supabase.co`))
)
  throw Error(`Confira o projeto, papel, esquema e TLS em ${file}.`);

// Hosts distintos mantêm os cookies da prévia remota separados de localhost.
if (action === "preview") config.APP_ORIGIN = "http://127.0.0.1:4201";

const result = spawnSync(process.execPath, commands[action], {
  env: { ...process.env, ...config, DOTENV_CONFIG_PATH: file },
  stdio: "inherit",
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
