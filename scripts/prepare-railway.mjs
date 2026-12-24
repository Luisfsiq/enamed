// Run from the project root after npm run build. This script never deploys.
import { X509Certificate } from "node:crypto";
import {
  existsSync,
  readFileSync,
  readdirSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import { parse } from "dotenv";
import { join, dirname, extname } from "node:path";

const out = existsSync("output/railway")
  ? "output/railway-" + Date.now()
  : "output/railway";
const ca = new X509Certificate(readFileSync(".local/prod-ca-2021.crt"));
if (!ca.ca || !ca.subject.includes("CN=Supabase Root 2021 CA"))
  throw Error("Confira a CA pública do Supabase.");

const bundle = new Map();
for (const file of [
  "package.json",
  "package-lock.json",
  "prisma/schema.prisma",
])
  bundle.set(file, readFileSync(file));
for (const file of [
  "accounts",
  "catalog",
  "core",
  "course",
  "course-plan",
  "course-data",
  "learning",
  "library",
  "main",
  "reviews",
  "scheduling",
  "study",
  "supabase",
  "tutor",
]) {
  const path = "dist/api/" + file + ".js";
  bundle.set(path, readFileSync(path));
}
function assets(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) assets(file);
    else if (
      entry.isFile() &&
      [
        ".js",
        ".html",
        ".css",
        ".woff2",
        ".svg",
        ".png",
        ".webp",
        ".ico",
      ].includes(extname(file))
    )
      bundle.set(file, readFileSync(file));
    else throw Error("Revise o arquivo de build " + file);
  }
}
assets("dist/web/browser");
bundle.set("prod-ca-2021.crt", ca.toString());
bundle.set(
  "Dockerfile",
  `FROM node:24-bookworm AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma/schema.prisma prisma/schema.prisma
RUN npm ci --include=dev --no-audit --no-fund && npm run generate && npm prune --omit=dev --no-audit --no-fund && node -e "require('@prisma/client')"

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production AUTH_MODE=supabase
COPY --from=build /app/node_modules ./node_modules
COPY dist ./dist
COPY prod-ca-2021.crt start.cjs ./
USER node
CMD ["node", "start.cjs"]
`,
);
bundle.set(
  "start.cjs",
  `const { join } = require("node:path");
function configure(env) {
  const origin = env.APP_ORIGIN || (env.RAILWAY_PUBLIC_DOMAIN && "https://" + env.RAILWAY_PUBLIC_DOMAIN);
  if (!origin || !origin.startsWith("https://") || new URL(origin).origin !== origin)
    throw Error("Confira APP_ORIGIN. Use HTTPS, sem caminho ou barra final.");
  let url;
  try { url = new URL(env.DATABASE_URL); } catch { throw Error("Confira DATABASE_URL."); }
  if (env.NODE_ENV !== "production" || env.AUTH_MODE !== "supabase" ||
      url.protocol !== "postgresql:" || url.username !== "medtrilha_api" ||
      url.pathname !== "/postgres" || url.searchParams.get("schema") !== "medtrilha" ||
      !/^db\\.[a-z0-9]+\\.supabase\\.co$/.test(url.hostname) ||
      env.SUPABASE_URL !== "https://" + url.hostname.slice(3))
    throw Error("Confira a configuração do servidor e a conta da API do Supabase.");
  url.searchParams.set("sslmode","require");
  url.searchParams.set("sslaccept","strict");
  url.searchParams.set("sslcert",join(__dirname,"prod-ca-2021.crt"));
  env.DATABASE_URL = url.href;
  env.APP_ORIGIN = origin;
}
module.exports = configure;
if (require.main === module) {
  configure(process.env);
  require("./dist/api/main.js").bootstrap().catch(() => {
    console.error("Falha ao iniciar a MedTrilha. Confira as variáveis, o IPv6 e o Supabase.");
    process.exit(1);
  });
}
`,
);
bundle.set(
  ".railwayignore",
  ".env*\n.local/\n.railway/\nnode_modules/\n*.log\n",
);
const secrets = [];
for (const path of [
  ".env",
  ".local/supabase.env",
  ".local/supabase-migrate.env",
]) {
  const env = parse(readFileSync(path));
  secrets.push(
    env.DATABASE_URL,
    new URL(env.DATABASE_URL).password,
    decodeURIComponent(new URL(env.DATABASE_URL).password),
    env.SUPABASE_ANON_KEY,
    env.SUPABASE_SERVICE_ROLE_KEY,
    env.OPENAI_API_KEY,
  );
}
for (const [file, data] of bundle)
  if (secrets.some((s) => s && s.length >= 12 && data.includes(s)))
    throw Error("Conteúdo privado detectado em " + file);
mkdirSync("output", { recursive: true });
mkdirSync(out);
for (const [file, data] of bundle) {
  const dest = join(out, file);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, data, { flag: "wx" });
}
console.log(out, bundle.size, "arquivos preparados. Nenhum envio realizado.");
