import { Component, DestroyRef, computed, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { NavigationEnd } from "@angular/router";
import { Api, ui } from "./common";
import { StudyShell } from "./study-shell";
import { Calendar } from "./calendar";
import { Helix } from "./helix";
import {
  Topic,
  clock,
  fullDate,
  dayKey,
  addDays,
  names,
  mondayOffset,
} from "./planner-dates";
import { Course, distribute, indexThemes } from "../../api/course-plan";
import { matrix, normalize } from "../../api/review-matrix";
import {
  defaultQueue,
  defaultWeights,
  recommendation,
  reviewQueue,
  type QueueSettings,
} from "../../api/review-queue";
import { CoursePreview } from "./course-preview";

@Component({
  imports: [...ui, StudyShell, CoursePreview, Calendar, Helix],
  templateUrl: "planner.html",
  styleUrl: "planner.css",
})
export class Planner {
  api = inject(Api);
  fullDate = fullDate;
  topics = signal<Topic[]>([]);
  course = signal<Course | null>(null);
  matchTheme = computed(() => {
    const course = this.course();
    return course ? indexThemes(course) : undefined;
  });
  themeNames = matrix.map(({ plan }) => plan);
  groups = [...new Set(this.themeNames.map((p) => p.area))].map((area) => ({
    area,
    themes: this.themeNames.filter((p) => p.area === area),
  }));
  queue = computed(() => this.course()?.queue ?? defaultQueue);
  preferences = structuredClone(defaultQueue);
  factors = [
    ["priority", "Prioridade A/B/C"],
    ["deficit", "Dificuldade"],
    ["time", "Tempo e atraso"],
    ["errors", "Erros recentes"],
    ["exam", "Proximidade da prova"],
  ] as const;
  resetWeights() {
    this.preferences.weights = { ...defaultWeights };
  }
  savePreferences(panel: HTMLDetailsElement) {
    return this.api.act(async () => {
      const queue = await this.api.request<QueueSettings>(
        "study/program/queue",
        this.preferences,
      );
      this.course.update((course) => course && { ...course, queue });
      this.notice.set("Preferências salvas. A fila de hoje foi atualizada.");
      panel.open = false;
    });
  }
  reason(topic: Topic) {
    return recommendation(topic, this.queue(), this.now()).reason;
  }
  programOpen = signal(false);
  courseIndex = computed(() => {
    const course = this.course();
    const plan = course?.settings
      ? distribute(course.blocks, course.settings)
      : [];
    const entries = plan.flatMap(({ block, days }) =>
      days.flatMap(({ lessons }) =>
        lessons.map((lesson) => ({ block, lesson })),
      ),
    );
    return new Map(
      entries.map(
        ({ block, lesson }, order) => [lesson.id, { block, order }] as const,
      ),
    );
  });
  now = signal(Date.now());
  today = computed(() => dayKey.format(this.now()));
  selectedDay = signal(this.today());
  path = signal(this.api.router.url);
  agenda = computed(() => this.path().startsWith("/app/agenda"));
  calendar = computed(() => this.path().startsWith("/app/calendario"));
  annual = signal(false);
  cursor = signal(this.today());
  upcoming = computed(() =>
    Array.from(this.byDay())
      .filter(([day]) => day > this.today())
      .slice(0, 4)
      .map(([day, topics]) => ({ day, topics })),
  );
  summary = computed(() => {
    const prefix = this.cursor().slice(0, this.annual() ? 4 : 7);
    const groups = Array.from(this.byDay()).filter(([key]) =>
      key.startsWith(prefix),
    );
    return {
      count: groups.reduce((n, [, topics]) => n + topics.length, 0),
      days: groups.length,
    };
  });
  loading = signal(true);
  loadFailed = signal(false);
  notice = signal("");
  editing = signal(false);
  editingTopic: Topic | null = null;
  form = { front: "", deck: "", back: "", dueOn: "" };
  studied = true;
  studiedOn = this.today();
  get formPlan() {
    return this.matchTheme()?.(
      this.form.front,
      this.editingTopic?.id,
      this.form.deck,
    );
  }
  get suggestedDay() {
    return this.studiedOn && this.studiedOn <= this.today()
      ? addDays(this.studiedOn, this.formPlan?.first ?? 1)
      : "";
  }
  toggleStudy(value: boolean) {
    this.studied = value;
    if (value && this.studiedOn > this.today()) this.studiedOn = this.today();
  }
  reviewing = signal<Topic | null>(null);
  recalled = signal(false);
  grades = ["Não lembrei", "Com dificuldade", "Lembrei", "Foi fácil"];

  active = computed(() => {
    const course = this.courseIndex();
    return this.topics()
      .filter((topic) => !topic.suspended)
      .sort(
        (a, b) =>
          a.due.localeCompare(b.due) ||
          (course.get(a.id)?.order ?? course.size) -
            (course.get(b.id)?.order ?? course.size),
      );
  });
  paused = computed(() => this.topics().filter((topic) => topic.suspended));
  search = signal("");
  matches = computed(() => {
    const query = normalize(this.search());
    return query
      ? this.active().filter((t) => normalize(t.front).includes(query))
      : [];
  });
  due = computed(() =>
    reviewQueue(
      [...this.active(), ...this.paused()],
      this.queue(),
      this.now(),
      this.today(),
    ),
  );
  todayTopics = computed(() => [
    ...this.due(),
    ...this.active().filter(
      (topic) => !this.ready(topic) && this.dayOf(topic) === this.today(),
    ),
  ]);
  next = computed(() => this.active().find((topic) => !this.ready(topic)));
  byDay = computed(() => {
    const days = new Map<string, Topic[]>();
    for (const topic of this.active()) {
      const date = this.dayOf(topic);
      const items = days.get(date) ?? [];
      items.push(topic);
      days.set(date, items);
    }
    return days;
  });
  studiedByDay = computed(() => {
    const days = new Map<string, Topic[]>();
    for (const topic of this.topics()) {
      for (const day of topic.studiedDays) {
        const group = days.get(day) ?? [];
        group.push(topic);
        days.set(day, group);
      }
    }
    return days;
  });
  completed = computed(
    () =>
      this.studiedByDay().get(
        this.agenda() ? this.selectedDay() : this.today(),
      ) ?? [],
  );
  selectedTopics = computed(() => this.byDay().get(this.selectedDay()) ?? []);
  week = computed(() => {
    const selected = this.selectedDay();
    const offset = mondayOffset(selected);
    const start = addDays(selected, -offset);
    return Array.from({ length: 7 }, (_, index) => {
      const day = addDays(start, index);
      return {
        day,
        label: names[index],
        count: this.byDay().get(day)?.length ?? 0,
        done: this.studiedByDay().get(day)?.length ?? 0,
      };
    });
  });

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 15000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    this.api.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;
      if (
        this.agenda() &&
        event.urlAfterRedirects.startsWith("/app/calendario")
      ) {
        this.cursor.set(this.selectedDay());
      }
      this.path.set(event.urlAfterRedirects);
      this.search.set("");
      this.editing.set(false);
      this.programOpen.set(false);
      this.reviewing.set(null);
      this.notice.set("");
    });
    void this.load();
  }

  async load() {
    this.loading.set(true);
    this.loadFailed.set(false);
    try {
      const [topics, course] = await Promise.all([
        this.api.request<Topic[]>("study/cards"),
        this.api.request<Course>("study/program"),
      ]);
      this.course.set(course);
      this.preferences = structuredClone(course.queue);
      this.topics.set(topics);
      this.now.set(Date.now());
    } catch {
      this.loadFailed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  openProgram() {
    this.notice.set("");
    this.programOpen.set(true);
    window.scrollTo(0, 0);
  }

  async applied(firstDay: string) {
    this.programOpen.set(false);
    this.selectedDay.set(firstDay);
    this.zoom(firstDay);
    await this.load();
    this.notice.set(
      "Cronograma atualizado. O primeiro bloco começa em " +
        this.fullDate(firstDay) +
        ".",
    );
    window.scrollTo(0, 0);
  }

  ready(topic: Topic) {
    return Date.parse(topic.due) <= this.now();
  }
  dayOf(topic: Topic) {
    return dayKey.format(new Date(topic.due));
  }
  zoom(day: string) {
    this.cursor.set(day);
    this.annual.set(false);
    window.scrollTo(0, 0);
  }
  inspect(day: string) {
    this.selectDay(day);
    void this.api.router.navigateByUrl("/app/agenda");
  }
  timeOf(topic: Topic) {
    return clock.format(new Date(topic.due));
  }
  interval(days: number) {
    return days === 0 ? "10 min" : days === 1 ? "1 dia" : `${days} dias`;
  }
  selectDay(day: string) {
    if (day) this.selectedDay.set(day);
  }
  moveWeek(offset: number) {
    this.selectedDay.update((day) => addDays(day, offset * 7));
  }

  openForm(topic?: Topic, day?: string) {
    window.scrollTo(0, 0);
    this.reviewing.set(null);
    this.notice.set("");
    this.editingTopic = topic ?? null;
    const selected = day ?? (this.agenda() ? this.selectedDay() : this.today());
    this.studied = !topic && selected <= this.today();
    this.studiedOn = selected;
    this.form = topic
      ? {
          front: topic.front,
          deck: topic.deck === "Geral" ? "" : topic.deck,
          back: topic.back,
          dueOn: this.dayOf(topic),
        }
      : {
          front: "",
          deck: "",
          back: "",
          dueOn: selected,
        };
    this.editing.set(true);
  }

  save() {
    return this.api.act(async () => {
      const topic = this.editingTopic;
      const data = {
        ...this.form,
        deck:
          this.form.deck.trim() || (!topic && this.formPlan?.area) || "Geral",
        studiedOn: this.studied ? this.studiedOn : undefined,
        dueOn:
          this.studied || (topic && this.form.dueOn === this.dayOf(topic))
            ? undefined
            : this.form.dueOn,
      };
      const saved = await this.api.request<Topic>(
        topic ? "study/cards/" + topic.id : "study/cards",
        topic ? { ...data, action: "edit", revision: topic.revision } : data,
      );
      this.update(saved);
      const day = this.studied ? saved.studiedDays[0] : this.dayOf(saved);
      if (this.agenda()) this.selectedDay.set(day);
      if (this.calendar()) this.zoom(day);
      this.editing.set(false);
      this.notice.set(
        this.studied
          ? this.confirmStudy(saved)
          : "Revisão marcada para " + this.fullDate(this.dayOf(saved)) + ".",
      );
    });
  }

  start(topic: Topic) {
    this.notice.set("");
    this.editing.set(false);
    this.recalled.set(false);
    this.reviewing.set(topic);
    window.scrollTo(0, 0);
  }

  confirmStudy(topic: Topic) {
    return (
      "Estudo registrado em " +
      this.fullDate(topic.studiedDays[0]) +
      ". Próxima revisão em " +
      this.fullDate(this.dayOf(topic)) +
      "."
    );
  }

  change(
    topic: Topic,
    action: "rate" | "study" | "pause" | "resume",
    grade?: number,
  ) {
    return this.api.act(async () => {
      const saved = await this.api.request<Topic>("study/cards/" + topic.id, {
        action,
        grade,
        revision: topic.revision,
      });
      this.update(saved);
      this.reviewing.set(null);
      if (action === "study" || action === "rate") {
        this.search.set("");
        if (this.agenda()) this.selectedDay.set(saved.studiedDays[0]);
        this.notice.set(
          action === "study"
            ? this.confirmStudy(saved)
            : "Revisão registrada. Próxima revisão em " +
                this.fullDate(this.dayOf(saved)) +
                " às " +
                this.timeOf(saved) +
                ".",
        );
        window.scrollTo(0, 0);
        return;
      }
      this.notice.set(
        action === "pause" ? "Tema pausado." : "Tema reativado na agenda.",
      );
    });
  }

  private update(topic: Topic) {
    this.topics.update((topics) =>
      [...topics.filter((item) => item.id !== topic.id), topic].sort(
        (first, second) =>
          first.due.localeCompare(second.due) ||
          first.id.localeCompare(second.id),
      ),
    );
    this.now.set(Date.now());
  }
}
