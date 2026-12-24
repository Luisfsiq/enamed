import { test } from "node:test";
import assert from "node:assert/strict";
import { schedule, nextQuestion } from "../api/scheduling";
import { matrix, reviewPlan } from "../api/review-matrix";
import { reviewIndex, programFor } from "../api/reviews";
import { defaultQueue, reviewQueue, recommendation } from "../api/review-queue";

test("matriz de 2027 distingue áreas, subtemas e aulas do mesmo grupo de 2026", () => {
  const match = reviewIndex("aluno");
  assert.equal(new Set(matrix.map((x) => x.plan.area)).size, 5);
  assert.equal(matrix.length, 69);
  for (const { plan, aliases } of matrix) {
    assert.deepEqual(match(plan.title), plan);
    for (const alias of aliases)
      assert.deepEqual(reviewPlan(alias), plan, alias);
  }
  for (const [title, priority] of [
    ["  TRAUMA ABDOMINAL  ", "A"],
    ["Trauma de tórax", "B"],
    ["Queimaduras", "C"],
    ["Pneumonia", "B"],
    ["Dengue", "A"],
    ["TCE", "B"],
    ["Climatério", "C"],
    ["VPN", "A"],
    ["Diabetes gestacional", "B"],
    ["Pré-natal", "A"],
  ])
    assert.equal(match(title)?.priority, priority);
  assert.equal(match("Pneumonia", undefined, "Pediatria")?.priority, "A");
  assert.equal(match("Trauma"), undefined);
  assert.equal(match("Meu tema"), undefined);
  const lessons = programFor("aluno", null).blocks.flatMap((b) => b.lessons);
  const burn = lessons.find((l) => l.title === "Queimaduras")!;
  assert.equal(match("Dengue", burn.id)?.priority, "C");
});

test("acertos ampliam os intervalos até o teto e dificuldade reduz o intervalo", () => {
  const now = new Date("2026-12-31T23:00:00Z");
  for (const [name, weight, days] of [
    ["Dengue", 3, [7, 10, 14, 14]],
    ["TCE", 2, [15, 22, 30, 30]],
    ["Queimaduras", 1, [30, 45, 60, 60]],
  ] as const) {
    const plan = reviewPlan(name)!;
    assert.equal(plan.weight, weight);
    assert.equal(plan.first, days[0]);
    let state = { interval: 0, ease: 2.5, repetitions: 0 };
    assert.ok(schedule(state, 3, now, plan).interval > plan.first);
    for (const interval of days) {
      state = schedule(state, 2, now, plan);
      assert.equal(state.interval, interval);
      assert.ok(schedule(state, 1, now, plan).interval < interval);
    }
    const retry = schedule(state, 0, now, plan);
    assert.equal(+retry.due - +now, 600000);
    const error = { grade: 0, at: +now };
    assert.ok(schedule(retry, 2, now, plan, [error]).interval < plan.first);
    assert.equal(schedule(retry, 2, now, plan, [error, error]).interval, 2);
    for (const recent of [[error], [error, error]]) {
      const options = [0, 1, 2, 3].map(
        (grade) => schedule(retry, grade, now, plan, recent).interval,
      );
      assert.deepEqual(
        options,
        [...options].sort((a, b) => a - b),
      );
    }
  }
});

