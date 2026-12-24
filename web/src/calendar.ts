import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { ui } from "./common";
import {
  Topic,
  addDays,
  dateAtNoon,
  fullDate,
  mondayOffset,
  monthStart,
  names,
} from "./planner-dates";

const monthLabel = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  timeZone: "UTC",
});
const monthName = (day: string) => monthLabel.format(dateAtNoon(day));
const twoDigits = (value: number) => String(value).padStart(2, "0");

@Component({
  selector: "mt-calendar",
  imports: ui,
  templateUrl: "calendar.html",
  styleUrl: "calendar.css",
})
export class Calendar {
  days = input.required<Map<string, Topic[]>>();
  studied = input.required<Map<string, Topic[]>>();
  today = input.required<string>();
  cursor = model.required<string>();
  annual = input.required<boolean>();
  inspect = output<string>();
  add = output<string>();
  zoom = output<string>();

  names = names;
  fullDate = fullDate;
  monthName = monthName;
  peek = signal("");
  panel = viewChild.required<ElementRef<HTMLDialogElement>>("panel");
  private host: ElementRef<HTMLElement> = inject(ElementRef);
  private anchor?: HTMLButtonElement;
  private dismissTimer?: number;
  private restoring = false;
  private pinned = false;

  months = computed(() => {
    const first = this.annual()
      ? this.cursor().slice(0, 4) + "-01-01"
      : monthStart(this.cursor());
    return Array.from({ length: this.annual() ? 12 : 1 }, (_, i) => {
      const start = monthStart(first, i);
      const length = dateAtNoon(addDays(monthStart(start, 1), -1)).getUTCDate();
      const offset = mondayOffset(start);
      const entries = Array.from({ length: length + offset }, (_, index) => {
        if (index < offset) return null;
        const num = index - offset + 1;
        const day = start.slice(0, 8) + twoDigits(num);
        const total = this.days().get(day)?.length ?? 0;
        return {
          day,
          num,
          total,
          done: this.studied().get(day)?.length ?? 0,
          label: fullDate(day),
          level: total === 0 ? 0 : total <= 2 ? 1 : total <= 4 ? 2 : 3,
        };
      });
      const active = this.cursor().startsWith(start.slice(0, 7))
        ? this.cursor()
        : start;
      return { start, entries, active };
    });
  });
  items = computed(() => this.days().get(this.peek()) ?? []);
  completed = computed(() => this.studied().get(this.peek()) ?? []);

  move(n: number) {
    this.hide();
    this.cursor.set(monthStart(this.cursor(), n * (this.annual() ? 12 : 1)));
  }

  preview(event: PointerEvent | FocusEvent, day: string) {
    if (this.pinned || this.restoring) return;
    const anchor = event.currentTarget as HTMLButtonElement;
    if (
      event instanceof PointerEvent
        ? event.pointerType !== "mouse"
        : !anchor.matches(":focus-visible")
    )
      return;
    if (this.peek() === day) return this.keep();
    this.show(anchor, day, false);
  }

  pin(event: MouseEvent, day: string) {
    this.show(event.currentTarget as HTMLButtonElement, day, true);
  }

  private show(anchor: HTMLButtonElement, day: string, pinned: boolean) {
    this.keep();
    const popup = this.panel().nativeElement;
    this.anchor = anchor;
    this.pinned = pinned;
    this.peek.set(day);
    if (pinned) {
      popup.showModal();
      popup.querySelector("button")?.focus({ preventScroll: true });
    } else {
      this.reposition();
    }
    popup.querySelector(".themes")?.scrollTo(0, 0);
  }
  reposition() {
    if (!this.peek() || this.pinned || !this.anchor) return;
    const box = this.anchor.getBoundingClientRect();
    if (box.bottom < 0 || box.top > innerHeight || !this.anchor.isConnected)
      return this.hide();
    const popup = this.panel().nativeElement;
    // Leave the active row unobstructed while moving between days.
    const above = box.top > innerHeight - box.bottom;
    popup.style.left =
      "clamp(calc(var(--radius) + 10px), " +
      Math.round(box.left + box.width / 2) +
      "px, calc(100% - var(--radius) - 10px))";
    popup.style.top = above ? "auto" : Math.round(box.bottom + 8) + "px";
    popup.style.bottom = above
      ? Math.round(innerHeight - box.top + 8) + "px"
      : "auto";
    popup.style.maxHeight =
      Math.max(0, (above ? box.top : innerHeight - box.bottom) - 18) + "px";
  }

  keep() {
    window.clearTimeout(this.dismissTimer);
  }
  leave() {
    this.keep();
    if (!this.pinned) {
      this.dismissTimer = window.setTimeout(() => this.hide(), 160);
    }
  }
  hide() {
    this.keep();
    this.restoring = true;
    if (this.pinned) {
      this.panel().nativeElement.close();
      this.anchor?.focus({ preventScroll: true });
    }
    this.peek.set("");
    this.pinned = false;
    this.restoring = false;
  }
  dismissPreview() {
    if (!this.pinned && this.peek()) this.hide();
  }
  outside(event: MouseEvent) {
    const dialog = this.panel().nativeElement;
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      this.hide();
  }
  choose(add: boolean) {
    const day = this.peek();
    this.hide();
    (add ? this.add : this.inspect).emit(day);
  }
  key(event: KeyboardEvent, day: string) {
    const direction: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowDown: 7,
      ArrowUp: -7,
    };
    const offset = direction[event.key];
    if (!offset) return;
    event.preventDefault();
    const next = addDays(day, offset);
    if (!/^[0-9]{4}-/.test(next)) return;
    this.cursor.set(next);
    requestAnimationFrame(() =>
      this.host.nativeElement
        .querySelector<HTMLButtonElement>('[data-date="' + next + '"]')
        ?.focus(),
    );
  }
  ngOnDestroy() {
    this.keep();
  }
}
