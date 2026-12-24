import {
  Component,
  computed,
  inject,
  signal,
  DestroyRef,
  HostListener,
  ElementRef,
  Injector,
  afterNextRender,
  viewChild,
} from "@angular/core";
import { Api, ui } from "./common";
import { Library } from "./library";
import { Shell } from "./shell";
import { NavigationEnd } from "@angular/router";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
interface Score {
  total: number;
  answered: number;
  correct: number;
  wrong: number;
  omitted: number;
}
interface Session {
  id: string;
  startedAt: string;
  mode: string;
  finishedAt?: string;
  score: Score | null;
}
interface Answer {
  nextDue?: string;
  wasDue: boolean;
  position: number;
  selected: number | null;
  confidence: string | null;
  flagged: boolean;
  errorReason: string | null;
  errorNote: string | null;
  errorCardId: string | null;
  question: {
    id: string;
    exam?: string;
    number1?: number;
    figure?: { questionId: string };
    area: string;
    topic: string;
    prompt: string;
    options: string[];
    demo: boolean;
    inepOfficial: boolean;
  };
  correct?: number;
  topic?: string;
  explanation?: string;
  source?: string;
}
interface Run extends Session {
  deadline?: string;
  serverTime: string;
  answers: Answer[];
}
interface AgendaItem {
  id: string;
  kind: "question" | "card";
  title: string;
  area: string;
  due: string;
  day: string;
}
const dayFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo",
});
interface Home {
  serverTime: string;
  questionDone: number;
  cardDone: number;
  retention: {
    forgotten: number;
    treated: number;
    recovered: number;
    returned: number;
  };
  fresh: number;
  reviewed: Score;
  cards: { id: string; deck: string; front: string; due: string }[];

