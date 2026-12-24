import type { ReviewPlan } from "./review-matrix";
import { performance, type Recall } from "./review-queue";

const earlyIntervals = [
  [1, 1, 1],
  [2, 3, 4],
  [4, 7, 9],
  [8, 14, 21],
];

// The specification sets the base frequencies, but leaves the progression
// and recovery after a lapse to the scheduler.
function adaptiveDays(
  plan: ReviewPlan,
  grade: number,
  interval: number,
  recent: Recall[],
  now: Date,
) {
  const { errors } = performance(recent, +now);
  const [base, middle, maximum] = plan.returns;
  if (interval === 0 && errors && recent[0]?.grade === 0) {
    const recovery = errors > 1 ? 2 : Math.min(7, Math.ceil(base / 2));
    return grade === 1 ? Math.floor(recovery / 2) : recovery;
  }
  if (grade === 1)
    return Math.max(
      1,
      Math.round(Math.min(interval || base, base) / (errors ? 4 : 2)),
    );
  if (interval && interval < base)
    return Math.min(base, interval * (grade === 3 ? 3 : 2));
  const stage = interval >= middle ? 2 : interval >= base ? 1 : 0;
  return plan.returns[stage + Number(grade === 3)] ?? maximum;
}

export function schedule(
  card: { interval: number; ease: number; repetitions: number },
  grade: number,
  now = new Date(),
  plan?: ReviewPlan,
  recent: Recall[] = [],
) {
  const q = [1, 3, 4, 5][grade];
  const ease = Math.max(
    1.3,
    Math.round((card.ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)) * 100) /
      100,
  );
  const repetitions = q < 3 || (plan && grade === 1) ? 0 : card.repetitions + 1;
  let interval = 0;
  if (grade > 0) {
    if (plan) interval = adaptiveDays(plan, grade, card.interval, recent, now);
    else {
      const early = earlyIntervals[repetitions - 1]?.[grade - 1];
      const multiplier = grade === 1 ? 1.3 : grade === 3 ? ease * 1.2 : ease;
      interval = Math.min(
        3650,
        Math.max(
          card.interval + 1,
          early ?? Math.round(card.interval * multiplier),
        ),
      );
    }
  }
  return {
    ease,
    interval,
    repetitions,
    due: new Date(now.getTime() + (interval ? interval * 86400000 : 600000)),
  };
}

export function nextQuestion(
  prior:
    | {
        interval: number;
        ease: number;
        repetitions: number;
        due: Date;
        mistakes: number;
      }
    | undefined,
  correct: boolean,
  confidence: string | null,
  flagged: boolean,
  started: Date,
  now: Date,
) {
  const wasDue = !!prior && prior.due <= started;
  // Early practice cannot turn a recent success into a longer interval.
  const grade = !correct
    ? 0
    : flagged || confidence === "Chute"
      ? 1
      : confidence === "Seguro"
        ? 3
        : 2;
  const state =
    prior && !wasDue && correct
      ? prior
      : schedule(
          prior ?? { interval: 0, ease: 2.5, repetitions: 0 },
          grade,
          now,
        );
  return {
    interval: state.interval,
    repetitions: state.repetitions,
    ease: state.ease,
    due: state.due,
    wasDue,
    resolved: correct,
    mistakes: (prior?.mistakes ?? 0) + Number(!correct),
  };
}
