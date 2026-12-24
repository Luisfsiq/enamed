import {
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { Api, User, ui } from "./common";
import { StudyShell } from "./study-shell";
import { Helix } from "./helix";
import { NavigationEnd } from "@angular/router";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
interface Invitation {
  id: string;
  email: string | null;
  student?: { email: string };
  note: string;
  suffix: string;
  createdAt: string;
  expiresAt: string;
  status: string;
}
interface Event {
  id: string;
  action: string;
  target: string;
  actor?: { name: string };
  createdAt: string;
}
interface Item {
  id: string;
  area: string;
  status: string;
  source: string;
  title?: string;
  topic?: string;
  body?: string;
  objective?: string;
  prompt?: string;
  options?: string[];
  correct?: number | null;
  exam?: string;
  inepOfficial?: boolean;
  number1?: number;
  number2?: number;
  keyStatus?: string;
  figure?: { questionId: string };
  explanation?: string;
  kind: string;
}
interface RecordOfReview {
  itemId: string;
  reviewer: string;
  credential: string;
  verdict: string;
  evidence: string;
}
interface Editorial {
  questions: Item[];
  lessons: Item[];
  reviews: RecordOfReview[];
  areas: string[];
  reports: { id: string; topic: string; answer: string }[];
}
const clearLesson = () => ({
  title: "",
  area: "",
  objective: "",
  body: "",
  sourceName: "",
  source: "",
});
const clearProof = () => ({
  reviewer: "",
  credential: "",
  verdict: "",
  evidence: "",
  confirmed: false,
});
@Component({
  imports: [...ui, StudyShell, Helix],
  templateUrl: "admin.html",
  styleUrl: "admin.css",
})
export class Admin {
  api = inject(Api);
  links = [
    ["/admin", "house", "Visão geral"],
    ["/admin/convites", "ticket", "Convites"],
    ["/admin/usuarios", "users", "Usuários"],
    ["/admin/auditoria", "clipboard-list", "Auditoria"],
  ];
  page = signal(this.api.router.url);
  title() {
    return this.links.find((l) => l[0] === this.page())?.[2] || "Visão geral";
  }
  invites = signal<Invitation[]>([]);
  users = signal<User[]>([]);
  events = signal<Event[]>([]);
  catalog = signal<Editorial>({
    questions: [],
    lessons: [],
    reviews: [],
    areas: [],
    reports: [],
  });
  kind = "Question";
  exam = "";
  area = "";
  key = "";
  keys: Record<string, string> = {
    VALID: "Com gabarito",
    ANNULLED: "Anulada",
    ADMIN_ANNULLED: "Anulação administrativa",
    EXCLUDED: "Fora do cálculo",
    PENDING: "Aguardando gabarito",
  };
  exams() {
    return [
      ...new Set(
        this.catalog()
          .questions.map((q) => q.exam)
          .filter(Boolean),
      ),
    ];
  }
  stage = "";
  reviewId = "";
  proof = clearProof();
  lesson = clearLesson();
  stages: Record<string, string> = {
    DRAFT: "Rascunho",
    REVIEWED: "Revisado",
    PUBLISHED: "Publicado",
    ARCHIVED: "Arquivado",
  };
  items() {
    return (
      this.kind === "Question"
        ? this.catalog().questions
        : this.catalog().lessons
    ).filter(
      (q) =>
        (!this.stage || q.status === this.stage) &&
        (this.kind !== "Question" ||
          ((!this.exam || q.exam === this.exam) &&
            (!this.area || q.area === this.area) &&
            (!this.key || q.keyStatus === this.key))),
    );
  }
  review(q: Item) {
    return this.catalog().reviews.find((r) => r.itemId === q.id);
  }
  record(q: Item) {
    this.reviewId = q.id;
    this.proof = clearProof();
  }
  submit(q: Item, action: string) {
    if (
      action !== "review" &&
      !confirm(
        action === "publish"
          ? "Publicar esta versão para os estudantes?"
          : "Arquivar esta versão?",
      )
    )
      return;
    this.api.act(async () => {
      await this.api.request("admin/editorial/" + this.kind + "/" + q.id, {
        action,
        review: action === "review" ? this.proof : undefined,
      });
      this.reviewId = "";
      await this.refresh();
    });
  }
  statuses = ["AVAILABLE", "REDEEMED", "EXPIRED", "REVOKED", "RESERVED"];
  icons: Record<string, string> = {
    AVAILABLE: "ticket",
    REDEEMED: "check",
    EXPIRED: "clock",
    REVOKED: "x",
    RESERVED: "lock-keyhole",
  };
  labels: Record<string, string> = {
    AVAILABLE: "Disponível",
    REDEEMED: "Utilizado",
    EXPIRED: "Expirado",
    REVOKED: "Revogado",
    RESERVED: "Reservado",
  };
  search = "";
  userSearch = "";
  eventSearch = "";
  confirmation = viewChild<ElementRef<HTMLDialogElement>>("confirmation");
  pending = signal<{
    label: string;
    target: string;
    message: string;
    path: string;
    body?: { blocked: boolean };
  } | null>(null);
  status = "";
  date = "";
  email = "";
  days = 7;
  note = "";
  creating = false;
  secret = signal("");
  copied = signal(false);
  draft = {
    area: "",
    topic: "",
    prompt: "",
    options: ["", "", "", ""],
    correct: 0,
    source: "",
    explanation: "",
  };
  constructor() {
    this.api.router.events.pipe(takeUntilDestroyed()).subscribe((e) => {
      if (e instanceof NavigationEnd) {
        this.confirmation()?.nativeElement.close();
        this.pending.set(null);
        this.page.set(e.urlAfterRedirects);
        this.secret.set("");
        this.creating = false;
        this.load();
      }
    });
    this.load();
  }
  load() {
    void this.refresh().catch(() =>
      this.api.error.set("Falha ao atualizar a lista."),
    );
  }
  async refresh() {
    this.invites.set(await this.api.request("admin/invitations"));
    this.users.set(await this.api.request("admin/users"));
    if (this.title() === "Auditoria")
      this.events.set(await this.api.request("admin/audit"));
    if (this.title() === "Conteúdo")
      this.catalog.set(await this.api.request("admin/editorial"));
  }
  count(s: string) {
    return this.invites().filter((i) => i.status === s).length;
  }
  selectStatus(status: string) {
    if (this.title() === "Visão geral") {
      this.search = this.date = "";
      this.status = status;
      void this.api.router.navigateByUrl("/admin/convites");
    } else {
      this.status = this.status === status ? "" : status;
    }
  }
  visibleUsers() {
    const term = this.userSearch.trim().toLowerCase();
    return this.users().filter((u) =>
      (u.name + " " + u.email).toLowerCase().includes(term),
    );
  }
  visibleEvents() {
    const term = this.eventSearch.trim().toLowerCase();
    return this.events().filter((e) =>
      [e.action, e.actor?.name ?? "Visitante", e.target]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }
  filtered() {
    return this.invites().filter(
      (i) =>
        (!this.status || this.status === i.status) &&
        (!this.date ||
          new Date(i.createdAt).toLocaleDateString("sv-SE") === this.date) &&
        [i.email, i.suffix, i.note, i.student?.email]
          .join(" ")
          .toLowerCase()
          .includes(this.search.toLowerCase()),
    );
  }
  create() {
    this.api.act(async () => {
      const result = await this.api.request<{ token: string }>(
        "admin/invitations",
        { email: this.email || undefined, days: this.days, note: this.note },
      );
      this.secret.set(result.token);
      this.copied.set(false);
      this.email = "";
      this.note = "";
      this.creating = false;
      await this.refresh();
    });
  }
  copy() {
    navigator.clipboard
      .writeText(this.secret())
      .then(() => this.copied.set(true))
      .catch(() =>
        this.api.error.set("Selecione o token e copie manualmente."),
      );
  }
  revoke(invite: Invitation) {
    this.pending.set({
      label: "Revogar convite",
      target: "•••• " + invite.suffix + " · " + (invite.email || "Sem vínculo"),
      message: "O token deixará de funcionar. Essa ação é definitiva.",
      path: "invitations/" + invite.id + "/revoke",
    });
    this.confirmation()?.nativeElement.showModal();
  }
  changeAccess(user: User) {
    this.pending.set({
      label: user.blocked ? "Reativar conta" : "Bloquear conta",
      target: user.email,
      message: user.blocked
        ? "O estudante poderá acessar a plataforma novamente."
        : "Todas as sessões desta conta serão encerradas e o acesso será bloqueado.",
      path: "users/" + user.id + "/status",
      body: { blocked: !user.blocked },
    });
    this.confirmation()?.nativeElement.showModal();
  }
  confirmAction() {
    const action = this.pending();
    if (!action || this.api.busy()) return;
    this.confirmation()?.nativeElement.close();
    this.api.act(async () => {
      await this.api.request("admin/" + action.path, action.body ?? {});
      await this.refresh();
    });
  }
  save() {
    this.api.act(async () => {
      if (this.kind === "Question")
        await this.api.request("admin/questions", this.draft);
      else await this.api.request("admin/editorial/lessons", this.lesson);
      this.lesson = clearLesson();
      this.stage = "";
      this.draft = {
        area: "",
        topic: "",
        prompt: "",
        options: ["", "", "", ""],
        correct: 0,
        source: "",
        explanation: "",
      };
      this.creating = false;
      await this.refresh();
    });
  }
}
