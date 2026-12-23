import { db, admin, local } from "./core";
import { z } from "zod";

export const settings = z.object({
  disable_signup: z.literal(true),
  mailer_autoconfirm: z.literal(false),
  external: z.object({
    email: z.literal(true),
    anonymous_users: z.literal(false).optional(),
  }),
});
export async function checkProvider() {
  if (local || !admin)
    throw Error("Supabase não configurado. Confira AUTH_MODE no servidor.");
  const url = new URL(process.env.SUPABASE_URL!);
  if (
    url.protocol !== "https:" ||
    url.pathname !== "/" ||
    url.username ||
    url.password
  )
    throw Error("Informe a origem HTTPS do Supabase.");
  const response = await fetch(new URL("/auth/v1/settings", url), {
    headers: { apikey: process.env.SUPABASE_ANON_KEY! },
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok || !settings.safeParse(await response.json()).success)
    throw Error(
      "Não foi possível verificar o acesso privado. Desative signup e login anônimo e exija confirmação de e-mail.",
    );
  const remote = await admin.listUsers({ page: 1, perPage: 1 });
  if (remote.error) throw Error("Falha na verificação da API administrativa.");
  await db.lesson.count();
  const user = await db.user.findFirst({
    where: { role: "OWNER" },
    select: { id: true, email: true },
  });
  if (user) {
    const { data, error } = await admin.getUserById(user.id);
    if (
      error ||
      data.user?.email !== user.email ||
      data.user.app_metadata.medtrilha_owner !== true ||
      !data.user.factors?.some(
        (f) => f.status === "verified" && f.factor_type === "totp",
      )
    )
      throw Error("Identidade administrativa ou segundo fator não conferem.");
  }
  return { ownerReady: !!user };
}
if (require.main === module)
  checkProvider()
    .then(({ ownerReady }) =>
      console.log(
        "Configurações de acesso, API administrativa e banco disponíveis.",
        ownerReady
          ? "Proprietário remoto com TOTP verificado."
          : "Proprietário remoto pendente. Use npm run remote:owner.",
      ),
    )
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
