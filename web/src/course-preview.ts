import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import {
  Course,
  CourseSettings,
  distribute,
  indexThemes,
} from "../../api/course-plan";
import { Api, ui } from "./common";

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "2-digit",
  month: "short",
  timeZone: "UTC",
});

@Component({
  selector: "mt-course-preview",
  imports: ui,
  templateUrl: "course-preview.html",
  styleUrl: "course-preview.css",
})
export class CoursePreview {
  api = inject(Api);
  course = input.required<Course>();
  matchTheme = computed(() => indexThemes(this.course()));
  today = input.required<string>();
  applied = output<string>();
  closePreview = output<void>();
  names = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  weekdays = [1, 2, 3, 4, 5, 6, 0];
  changes = signal<Partial<CourseSettings>>({});
  settings = computed<CourseSettings>(() => ({
    start: this.today(),
    prioritize: true,
    days: this.weekdays,
    ...this.course().settings,
    ...this.changes(),
  }));
  selected = signal(0);
  area = signal(0);
  plan = computed(() => {
    const settings = this.settings();
    if (
      !settings.start ||
      settings.start < "2000-01-01" ||
      settings.start > "9998-12-31"
    )
      return [];
    return distribute(this.course().blocks, settings);
  });
  week = computed(() => this.plan()[this.selected()]);
  count = computed(() =>
    this.course().blocks.reduce((sum, block) => sum + block.lessons.length, 0),
  );
  currentArea = computed(() => this.course().incidence[this.area()]);
  total = computed(() =>
    this.currentArea().themes.reduce((sum, row) => sum + row[1] + row[2], 0),
  );
  percentage = computed(() =>
    (this.total() / 200).toLocaleString("pt-BR", {
      style: "percent",
      maximumFractionDigits: 1,
    }),
  );

  format(day: string) {
    return dateFormat.format(new Date(day + "T12:00Z"));
  }
  edit(change: Partial<CourseSettings>) {
    this.changes.update((settings) => ({ ...settings, ...change }));
  }
  toggle(day: number) {
    const days = this.settings().days;
    this.edit({
      days: days.includes(day) ? days.filter((d) => d !== day) : [...days, day],
    });
  }
  apply() {
    const first = this.plan()[0]?.days[0].day;
    if (!first) return;
    return this.api.act(async () => {
      await this.api.request("study/program", this.settings());
      this.applied.emit(first);
    });
  }
}
