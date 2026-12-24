import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { fixture } from "./fixture.mjs";
test("convites, autorização e agenda de revisões", async (t) => {
  const { origin, owner, otp, db, code, secret, pgClient, schema } =
    await fixture(t, 3271);
  const { settings } = await import("../dist/api/supabase.js");
  const secure = {
    disable_signup: true,
    mailer_autoconfirm: false,
    external: { email: true, anonymous_users: false },
  };
  assert.ok(settings.safeParse(secure).success);
  for (const change of [
    { disable_signup: false },
    { mailer_autoconfirm: true },
    { external: { email: true, anonymous_users: true } },
  ])
    assert.ok(!settings.safeParse({ ...secure, ...change }).success);
  const call = async (path, body, cookie = "", expected = 201) => {
    const res = await fetch(origin + "/api/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Cookie: cookie,
      },
      body: JSON.stringify(body),
    });
    const result = await res.json();
    if (expected)
      assert.equal(
        res.status,
        expected,
        path + " / " + (result.message || res.status),
      );
    return {
      result,
      status: res.status,
      cookie: res.headers.get("set-cookie")?.split(";")[0],
    };
  };
  await call("study/cards", undefined, "", 401);
  await call("admin/users", undefined, "", 401);
  assert.equal((await call("auth/login", owner)).result.mfa, true);
  const verified = { ...owner, otp: otp.generate() };
  const admin = (await call("auth/login", verified)).cookie;
  await call("auth/login", verified, "", 401);
  const issue = async (data = {}) =>
    (await call("admin/invitations", { days: 7, ...data }, admin)).result;
  const email = "student@example.test";
  const account = { name: "Ana", email, password: secret, terms: true };
  const signup = "auth/register-with-invitation";
  const revoked = await issue();
  await call("admin/invitations/" + revoked.id + "/revoke", {}, admin);
  const { hash, token } = await import("../dist/api/core.js");
  const expired = { token: token() };
  await db.invitation.create({
    data: {
      hash: hash(expired.token),
      suffix: expired.token.slice(-5),
      creatorId: (await db.user.findFirstOrThrow()).id,
      expiresAt: new Date(0),
    },
  });
  const valid = await issue({ email });
  assert.equal(
    JSON.stringify(
      (await call("admin/invitations", undefined, admin, 200)).result,
    ).includes(valid.token),
    false,
  );
  for (const token of [undefined, "x".repeat(43), expired.token, revoked.token])
    await call(signup, { ...account, token }, "", 400);
  const data = { ...account, token: valid.token };
  await call(signup, { ...data, email: "other@example.test" }, "", 400);
  await call(signup, { ...data, role: "OWNER" }, "", 400);
  const two = await Promise.all([
    call(signup, data, "", 0),
    call(signup, data, "", 0),
  ]);
  assert.deepEqual(two.map((x) => x.status).sort(), [201, 400]);
  await call(signup, data, "", 400);
  const student = await db.user.findUniqueOrThrow({ where: { email } });
  assert.equal(student.role, "STUDENT");
  assert.equal(student.verified, true);
  const registered = two.find((x) => x.status === 201);
  assert.equal(registered.result.requireConfirmation, false);
  assert.equal(two.find((x) => x.status === 400).cookie, undefined);
  assert.equal(
    (await call("auth/me", undefined, registered.cookie, 200)).result.id,
    student.id,
  );
  await call("auth/request-code", { email, purpose: "verify" }, "", 400);
  await call(
    "auth/confirm",
    { email, purpose: "verify", code: "123456" },
    "",
    400,
  );
  assert.equal(await db.code.count(), 0);
  await call("auth/logout", {}, registered.cookie);
  await call("auth/login", { ...account, password: secret + "x" }, "", 401);
  const cookie = (await call("auth/login", account)).cookie;
  await call("admin/invitations", { days: 7 }, cookie, 403);
  await call("admin/users", undefined, cookie, 403);
  await call("study/count", { catalog: "all" }, cookie, 404);
  await call("study/runs", { mode: "study", size: 1 }, cookie, 404);
  await call("admin/editorial", undefined, admin, 404);
  const future = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const { result: topic } = await call(
    "study/cards",
    {
      front: "Interpretar hemograma",
      deck: "Clínica médica",
      dueOn: future,
    },
    cookie,
  );
  assert.equal(topic.due, future + "T03:00:00.000Z");
  assert.equal(topic.back, "");
  assert.deepEqual(topic.intervals, [0, 1, 1, 1]);
  await call(
    "study/cards",
    { front: "Tema inválido", deck: "Geral", dueOn: "2026-02-30" },
    cookie,
    400,
  );
  const path = "study/cards/" + topic.id;
  await call(
    path,
    { action: "rate", grade: 2, revision: topic.revision },
    cookie,
    409,
  );
  await call(path, { action: "pause", revision: topic.revision }, admin, 404);
  assert.deepEqual(
    (await call("study/cards", undefined, admin, 200)).result,
    [],
  );
  const { result: edited } = await call(
    path,
    {
      action: "edit",
      revision: topic.revision,
      front: topic.front,
      deck: topic.deck,
      back: "Relembrar os tipos de anemia.",
    },
    cookie,
  );
  assert.equal(edited.due, topic.due);
  const { result: scheduled } = await call(
    path,
    {
      action: "edit",
      revision: edited.revision,
      front: edited.front,
      deck: edited.deck,
      back: edited.back,
      dueOn: "2020-01-01",
    },
    cookie,
  );
  assert.equal(scheduled.due, "2020-01-01T03:00:00.000Z");
  const rate = { action: "rate", grade: 2, revision: scheduled.revision };
  const ratings = await Promise.all([
    call(path, rate, cookie, 0),
    call(path, rate, cookie, 0),
  ]);
  assert.deepEqual(ratings.map(({ status }) => status).sort(), [201, 409]);
  assert.equal(await db.rating.count(), 1);
  const rated = ratings.find(({ status }) => status === 201).result;
  assert.equal(rated.interval, 1);
  assert.ok(Date.parse(rated.due) > Date.now());
  const { result: paused } = await call(
    path,
    { action: "pause", revision: rated.revision },
    cookie,
  );
  assert.equal(paused.suspended, true);
  const { result: resumed } = await call(
    path,
    { action: "resume", revision: paused.revision },
    cookie,
  );
  assert.equal(resumed.suspended, false);
  assert.equal(resumed.due, rated.due);
  const { result: topics } = await call("study/cards", undefined, cookie, 200);
  assert.equal(topics[0].back, edited.back);
  assert.equal(topics[0].due, rated.due);
  await call("study/program", undefined, "", 401);
  const course = (await call("study/program", undefined, cookie, 200)).result;
  assert.equal(course.settings, null);
  assert.equal(course.blocks.length, 48);
  assert.equal(course.blocks[30].lessons.length, 0);
  assert.equal(course.blocks[47].release, "2026-11-30");
  const lessons = course.blocks.flatMap((block) => block.lessons);
  assert.equal(lessons.length, 441);
  assert.equal(new Set(lessons.map((lesson) => lesson.id)).size, 441);
  assert.equal(course.priorities.length, 18);
  const themes = course.incidence.flatMap((group) => group.themes);
  assert.equal(themes.length, 64);
  assert.equal(themes.filter(([, a, b]) => a && b).length, 50);
  assert.equal(
    themes.reduce((sum, row) => sum + row[1] + row[2], 0),
    200,
  );
  const prefs = { ...course.queue, exam: "2027-09-01", mode: "focused" };
  await call(
    "study/program/queue",
    { ...prefs, exam: "2027-02-30" },
    cookie,
    400,
  );
  await call(
    "study/program/queue",
    { ...prefs, weights: { ...prefs.weights, errors: -1 } },
    cookie,
    400,
  );
  await call("study/program/queue", prefs, cookie);
  assert.deepEqual(
    (await call("study/program", undefined, admin, 200)).result.queue,
    course.queue,
  );
  const plan = { start: "2025-12-31", days: [1, 3, 5], prioritize: true };
  await call("study/program", { ...plan, days: [] }, cookie, 400);
  const applied = await Promise.all([
    call("study/program", plan, cookie),
    call("study/program", plan, cookie),
  ]);
  assert.equal(applied[0].result.added + applied[1].result.added, 441);
  const stored = (await call("study/program", undefined, cookie, 200)).result;
  assert.deepEqual(stored.settings, plan);
  assert.deepEqual(stored.queue, prefs);
  const agenda = async () =>
    (await call("study/cards", undefined, cookie, 200)).result;
  const all = await agenda();
  assert.equal(all.length, 442);
  assert.equal(all.find((card) => card.id === topic.id).due, rated.due);
  const prenatal = all.find(
    (card) => card.front === "Assistência ao Pré-Natal",
  );
  assert.equal(prenatal.plan.priority, "A");
  assert.deepEqual(prenatal.intervals, [0, 4, 7, 10]);
  assert.equal(prenatal.due, "2025-12-31T03:00:00.000Z");
  assert.ok(
    all
      .filter((card) => card.id !== topic.id)
      .every((card) => plan.days.includes(new Date(card.due).getUTCDay())),
  );
  const review = (
    await call(
      "study/cards/" + prenatal.id,
      { action: "rate", grade: 2, revision: 0 },
      cookie,
    )
  ).result;
  const manual = all.find((card) => card.front === "Aleitamento Materno");
  assert.equal(review.interval, prenatal.intervals[2]);
  const history = await db.rating.findFirstOrThrow({
    where: { cardId: prenatal.id },
  });
  assert.equal(history.rule, "residencia-2027:A");
  assert.equal(
    Date.parse(review.due) - history.createdAt.getTime(),
    7 * 86400000,
  );
  const stopped = all.find((card) => card.front === "Alimentação Infantil");
  await call(
    "study/cards/" + manual.id,
    {
      action: "edit",
      front: manual.front,
      deck: manual.deck,
      dueOn: "2032-01-01",
      revision: 0,
    },
    cookie,
  );
  await call(
    "study/cards/" + stopped.id,
    { action: "pause", revision: 0 },
    cookie,
  );
  const moved = await call(
    "study/program",
    { ...plan, start: "2030-01-01" },
    cookie,
  );
  assert.equal(moved.result.moved, 438);
  const changed = await agenda();
  assert.equal(
    changed.find((card) => card.id === manual.id).due,
    "2032-01-01T03:00:00.000Z",
  );
  assert.equal(changed.find((card) => card.id === stopped.id).due, stopped.due);
  assert.equal(
    (await agenda()).find((card) => card.id === prenatal.id).due,
    review.due,
  );
  assert.deepEqual(
    (await call("study/cards", undefined, admin, 200)).result,
    [],
  );
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  for (const [front, days, next] of [
    ["  QUEIMADURAS  ", 30, 45],
    ["Pneumonia", 15, 22],
    ["Dengue", 7, 10],
  ]) {
    const { result: added } = await call(
      "study/cards",
      { front, deck: "Geral" },
      cookie,
    );
    const expected = new Date(today + "T03:00:00Z");
    expected.setUTCDate(expected.getUTCDate() + days);
    assert.equal(added.due, expected.toISOString());
    assert.equal(added.intervals[2], next);
    assert.deepEqual(added.studiedDays, [today]);
    assert.deepEqual(added.recent, []);
    await call(
      "study/cards/" + added.id,
      { action: "study", revision: added.revision },
      cookie,
      409,
    );
    assert.deepEqual(
      (await agenda()).find((card) => card.id === added.id),
      added,
    );
  }
  const own = { front: "Dengue", deck: "Geral" };
  await call("study/cards", { ...own, studiedOn: "2099-01-01" }, cookie, 400);
  await call(
    "study/cards",
    { ...own, studiedOn: today, dueOn: today },
    cookie,
    400,
  );
  const { result: earlier } = await call(
    "study/cards",
    { ...own, studiedOn: "2024-02-24" },
    cookie,
  );
  assert.equal(earlier.due, "2024-03-02T03:00:00.000Z");
  const studyPath = "study/cards/" + earlier.id;
  await call(studyPath, { action: "study", revision: 0 }, admin, 404);
  const studied = await Promise.all(
    [1, 2].map(() =>
      call(studyPath, { action: "study", revision: 0 }, cookie, 0),
    ),
  );
  assert.deepEqual(studied.map((x) => x.status).sort(), [201, 409]);
  const done = studied.find((x) => x.status === 201).result;
  assert.equal(
    done.due,
    new Date(Date.parse(today + "T03:00:00Z") + 10 * 86400000).toISOString(),
  );
  assert.deepEqual(done.studiedDays, [today, "2024-02-24"]);
  assert.deepEqual(done.recent, []);
  assert.deepEqual(
    (await agenda()).find((t) => t.id === earlier.id),
    done,
  );
  const { result: chosen } = await call(
    "study/cards",
    {
      front: "Dengue",
      deck: "Geral",
      dueOn: "2020-01-01",
    },
    cookie,
  );
  assert.equal(chosen.due, "2020-01-01T03:00:00.000Z");
  const { result: rerated } = await call(
    "study/cards/" + chosen.id,
    {
      action: "rate",
      grade: 2,
      revision: chosen.revision,
    },
    cookie,
  );
  assert.equal(rerated.interval, chosen.intervals[2]);
  assert.equal(rerated.recent[0].grade, 2);
  assert.deepEqual(
    (await agenda()).find((t) => t.id === chosen.id),
    rerated,
  );
  assert.equal(rerated.intervals[2], 10);
  await call("admin/users/" + student.id + "/status", { blocked: true }, admin);
  await call("auth/me", undefined, cookie, 401);
  await call("auth/login", account, "", 401);
  await call(
    "admin/users/" + student.id + "/status",
    { blocked: false },
    admin,
  );
  await call("auth/me", undefined, cookie, 401);
  await call("auth/request-code", {
    email: "missing@example.test",
    purpose: "reset",
  });
  assert.equal(await db.user.count(), 2);
  await call("auth/request-code", { email, purpose: "reset" });
  const reset = {
    email,
    purpose: "reset",
    code: code(student.id, "reset"),
    password: secret + "1",
  };
  await call("auth/confirm", reset);
  await call("auth/confirm", reset, "", 400);
  await call("auth/login", account, "", 401);
  await call("auth/login", { email, password: reset.password });
  // Exercise the hosted Auth branch against the temporary database only.
  const core = createRequire(import.meta.url)("../dist/api/core.js");
  const original = { local: core.local, admin: core.admin, auth: core.auth };
  const remoteEmail = "remote@example.test";
  const invite = await issue({ email: remoteEmail });
  const provider = {
    id: randomUUID(),
    email: remoteEmail,
    email_confirmed_at: new Date().toISOString(),
  };
  const createUser = t.mock.fn(async () => ({
    data: { user: provider },
    error: null,
  }));
  const resend = t.mock.fn();
  try {
    core.local = false;
    core.admin = { createUser };
    core.auth = () => ({ resend });
    const registration = {
      ...account,
      email: remoteEmail,
      token: invite.token,
    };
    await call(
      signup,
      { ...registration, email: "wrong@example.test" },
      "",
      400,
    );
    assert.equal(createUser.mock.callCount(), 0);
    const created = await call(signup, registration);
    await call(signup, registration, "", 400);
    assert.equal(createUser.mock.callCount(), 1);
    const payload = createUser.mock.calls[0].arguments[0];
    assert.equal(payload.email_confirm, true);
    assert.equal(payload.email, remoteEmail);
    assert.equal(resend.mock.callCount(), 0);
    const me = (await call("auth/me", undefined, created.cookie, 200)).result;
    assert.equal(me.id, provider.id);
    assert.equal(me.role, "STUDENT");
    assert.equal(me.verified, true);
    await call("admin/users", undefined, created.cookie, 403);
  } finally {
    Object.assign(core, original);
  }
  const { rotateLocal } = await import("../dist/api/owner.js");
  const lookup = () =>
    db.user.findUniqueOrThrow({ where: { email: owner.email } });
  await db.user.update({
    where: { email: owner.email },
    data: { lastStep: null },
  });
  await assert.rejects(
    rotateLocal(owner.email, owner.password, async (key) =>
      key ? "inválido" : otp.generate(),
    ),
    /não foi salva/,
  );
  assert.equal((await lookup()).mfa, otp.secret.base32);
  await call("auth/me", undefined, admin, 200);
  await db.user.update({
    where: { email: owner.email },
    data: { lastStep: null },
  });
  const { TOTP } = await import("otpauth");
  let replacement;
  await rotateLocal(owner.email, owner.password, async (key) => {
    if (!key) return otp.generate();
    replacement = new TOTP({ secret: key });
    return replacement.generate();
  });
  const rotated = await lookup();
  assert.equal(rotated.mfa, replacement.secret.base32);
  assert.notEqual(rotated.mfa, otp.secret.base32);
  await call("auth/me", undefined, admin, 401);
  await call(
    "auth/login",
    {
      ...owner,
      otp: replacement.generate({
        timestamp: Number(rotated.lastStep) * 30000,
      }),
    },
    "",
    401,
  );
  await call("auth/login", {
    ...owner,
    otp: replacement.generate({
      timestamp: Number(rotated.lastStep + 1n) * 30000,
    }),
  });
  const result = await pgClient.query(
    "SELECT count(*) FROM pg_tables WHERE schemaname=current_schema() AND NOT rowsecurity",
  );
  assert.equal(result.rows[0].count, "0");
  await pgClient.query("BEGIN");
  try {
    // Everything including the ephemeral role is rolled back at the end.
    await pgClient.query("CREATE ROLE " + schema + " NOLOGIN");
    await pgClient.query("GRANT USAGE ON SCHEMA " + schema + " TO " + schema);
    await pgClient.query(
      "GRANT SELECT ON ALL TABLES IN SCHEMA " + schema + " TO " + schema,
    );
    await pgClient.query("SET LOCAL ROLE " + schema);
    const restricted = await pgClient.query('SELECT id FROM "User"');
    assert.equal(restricted.rowCount, 0);
  } finally {
    await pgClient.query("ROLLBACK");
  }
});
