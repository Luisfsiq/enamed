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
  settings: CourseSettings | null;
  blocks: { release: string; lessons: CourseLesson[] }[];
  incidence: { area: string; themes: [string, number, number][] }[];
  priorities: [string, string][];
}

type Theme = NonNullable<CourseLesson["theme"]>;

// The first number is the delay at creation. The rest are returns for "Lembrei".
export function reviewPlan(theme: Theme) {
  const count = theme[1] + theme[2];
  const [level, first, returns] =
    count >= 4
      ? (["alta", 1, [2, 4, 7, 14]] as const)
      : count === 3
        ? (["média", 3, [5, 9, 14, 21]] as const)
        : (["baixa", 7, [10, 14, 21, 30]] as const);
  return { title: theme[0], count, level, first, returns };
}
export type ReviewPlan = ReturnType<typeof reviewPlan>;

function normalize(title: string) {
  return title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// An imported lesson keeps its original theme even after a title edit.
export function indexThemes({
  blocks,
  incidence,
}: Pick<Course, "blocks" | "incidence">) {
  const byId = new Map<string, Theme>();
  const byTitle = new Map<string, Theme | null>();
  function register(title: string, theme: Theme) {
    const key = normalize(title);
    const existing = byTitle.get(key);
    byTitle.set(
      key,
      existing === undefined || existing?.[0] === theme[0] ? theme : null,
    );
  }
  for (const { themes } of incidence) {
    for (const theme of themes) {
      register(theme[0], theme);
      // Accept short names such as "Trauma" and "Diabetes" without matching
      // arbitrary fragments in free text or guessing between ambiguous names.
      const [prefix] = theme[0].split(/:| e |, /);
      if (prefix.length >= 4) register(prefix, theme);
    }
  }
  for (const { lessons } of blocks) {
    for (const lesson of lessons) {
      if (!lesson.theme) continue;
      byId.set(lesson.id, lesson.theme);
      register(lesson.title, lesson.theme);
    }
  }
  return (title: string, id?: string) => {
    const theme = (id && byId.get(id)) || byTitle.get(normalize(title));
    return theme ? reviewPlan(theme) : undefined;
  };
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
