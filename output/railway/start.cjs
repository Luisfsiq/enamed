const { join } = require("node:path");
function configure(env) {
  const origin = env.APP_ORIGIN || (env.RAILWAY_PUBLIC_DOMAIN && "https://" + env.RAILWAY_PUBLIC_DOMAIN);
  if (!origin || !origin.startsWith("https://") || new URL(origin).origin !== origin)
    throw Error("Confira APP_ORIGIN. Use HTTPS, sem caminho ou barra final.");
  let url;
  try { url = new URL(env.DATABASE_URL); } catch { throw Error("Confira DATABASE_URL."); }
  if (env.NODE_ENV !== "production" || env.AUTH_MODE !== "supabase" ||
      url.protocol !== "postgresql:" || url.username !== "medtrilha_api" ||
      url.pathname !== "/postgres" || url.searchParams.get("schema") !== "medtrilha" ||
      !/^db\.[a-z0-9]+\.supabase\.co$/.test(url.hostname) ||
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
