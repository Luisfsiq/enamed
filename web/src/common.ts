import { inject, Injectable, signal } from "@angular/core";
import {
  Router,
  CanActivateFn,
  RouterLink,
  RouterLinkActive,
} from "@angular/router";
import { FormsModule, ReactiveFormsModule } from "@angular/forms";
import { DatePipe, NgTemplateOutlet } from "@angular/common";
import { LucideAngularModule } from "lucide-angular";
export const ui = [
  RouterLink,
  RouterLinkActive,
  FormsModule,
  ReactiveFormsModule,
  DatePipe,
  NgTemplateOutlet,
  LucideAngularModule,
];
export interface Profile {
  batch?: number;
  semester: string;
  goal: string;
  hours: number;
  days: number[];
}
export interface User {
  id: string;
  name: string;
  email: string;
  role: "OWNER" | "STUDENT";
  profile: Profile | null;
  blocked: boolean;
  verified: boolean;
  createdAt: string;
}
@Injectable({ providedIn: "root" })
export class Api {
  router = inject(Router);
  user = signal<User | null>(null);
  error = signal("");
  busy = signal(false);
  async request<T>(path: string, body?: unknown): Promise<T> {
    const res = await fetch(
      "/api/" + path,
      body === undefined
        ? {}
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
    );
    if (!res.ok) {
      if (res.status === 401 && path !== "auth/login") {
        this.user.set(null);
        void this.router.navigateByUrl("/entrar");
      }
      const data = await res.json().catch(() => null);
      throw Error(data?.message || "Não foi possível acessar o serviço.");
    }
    return res.json();
  }
  async act(task: () => Promise<unknown>) {
    if (this.busy()) return;
    this.error.set("");
    this.busy.set(true);
    try {
      await task();
    } catch (e) {
      this.error.set(
        e instanceof Error && !(e instanceof TypeError)
          ? e.message
          : "Falha na conexão. Tente novamente.",
      );
    } finally {
      this.busy.set(false);
    }
  }
  async me() {
    const u = await this.request<User>("auth/me");
    this.user.set(u);
    return u;
  }
  logout() {
    return this.act(async () => {
      await this.request("auth/logout", {});
      this.user.set(null);
      await this.router.navigateByUrl("/entrar");
    });
  }
}
export const authGuard: CanActivateFn = async (_, state) => {
  const api = inject(Api);
  try {
    const u = await api.me();
    if (state.url.startsWith("/app") && !u.profile)
      return api.router.parseUrl("/onboarding");
    return true;
  } catch {
    return api.router.parseUrl("/entrar");
  }
};
export const ownerGuard: CanActivateFn = async () => {
  const api = inject(Api);
  try {
    return (await api.me()).role === "OWNER" || api.router.parseUrl("/app");
  } catch {
    return api.router.parseUrl("/entrar");
  }
};
