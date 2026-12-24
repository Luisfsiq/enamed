import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import { Prisma, User } from "@prisma/client";
import { Account, Access, db } from "./core";
import { programFor, programRows, queueSettings, settings } from "./reviews";

function profileOf(profile: Prisma.JsonValue): Prisma.JsonObject {
  return profile && typeof profile === "object" && !Array.isArray(profile)
    ? profile
    : {};
}

@UseGuards(Access)
@Controller("study/program")
export class StudyProgram {
  @Get() get(@Account() user: User) {
    const profile = profileOf(user.profile);
    return programFor(user.id, profile.medcof2026, profile.reviewQueue);
  }
  @Post("queue") async preferences(
    @Account() user: User,
    @Body() body: unknown,
  ) {
    const queue = queueSettings.parse(body);
    await db.$executeRaw`
      UPDATE "User" SET profile =
        (CASE WHEN jsonb_typeof(profile)='object' THEN profile ELSE '{}'::jsonb END)
        || ${JSON.stringify({ reviewQueue: queue })}::jsonb
      WHERE id=${user.id}::uuid`;
    return queue;
  }

  @Post() async apply(@Account() user: User, @Body() body: unknown) {
    const config = settings.parse(body);
    const rows = programRows(user.id, config);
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
