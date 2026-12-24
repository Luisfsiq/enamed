import type { ReviewPlan } from "./course-plan";

const earlyIntervals = [
  [1, 1, 1],
  [2, 3, 4],
  [4, 7, 9],
  [8, 14, 21],
];

export function schedule(
  card: { interval: number; ease: number; repetitions: number },
  grade: number,
  now = new Date(),
  plan?: ReviewPlan,
) {
  const q = [1, 3, 4, 5][grade];
  const ease = Math.max(
    1.3,
    Math.round((card.ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)) * 100) /
      100,
  );
  const repetitions = q < 3 ? 0 : card.repetitions + 1;
  const target = plan?.returns[repetitions - 1];
  const early = target
    ? Math.round(target * [0, 0.65, 1, 1.3][grade])
    : earlyIntervals[repetitions - 1]?.[grade - 1];
  const interval =
    repetitions === 0
      ? 0
      : Math.min(
          3650,
          Math.max(
            card.interval + 1,
            early ??
              Math.round(
                card.interval *
                  (grade === 1 ? 1.3 : grade === 3 ? ease * 1.2 : ease),
              ),
          ),
        );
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
