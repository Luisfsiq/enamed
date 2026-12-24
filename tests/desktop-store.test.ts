import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { LocalStore } from "../desktop/store";

test("SQLite mantém as datas editadas, pausadas e avaliadas ao redistribuir", (t) => {
  const store = new LocalStore(":memory:");
  t.after(() => store.close());
  const config = { start: "2020-01-06", days: [1, 3, 5], prioritize: true };
  assert.deepEqual(store.apply(config), { added: 441, moved: 0 });
  const cards = store.list();
  const trauma = cards.find((c) => c.front === "Trauma Abdominal")!;
  const [first, second] = cards.filter((c) => c.id !== trauma.id);
  assert.deepEqual(trauma.intervals, [0, 4, 7, 10]);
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

test("SQLite respeita data informada, prioridade e nova tentativa em 10 minutos", (t) => {
  const store = new LocalStore(":memory:");
  t.after(() => store.close());
  const topic = store.create({
    front: "Dengue",
    deck: "Geral",
    dueOn: "2020-01-01",
  });
  assert.equal(topic.due.toISOString(), "2020-01-01T03:00:00.000Z");
  assert.equal(topic.intervals[2], 7);
  const before = Date.now();
  const retry = store.modify(topic.id, {
    action: "rate",
    grade: 0,
    revision: 0,
  });
  assert.ok(+retry.due >= before + 600000 && +retry.due <= Date.now() + 600000);
  assert.equal(retry.repetitions, 0);
  assert.equal(retry.recent[0].grade, 0);
  assert.equal(retry.intervals[2], 4);
  assert.throws(
    () => store.modify(topic.id, { action: "rate", grade: 2, revision: 1 }),
    /disponível/,
  );
  assert.deepEqual(store.list(), [retry]);
});

test("banco v1 mantém avaliações e data ao receber as preferências da fila", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "medtrilha-legacy-"));
  const path = join(dir, "test.db");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const original = new LocalStore(path);
  const card = original.create({
    front: "Queimaduras",
    deck: "Cirurgia",
    dueOn: "2020-01-01",
  });
  original.close();
  const db = new DatabaseSync(path);
  try {
    db.exec("DROP TABLE preferences; DROP INDEX by_card_date;");
    const add = db.prepare(
      "INSERT INTO ratings(cardId,grade,interval,rule,createdAt) VALUES(?,?,?,?,?)",
    );
    for (let i = 0; i < 7; i++)
      add.run(
        card.id,
        i < 5 ? 2 : 0,
        i < 5 ? 7 : 0,
        "incidence-v1:10",
        Date.now() - (7 - i) * 86400000,
      );
  } finally {
    db.close();
  }
  const upgraded = new LocalStore(path);
  try {
    const [topic] = upgraded.list();
    assert.deepEqual(topic.due, card.due);
    assert.equal(topic.plan?.priority, "C");
    assert.deepEqual(
      topic.recent.map((r) => r.grade),
      [0, 0, 2, 2, 2],
    );
    assert.deepEqual(topic.intervals, [0, 1, 2, 2]);
    upgraded.preferences({ ...upgraded.program().queue, mode: "focused" });
    const rated = upgraded.modify(topic.id, {
      action: "rate",
      grade: 2,
      revision: 0,
    });
    assert.equal(rated.interval, 2);
    assert.deepEqual(upgraded.list(), [rated]);
  } finally {
    upgraded.close();
  }
  const check = new DatabaseSync(path, { readOnly: true });
  try {
    assert.equal(
      check
        .prepare(
          "SELECT count(*) AS n FROM ratings WHERE rule='incidence-v1:10'",
        )
        .get()!.n,
      7,
    );
    assert.equal(
      check
        .prepare(
          "SELECT count(*) AS n FROM ratings WHERE rule='residencia-2027:C'",
        )
        .get()!.n,
      1,
    );
  } finally {
    check.close();
  }
});

test("estudo rápido salva o dia real, aplica o intervalo sugerido e não inventa um acerto", (t) => {
  const store = new LocalStore(":memory:");
  t.after(() => store.close());
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  const midnight = Date.parse(today + "T03:00:00Z");
  const data = { deck: "Cirurgia", front: "Queimaduras" };
  const past = store.create({ ...data, studiedOn: "2024-12-24" });
  assert.equal(past.due.toISOString(), "2025-01-23T03:00:00.000Z");
  const done = store.modify(past.id, { action: "study", revision: 0 });
  assert.deepEqual(done.studiedDays, [today, "2024-12-24"]);
  assert.deepEqual(done.recent, []);
  assert.equal(done.interval, past.intervals[2]);
  assert.equal(+done.due, midnight + 45 * 86400000);
  assert.throws(
    () => store.modify(done.id, { action: "study", revision: 1 }),
    /disponível/,
  );
  const future = store.create({ ...data, dueOn: "2099-12-01" });
  assert.deepEqual(future.studiedDays, []);
  const paused = store.modify(future.id, { action: "pause", revision: 0 });
  assert.throws(
    () => store.modify(paused.id, { action: "study", revision: 1 }),
    /disponível/,
  );
  store.modify(paused.id, { action: "resume", revision: 1 });
  const early = store.modify(future.id, { action: "study", revision: 2 });
  assert.equal(+early.due, midnight + 30 * 86400000);
  const custom = store.create({ deck: "Geral", front: "Tema livre" });
  assert.equal(+custom.due, midnight + 86400000);
  assert.deepEqual(custom.studiedDays, [today]);
  assert.equal(store.list().length, 3);
});
