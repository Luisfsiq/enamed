import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import { Prisma, User } from "@prisma/client";
import { z } from "zod";
import { Account, Access, db, hash } from "./core";
import { courseBlocks, incidence, priorities } from "./course-data";
import { Course, distribute } from "./course-plan";

const settings = z
  .object({
    start: z.iso
      .date()
      .min(10)
      .refine((date) => date >= "2000-01-01" && date < "9999-01-01"),
    days: z
      .array(z.number().int().min(0).max(6))
      .min(1)
      .max(7)
      .refine((days) => new Set(days).size === days.length),
    prioritize: z.boolean(),
  })
  .strict();

const themes = incidence.flatMap((area) => area.themes);

// Stable UUIDv8 per user and source row, even after editing a title or date.
function lessonId(userId: string, block: number, position: number) {
  const key = hash(["medcof-2026", userId, block, position].join("/"));
  return [
    key.slice(0, 8),
    key.slice(8, 12),
    "8" + key.slice(13, 16),
    "a" + key.slice(17, 20),
    key.slice(20, 32),
  ].join("-");
}

function catalog(userId: string): Course["blocks"] {
  return courseBlocks.map(({ lessons, release }, block) => ({
    release,
    lessons: lessons.map(([title, area, color, group, theme], index) => ({
      id: lessonId(userId, block + 1, index + 1),
      title,
      area,
      color,
      priority: group ? priorities[group - 1][0] : undefined,
      theme: theme ? themes[theme - 1] : undefined,
    })),
  }));
}

function profileOf(profile: Prisma.JsonValue): Prisma.JsonObject {
  return profile && typeof profile === "object" && !Array.isArray(profile)
    ? profile
    : {};
}

@UseGuards(Access)
@Controller("study/program")
export class StudyProgram {
  @Get() get(@Account() user: User): Course {
    const saved = settings.safeParse(profileOf(user.profile).medcof2026);
    return {
      settings: saved.success ? saved.data : null,
      blocks: catalog(user.id),
      incidence,
      priorities,
    };
  }

  @Post() async apply(@Account() user: User, @Body() body: unknown) {
    const config = settings.parse(body);
    const plan = distribute(catalog(user.id), config);
    const rows = plan.flatMap((block) =>
      block.days.flatMap(({ day, lessons }) =>
        lessons.map(({ id, title, area }) => ({
          id,
          userId: user.id,
          front: title,
          deck: area,
          back: "",
          due: new Date(day + "T00:00:00-03:00"),
        })),
      ),
    );
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${user.id}::uuid FOR UPDATE`;
      const { profile } = await tx.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { profile: true },
      });
      const existing = profileOf(profile);
      const inserted = await tx.flashcard.createMany({
        data: rows,
        skipDuplicates: true,
      });
      // Manual edits, pauses and graded reviews increment revision. Preserve them.
      const moved = await tx.$executeRaw`
        UPDATE "Flashcard" AS card SET due=plan.due
        FROM jsonb_to_recordset(${JSON.stringify(rows.map(({ id, due }) => ({ id, due })))}::jsonb)
          AS plan(id uuid, due timestamp)
        WHERE card.id=plan.id AND card."userId"=${user.id}::uuid
          AND card.revision=0 AND NOT card.suspended AND card.due<>plan.due`;
      await tx.user.update({
        where: { id: user.id },
        data: { profile: { ...existing, medcof2026: config } },
      });
      return { added: inserted.count, moved };
    });
  }
}
