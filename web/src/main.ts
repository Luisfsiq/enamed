import { Component, importProvidersFrom, inject } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import {
  provideRouter,
  RouterOutlet,
  Routes,
  NavigationStart,
  Router,
} from "@angular/router";
import {
  LucideAngularModule,
  Mail,
  LockKeyhole,
  Eye,
  EyeOff,
  ArrowRight,
  Ticket,
  ShieldCheck,
  ArrowLeft,
  KeyRound,
  UserRound,
  House,
  CalendarDays,
  BookOpen,
  ListChecks,
  Timer,
  RotateCcw,
  ChartNoAxesCombined,
  LibraryBig,
  Settings,
  LogOut,
  Users,
  ClipboardList,
  Menu,
  X,
  Check,
  ChevronRight,
  ChevronLeft,
  Plus,
  Copy,
  Flag,
  Clock,
  Target,
  NotebookPen,
  Search,
  GraduationCap,
  FileText,
  ArrowUpRight,
  Layers,
  TriangleAlert,
  Activity,
  CalendarRange,
  CalendarClock,
  CalendarPlus,
  LayoutGrid,
  ChevronDown,
  Pencil,
  Pause,
  SlidersHorizontal,
  MousePointer2,
  Brain,
  Monitor,
} from "lucide-angular";
import { authGuard, ownerGuard, Api, offline } from "./common";
const login = () => import("./login").then((m) => m.Login);
const planner = () => import("./planner").then((m) => m.Planner);
const onlineRoutes: Routes = [
  { path: "", redirectTo: "entrar", pathMatch: "full" },
  ...["entrar", "cadastro", "recuperar-senha", "confirmar", "termos"].map(
    (path) => ({ path, loadComponent: login }),
  ),
  { path: "onboarding", redirectTo: "app", pathMatch: "full" },
  {
    path: "admin",
    canActivate: [ownerGuard],
    loadComponent: () => import("./admin").then((m) => m.Admin),
    children: [
      { path: "", pathMatch: "full", children: [] },
      ...["convites", "usuarios", "auditoria"].map((path) => ({
        path,
        children: [],
      })),
      { path: "**", redirectTo: "/admin" },
    ],
  },
];
const routes: Routes = [
  ...(offline ? [] : onlineRoutes),
  {
    path: "app",
    canActivate: offline ? [] : [authGuard],
    loadComponent: planner,
    children: [
      { path: "", pathMatch: "full", children: [] },
      { path: "agenda", children: [] },
      { path: "calendario", children: [] },
      { path: "revisoes", redirectTo: "agenda", pathMatch: "full" },
      { path: "flashcards", redirectTo: "agenda", pathMatch: "full" },
      { path: "**", redirectTo: "/app" },
    ],
  },
  { path: "**", redirectTo: offline ? "app" : "entrar" },
];
@Component({
  selector: "mt-root",
  imports: [RouterOutlet],
  template: `<router-outlet />
    @if (api.error()) {
      <div class="toast" role="alert">
        {{ api.error()
        }}<button (click)="api.error.set('')" aria-label="Fechar aviso">
          ×
        </button>
      </div>
    }`,
})
class Root {
  api = inject(Api);
  constructor() {
    inject(Router).events.subscribe((e) => {
      if (e instanceof NavigationStart) {
        this.api.error.set("");
        window.scrollTo(0, 0);
      }
    });
  }
}
bootstrapApplication(Root, {
  providers: [
    provideRouter(routes),
    importProvidersFrom(
      LucideAngularModule.pick({
        Mail,
        LockKeyhole,
        Eye,
        EyeOff,
        ArrowRight,
        Ticket,
        ShieldCheck,
        ArrowLeft,
        KeyRound,
        UserRound,
        House,
        CalendarDays,
        BookOpen,
        ListChecks,
        Timer,
        RotateCcw,
        ChartNoAxesCombined,
        LibraryBig,
        Settings,
        LogOut,
        Users,
        ClipboardList,
        Menu,
        X,
        Check,
        ChevronRight,
        ChevronLeft,
        Plus,
        Copy,
        Flag,
        Clock,
        Target,
        NotebookPen,
        Search,
        GraduationCap,
        FileText,
        ArrowUpRight,
        Layers,
        TriangleAlert,
        Activity,
        CalendarRange,
        CalendarClock,
        CalendarPlus,
        LayoutGrid,
        ChevronDown,
        Pencil,
        Pause,
        SlidersHorizontal,
        MousePointer2,
        Brain,
        Monitor,
      }),
    ),
  ],
});
