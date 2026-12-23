import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

test("recusa autenticação local em banco remoto e Auth sem chave administrativa", () => {
  for (const [mode, expected] of [
    ["local", /Autenticação local exige banco local/],
    ["supabase", /Defina SUPABASE_SERVICE_ROLE_KEY/],
  ]) {
    const result = spawnSync(process.execPath, ["dist/api/core.js"], {
      encoding: "utf8",
      env: {
        ...process.env,
        AUTH_MODE: mode,
        DATABASE_URL: "postgresql://db.example.test/postgres",
        APP_ORIGIN: "http://localhost:4200",
        SUPABASE_SERVICE_ROLE_KEY: "",
        NODE_ENV: "test",
      },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, expected);
  }
});

test("contrato de saída da OpenAI e recusa de links inventados", async (t) => {
  process.env.AUTH_MODE = "local";
  process.env.APP_ORIGIN = "http://localhost:4200";
  process.env.OPENAI_API_KEY = randomUUID();
  process.env.OPENAI_MODEL = "fixture";
  const { generate } = await import("../dist/api/tutor.js");
  let reply = "Qual é o grupo de referência?";
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    const req = JSON.parse(opts.body);
    assert.equal(req.store, false);
    assert.deepEqual(JSON.parse(req.input), { excerto: "Trecho de teste" });
    return Response.json({
      status: "completed",
      output: [
        { type: "message", content: [{ type: "output_text", text: reply }] },
      ],
    });
  });
  assert.equal(await generate("hint", "Trecho de teste"), reply);
  reply = "https://example.test";
  await assert.rejects(generate("hint", "Trecho de teste"), /unsupported/);
});

test("proprietário remoto exige e-mail confirmado, identidade exclusiva e TOTP", async (t) => {
  const require = createRequire(import.meta.url);
  const core = require("../dist/api/core.js");
  const { remoteIdentity } = require("../dist/api/owner.js");
  const original = { local: core.local, admin: core.admin, auth: core.auth };
  t.after(() => Object.assign(core, original));
  const email = "owner@example.test";
  const secret = randomUUID();
  const user = { id: randomUUID(), email, app_metadata: {} };
  let created = false;
  let failMfa = false;
  let sent = false;
  const client = {
    signInWithPassword: async () =>
      created ? { data: { user } } : { error: { code: "invalid_credentials" } },
    resend: async () => {
      sent = true;
      return {};
    },
    verifyOtp: async () => {
      assert.ok(sent);
      user.email_confirmed_at = new Date().toISOString();
      return {};
    },
    signOut: async () => ({}),
    mfa: {
      enroll: async () => ({
        data: { id: "factor", totp: { secret: "fixture" } },
      }),
      challengeAndVerify: async ({ factorId, code }) => {
        assert.equal(factorId, "factor");
        assert.equal(code, "fixture-code");
        return { error: failMfa };
      },
    },
  };
  core.local = false;
  core.auth = () => client;
  core.admin = {
    createUser: async (data) => {
      assert.equal(data.email_confirm, false);
      assert.deepEqual(data.app_metadata, { medtrilha_owner: true });
      user.app_metadata = data.app_metadata;
      created = true;
      return { data: { user } };
    },
    getUserById: async () => ({ data: { user } }),
  };
  const ui = {
    confirm: async () => true,
    prompt: async ({ message }) =>
      message.startsWith("Repita") ? secret : "fixture-token",
    askCode: async () => "fixture-code",
  };
  const enroll = () => remoteIdentity(email, secret, ui);
  await assert.rejects(
    remoteIdentity(email, secret, { ...ui, confirm: async () => false }),
    /cancelado/,
  );
  assert.equal(created, false);
  assert.equal(await enroll(), user.id);
  failMfa = true;
  await assert.rejects(enroll(), /autenticador inválido/);
  user.app_metadata.redemption = randomUUID();
  await assert.rejects(enroll(), /proprietário exclusivo/);
  user.email_confirmed_at = null;
  await assert.rejects(enroll(), /Confirme seu e-mail/);
});
