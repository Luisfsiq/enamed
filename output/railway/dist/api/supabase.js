"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.settings = void 0;
exports.checkProvider = checkProvider;
const core_1 = require("./core");
const zod_1 = require("zod");
exports.settings = zod_1.z.object({
    disable_signup: zod_1.z.literal(true),
    mailer_autoconfirm: zod_1.z.literal(false),
    external: zod_1.z.object({
        email: zod_1.z.literal(true),
        anonymous_users: zod_1.z.literal(false).optional(),
    }),
});
async function checkProvider() {
    if (core_1.local || !core_1.admin)
        throw Error("Supabase não configurado. Confira AUTH_MODE no servidor.");
    const url = new URL(process.env.SUPABASE_URL);
    if (url.protocol !== "https:" ||
        url.pathname !== "/" ||
        url.username ||
        url.password)
        throw Error("Informe a origem HTTPS do Supabase.");
    const response = await fetch(new URL("/auth/v1/settings", url), {
        headers: { apikey: process.env.SUPABASE_ANON_KEY },
        redirect: "error",
        signal: AbortSignal.timeout(10000),
    });
    if (!response.ok || !exports.settings.safeParse(await response.json()).success)
        throw Error("Não foi possível verificar o acesso privado. Desative signup e login anônimo e exija confirmação de e-mail.");
    const remote = await core_1.admin.listUsers({ page: 1, perPage: 1 });
    if (remote.error)
        throw Error("Falha na verificação da API administrativa.");
    await core_1.db.lesson.count();
    const user = await core_1.db.user.findFirst({
        where: { role: "OWNER" },
        select: { id: true, email: true },
    });
    if (user) {
        const { data, error } = await core_1.admin.getUserById(user.id);
        if (error ||
            data.user?.email !== user.email ||
            data.user.app_metadata.medtrilha_owner !== true ||
            !data.user.factors?.some((f) => f.status === "verified" && f.factor_type === "totp"))
            throw Error("Identidade administrativa ou segundo fator não conferem.");
    }
    return { ownerReady: !!user };
}
if (require.main === module)
    checkProvider()
        .then(({ ownerReady }) => console.log("Configurações de acesso, API administrativa e banco disponíveis.", ownerReady
        ? "Proprietário remoto com TOTP verificado."
        : "Proprietário remoto pendente. Use npm run remote:owner."))
        .catch((e) => {
        console.error(e.message);
        process.exitCode = 1;
    })
        .finally(() => core_1.db.$disconnect());
