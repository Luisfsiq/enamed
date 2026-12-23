import { test } from "node:test";
import assert from "node:assert/strict";
import { schedule, nextQuestion } from "../api/scheduling";
test("revisão distingue confiança, antecipação, erro e recuperação", () => {
  const start = new Date("2026-12-22T12:00:00Z");
  const first = nextQuestion(undefined, true, "Seguro", false, start, start);
  assert.equal(first.interval, 3);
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
  assert.equal(next.interval, 6);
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
test("SM-2 adaptado mantém datas e histórico de intervalo previsíveis", () => {
  const now = new Date("2026-12-22T00:00:00Z");
  const first = schedule({ interval: 0, ease: 2.5, repetitions: 0 }, 2, now);
  const second = schedule(first, 2, now);
  assert.equal(first.interval, 1);
  assert.equal(second.interval, 6);
  assert.equal(schedule(second, 2, now).interval, 15);
  assert.equal(schedule(second, 0, now).due.getTime() - now.getTime(), 600000);
  assert.ok(schedule(second, 3, now).ease > schedule(second, 1, now).ease);
});
