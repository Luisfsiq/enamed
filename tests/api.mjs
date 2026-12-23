import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture, officialExample } from "./fixture.mjs";
test("convites, concorrência, autorização e simulados", async (t) => {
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
  await call("study/home", undefined, "", 401);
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
  await call("auth/login", account, "", 401);
  await call("auth/confirm", {
    email,
    purpose: "verify",
    code: code(student.id),
  });
  const cookie = (await call("auth/login", account)).cookie;
  await call("admin/invitations", { days: 7 }, cookie, 403);
  await call("admin/users", undefined, cookie, 403);
  await call("admin/editorial", undefined, cookie, 403);
  await call("study/library", undefined, "", 401);
  const editorial = (await call("admin/editorial", undefined, admin, 200))
    .result;
  const draft = editorial.lessons[0];
  const pending = await db.question.create({
    data: {
      area: "Pediatria",
      topic: "Exemplo",
      prompt: "Rascunho",
      exam: "Teste",
      number1: 1,
      keyStatus: "PENDING",
      correct: null,
      options: ["A", "B", "C", "D"],
      explanation: "Sem gabarito",
      source: "https://example.org/prova",
      figure: { create: { jpeg: Buffer.from([255, 216, 255, 217]) } },
    },
  });
  await assert.rejects(
    db.question.update({
      where: { id: pending.id },
      data: { status: "REVIEWED" },
    }),
  );
  await call(
    "admin/editorial/Question/" + pending.id,
    { action: "review" },
    admin,
    409,
  );
  const figurePath = "study/questions/" + pending.id + "/figure";
  await call(figurePath, undefined, cookie, 404);
  const picture = await fetch(origin + "/api/" + figurePath, {
    headers: { Cookie: admin },
  });
  assert.equal(picture.status, 200);
  assert.equal(picture.headers.get("content-type"), "image/jpeg");
  assert.equal((await picture.arrayBuffer()).byteLength, 4);
  const library = (await call("study/library", undefined, cookie, 200)).result;
  assert.equal(library.lessons.length, 3);
  assert.equal(library.references.length, 7);
  assert.equal(
    (await call("study/count", { catalog: "clinical" }, cookie)).result.count,
    0,
  );
  await call(
    "study/tutor",
    { lessonId: draft.id, mode: "explain" },
    cookie,
    404,
  );
  await call(
    "study/lessons/" + draft.id,
    { note: "", done: true, favorite: false },
    cookie,
    404,
  );
  const lessonId = library.lessons[0].id;
  await call(
    "study/lessons/" + lessonId,
    { note: "privada", done: true, favorite: true },
    cookie,
  );
  assert.ok(
    !JSON.stringify(
      (await call("study/library", undefined, admin, 200)).result,
    ).includes("privada"),
  );
  const chat = (
    await call("study/tutor", { lessonId, mode: "explain" }, cookie)
  ).result;
  assert.equal(chat.provider, "local");
  await call("study/tutor/" + chat.id + "/report", {}, admin, 404);
  await call("study/tutor/clear", {}, cookie);
  assert.equal(await db.tutorReply.count(), 0);
  const card = (
    await call(
      "study/cards",
      { front: "Enunciado", back: "Resposta", deck: "Teste" },
      cookie,
    )
  ).result;
  const rate = { action: "rate", grade: 2, revision: 0 };
  await call("study/cards/" + card.id, rate, admin, 404);
  const ratings = await Promise.all(
    [1, 2].map(() => call("study/cards/" + card.id, rate, cookie, 0)),
  );
  assert.deepEqual(ratings.map((x) => x.status).sort(), [201, 409]);
  assert.equal(await db.rating.count(), 1);
  const review = {
    reviewer: "Teste automatizado",
    credential: "TESTE",
    evidence: "https://example.test/prova",
    verdict: "Registro sintético exclusivamente no esquema de teste",
    confirmed: true,
  };
  for (const [kind, item] of [
    ["Lesson", draft],
    ["Question", editorial.questions[0]],
  ]) {
    const route = "admin/editorial/" + kind + "/" + item.id;
    await call(route, { action: "publish" }, admin, 409);
    await call(route, { action: "review", review }, cookie, 403);
    await call(route, { action: "review" }, admin, 400);
    await call(route, { action: "review", review }, admin);
    await call(route, { action: "publish" }, admin);
    if (kind === "Lesson") {
      assert.ok(
        (
          await call("study/library", undefined, cookie, 200)
        ).result.lessons.some((l) => l.id === item.id),
      );
    } else
      assert.equal(
        (await call("study/count", { catalog: "clinical" }, cookie)).result
          .count,
        1,
      );
    await call(route, { action: "archive" }, admin);
  }
  const release = { status: "PUBLISHED", inepOfficial: true };
  await assert.rejects(
    db.question.create({ data: { ...officialExample, ...release } }),
  );
  const official = await db.question.create({ data: officialExample });
  const update = (data) =>
    db.question.update({ where: { id: official.id }, data });
  await assert.rejects(update({ status: "PUBLISHED" }));
  await assert.rejects(update({ ...release, prompt: "Alteração" }));
  for (const invalid of [
    { source: "https://example.org/prova" },
    { exam: "ENAMED 2026 · Reaplicação" },
    { correct: 1 },
    { number1: 2 },
    { keyStatus: "EXCLUDED" },
    { keyStatus: "PENDING", correct: null },
  ]) {
    await update(invalid);
    await assert.rejects(update(release));
    await update({ ...officialExample, keyStatus: "VALID" });
  }
  await update(release);
  await assert.rejects(update({ prompt: "Alteração posterior" }));
  assert.equal(
    (await call("study/count", { catalog: "inep" }, cookie)).result.count,
    1,
  );
  assert.equal(
    (await call("study/count", { catalog: "clinical" }, cookie)).result.count,
    0,
  );
  assert.equal(
    await db.editorialReview.count({ where: { itemId: official.id } }),
    0,
  );
  await call(
    "admin/editorial/Question/" + official.id,
    { action: "archive" },
    admin,
  );
  assert.equal(
    (await call("study/count", { catalog: "inep" }, cookie)).result.count,
    0,
  );
  const { id } = (await call("study/runs", { mode: "mock", size: 2 }, cookie))
    .result;
  const path = "study/runs/" + id;
  await call("study/tutor", { lessonId, mode: "hint" }, cookie, 409);
  await call(path, undefined, admin, 404);
  await call(path + "/answer", { position: 0, selected: 1 }, admin, 404);
  const r = (await call(path, undefined, cookie, 200)).result;
  assert.ok(!JSON.stringify(r).includes("correct"));
  const q = await db.question.findUniqueOrThrow({
    where: { id: r.answers[0].questionId },
  });
  const selected = (q.correct + 1) % 4;
  const response = (
    await call(path + "/answer", { position: 0, selected }, cookie)
  ).result;
  assert.equal(response.answers[0].correct, undefined);
  const reload = (await call(path, undefined, cookie, 200)).result;
  assert.equal(reload.deadline, r.deadline);
  assert.equal(reload.answers[0].selected, selected);
  await db.attempt.update({
    where: { id },
    data: { deadline: new Date(Date.now() - 1) },
  });
  const late = (
    await call(path + "/answer", { position: 0, selected: q.correct }, cookie)
  ).result;
  assert.equal(late.score.wrong, 1);
  assert.equal(late.score.omitted, 1);
  await Promise.all([
    call(path + "/finish", {}, cookie),
    call(path + "/finish", {}, cookie),
  ]);
  assert.equal((await db.review.findFirstOrThrow()).mistakes, 1);
  const home = async () =>
    (await call("study/home", undefined, cookie, 200)).result;
  const firstHome = await home();
  assert.equal(firstHome.reviews.length, 1);
  assert.equal(firstHome.cards.length, 1);
  assert.equal(firstHome.cardDone, 1);
  assert.equal(firstHome.questionDone, 0);
  assert.equal(firstHome.reviews[0].interval, 0);
  assert.equal(late.answers[0].nextDue, firstHome.reviews[0].due);
  assert.equal(late.answers[1].nextDue, null);
  const batch = { mode: "review", size: 10 };
  await call("study/runs", batch, cookie, 409);
  await db.review.updateMany({
    where: { userId: student.id },
    data: { due: new Date(Date.now() - 60000) },
  });
  await call("study/runs", batch, admin, 409);
  assert.equal(
    (await call("study/count", { status: "due" }, cookie)).result.count,
    1,
  );
  const second =
    "study/runs/" + (await call("study/runs", batch, cookie)).result.id;
  const repeat = (await call(second, undefined, cookie, 200)).result;
  assert.equal(repeat.answers.length, 1);
  assert.equal(repeat.answers[0].questionId, q.id);
  assert.equal(repeat.answers[0].correct, undefined);
  const solved = (
    await call(
      second + "/answer",
      { position: 0, selected: q.correct, confidence: "Seguro" },
      cookie,
    )
  ).result;
  assert.equal(solved.answers[0].correct, q.correct);
  await call(second + "/answer", { position: 0, selected }, cookie, 409);
  await Promise.all([
    call(second + "/finish", {}, cookie),
    call(second + "/finish", {}, cookie),
  ]);
  const afterReview = await home();
  assert.equal(afterReview.reviews[0].interval, 3);
  assert.equal(afterReview.reviews[0].mistakes, 1);
  assert.equal(afterReview.reviews[0].resolved, true);
  assert.equal(afterReview.questionDone, 1);
  assert.equal(afterReview.reviewed.correct, 1);
  assert.equal(
    (await call("study/count", { status: "due" }, cookie)).result.count,
    0,
  );
  const early =
    "study/runs/" +
    (
      await call(
        "study/runs",
        { mode: "study", size: 1, questionId: q.id },
        cookie,
      )
    ).result.id;
  await call(
    early + "/answer",
    { position: 0, selected: q.correct, confidence: "Seguro" },
    cookie,
  );
  await call(early + "/finish", {}, cookie);
  assert.deepEqual((await home()).reviews, afterReview.reviews);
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
