import { confirm, input, password as prompt } from "@inquirer/prompts";
import { TOTP } from "otpauth";
import {
  db,
  email,
  local,
  pass,
  password,
  admin,
  auth,
  authenticate,
} from "./core";
import { checkProvider } from "./supabase";

const askCode = (key?: string) =>
  prompt(
    {
      message: key
        ? `Adicione esta chave TOTP ao autenticador, sem compartilhá-la.\n${key}\nCódigo da nova entrada`
        : "Código atual do autenticador",
      validate: (s) => /^\d{6}$/.test(s) || "Digite seis dígitos.",
    },
    { clearPromptOnDone: true },
  );

async function localFactor(address: string, readCode = askCode) {
  const otp = new TOTP({ issuer: "MedTrilha local", label: address });
  const token = await readCode(otp.secret.base32);
  const now = Date.now();
  const delta = otp.validate({ token, window: 1, timestamp: now });
  if (delta === null)
    throw Error("Código inválido. A nova chave não foi salva.");
  return {
    mfa: otp.secret.base32,
    lastStep: BigInt(Math.floor(now / 30000) + delta),
  };
}

export async function rotateLocal(
  address: string,
  secret: string,
  readCode = askCode,
) {
  if (!local) throw Error("Troca disponível apenas no ambiente local.");
  const owner = await db.user.findUnique({ where: { email: address } });
  if (
    !owner ||
    owner.role !== "OWNER" ||
    owner.blocked ||
    !(await authenticate(owner, secret, await readCode()))
  )
    throw Error("Credenciais inválidas.");
  const factor = await localFactor(address, readCode);
  await db.$transaction(async (tx) => {
    const updated = await tx.user.updateMany({
      where: {
        id: owner.id,
        role: "OWNER",
        blocked: false,
        password: owner.password,
        mfa: owner.mfa,
      },
      data: factor,
    });
    if (!updated.count)
      throw Error("Conta alterada durante a operação. Tente novamente.");
    await tx.session.deleteMany({ where: { userId: owner.id } });
    await tx.audit.create({
      data: { actorId: owner.id, action: "Autenticador local substituído" },
    });
  });
}

export async function remoteIdentity(
  address: string,
  secret: string,
  ui = { confirm, prompt, askCode },
) {
  if (local || !admin) throw Error("Use npm run remote:owner.");
  const client = auth();
  const credentials = { email: address, password: secret };
  try {
    let login = await client.signInWithPassword(credentials);
    if (login.error?.code === "invalid_credentials") {
      if (
        !(await ui.confirm({
          message: `Criar uma nova identidade de proprietário para ${address} no Supabase e enviar a confirmação?`,
          default: false,
        }))
      )
        throw Error("Cadastro cancelado.");
      if (
        (await ui.prompt({ message: "Repita a nova senha remota" })) !== secret
      )
        throw Error("As senhas não conferem.");
      const created = await admin.createUser({
        ...credentials,
        email_confirm: false,
        app_metadata: { medtrilha_owner: true },
      });
      if (created.error || !created.data.user)
        throw Error(
          "Falha ao criar a identidade. Confira se o e-mail já está cadastrado e se a senha é válida.",
        );
    } else if (login.error?.code === "email_not_confirmed") {
      if (
        !(await ui.confirm({
          message: "Reenviar confirmação para este e-mail?",
          default: false,
        }))
      )
        throw Error("Confirme o e-mail e execute novamente.");
    } else if (login.error) {
      throw Error(
        "Falha de acesso ao Supabase Auth. Confira a conexão e as credenciais.",
      );
    }
    if (login.error) {
      const sent = await client.resend({ type: "signup", email: address });
      if (sent.error)
        throw Error(
          "Confira o envio de e-mail no Supabase. Sem SMTP próprio, use o e-mail da equipe do projeto. Repita o comando com a mesma conta.",
        );
      const token = (
        await ui.prompt({
          message:
            "Abra o link de confirmação e pressione Enter, ou digite o código recebido por e-mail",
        })
      ).trim();
      if (token) {
        const verification = await client.verifyOtp({
          email: address,
          type: "email",
          token,
        });
        if (verification.error)
          throw Error("Código de e-mail inválido ou expirado.");
        await client.signOut({ scope: "local" });
      }
      login = await client.signInWithPassword(credentials);
    }
    const user = login.data.user;
    if (login.error || !user?.email_confirmed_at || user.email !== address)
      throw Error(
        "Confirme seu e-mail e execute npm run remote:owner novamente.",
      );
    const remote = await admin.getUserById(user.id);
    const metadata = remote.data.user?.app_metadata;
    if (
      remote.error ||
      metadata?.medtrilha_owner !== true ||
      "redemption" in metadata
    )
      throw Error(
        "Esta identidade não foi provisionada como proprietário exclusivo.",
      );

    let factorId = user.factors?.find(
      (f) => f.factor_type === "totp" && f.status === "verified",
    )?.id;
    let key: string | undefined;
    if (!factorId) {
      const result = await client.mfa.enroll({
        factorType: "totp",
        issuer: "MedTrilha",
      });
      if (result.error)
        throw Error("Não foi possível cadastrar o autenticador no Supabase.");
      factorId = result.data.id;
      key = result.data.totp.secret;
    }
    const challenge = await client.mfa.challengeAndVerify({
      factorId,
      code: await ui.askCode(key),
    });
    if (challenge.error) throw Error("Código do autenticador inválido.");
    return user.id;
  } finally {
    await client.signOut({ scope: "local" });
  }
}

async function setup() {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw Error("Use um terminal interativo privado.");
  const rotate = process.argv.includes("--rotate");
  if (rotate && !local)
    throw Error("Troca disponível apenas no ambiente local.");
  console.log(local ? "MedTrilha · banco local" : "MedTrilha · Supabase");
  if (!local) await checkProvider();
  if (!rotate && (await db.user.count({ where: { role: "OWNER" } })))
    throw Error("Já existe um proprietário neste ambiente.");
  const address = email.parse(
    await input({ message: "E-mail do proprietário" }),
  );
  const secret = pass.parse(
    await prompt({
      message: rotate ? "Senha local atual" : "Senha (mínimo de 12 caracteres)",
    }),
  );
  if (rotate) {
    await rotateLocal(address, secret);
    console.log(
      "Autenticador local substituído. Sessões encerradas. Aguarde o próximo código para entrar.",
    );
    return;
  }
  const identity = local
    ? { password: await password(secret), ...(await localFactor(address)) }
    : { id: await remoteIdentity(address, secret) };
  await db.user.create({
    data: {
      ...identity,
      name: "Proprietário",
      email: address,
      role: "OWNER",
      verified: true,
    },
  });
  console.log(
    local
      ? "Conta local configurada. Aguarde o próximo código."
      : "Proprietário remoto configurado.",
  );
}

if (require.main === module)
  setup()
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