test("fila equilibra áreas, reforça erros de C e respeita pesos, datas e pausas", () => {
  const today = "2027-03-01";
  const now = Date.parse(today + "T12:00:00Z");
  const item = (id: string, grades: number[] = []) => ({
    id,
    plan: reviewPlan(id),
    deck: "Geral",
    due: new Date(now).toISOString(),
    suspended: false,
    recent: grades.map((grade) => ({ grade, at: now - 86400000 })),
  });
  const a = item("Dengue"),
    a2 = item("HAS"),
    b = item("TCE"),
    c = item("Queimaduras", [0, 0]);
  const exam = {
    ...defaultQueue,
    mode: "focused" as const,
    exam: "2027-03-07",
  };
  const items = [
    a,
    a2,
    b,
    c,
    { ...b, suspended: true },
    { ...c, due: "2027-03-02" },
  ];
  assert.deepEqual(reviewQueue(items, exam, now, today), [c, a, a2, b]);
  assert.deepEqual(reviewQueue([a, a2, b], defaultQueue, now, today), [
    a,
    b,
    a2,
  ]);
  assert.deepEqual(
    reviewQueue(
      [{ ...a, suspended: true, recent: [{ grade: 2, at: now }] }, a2, b],
      defaultQueue,
      now,
      today,
    ),
    [b, a2],
  );
  assert.ok(
    recommendation(c, exam, now).score >
      recommendation(c, defaultQueue, now).score,
  );
  assert.equal(
    recommendation(a, exam, now).score,
    recommendation(a, defaultQueue, now).score,
  );
  assert.match(recommendation(c, exam, now).reason, /2 erros recentes/);
  const weak = item("Dengue", [1]);
  assert.equal(reviewQueue([a, weak], exam, now, today)[0], weak);
  const overdue = { ...a, due: "2027-02-20" };
  assert.equal(reviewQueue([a, overdue], exam, now, today)[0], overdue);
  assert.equal(
    reviewQueue(
      items,
      {
        ...exam,
        weights: {
          ...exam.weights,
          priority: 10,
          deficit: 0,
          exam: 0,
          errors: 0,
        },
      },
      now,
      today,
    )[0],
    a,
  );
});

test("revisão distingue confiança, antecipação, erro e recuperação", () => {
  const start = new Date("2026-12-22T12:00:00Z");
  const first = nextQuestion(undefined, true, "Seguro", false, start, start);
  assert.equal(first.interval, 1);
  assert.equal(first.wasDue, false);
  assert.equal(
    nextQuestion(undefined, true, "Seguro", true, start, start).interval,
    1,
  );
  const early = nextQuestion(first, true, "Seguro", false, start, start);
  assert.deepEqual(early, first);
  const next = nextQuestion(
    first,
    true,
    "Incerto",
    false,
    first.due,
    first.due,
  );
  assert.equal(next.interval, 3);
  assert.equal(
    nextQuestion(first, true, "Seguro", true, first.due, first.due).interval,
    2,
  );
  assert.equal(
    nextQuestion(first, true, "Seguro", false, first.due, first.due).interval,
    4,
  );
  assert.equal(next.wasDue, true);
  const lapse = nextQuestion(next, false, "Seguro", false, next.due, next.due);
  assert.equal(lapse.due.getTime() - next.due.getTime(), 600000);
  assert.equal(lapse.repetitions, 0);
  const recovered = nextQuestion(
    lapse,
    true,
    "Chute",
    false,
    lapse.due,
    lapse.due,
  );
  assert.equal(recovered.interval, 1);
  assert.equal(recovered.mistakes, 1);
  assert.equal(recovered.resolved, true);
});
test("a recordação progride em 1, 3, 7 e 14 dias e um erro reinicia o ciclo", () => {
  const now = new Date("2026-12-22T00:00:00Z");
  const first = schedule({ interval: 0, ease: 2.5, repetitions: 0 }, 2, now);
  const second = schedule(first, 2, now);
  assert.equal(first.interval, 1);
  assert.equal(second.interval, 3);
  const third = schedule(second, 2, now);
  assert.equal(third.interval, 7);
  const fourth = schedule(third, 2, now);
  assert.equal(fourth.interval, 14);
  assert.equal(+fourth.due - +now, 14 * 86400000);
  const retry = schedule(fourth, 0, now);
  assert.equal(+retry.due - +now, 600000);
  assert.equal(retry.repetitions, 0);
  assert.equal(schedule(retry, 3, now).interval, 1);
  assert.ok(schedule(second, 3, now).ease > schedule(second, 1, now).ease);
});
