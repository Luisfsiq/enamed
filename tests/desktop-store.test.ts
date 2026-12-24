import { test } from "node:test";
import assert from "node:assert/strict";
import { LocalStore } from "../desktop/store";

test("SQLite mantém as datas editadas, pausadas e avaliadas ao redistribuir", (t) => {
  const store = new LocalStore(":memory:");
  t.after(() => store.close());
  const config = { start: "2020-01-06", days: [1, 3, 5], prioritize: true };
  assert.deepEqual(store.apply(config), { added: 441, moved: 0 });
  const cards = store.list();
  const trauma = cards.find((c) => c.front === "Trauma: Vias Aéreas")!;
  const [first, second] = cards.filter((c) => c.id !== trauma.id);
  assert.deepEqual(trauma.intervals, [0, 1, 2, 3]);
  const edited = store.modify(first.id, {
    action: "edit",
    revision: 0,
    front: "Minha aula",
    deck: first.deck,
    dueOn: "2032-01-10",
  });
  const paused = store.modify(second.id, { action: "pause", revision: 0 });
  assert.throws(
    () => store.modify(second.id, { action: "rate", grade: 2, revision: 1 }),
    /disponível/,
  );
  const rated = store.modify(trauma.id, {
    action: "rate",
    grade: 2,
    revision: 0,
  });
  assert.equal(rated.interval, trauma.intervals[2]);
  assert.throws(
    () => store.modify(trauma.id, { action: "pause", revision: 0 }),
    /alterado/,
  );
  assert.deepEqual(store.apply({ ...config, start: "2031-01-06" }), {
    added: 0,
    moved: 438,
  });
  const after = store.list();
  for (const saved of [rated, edited, paused])
    assert.deepEqual(
      after.find((c) => c.id === saved.id),
      saved,
    );
  assert.equal(
    store.modify(second.id, { action: "resume", revision: 1 }).suspended,
    false,
  );
});

test("SQLite respeita data informada, incidência e nova tentativa em 10 minutos", (t) => {
  const store = new LocalStore(":memory:");
  t.after(() => store.close());
  const topic = store.create({
    front: "Dengue",
    deck: "Geral",
    dueOn: "2020-01-01",
  });
  assert.equal(topic.due.toISOString(), "2020-01-01T03:00:00.000Z");
  assert.equal(topic.intervals[2], 10);
  const before = Date.now();
  const retry = store.modify(topic.id, {
    action: "rate",
    grade: 0,
    revision: 0,
  });
  assert.ok(+retry.due >= before + 600000 && +retry.due <= Date.now() + 600000);
  assert.equal(retry.repetitions, 0);
  assert.throws(
    () => store.modify(topic.id, { action: "rate", grade: 2, revision: 1 }),
    /disponível/,
  );
  assert.deepEqual(store.list(), [retry]);
});
