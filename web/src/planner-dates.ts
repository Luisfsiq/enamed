import type { ReviewPlan } from "../../api/review-matrix";
import type { Recall } from "../../api/review-queue";

export interface Topic {
  id: string;
  front: string;
  back: string;
  deck: string;
  due: string;
  suspended: boolean;
  revision: number;
  intervals: number[];
  recent: Recall[];
  studiedDays: string[];
  lastStudy: number | null;
  plan?: ReviewPlan;
}

const timeZone = "America/Sao_Paulo";
export const dayKey = new Intl.DateTimeFormat("sv-SE", { timeZone });
export const clock = new Intl.DateTimeFormat("pt-BR", {
  timeStyle: "short",
  timeZone,
});
export const dateAtNoon = (day: string) => new Date(day + "T12:00:00Z");

const fullDay = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "full",
  timeZone: "UTC",
});
export const fullDate = (day: string) => fullDay.format(dateAtNoon(day));
export const names = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
export const mondayOffset = (day: string) =>
  (dateAtNoon(day).getUTCDay() + 6) % 7;

export function addDays(day: string, count: number) {
  const value = dateAtNoon(day);
  value.setUTCDate(value.getUTCDate() + count);
  return value.toISOString().slice(0, 10);
}
export function monthStart(day: string, offset = 0) {
  const value = dateAtNoon(day);
  value.setUTCMonth(value.getUTCMonth() + offset, 1);
  return value.toISOString().slice(0, 10);
}
