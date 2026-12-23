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
import { references } from "./catalog";
import { areas } from "./learning";
import { schedule } from "./scheduling";
const cardData = z.object({
  front: z.string().trim().min(2).max(800),
  back: z.string().trim().min(2).max(2400),
  deck: z.string().trim().min(1).max(60),
});
const version = z.number().int().nonnegative();
const change = z.discriminatedUnion("action", [
  cardData.extend({ action: z.literal("edit"), revision: version }),
  z.object({
    action: z.literal("rate"),
    grade: z.number().int().min(0).max(3),
    revision: version,
  }),
  z.object({
    action: z.enum(["pause", "resume", "restart"]),
    revision: version,
  }),
]);
export const visible = { status: { in: ["PUBLISHED", "DEMO"] } };
@Controller("study")
@UseGuards(Access)
export class Library {
  @Get("library") async library(@Account() u: User) {
    const lessons = await db.lesson.findMany({
      where: visible,
      include: { readings: { where: { userId: u.id } } },
      orderBy: { id: "asc" },
    });
    return {
      lessons: lessons.map(({ readings, ...l }) => ({
        ...l,
        reading: readings[0],
      })),
      references: references.map((r) => ({ ...r, area: areas[r.n] })),
    };
  }
  @Post("lessons/:id") async read(
    @Param("id") id: string,
    @Body() body: unknown,
    @Account() u: User,
  ) {
    const data = z
      .object({
        done: z.boolean(),
        favorite: z.boolean(),
        note: z.string().max(5000),
      })
      .strict()
      .parse(body);
    if (
      !(await db.lesson.findFirst({
        where: { id: uuid.parse(id), ...visible },
      }))
    )
      throw new NotFoundException();
    const key = { userId: u.id, lessonId: id };
    return db.reading.upsert({
      where: { userId_lessonId: key },
      create: { ...key, ...data },
      update: data,
    });
  }
  @Get("cards") async cards(@Account() u: User) {
    const cards = await db.flashcard.findMany({
      where: { userId: u.id },
      orderBy: { due: "asc" },
      include: { history: { take: 12, orderBy: { createdAt: "desc" } } },
    });
    return cards.map((card) => ({
      ...card,
      intervals: [0, 1, 2, 3].map((g) => schedule(card, g).interval),
    }));
  }
  @Post("cards") create(@Account() u: User, @Body() body: unknown) {
    return db.flashcard.create({
      data: { userId: u.id, due: new Date(), ...cardData.strict().parse(body) },
    });
  }
  @Post("cards/:id") modify(
    @Param("id") id: string,
    @Body() body: unknown,
    @Account() u: User,
  ) {
    const cmd = change.parse(body);
    return db.$transaction(async (tx) => {
      const card = await tx.flashcard.findFirst({
        where: { id: uuid.parse(id), userId: u.id },
      });
      if (!card) throw new NotFoundException();
      if (cmd.action === "rate" && (card.suspended || card.due > new Date()))
        throw new ConflictException("Este cartão ainda não está disponível.");
      const data =
        cmd.action === "rate"
          ? schedule(card, cmd.grade)
          : cmd.action === "edit"
            ? cardData.parse(cmd)
            : cmd.action === "restart"
              ? {
                  due: new Date(),
                  interval: 0,
                  ease: 2.5,
                  repetitions: 0,
                  suspended: false,
                }
              : { suspended: cmd.action === "pause" };
      const changed = await tx.flashcard.updateMany({
        where: { id, userId: u.id, revision: cmd.revision },
        data: { ...data, revision: { increment: 1 } },
      });
      if (!changed.count)
        throw new ConflictException(
          "Este cartão foi alterado. Atualize a lista.",
        );
      const result = await tx.flashcard.findUniqueOrThrow({ where: { id } });
      if (cmd.action === "rate")
        await tx.rating.create({
          data: {
            cardId: id,
            grade: cmd.grade,
            interval: result.interval,
            rule: "sm2-v2",
            createdAt: new Date(),
          },
        });
      return result;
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
