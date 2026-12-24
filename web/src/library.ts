import {
  Component,
  inject,
  signal,
  computed,
  input,
  output,
  effect,
  OnDestroy,
} from "@angular/core";
import { Api, ui } from "./common";
interface Reading {
  done: boolean;
  favorite: boolean;
  note: string;
}
interface Reference {
  title: string;
  source: string;
  sourceName: string;
  area: string;
}
interface Lesson extends Reference {
  id: string;
  objective: string;
  body: string;
  status: string;
  reading?: Reading;
}
interface Catalog {
  lessons: Lesson[];
  references: Reference[];
}
interface Card {
  intervals: number[];
  id: string;
  deck: string;
  front: string;
  back: string;
  revision: number;
  suspended: boolean;
  due: string;
  history: { grade: number; createdAt: string; interval: number }[];
}
interface Reply {
  id: string;
  mode: string;
  answer: string;
  excerpt: string;
  provider: string;
  topic: string;
  source: string;
  reported: boolean;
}
interface Thread {
  enabled: boolean;
  replies: Reply[];
}
const empty = () => ({ front: "", back: "", deck: "Geral" });
function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}
@Component({
  selector: "mt-library",
  imports: ui,
  templateUrl: "library.html",
  styleUrl: "library.css",
})
export class Library implements OnDestroy {
  api = inject(Api);
  page = input.required<string>();
  reviewCardId = input<string>();
  cardRated = output<void>();
  createdCard = signal("");
  catalog = signal<Catalog>({ lessons: [], references: [] });
  cards = signal<Card[]>([]);
  thread = signal<Thread>({ enabled: false, replies: [] });
  notice = signal("");
  loading = signal(true);
  lesson = signal<Lesson | undefined>(undefined);
  reading: Reading = { done: false, favorite: false, note: "" };
  search = "";
  favorite = false;
  editId = "";
  editing = false;
  form = empty();
  deck = "";
  reveal = false;
  historyId = "";
  now = signal(Date.now());
  reviewCard = computed(() => {
    const id = this.reviewCardId();
    const now = this.now();
    return this.cards().find(
      (card) =>
        card.id === id && !card.suspended && Date.parse(card.due) <= now,
    );
  });
  interval = setInterval(() => this.now.set(Date.now()), 15000);
  topic = "";
  mode = "explain";
  grades = ["Errei", "Difícil", "Bom", "Fácil"];
  delay(days: number) {
    return days === 0 ? "10 min" : days === 1 ? "1 dia" : days + " dias";
  }
  labels: Record<string, string> = {
    explain: "Explicação",
    hint: "Pista",
    quiz: "Pergunta de revisão",
  };
  constructor() {
    effect(() => {
      const url = this.page();
      void this.load(url);
    });
  }
  ngOnDestroy() {
    clearInterval(this.interval);
  }
  async load(url: string) {
    this.notice.set("");
    this.createdCard.set("");
    this.loading.set(true);
    this.reveal = false;
    this.editing = false;
    try {
      if (url === "/app/flashcards" || url.startsWith("/app/revisoes/cartoes/"))
        await this.refreshCards();
      else {
        const data = await this.api.request<Catalog>("study/library");
        if (url !== this.page()) return;
        this.catalog.set(data);
        const lesson = data.lessons.find((l) => url === "/app/aulas/" + l.id);
        this.lesson.set(lesson);
        this.reading = lesson?.reading
          ? {
              note: lesson.reading.note,
              done: lesson.reading.done,
              favorite: lesson.reading.favorite,
            }
          : { done: false, favorite: false, note: "" };
        if (url === "/app/tutor") {
          if (!data.lessons.some((l) => l.id === this.topic))
            this.topic =
              data.lessons.find((l) => l.status === "PUBLISHED")?.id ||
              data.lessons[0]?.id ||
              "";
          await this.refreshTutor();
        }
      }
    } catch {
      this.api.error.set("Não foi possível atualizar este módulo.");
    } finally {
      if (url === this.page()) this.loading.set(false);
    }
  }
  match(l: Reference) {
    return normalize(l.title + " " + l.area + " " + l.sourceName).includes(
      normalize(this.search.trim()),
    );
  }
  lessons() {
    return this.catalog().lessons.filter(
      (l) => this.match(l) && (!this.favorite || l.reading?.favorite),
    );
  }
  refs() {
    return this.catalog().references.filter((l) => this.match(l));
  }
  complete() {
    return this.catalog().lessons.filter((l) => l.reading?.done).length;
  }
  saveReading() {
    this.api.act(async () => {
      const lesson = this.lesson()!;
      await this.api.request("study/lessons/" + lesson.id, this.reading);
      this.notice.set("Progresso e anotação salvos.");
    });
  }
  async refreshCards() {
    this.cards.set(await this.api.request("study/cards"));
    this.now.set(Date.now());
  }
  filtered() {
    return this.cards().filter((c) => !this.deck || c.deck === this.deck);
  }
  due() {
    return this.filtered().filter(
      (c) => !c.suspended && Date.parse(c.due) <= this.now(),
    );
  }
  decks() {
    return [...new Set(this.cards().map((c) => c.deck))];
  }
  edit(card?: Card) {
    this.notice.set("");
    this.editId = card?.id || "";
    this.editing = true;
    this.reveal = false;
    this.form = card
      ? { deck: card.deck, front: card.front, back: card.back }
      : empty();
    window.scrollTo(0, 0);
  }
  fromLesson() {
    this.edit();
    this.form = {
      deck: this.lesson()!.area,
      front: "",
      back: "",
    };
  }
  save() {
    this.api.act(async () => {
      const card = this.cards().find((c) => c.id === this.editId);
      if (card)
        await this.api.request("study/cards/" + card.id, {
          ...this.form,
          revision: card.revision,
          action: "edit",
        });
      else {
        const created = await this.api.request<Card>("study/cards", this.form);
        this.createdCard.set(created.id);
      }
      this.editing = false;
      this.deck = "";
      this.notice.set("Cartão salvo.");
      if (this.page() === "/app/flashcards") await this.refreshCards();
    });
  }
  update(card: Card, action: string, grade?: number) {
    if (
      action === "restart" &&
      !confirm("Reiniciar o intervalo deste cartão? O histórico será mantido.")
    )
      return;
    this.api.act(async () => {
      const updated = await this.api.request<Card>("study/cards/" + card.id, {
        revision: card.revision,
        action,
        grade,
      });
      this.reveal = false;
      this.notice.set(
        action === "rate"
          ? "Próxima revisão em " +
              new Date(updated.due).toLocaleString("pt-BR", {
                timeZone: "America/Sao_Paulo",
                dateStyle: "short",
                timeStyle: "short",
              }) +
              " (Brasília)"
          : "Cartão atualizado.",
      );
      await this.refreshCards();
      if (action === "rate") this.cardRated.emit();
    });
  }
  async refreshTutor() {
    this.thread.set(await this.api.request("study/tutor"));
  }
  tutor(action = "") {
    if (action === "clear" && !confirm("Apagar todo o seu histórico do tutor?"))
      return;
    this.api.act(async () => {
      await this.api.request(
        "study/tutor" + (action ? "/" + action : ""),
        action ? {} : { lessonId: this.topic, mode: this.mode },
      );
      await this.refreshTutor();
    });
  }
  selected() {
    return this.catalog().lessons.find((l) => l.id === this.topic);
  }
}
