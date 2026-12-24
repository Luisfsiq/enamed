import {
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
  Param,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { User } from "@prisma/client";
import { z } from "zod";
import { db, Account, Access, Owner, uuid } from "./core";
import { areas } from "./learning";
import {
  change,
  describe,
  newTopic,
  reviewIndex,
  updateTopic,
} from "./reviews";
import { historySize } from "./review-queue";

const history = {
  select: { grade: true, createdAt: true },
  orderBy: { createdAt: "desc" as const },
  take: historySize,
};
function recall(rows: { grade: number; createdAt: Date }[]) {
  return rows.map((r) => ({ grade: r.grade, at: +r.createdAt }));
}
export const visible = { status: { in: ["PUBLISHED", "DEMO"] } };
@Controller("study")
@UseGuards(Access)
export class Planner {
  @Get("cards") async cards(@Account() u: User) {
    const cards = await db.flashcard.findMany({
      where: { userId: u.id },
      include: { history },
      orderBy: [{ due: "asc" }, { id: "asc" }],
    });
    const match = reviewIndex(u.id);
    return cards.map(({ history, ...card }) =>
      describe(card, match(card.front, card.id, card.deck), recall(history)),
    );
  }
  @Post("cards") async create(@Account() u: User, @Body() body: unknown) {
    const { plan, data } = newTopic(body, reviewIndex(u.id));
    const card = await db.flashcard.create({ data: { userId: u.id, ...data } });
    return describe(card, plan);
  }
  @Post("cards/:id") modify(
    @Param("id") id: string,
    @Body() body: unknown,
    @Account() u: User,
  ) {
    const cmd = change.parse(body);
    const match = reviewIndex(u.id);
    return db.$transaction(async (tx) => {
      const card = await tx.flashcard.findFirst({
        where: { id: uuid.parse(id), userId: u.id },
        include: { history },
      });
      if (!card) throw new NotFoundException();
      const recent = recall(card.history);
      const update = updateTopic(card, cmd, match, recent);
      if (!update)
        throw new ConflictException("Este cartão ainda não está disponível.");
      const { data, plan, rating } = update;
      const changed = await tx.flashcard.updateMany({
        where: { id, userId: u.id, revision: cmd.revision },
        data: { ...data, revision: { increment: 1 } },
      });
      if (!changed.count)
        throw new ConflictException(
          "Este cartão foi alterado. Atualize a lista.",
        );
      const result = await tx.flashcard.findUniqueOrThrow({ where: { id } });
      if (rating) {
        await tx.rating.create({ data: rating });
        recent.unshift({ grade: rating.grade, at: +rating.createdAt });
      }
      return describe(result, plan, recent.slice(0, historySize));
    });
  }
}
const kind = z.enum(["Question", "Lesson"]);
const proof = z
  .object({
    reviewer: z.string().trim().min(5).max(120),
    credential: z.string().trim().min(4).max(80),
    verdict: z.string().trim().min(20).max(2000),
    evidence: z.url({ protocol: /^https$/ }),
    confirmed: z.literal(true),
  })
  .strict();
@Controller("admin/editorial")
@UseGuards(Access, Owner)
export class Editorial {
  @Get() async list() {
    const [questions, lessons, reviews] = await Promise.all([
      db.question.findMany({
        where: { demo: false },
        include: { figure: { select: { questionId: true } } },
        orderBy: [
          { exam: { sort: "asc", nulls: "first" } },
          { number1: "asc" },
          { createdAt: "desc" },
        ],
      }),
      db.lesson.findMany({ where: { status: { not: "DEMO" } } }),
      db.editorialReview.findMany(),
    ]);
    const reports = await db.tutorReply.findMany({
      where: { reported: true },
      select: { id: true, topic: true, answer: true, createdAt: true },
    });
    return { questions, lessons, reviews, reports, areas };
  }
  @Post("lessons") draft(@Body() body: unknown, @Account() u: User) {
    const field = z.string().trim().min(4).max(160);
    const data = z
      .object({
        title: field,
        area: z.enum(areas),
        objective: z.string().trim().min(10).max(500),
        body: z.string().trim().min(80).max(16000),
        sourceName: field,
        source: z.url({ protocol: /^https$/ }),
      })
      .strict()
      .parse(body);
    return db.$transaction(async (tx) => {
      const l = await tx.lesson.create({ data });
      await tx.audit.create({
        data: { actorId: u.id, action: "Aula criada", target: l.id },
      });
      return l;
    });
  }
  @Post(":kind/:id") transition(
    @Param("kind") raw: string,
    @Param("id") id: string,
    @Body() body: unknown,
    @Account() u: User,
  ) {
    const type = kind.parse(raw);
    const { action, review } = z
      .object({
        action: z.enum(["review", "publish", "archive"]),
        review: proof.optional(),
      })
      .parse(body);
    const [from, status, label] = {
      review: ["DRAFT", "REVIEWED", "Revisão registrada"],
      publish: ["REVIEWED", "PUBLISHED", "Publicação"],
      archive: ["PUBLISHED", "ARCHIVED", "Arquivamento"],
    }[action];
    return db.$transaction(async (tx) => {
      const where = { id: uuid.parse(id), status: from };
      const item =
        type === "Question"
          ? await tx.question.findFirst({ where })
          : await tx.lesson.findFirst({ where });
      if (
        !item ||
        ("keyStatus" in item && item.keyStatus !== "VALID") ||
        !areas.includes(item.area) ||
        !item.source.startsWith("https://")
      )
        throw new ConflictException(
          "Confira a área, a referência e a etapa editorial.",
        );
      if (action === "review") {
        const { reviewer, credential, verdict, evidence } = proof.parse(review);
        await tx.editorialReview.create({
          data: {
            kind: type,
            itemId: id,
            reviewer,
            credential,
            verdict,
            evidence,
          },
        });
      }
      const result =
        type === "Question"
          ? await tx.question.updateMany({ where, data: { status } })
          : await tx.lesson.updateMany({ where, data: { status } });
      if (!result.count) throw new ConflictException("Etapa desatualizada.");
      await tx.audit.create({
        data: { actorId: u.id, action: label, target: id },
      });
      return { status };
    });
  }
}
