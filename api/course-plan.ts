import { normalize, reviewPlan, type ReviewPlan } from "./review-matrix";
import type { QueueSettings } from "./review-queue";

export interface CourseSettings {
  start: string;
  days: number[];
  prioritize: boolean;
}

export interface CourseLesson {
  id: string;
  title: string;
  area: string;
  color: number;
  priority?: string;
  theme?: [string, number, number];
}

export interface Course {
  queue: QueueSettings;
  settings: CourseSettings | null;
  blocks: { release: string; lessons: CourseLesson[] }[];
  incidence: { area: string; themes: [string, number, number][] }[];
  priorities: [string, string][];
}

// Bind imported rows to their original titles. A broad 2026 group (e.g.
// "Trauma e queimaduras") can contain very different priorities in 2027.
export function indexThemes({ blocks }: Pick<Course, "blocks">) {
  const byId = new Map<string, ReviewPlan>();
  const byLesson = new Map<string, ReviewPlan>();
  for (const { lessons } of blocks) {
    for (const lesson of lessons) {
      const plan =
        reviewPlan(lesson.title, lesson.area) ??
        (lesson.theme && reviewPlan(lesson.theme[0], lesson.area));
      if (!plan) continue;
      byId.set(lesson.id, plan);
      byLesson.set(normalize(lesson.title), plan);
    }
  }
  return (title: string, id?: string, area?: string) =>
    (id && byId.get(id)) ||
    reviewPlan(title, area) ||
    byLesson.get(normalize(title));
}

function frequency(lesson: CourseLesson) {
  return lesson.theme ? lesson.theme[1] + lesson.theme[2] : 0;
}

// Both the preview and the server use calendar dates, independent of browser time zone.
export function distribute(blocks: Course["blocks"], settings: CourseSettings) {
  const first = new Date(settings.start + "T12:00:00Z");
  const offsets = Array.from({ length: 7 }, (_, index) => index).filter(
    (index) => settings.days.includes((first.getUTCDay() + index) % 7),
  );
  if (!offsets.length) return [];
  return blocks.map(({ lessons, release }, index) => {
    const days = offsets.map((offset) => {
      const date = new Date(first);
      date.setUTCDate(date.getUTCDate() + index * 7 + offset);
      return {
        day: date.toISOString().slice(0, 10),
        lessons: [] as CourseLesson[],
      };
    });
    const ordered = [...lessons];
    if (settings.prioritize) {
      ordered.sort((a, b) => frequency(b) - frequency(a) || a.color - b.color);
    }
    ordered.forEach((lesson, i) => {
      days[Math.floor((i * days.length) / ordered.length)].lessons.push(lesson);
    });
    return { block: index + 1, release, days };
  });
}
