import { test } from "node:test";
import assert from "node:assert/strict";
import { schedule, nextQuestion } from "../api/scheduling";
import { indexThemes, reviewPlan } from "../api/course-plan";
import { incidence } from "../api/course-data";

test("o título reconhece a incidência e o vínculo da aula sobrevive à edição", () => {
  const match = indexThemes({
    incidence,
    blocks: [
      {
        release: "2026-01-05",
        lessons: [
          {
            title: "Vias aéreas",
            area: "Cirurgia",
            color: 1,
            id: "lesson",
            theme: ["Trauma e queimaduras", 4, 6],
          },
        ],
      },
    ],
  });
  assert.equal(match("  VIAS AEREAS ")?.first, 1);
  assert.equal(match("Dengue", "lesson")?.count, 10);
  assert.equal(match("Dengue")?.first, 7);
  assert.equal(match("Pré-natal")?.count, 4);
  assert.equal(match("Pneumonia")?.first, 3);
  assert.equal(match("Tema próprio"), undefined);
  for (const group of incidence)
    for (const theme of group.themes)
      assert.deepEqual(match(theme[0]), reviewPlan(theme));
});

test("a incidência ajusta o ciclo sem impedir a nova tentativa em dez minutos", () => {
  const now = new Date("2026-12-31T23:00:00Z");
  for (const [count, days] of [
    [4, [2, 4, 7, 14]],
    [3, [5, 9, 14, 21]],
    [2, [10, 14, 21, 30]],
  ] as const) {
    const plan = reviewPlan(["Tema", count, 0]);
    let state = { interval: 0, ease: 2.5, repetitions: 0 };
    assert.ok(
      schedule(state, 1, now, plan).interval <
        schedule(state, 3, now, plan).interval,
    );
    for (const day of days) {
      state = schedule(state, 2, now, plan);
      assert.equal(state.interval, day);
    }
    const retry = schedule(state, 0, now, plan);
    assert.equal(+retry.due - +now, 600000);
    assert.equal(schedule(retry, 2, now, plan).interval, days[0]);
  }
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
