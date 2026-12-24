import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import type { Flashcard } from "@prisma/client";
import {
  activity,
  change,
  describe,
  newTopic,
  programFor,
  programRows,
  reviewIndex,
  queueSettings,
  settings,
  updateTopic,
} from "../api/reviews";

export class LocalError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// A database belongs to one Windows profile. Its stable id identifies the
// same course lessons after a restart, an update or a database copy.
export class LocalStore {
  private readonly db: DatabaseSync;
  private readonly id: string;
  private readonly historyQuery: ReturnType<DatabaseSync["prepare"]>;
  private readonly match: ReturnType<typeof reviewIndex>;

  constructor(path: string) {
    const db = (this.db = new DatabaseSync(path));
    try {
      db.exec(
        "PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF",
      );
      const version = db.prepare("PRAGMA user_version").get()!.user_version;
      if (version === 0) {
        this.write(() => {
          db.exec(`
            CREATE TABLE profile (id TEXT PRIMARY KEY, settings TEXT) STRICT;
            CREATE TABLE cards (
              id TEXT PRIMARY KEY, front TEXT NOT NULL, back TEXT NOT NULL,
              deck TEXT NOT NULL, due INTEGER NOT NULL, suspended INTEGER NOT NULL DEFAULT 0,
              interval INTEGER NOT NULL DEFAULT 0, ease REAL NOT NULL DEFAULT 2.5,
              repetitions INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 0
            ) STRICT;
            CREATE INDEX by_due ON cards(due,id);
            CREATE TABLE ratings (
              id INTEGER PRIMARY KEY, cardId TEXT NOT NULL REFERENCES cards(id),
              grade INTEGER NOT NULL, interval INTEGER NOT NULL,
              rule TEXT NOT NULL, createdAt INTEGER NOT NULL
            ) STRICT;
            PRAGMA user_version=1;
          `);
          db.prepare("INSERT INTO profile(id) VALUES (?)").run(randomUUID());
        });
      } else if (version !== 1) {
        throw Error("Versão do banco incompatível.");
      }
      // Additive on existing v1 databases, including those without a course.
      db.exec(`CREATE INDEX IF NOT EXISTS by_card_date ON ratings(cardId,createdAt);
        CREATE TABLE IF NOT EXISTS preferences (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;`);
      this.id = db.prepare("SELECT id FROM profile").get()!.id as string;
      this.match = reviewIndex(this.id);
      this.historyQuery = db.prepare(
        "SELECT grade,rule,createdAt FROM ratings WHERE cardId=? ORDER BY createdAt DESC,id DESC",
      );
    } catch (err) {
      db.close();
      throw err;
    }
  }
  close() {
    this.db.close();
  }

  private write<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  private card(row: Record<string, unknown>): Flashcard {
    return {
      id: String(row.id),
      userId: this.id,
      front: String(row.front),
      deck: String(row.deck),
      back: String(row.back),
      due: new Date(Number(row.due)),
      suspended: !!row.suspended,
      interval: Number(row.interval),
      ease: Number(row.ease),
      repetitions: Number(row.repetitions),
      revision: Number(row.revision),
    };
  }
  private find(id: string) {
    const row = this.db.prepare("SELECT * FROM cards WHERE id=?").get(id);
    if (!row) throw new LocalError(404, "Tema não encontrado.");
    return this.card(row);
  }
  private history(id: string) {
    return activity(
      this.historyQuery.all(id).map((r) => ({
        grade: Number(r.grade),
        rule: String(r.rule),
        createdAt: new Date(Number(r.createdAt)),
      })),
    );
  }
  private record(
    id: string,
    rating: { grade: number; interval: number; rule: string; createdAt: Date },
  ) {
    this.db
      .prepare(
        `INSERT INTO ratings(cardId,grade,interval,rule,createdAt) VALUES (?,?,?,?,?)`,
      )
      .run(id, rating.grade, rating.interval, rating.rule, +rating.createdAt);
  }
  list() {
    return this.db
      .prepare("SELECT * FROM cards ORDER BY due,id")
      .all()
      .map((row) => {
        const card = this.card(row);
        return describe(
          card,
          this.match(card.front, card.id, card.deck),
          this.history(card.id),
        );
      });
  }
  create(body: unknown) {
    const { data, plan, rating } = newTopic(body, this.match);
    return this.write(() => {
      const id = randomUUID();
      this.db
        .prepare(
          "INSERT INTO cards(id,front,back,deck,due,interval,repetitions) VALUES (?,?,?,?,?,?,?)",
        )
        .run(
          id,
          data.front,
          data.back,
          data.deck,
          +data.due,
          data.interval,
          data.repetitions,
        );
      if (rating) this.record(id, rating);
      return describe(this.find(id), plan, this.history(id));
    });
  }
  modify(id: string, body: unknown) {
    const cmd = change.parse(body);
    return this.write(() => {
      const card = this.find(id);
      if (card.revision !== cmd.revision)
        throw new LocalError(
          409,
          "Este cartão foi alterado. Atualize a lista.",
        );
      const result = updateTopic(card, cmd, this.match, this.history(id));
      if (!result)
        throw new LocalError(409, "Este cartão ainda não está disponível.");
      const saved = { ...card, ...result.data, revision: card.revision + 1 };
      this.db
        .prepare(
          `UPDATE cards SET front=?, back=?, deck=?, due=?, suspended=?,
        interval=?, ease=?, repetitions=?, revision=? WHERE id=?`,
        )
        .run(
          saved.front,
          saved.back,
          saved.deck,
          +saved.due,
          Number(saved.suspended),
          saved.interval,
          saved.ease,
          saved.repetitions,
          saved.revision,
          id,
        );
      if (result.rating) this.record(id, result.rating);
      return describe(saved, result.plan, this.history(id));
    });
  }
  program() {
    const config = this.db.prepare("SELECT settings FROM profile").get()!
      .settings;
    const queue = this.db
      .prepare("SELECT value FROM preferences WHERE name='queue'")
      .get()?.value;
    return programFor(
      this.id,
      config ? JSON.parse(String(config)) : null,
      queue ? JSON.parse(String(queue)) : null,
    );
  }
  preferences(body: unknown) {
    const queue = queueSettings.parse(body);
    this.db
      .prepare(
        "INSERT OR REPLACE INTO preferences(name,value) VALUES('queue',?)",
      )
      .run(JSON.stringify(queue));
    return queue;
  }
  apply(body: unknown) {
    const config = settings.parse(body);
    const rows = programRows(this.id, config);
    return this.write(() => {
      const insert = this.db.prepare(`INSERT INTO cards(id,front,back,deck,due)
        VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING`);
      const move = this.db.prepare(`UPDATE cards SET due=? WHERE id=?
        AND revision=0 AND suspended=0 AND due<>?`);
      let added = 0,
        moved = 0;
      for (const row of rows) {
        const due = +row.due;
        if (insert.run(row.id, row.front, row.back, row.deck, due).changes)
          added++;
        else if (move.run(due, row.id, due).changes) moved++;
      }
      this.db
        .prepare("UPDATE profile SET settings=?")
        .run(JSON.stringify(config));
      return { added, moved };
    });
  }
}
