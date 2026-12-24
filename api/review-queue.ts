import { normalize, type ReviewPlan } from "./review-matrix";

export const defaultWeights = {
  priority: 2,
  deficit: 4,
  time: 2,
  errors: 3,
  exam: 3,
};
export interface QueueSettings {
  mode: "balanced" | "focused";
  exam: string;
  weights: typeof defaultWeights;
}
export const defaultQueue: QueueSettings = {
  mode: "balanced",
  exam: "",
  weights: defaultWeights,
};

export interface Recall {
  grade: number;
  at: number;
}

interface Item {
  id: string;
  deck: string;
  due: string;
  suspended: boolean;
  recent: Recall[];
  lastStudy?: number | null;
  plan?: ReviewPlan;
}

const day = 86400000;
export const historySize = 5;

export function performance(recent: Recall[], now: number) {
  const errors = recent.filter(
    (r) => r.grade === 0 && now - r.at <= 30 * day,
  ).length;
  const successes = recent.filter((r) => r.grade >= 2).length;
  const deficit = recent.length ? 1 - successes / recent.length : 0;
  return { errors, successes, deficit };
}

function areaOf(item: Item) {
  if (item.plan) return item.plan.area;
  const name = normalize(item.deck);
  if (/preventiva|saude coletiva/.test(name))
    return "Medicina Preventiva / Saúde Coletiva";
  if (/^cirurgia/.test(name)) return "Cirurgia";
  if (/^ginecologia|^obstetricia|^go$/.test(name))
    return "Ginecologia e Obstetrícia";
  if (name === "clinica medica") return "Clínica Médica";
  if (name === "pediatria") return "Pediatria";
  return name;
}

export function recommendation(
  item: Item,
  settings: QueueSettings,
  now: number,
) {
  const { weights, exam } = settings;
  const { recent, plan } = item;
  const { errors, successes, deficit } = performance(recent, now);
  const last = item.lastStudy ?? recent[0]?.at;
  const elapsed = last ? Math.max(0, (now - last) / day) : 0;
  const late = Math.max(0, (now - Date.parse(item.due)) / day);
  // Days overdue keep accruing so a low priority item cannot starve.
  const time = Math.min(2, elapsed / (plan?.first ?? 7)) + late / 7;
  const remaining = exam
    ? Math.ceil((Date.parse(exam + "T00:00:00-03:00") - now) / day)
    : -1;
  const near = remaining >= 0 ? Math.max(0, 1 - remaining / 60) : 0;
  const score =
    weights.priority * (plan?.weight ?? 1) +
    weights.deficit * deficit +
    weights.time * time +
    weights.errors * errors +
    weights.exam * near * (deficit + errors);
  const reasons = [
    plan
      ? "Prioridade " + plan.priority + " · base de " + plan.first + " dias"
      : "Ciclo padrão",
    recent.length
      ? successes + " de " + recent.length + " sem dificuldade"
      : last
        ? "Sem avaliação de memória"
        : "Primeiro estudo",
  ];
  if (errors)
    reasons.push(errors === 1 ? "1 erro recente" : errors + " erros recentes");
  if (elapsed >= 1)
    reasons.push(
      "Última revisão há " +
        Math.floor(elapsed) +
        (elapsed < 2 ? " dia" : " dias"),
    );
  if (late >= 1)
    reasons.push(
      Math.floor(late) + (late < 2 ? " dia de atraso" : " dias de atraso"),
    );
  if (near && deficit && weights.exam) reasons.push("Reforço pré-prova");
  return { score, reason: reasons.join(" · ") };
}

// Input is already chronological, including the course order for ties.
// Count today's completed reviews too, so that each click advances the round.
export function reviewQueue<T extends Item>(
  items: T[],
  settings: QueueSettings,
  now: number,
  today: string,
) {
  const midnight = Date.parse(today + "T00:00:00-03:00");
  const counts = new Map<string, number>();
  const ready = [];
  for (const item of items) {
    const area = areaOf(item);
    const done =
      item.recent.filter((r) => r.at >= midnight).length ||
      Number((item.lastStudy ?? 0) >= midnight);
    counts.set(area, (counts.get(area) ?? 0) + done);
    if (!item.suspended && Date.parse(item.due) <= now)
      ready.push({
        item,
        area,
        score: recommendation(item, settings, now).score,
        round: 0,
      });
  }
  ready.sort((a, b) => b.score - a.score);
  if (settings.mode === "balanced") {
    for (const entry of ready) {
      entry.round = counts.get(entry.area) ?? 0;
      counts.set(entry.area, entry.round + 1);
    }
    ready.sort((a, b) => a.round - b.round);
  }
  return ready.map((entry) => entry.item);
}
