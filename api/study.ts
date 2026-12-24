import {
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
  Param,
  NotFoundException,
  StreamableFile,
  ConflictException,
} from "@nestjs/common";
import { Prisma, User } from "@prisma/client";
import { z } from "zod";
import { randomInt } from "node:crypto";
import { db, Account, Access, uuid, after } from "./core";
import { today, plan, addDays, score, areas } from "./learning";
import { nextQuestion } from "./scheduling";
const eligible = {
  status: { in: ["DEMO", "PUBLISHED"] },
  keyStatus: "VALID",
  correct: { not: null },
};
const profile = z.object({
  batch: z.number().int().min(1).max(50).default(10),
  semester: z.string().min(1).max(40),
  goal: z.string().trim().min(2).max(120),
  hours: z.number().int().min(1).max(40),
  days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
});
const filter = z.object({
  area: z.enum(areas).optional(),
  search: z.string().trim().max(80).optional(),
  status: z.enum(["all", "new", "wrong", "answered", "due"]).default("all"),
  questionId: uuid.optional(),
  catalog: z.enum(["all", "clinical", "inep", "demo"]).default("all"),
});
const options = filter.extend({
  mode: z.enum(["study", "blind", "mock", "review"]),
  size: z.number().int().min(1).max(100),
  minutes: z.number().int().min(1).max(600).optional(),
});
const correction = z.object({
  position: z.number().int().min(0),
  reason: z.enum(["forgot", "knowledge", "comparison", "reading", "decision"]),
  note: z.string().trim().max(500),
  card: z
    .object({
      front: z.string().trim().min(2).max(200),
      back: z.string().trim().min(2).max(400),
    })
    .optional(),
});
const details = {
  answers: {
    orderBy: { position: "asc" },
    include: {
      question: {
        include: { figure: { select: { questionId: true } } },
      },
    },
  },
} satisfies Prisma.AttemptInclude;
type Run = Prisma.AttemptGetPayload<{ include: typeof details }>;
function present(run: Run) {
  const { answers, ...meta } = run;
  return {
    ...meta,
    serverTime: new Date(),
    score: run.finishedAt ? score(answers) : null,
    answers: answers.map((a) => {
      const { correct, explanation, source, topic, ...question } = a.question;
      return {
        ...a,
        question,
        ...(run.finishedAt ||
        ((run.mode === "study" || run.mode === "review") && a.selected !== null)
          ? { correct, explanation, source, topic }
          : {}),
      };
    }),
  };
}
async function locked(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string,
) {
  await tx.$queryRaw`SELECT id FROM "Attempt" WHERE id=${id}::uuid AND "userId"=${userId}::uuid FOR UPDATE`;
  const run = await tx.attempt.findFirst({
    where: { id, userId },
    include: details,
  });
  if (!run) throw new NotFoundException();
  return run;
}
async function finish(tx: Prisma.TransactionClient, run: Run) {
  if (run.finishedAt) return run;
  const { id, userId } = run;
  const date = new Date();
  run.finishedAt = run.deadline && run.deadline < date ? run.deadline : date;
  await tx.attempt.update({
    where: { id },
    data: { finishedAt: run.finishedAt },
  });
  const answered = run.answers.filter(
    (a) =>
      a.selected !== null && eligible.status.in.includes(a.question.status),
  );
  if (!answered.length) return run;
  const prior = new Map(
    (
      await tx.review.findMany({
        where: {
          userId,
          questionId: { in: answered.map((a) => a.questionId) },
        },
      })
    ).map((r) => [r.questionId, r]),
  );
  const rows = answered.map((a) => {
    const state = nextQuestion(
      prior.get(a.questionId),
      a.selected === a.question.correct,
      run.mode === "mock" || run.mode === "blind" ? null : a.confidence,
      a.flagged,
      run.startedAt,
      date,
    );
    a.nextDue = state.due;
    a.wasDue = state.wasDue;
    return { ...state, questionId: a.questionId };
  });
  // One database round trip for the whole batch, even on a 100-question mock.
  await tx.$executeRaw`
    WITH batch AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
      AS r("questionId" uuid, due timestamp, "interval" int, ease double precision,
           repetitions int, mistakes int, resolved boolean, "wasDue" boolean)
    ), scheduled AS (
      INSERT INTO "Review" ("userId","questionId",due,"interval",ease,repetitions,mistakes,resolved)
      SELECT ${userId}::uuid,"questionId",due,"interval",ease,repetitions,mistakes,resolved FROM batch
      ON CONFLICT ("userId","questionId") DO UPDATE SET
        due=excluded.due,"interval"=excluded."interval",ease=excluded.ease,
        repetitions=excluded.repetitions,mistakes=excluded.mistakes,resolved=excluded.resolved
    )
    UPDATE "Answer" a SET "nextDue"=b.due,"wasDue"=b."wasDue"
    FROM batch b WHERE a."attemptId"=${id}::uuid AND a."questionId"=b."questionId"`;
  return run;
}
export async function expire(userId?: string) {
  const runs = await db.attempt.findMany({
    where: { userId, finishedAt: null, deadline: { lte: new Date() } },
    select: { id: true, userId: true },
  });
  for (const r of runs)
    await db.$transaction(async (tx) =>
      finish(tx, await locked(tx, r.userId, r.id)),
    );
}
function criteria(
  userId: string,
  f: z.infer<typeof filter>,
): Prisma.QuestionWhereInput {
  const answered = {
    attempt: { userId, finishedAt: { not: null } },
    selected: { not: null },
  };
  return {
    id: f.questionId,
    keyStatus: "VALID",
    correct: { not: null },
    inepOfficial:
      f.catalog === "inep"
        ? true
        : f.catalog === "clinical"
          ? false
          : undefined,
    status:
      f.catalog === "all"
        ? { in: ["PUBLISHED", "DEMO"] }
        : f.catalog === "demo"
          ? "DEMO"
          : "PUBLISHED",
    area: f.area,
    OR: f.search
      ? [
          { prompt: { contains: f.search, mode: "insensitive" } },
          { topic: { contains: f.search, mode: "insensitive" } },
        ]
      : undefined,
    answers:
      f.status === "new"
        ? { none: answered }
        : f.status === "answered"
          ? { some: answered }
          : undefined,
    reviews:
      f.status === "due"
        ? { some: { userId, due: { lte: new Date() } } }
        : f.status === "wrong"
          ? { some: { userId, resolved: false } }
          : undefined,
  };
}
@Controller("study")
@UseGuards(Access)
export class Study {
  @Get("questions/:id/figure")
  async figure(@Account() u: User, @Param("id") raw: string) {
    const image = await db.questionFigure.findFirst({
      where: {
        questionId: uuid.parse(raw),
        question:
          u.role === "OWNER"
            ? undefined
            : {
                answers: { some: { attempt: { userId: u.id } } },
              },
      },
      select: { jpeg: true },
    });
    if (!image) throw new NotFoundException();
    return new StreamableFile(image.jpeg, { type: "image/jpeg" });
  }

