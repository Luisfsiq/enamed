import { createHash } from "node:crypto";
import type { Flashcard } from "@prisma/client";
import { z } from "zod";
import { courseBlocks, incidence, priorities } from "./course-data";
import { Course, CourseSettings, distribute, indexThemes } from "./course-plan";
import type { ReviewPlan } from "./review-matrix";
import { defaultQueue, historySize, type Recall } from "./review-queue";
import { schedule } from "./scheduling";

// Shared by the HTTP API and the offline desktop database.
export const settings = z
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

const weight = z.number().int().min(0).max(10);
export const queueSettings = z
  .object({
    mode: z.enum(["balanced", "focused"]),
    exam: z.union([z.literal(""), z.iso.date()]),
    weights: z
      .object({
        priority: weight,
        deficit: weight,
        time: weight,
        errors: weight,
        exam: weight,
      })
      .strict(),
  })
  .strict();

const themes = incidence.flatMap((area) => area.themes);

// Stable UUIDv8 per user and source row, even after editing a title or date.
function lessonId(userId: string, block: number, position: number) {
  const key = createHash("sha256")
    .update(["medcof-2026", userId, block, position].join("/"))
    .digest("hex");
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

export function reviewIndex(userId: string) {
  return indexThemes({ blocks: catalog(userId) });
}

export function programFor(
  userId: string,
  input: unknown,
  preferences?: unknown,
): Course {
  const saved = settings.safeParse(input);
  const queue = queueSettings.safeParse(preferences);
  return {
    queue: queue.success ? queue.data : defaultQueue,
    settings: saved.success ? saved.data : null,
    blocks: catalog(userId),
    incidence,
    priorities,
  };
}
export function programRows(userId: string, config: CourseSettings) {
  const plan = distribute(catalog(userId), config);
  return plan.flatMap((block) =>
    block.days.flatMap(({ day, lessons }) =>
      lessons.map(({ id, title, area }) => ({
        id,
        userId,
        front: title,
        deck: area,
        back: "",
        due: new Date(day + "T00:00:00-03:00"),
      })),
    ),
  );
}

const cardData = z.object({
  front: z.string().trim().min(2).max(800),
  back: z.string().trim().max(2400).default(""),
  deck: z.string().trim().min(1).max(60),
  dueOn: z.iso.date().optional(),
});
const dueOn = (day: string) => new Date(day + "T00:00:00-03:00");
const saoPaulo = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo",
});
// Rating.grade is required in v1 databases. For study-v1, 2 selects the
// standard interval only. The entry is never used as a recall assessment.
const studyRule = "study-v1";
const standardGrade = 2;
type Entry = { grade: number; rule: string; createdAt: Date };

// Both stores return newest first. Keep all calendar days independently
// of the five scored reviews used to estimate performance.
export function activity(history: Entry[]) {
  const studiedDays = new Set<string>();
  const recent: Recall[] = [];
  for (const { createdAt, grade, rule } of history) {
    studiedDays.add(saoPaulo.format(createdAt));
    if (rule !== studyRule && recent.length < historySize)
      recent.push({ grade, at: +createdAt });
  }
  return {
    studiedDays: [...studiedDays],
    recent,
    lastStudy: history.length ? +history[0].createdAt : null,
  };
}
type Activity = ReturnType<typeof activity>;

function studied(
  card: { interval: number; ease: number; repetitions: number },
  plan: ReviewPlan | undefined,
  day: string,
  now: Date,
  recent: Recall[],
) {
  const next = schedule(card, standardGrade, now, plan, recent);
  const due = dueOn(day);
  due.setUTCDate(due.getUTCDate() + next.interval);
  return {
    data: { interval: next.interval, repetitions: next.repetitions, due },
    rating: {
      grade: standardGrade,
      rule: studyRule,
      interval: next.interval,
      createdAt: day === saoPaulo.format(now) ? now : dueOn(day),
    },
  };
}

export function describe(
  card: Flashcard,
  plan?: ReviewPlan,
  log: Activity = activity([]),
) {
  const now = new Date();
  return {
    ...card,
    ...log,
    plan,
    intervals: [0, 1, 2, 3].map(
      (grade) => schedule(card, grade, now, plan, log.recent).interval,
    ),
  };
}
const version = z.number().int().nonnegative();
export const change = z.discriminatedUnion("action", [
  cardData.extend({ action: z.literal("edit"), revision: version }),
  z.object({
    action: z.literal("rate"),
    grade: z.number().int().min(0).max(3),
    revision: version,
  }),
  z.object({
    action: z.enum(["pause", "resume", "restart", "study"]),
    revision: version,
  }),
]);

type ThemeLookup = ReturnType<typeof reviewIndex>;
const creation = cardData
  .extend({ studiedOn: z.iso.date().optional() })
  .strict()
  .refine(
    ({ dueOn, studiedOn }) =>
      !studiedOn || (!dueOn && studiedOn <= saoPaulo.format(new Date())),
  );

export function newTopic(body: unknown, match: ThemeLookup) {
  const { dueOn: day, studiedOn, ...topic } = creation.parse(body);
  const plan = match(topic.front, undefined, topic.deck);
  if (day)
    return {
      plan,
      data: { ...topic, due: dueOn(day), interval: 0, repetitions: 0 },
      rating: null,
    };
  const now = new Date();
  const result = studied(
    { interval: 0, ease: 2.5, repetitions: 0 },
    plan,
    studiedOn ?? saoPaulo.format(now),
    now,
    [],
  );
  return { plan, data: { ...topic, ...result.data }, rating: result.rating };
}
export function updateTopic(
  card: Flashcard,
  cmd: z.infer<typeof change>,
  match: ThemeLookup,
  log: Activity,
) {
  const now = new Date();
  const plan = match(
    cmd.action === "edit" ? cmd.front : card.front,
    card.id,
    cmd.action === "edit" ? cmd.deck : card.deck,
  );
  if (cmd.action === "study") {
    const today = saoPaulo.format(now);
    if (card.suspended || log.studiedDays[0] === today) return null;
    const result = studied(card, plan, today, now, log.recent);
    return {
      plan,
      data: result.data,
      rating: { ...result.rating, cardId: card.id },
    };
  }
  if (cmd.action === "rate" && (card.suspended || card.due > now)) return null;
  const data =
    cmd.action === "rate"
      ? schedule(card, cmd.grade, now, plan, log.recent)
      : cmd.action === "edit"
        ? {
            front: cmd.front,
            back: cmd.back,
            deck: cmd.deck,
            due: cmd.dueOn ? dueOn(cmd.dueOn) : card.due,
          }
        : cmd.action === "restart"
          ? {
              due: now,
              interval: 0,
              ease: 2.5,
              repetitions: 0,
              suspended: false,
            }
          : { suspended: cmd.action === "pause" };

  const updated = { ...card, ...data };
  return {
    data,
    plan,
    rating:
      cmd.action === "rate"
        ? {
            cardId: card.id,
            grade: cmd.grade,
            interval: updated.interval,
            rule: plan ? "residencia-2027:" + plan.priority : "retrieval-v1",
            createdAt: now,
          }
        : null,
  };
}