  today: string;
  areas: (Score & { area: string })[];
  score: Score;
  runs: Session[];
  tasks: {
    id: string;
    date: string;
    area: string;
    done: boolean;
    minutes: number;
  }[];
  reviews: {
    questionId: string;
    question: { area: string; topic: string };
    due: string;
    mistakes: number;
    interval: number;
    repetitions: number;
    resolved: boolean;
    lastError: {
      attemptId: string;
      position: number;
      reason: string | null;
      note: string | null;
      hasCard: boolean;
    } | null;
  }[];
  editions: {
    id: string;
    year: number;
    stage: string;
    items: number;
    duration: number;
    choices: number;
    source: string;
    matrix: string;
  }[];
}
@Component({
  imports: [...ui, Shell, Library],
  templateUrl: "study.html",
  styleUrl: "study.css",
})
export class Study {
  api = inject(Api);
  private injector = inject(Injector);
  private firstOption = viewChild<ElementRef<HTMLButtonElement>>("option");
  links = [
    ["/app", "house", "Hoje"],
    ["/app/revisoes", "rotate-ccw", "Revisões"],
    ["/app/questoes", "list-checks", "Questões"],
    ["/app/flashcards", "layers", "Flashcards"],
    ["/app/plano", "calendar-days", "Plano"],
    ["/app/simulados", "timer", "Simulados"],
    ["/app/aulas", "book-open", "Aulas"],
    ["/app/tutor", "graduation-cap", "Tutor"],
    ["/app/erros", "notebook-pen", "Caderno de erros"],
    ["/app/desempenho", "chart-no-axes-combined", "Desempenho"],
    ["/app/enamed", "graduation-cap", "Central ENAMED"],
    ["/app/configuracoes", "settings", "Configurações"],
  ];
  page = signal("");
  home = signal<Home | null>(null);
  run = signal<Run | null>(null);
  profile = {
    batch: 10,
    ...structuredClone(
      this.api.user()?.profile ?? {
        semester: "1º semestre",
        goal: "Preparação para o ENAMED",
        hours: 5,
        days: [1, 2, 3, 4, 5],
      },
    ),
  };
  weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  semesters = Array.from({ length: 12 }, (_, i) => i + 1 + "º semestre").concat(
    "Graduado",
  );
  modes: Record<string, string> = {
    study: "Estudo",
    review: "Revisão espaçada",
    blind: "Treino cego",
    mock: "Simulado",
  };
  f = {
    mode: "study",
    catalog: "all",
    area: "",
    search: "",
    status: "all",
    size: 1,
    minutes: 10,
  };
  available = signal(0);
  sequence = 0;
  index = signal(0);
  selection = signal<number | null>(null);
  confidence = "Incerto";
  recalled = signal(false);
  errorReason = "";
  errorNote = "";
  correctionSaved = signal(false);
  errorReasons: Record<string, { label: string; prompt: string }> = {
    forgot: {
      label: "Esqueci um detalhe",
      prompt: "Transforme o detalhe esquecido em uma pergunta curta.",
    },
    knowledge: {
      label: "Faltou conteúdo",
      prompt: "Escreva a regra que precisava lembrar em uma frase.",
    },
    comparison: {
      label: "Confundi diagnósticos ou hipóteses",
      prompt: "Qual achado diferencia as duas hipóteses?",
    },
    reading: {
      label: "Li o comando ou uma palavra-chave errado",
      prompt:
        "Qual palavra ou comando você precisa identificar no próximo enunciado?",
    },
    decision: {
      label: "Fiquei entre duas condutas",
      prompt: "Qual critério ajuda a decidir entre as condutas?",
    },
  };
  errorReasonOptions = Object.entries(this.errorReasons);
  draftCard: { front: string; back: string; deck: string } | null = null;
  savedCard = signal("");
  openCard() {
    const answer = this.current();
    this.draftCard = {
      front:
        answer.selected !== null && answer.selected !== answer.correct
          ? ""
          : (answer.topic ?? ""),
      back: "",
      deck: answer.question.area,
    };
  }
  saveCorrection(withCard = false) {
    this.api.act(async () => {
      const run = this.run()!;
      const answer = this.current();
      const { front, back } = this.draftCard ?? { front: "", back: "" };
      this.apply(
        await this.api.request<Run>("study/runs/" + run.id + "/correction", {
          position: answer.position,
          reason: this.errorReason,
          note: this.errorNote,
          card: withCard ? { front, back } : undefined,
        }),
      );
      if (withCard) this.draftCard = null;
      this.correctionSaved.set(true);
    });
  }
  saveCard() {
    this.api.act(async () => {
      const id = this.current().question.id;
      await this.api.request("study/cards", this.draftCard);
      this.savedCard.set(id);
      this.draftCard = null;
    });
  }
  clock = signal("");
  offset = 0;
  timer?: ReturnType<typeof setInterval>;
  now = signal(Date.now());
  selectedDay = signal(0);
  queueFilter = signal("all");
  agenda = computed(() => {
    const h = this.home();
    if (!h) return [];
    const items: AgendaItem[] = [
      ...h.reviews.map((r) => ({
        kind: "question" as const,
        id: r.questionId,
        area: r.question.area,
        title: r.question.topic,
        due: r.due,
        day: dayFormat.format(new Date(r.due)),
      })),
      ...h.cards.map((c) => ({
        kind: "card" as const,
        id: c.id,
        area: c.deck,
        title: c.front,
        due: c.due,
        day: dayFormat.format(new Date(c.due)),
      })),
    ];
    return items.sort((a, b) => a.due.localeCompare(b.due));
  });
  ready = computed(() => this.agenda().filter((i) => this.due(i.due)));
  firstReady = computed(() => this.ready()[0]);
  reviewCardId = computed(
    () => this.page().match(/^\/app\/revisoes\/cartoes\/([^/]+)$/)?.[1],
  );
  currentCardDue = computed(() =>
    this.ready().some(
      (item) => item.kind === "card" && item.id === this.reviewCardId(),
    ),
  );
  questions = computed(
    () => this.ready().filter((i) => i.kind === "question").length,
  );
  flashcards = computed(() => this.ready().length - this.questions());
  overdue = computed(
    () => this.ready().filter((i) => i.day < this.home()!.today).length,
  );
  next = computed(() => this.agenda().find((i) => !this.due(i.due)));
  done = computed(
    () => (this.home()?.questionDone ?? 0) + (this.home()?.cardDone ?? 0),
  );
  todayTotal = computed(
    () =>
      this.done() +
      this.agenda().filter((i) => i.day <= this.home()!.today).length,
  );
  progress = computed(() =>
    this.todayTotal() ? Math.round((100 * this.done()) / this.todayTotal()) : 0,
  );
  week = computed(() => {
    const today = this.home()!.today;
    const days = Array.from({ length: 7 }, (_, i) => {
      const date = new Date(today + "T12:00Z");
      date.setUTCDate(date.getUTCDate() + i);
      const day = date.toISOString().slice(0, 10);
      const items = this.agenda().filter((x) =>
        i === 0 ? x.day <= day : x.day === day,
      );
      const cards = items.filter((x) => x.kind === "card").length;
      return {
        day,
        label: i === 0 ? "Hoje" : this.weekdays[date.getUTCDay()],
        items,
        cards,
        questions: items.length - cards,
      };
    });
    const max = Math.max(1, ...days.map((d) => d.items.length));
    return days.map((d) => ({
      ...d,
      cardBar: (100 * d.cards) / max,
      questionBar: (100 * d.questions) / max,
    }));
  });
  visibleItems = computed(() => {
    const items =
      this.selectedDay() === -1
        ? this.agenda()
        : this.week()[this.selectedDay()].items;
    return items.filter(
      (i) => this.queueFilter() === "all" || this.queueFilter() === i.kind,
    );
  });
  errors = computed(
    () => this.home()?.reviews.filter((r) => r.mistakes > 0) ?? [],
  );
  scheduled = computed(
    () => this.run()?.answers.filter((a) => a.nextDue).length ?? 0,
  );
  batchSize() {
    return Math.min(this.profile.batch, this.questions());
  }
  batch(review: boolean) {
    const size = review
      ? this.batchSize()
      : Math.min(this.home()!.fresh, this.profile.batch);
    if (size > 0)
      this.begin({
        mode: review ? "review" : "study",
        size,
        status: review ? "due" : "new",
      });
  }
  reviewNext() {
    const first = this.firstReady();
    if (!first || this.active()) return;
    if (first.kind === "card") {
      void this.api.router.navigate(["/app/revisoes/cartoes", first.id]);
      return;
    }
    const untilCard = this.ready().findIndex((item) => item.kind === "card");
    const size =
      untilCard < 0 ? this.batchSize() : Math.min(this.batchSize(), untilCard);
    this.begin({ mode: "review", size, status: "due" });
  }
  immediate() {
    return this.run()?.mode === "study" || this.run()?.mode === "review";
  }
  async refreshOnReturn() {
    if (!this.run() && this.home() && !this.api.busy() && !document.hidden)
      await this.refresh();
  }
  @HostListener("document:visibilitychange")
  onVisible() {
    void this.refreshOnReturn();
  }
  constructor() {
    const update = setInterval(() => {
      if (!this.home() || document.hidden || this.run()) return;
      this.now.set(Date.now() + this.offset);
      if (this.home()?.today !== dayFormat.format(new Date(this.now())))
        void this.refreshOnReturn();
    }, 15000);
    inject(DestroyRef).onDestroy(() => clearInterval(update));
    this.api.router.events.pipe(takeUntilDestroyed()).subscribe((e) => {
      if (e instanceof NavigationEnd) this.load(e.urlAfterRedirects);
    });
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
    this.load(this.api.router.url);
  }
  load(rawUrl: string) {
    const [url, fragment] = rawUrl.split("#", 2);
    if (
      this.page() === "/app/configuracoes" &&
      url !== this.page() &&
      this.api.user()?.profile
    ) {
      this.profile = {
        batch: 10,
        ...structuredClone(this.api.user()!.profile!),
      };
    }
    this.page.set(url);
    this.selectedDay.set(0);
    this.queueFilter.set("all");
    this.run.set(null);
    clearInterval(this.timer);
    if (url === "/onboarding") return;
    const id = url.match(
      /^\/app\/(?:questoes\/sessao|simulados|resultados)\/([^/]+)$/,
    )?.[1];
    if (id) {
      const position = fragment?.match(/^questao-(\d+)$/)?.[1];
      this.fetchRun(id, position === undefined ? undefined : Number(position));
      return;
    }
    this.f.mode = url === "/app/simulados" ? "mock" : "study";
    this.refresh();
    if (this.bank()) this.count();
  }
  async refresh() {
    try {
      const h = await this.api.request<Home>("study/home");
      if (this.run()) return;
      this.offset = Date.parse(h.serverTime) - Date.now();
      this.now.set(Date.parse(h.serverTime));
      this.home.set(h);
    } catch {
      this.api.error.set(
        "Não foi possível carregar seus dados. Atualize a página.",
      );
    }
  }
  async fetchRun(id: string, position?: number) {
    try {
      const run = await this.api.request<Run>("study/runs/" + id);
      if (!this.page().endsWith("/" + id)) return;
      this.apply(run);
      this.go(
        run.finishedAt
          ? Math.max(
              0,
              run.answers.findIndex((answer) => answer.position === position),
            )
          : Math.max(
              0,
              run.answers.findIndex((a) => a.selected === null),
            ),
      );
      if (run.deadline && !run.finishedAt) {
        this.tick();
        this.timer = setInterval(() => this.tick(), 1000);
      }
    } catch {
      this.api.error.set("Sessão indisponível.");
      await this.api.router.navigateByUrl("/app");
    }
  }
  tick() {
    const r = this.run();
    if (!r?.deadline || r.finishedAt) return;
    const s = Math.max(
      0,
      Math.ceil((Date.parse(r.deadline) - Date.now() - this.offset) / 1000),
    );
    this.clock.set(Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"));
    if (!s && !this.api.busy()) this.finish(true);
  }
  apply(r: Run) {
    this.offset = Date.parse(r.serverTime) - Date.now();
    this.run.set(r);
    if (r.finishedAt) clearInterval(this.timer);
  }
  bank() {
    return ["/app/questoes", "/app/simulados"].includes(this.page());
  }
  title() {
    if (this.reviewCardId()) return "Revisar flashcard";
    if (this.page().startsWith("/app/aulas/")) return "Biblioteca";
    return this.links.find((l) => l[0] === this.page())?.[2] || "Estudos";
  }
  active() {
    return this.home()?.runs.find((r) => !r.finishedAt);
  }
  pending() {
    return this.home()?.reviews.filter((r) => !r.resolved) || [];
  }
  due(when: string) {
    return Date.parse(when) <= this.now();
  }
  tasks() {
    const h = this.home()!;
    return h.tasks.filter(
      (t) => this.page() === "/app/plano" || (t.date <= h.today && !t.done),
    );
  }
  completed() {
    return this.home()?.tasks.filter((t) => t.done).length || 0;
  }
  percent(n: number, total: number) {
    return total ? Math.round((n * 100) / total) + "%" : "—";
  }
  toggle(i: number) {
    const days = this.profile.days;
    this.profile.days = days.includes(i)
      ? days.filter((d) => d !== i)
      : [...days, i];
  }
  configure() {
    this.api.act(async () => {
      await this.api.request("study/profile", this.profile);
      await this.api.me();
      await this.api.router.navigateByUrl(
        this.page() === "/onboarding" ? "/app" : "/app/plano",
      );
    });
  }
  task(id: string, action: string) {
    this.api.act(async () => {
      await this.api.request("study/tasks/" + id, { action });
      await this.refresh();
    });
  }
  filters() {
    return { ...this.f, area: this.f.area || undefined };
  }
  async count() {
    const sequence = ++this.sequence;
    try {
      const { count } = await this.api.request<{ count: number }>(
        "study/count",
        this.filters(),
      );
      if (sequence === this.sequence) {
        this.available.set(count);
        if (this.f.size > count) this.f.size = Math.max(count, 1);
      }
    } catch {
      this.available.set(0);
    }
  }
  start(questionId?: string) {
    this.begin(
      questionId ? { questionId, mode: "study", size: 1 } : this.filters(),
    );
  }
  reviewQuestion(questionId: string) {
    this.begin({ questionId, mode: "review", status: "due", size: 1 });
  }
  begin(params: {
    mode: string;
    size: number;
    status?: string;
    questionId?: string;
  }) {
    this.api.act(async () => {
      const { id } = await this.api.request<{ id: string }>(
        "study/runs",
        params,
      );
      await this.api.router.navigateByUrl(
        (params.mode === "mock" ? "/app/simulados/" : "/app/questoes/sessao/") +
          id,
      );
    });
  }
  path(r: Session) {
    return (
      (r.finishedAt
        ? "/app/resultados/"
        : r.mode === "mock"
          ? "/app/simulados/"
          : "/app/questoes/sessao/") + r.id
    );
  }
  unconfirmed() {
    return this.immediate() && this.selection() !== this.current().selected;
  }
  current() {
    return this.run()!.answers[this.index()];
  }
  go(i: number) {
    this.draftCard = null;
    this.index.set(i);
    this.recalled.set(false);
    this.errorReason = this.current().errorReason ?? "";
    this.errorNote = this.current().errorNote ?? "";
    this.correctionSaved.set(false);
    this.selection.set(this.current().selected);
    this.confidence = this.current().confidence ?? "Incerto";
  }
  recallPending() {
    return (
      this.run()?.mode === "review" &&
      !this.run()?.finishedAt &&
      this.current().selected === null &&
      !this.recalled()
    );
  }
  revealOptions() {
    this.recalled.set(true);
    afterNextRender(() => this.firstOption()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }
  select(i: number) {
    if (
      this.api.busy() ||
      this.recallPending() ||
      this.current().correct !== undefined
    )
      return;
    this.selection.set(i);
    if (!this.immediate()) this.save(false);
  }
  @HostListener("document:keydown", ["$event"])
  key(event: KeyboardEvent) {
    if (
      !this.run() ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.repeat ||
      (event.target as HTMLElement)?.matches("input,select,textarea")
    )
      return;
    if (/^[a-d]$/i.test(event.key))
      this.select(event.key.toUpperCase().charCodeAt(0) - 65);
  }
  save(flag: boolean) {
    this.api.act(async () => {
      const run = this.run()!;
      const item = this.current();
      try {
        const data = flag
          ? { flagged: !item.flagged }
          : { selected: this.selection(), confidence: this.confidence };
        this.apply(
          await this.api.request("study/runs/" + run.id + "/answer", {
            ...data,
            position: item.position,
          }),
        );
      } catch (e) {
        this.selection.set(item.selected);
        throw e;
      }
    });
  }
  finish(auto = false) {
    if (
      !auto &&
      !confirm(
        "Encerrar e agendar as próximas revisões? Questões em branco mantêm a data anterior.",
      )
    )
      return;
    this.api.act(async () => {
      const id = this.run()!.id;
      this.apply(await this.api.request("study/runs/" + id + "/finish", {}));
      await this.api.router.navigateByUrl("/app/resultados/" + id);
    });
  }
}