  @Post("profile") async configure(@Account() u: User, @Body() body: unknown) {
    const data = profile.parse(body);
    const start = today();
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${u.id}::uuid FOR UPDATE`;
      const reviews = await tx.review.findMany({
        where: {
          userId: u.id,
          question: eligible,
          OR: [{ resolved: false }, { due: { lte: new Date() } }],
        },
        select: { question: { select: { area: true } } },
        orderBy: { due: "asc" },
      });
      const priority = reviews.map((r) => r.question.area);
      const tasks = plan(start, data.days, data.hours, priority);
      await tx.user.update({ where: { id: u.id }, data: { profile: data } });
      await tx.task.deleteMany({
        where: { userId: u.id, done: false, date: { gte: start } },
      });
      return tx.task.createMany({
        data: tasks.map((t) => ({ ...t, userId: u.id })),
      });
    });
  }
  @Post("tasks/:id") async task(
    @Account() u: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const action = z
      .enum(["done", "undo", "later"])
      .parse(z.object({ action: z.string() }).parse(body).action);
    const task = await db.task.findFirst({
      where: { id: uuid.parse(id), userId: u.id },
    });
    if (!task) throw new NotFoundException();
    return db.task.update({
      where: { id: task.id },
      data:
        action === "later"
          ? { date: addDays(task.date, 1) }
          : { done: action === "done" },
    });
  }
  @Get("home") async home(@Account() u: User) {
    await expire(u.id);
    const userId = u.id;
    const date = today();
    const midnight = new Date(date + "T00:00:00-03:00");
    const [tasks, runs, reviews, editions, cards, cardDone, fresh] =
      await Promise.all([
        db.task.findMany({ where: { userId }, orderBy: { date: "asc" } }),
        db.attempt.findMany({
          where: { userId },
          select: {
            id: true,
            startedAt: true,
            finishedAt: true,
            mode: true,
            answers: {
              select: {
                questionId: true,
                position: true,
                selected: true,
                wasDue: true,
                errorReason: true,
                errorNote: true,
                errorCardId: true,
                question: { select: { correct: true, area: true } },
              },
            },
          },
          orderBy: { startedAt: "desc" },
        }),
        db.review.findMany({
          where: { userId, question: eligible },
          orderBy: { due: "asc" },
          include: { question: { select: { area: true, topic: true } } },
        }),
        db.examEdition.findMany({ orderBy: { year: "desc" } }),
        db.flashcard.findMany({
          where: { userId, suspended: false },
          select: { id: true, deck: true, front: true, due: true },
          orderBy: { due: "asc" },
        }),
        db.rating.count({
          where: { card: { userId }, createdAt: { gte: midnight } },
        }),
        db.question.count({
          where: criteria(userId, { catalog: "all", status: "new" }),
        }),
      ]);
    const answers = runs.filter((r) => r.finishedAt).flatMap((r) => r.answers);
    const lastErrors = new Map<
      string,
      {
        attemptId: string;
        position: number;
        reason: string | null;
        note: string | null;
        hasCard: boolean;
      }
    >();
    const pendingReturns = new Set<string>();
    const retention = { forgotten: 0, treated: 0, recovered: 0, returned: 0 };
    for (const run of [...runs].reverse()) {
      if (!run.finishedAt) continue;
      for (const answer of run.answers) {
        const {
          questionId,
          selected,
          question,
          wasDue,
          errorReason,
          errorNote,
          errorCardId,
        } = answer;
        if (selected === null || question.correct === null) continue;
        const correct = selected === question.correct;
        if (wasDue && pendingReturns.delete(questionId)) {
          retention.returned++;
          if (correct) retention.recovered++;
        }
        if (correct) continue;
        pendingReturns.add(questionId);
        if (errorReason === "forgot") retention.forgotten++;
        if (errorReason) retention.treated++;
        lastErrors.set(questionId, {
          attemptId: run.id,
          position: answer.position,
          reason: errorReason,
          note: errorNote,
          hasCard: !!errorCardId,
        });
      }
    }
    return {
      tasks,
      today: date,
      serverTime: new Date(),
      cards,
      cardDone,
      fresh,
      questionDone: runs
        .filter((r) => r.finishedAt && r.finishedAt >= midnight)
        .flatMap((r) => r.answers)
        .filter((a) => a.wasDue).length,
      reviewed: score(answers.filter((a) => a.wasDue)),
      reviews: reviews.map((review) => ({
        ...review,
        lastError: lastErrors.get(review.questionId) ?? null,
      })),
      retention,
      editions,
      score: score(answers),
      areas: areas.map((area) => ({
        area,
        ...score(answers.filter((a) => a.question.area === area)),
      })),
      runs: runs.map((r) => ({
        id: r.id,
        mode: r.mode,
        startedAt: r.startedAt,
        finishedAt: r.finishedAt,
        score: r.finishedAt ? score(r.answers) : null,
      })),
    };
  }
  @Post("count") async count(@Account() u: User, @Body() body: unknown) {
    return {
      count: await db.question.count({
        where: criteria(u.id, filter.parse(body)),
      }),
    };
  }
  @Post("runs") async create(@Account() u: User, @Body() body: unknown) {
    const f = options.parse(body);
    await expire(u.id);
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${u.id}::uuid FOR UPDATE`;
      if (
        await tx.attempt.findFirst({
          where: { userId: u.id, finishedAt: null },
        })
      )
        throw new ConflictException(
          "Conclua a sessão em andamento antes de iniciar outra.",
        );
      const review = f.mode === "review" || f.status === "due";
      const where = criteria(u.id, review ? { ...f, status: "due" } : f);
      const pool = review
        ? (
            await tx.review.findMany({
              where: {
                userId: u.id,
                due: { lte: new Date() },
                question: where,
              },
              select: { questionId: true },
              orderBy: [{ due: "asc" }, { questionId: "asc" }],
              take: f.size,
            })
          ).map((x) => ({ id: x.questionId }))
        : await tx.question.findMany({ where, select: { id: true } });
      if (!pool.length || (!review && pool.length < f.size))
        throw new ConflictException(
          review
            ? "A fila mudou. Atualize a agenda."
            : "Reduza a quantidade ou ajuste os filtros.",
        );
      const answers = Array.from(
        { length: Math.min(pool.length, f.size) },
        (_, position) => ({
          position,
          questionId: review
            ? pool[position].id
            : pool.splice(randomInt(pool.length), 1)[0].id,
        }),
      );
      return tx.attempt.create({
        data: {
          userId: u.id,
          mode: review && f.mode === "study" ? "review" : f.mode,
          startedAt: new Date(),
          deadline:
            f.mode === "mock" ? after(60 * (f.minutes ?? f.size * 3)) : null,
          answers: { create: answers },
        },
        select: { id: true },
      });
    });
  }
  @Get("runs/:id") async run(@Account() u: User, @Param("id") id: string) {
    return db.$transaction(async (tx) => {
      const r = await locked(tx, u.id, uuid.parse(id));
      return present(
        r.deadline && r.deadline <= new Date() ? await finish(tx, r) : r,
      );
    });
  }
  @Post("runs/:id/answer") async answer(
    @Account() u: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const input = z
      .object({
        position: z.number().int().min(0),
        selected: z.number().int().min(0).max(3).optional(),
        confidence: z.enum(["Chute", "Incerto", "Seguro"]).optional(),
        flagged: z.boolean().optional(),
      })
      .parse(body);
    return db.$transaction(async (tx) => {
      const r = await locked(tx, u.id, uuid.parse(id));
      if (r.finishedAt || (r.deadline && r.deadline <= new Date()))
        return present(await finish(tx, r));
      const answer = r.answers[input.position];
      if (
        !answer ||
        ((r.mode === "study" || r.mode === "review") &&
          answer.selected !== null &&
          input.selected !== undefined)
      )
        throw new ConflictException("Resposta já registrada ou inválida.");
      const data = await tx.answer.update({
        where: {
          attemptId_position: { attemptId: id, position: input.position },
        },
        data: input,
      });
      Object.assign(answer, data);
      return present(r);
    });
  }
  @Post("runs/:id/finish") async close(
    @Account() u: User,
    @Param("id") id: string,
  ) {
    return db.$transaction(async (tx) =>
      present(await finish(tx, await locked(tx, u.id, uuid.parse(id)))),
    );
  }
  @Post("runs/:id/correction") async correct(
    @Account() u: User,
    @Param("id") raw: string,
    @Body() body: unknown,
  ) {
    const id = uuid.parse(raw);
    const { position, reason, note, card } = correction.parse(body);
    return db.$transaction(async (tx) => {
      const run = await locked(tx, u.id, id);
      const answer = run.answers[position];
      if (
        !answer ||
        (!run.finishedAt && run.mode !== "study" && run.mode !== "review") ||
        answer.selected === null ||
        answer.question.correct === null ||
        answer.selected === answer.question.correct
      )
        throw new ConflictException(
          "Registre a correção após responder incorretamente.",
        );

      let errorCardId = answer.errorCardId;
      if (card && !errorCardId) {
        const created = await tx.flashcard.create({
          data: { ...card, deck: answer.question.area, userId: u.id },
          select: { id: true },
        });
        errorCardId = created.id;
      }
      Object.assign(
        answer,
        await tx.answer.update({
          where: { attemptId_position: { attemptId: id, position } },
          data: { errorReason: reason, errorNote: note || null, errorCardId },
        }),
      );
      return present(run);
    });
  }
}
