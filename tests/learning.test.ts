import { test } from "node:test";
import assert from "node:assert/strict";
import { plan, score, areas, addDays } from "../api/learning";
test("tempo semanal e áreas preservados inclusive na virada do ano", () => {
  const tasks = plan("2026-12-31", [1, 3], 5, [areas[5], areas[5]]);
  assert.equal(
    tasks.reduce((s, t) => s + t.minutes, 0),
    300,
  );
  assert.equal(new Set(tasks.map((t) => t.area)).size, 7);
  assert.equal(tasks[0].area, areas[5]);
  assert.deepEqual(
    [...new Set(tasks.map((t) => t.date))],
    ["2027-01-04", "2027-01-06"],
  );
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
});
test("percentuais distinguem erros de omissões", () => {
  assert.deepEqual(
    score(
      [1, 2, null, 0].map((selected) => ({
        selected,
        question: { correct: 1 },
      })),
    ),
    { total: 4, answered: 3, correct: 1, wrong: 2, omitted: 1 },
  );
});
