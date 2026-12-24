import { test } from "node:test";
import assert from "node:assert/strict";
import { schedule, nextQuestion } from "../api/scheduling";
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
