import { Component, input, inject, signal } from "@angular/core";
import { Api, ui } from "./common";
@Component({
  selector: "mt-shell",
  imports: ui,
  template: ` <div class="layout">
    <aside [class.open]="menu()">
      <a class="brand" [routerLink]="admin() ? '/admin' : '/app'"
        ><img src="mark.svg" alt="" />MedTrilha</a
      >
      <small>{{ admin() ? "ADMINISTRAÇÃO" : "MEUS ESTUDOS" }}</small>
      <nav>
        @for (link of links(); track link[0]) {
          <a
            [routerLink]="link[0]"
            routerLinkActive="active"
            [routerLinkActiveOptions]="{ exact: true }"
            (click)="menu.set(false)"
            ><i-lucide [name]="link[1]" />{{ link[2] }}</a
          >
        }
      </nav>
      <nav class="bottom">
        @if (api.user()?.role === "OWNER") {
          <a [routerLink]="admin() ? '/app' : '/admin/convites'"
            ><i-lucide name="layers" />{{
              admin() ? "Espaço de estudo" : "Administração"
            }}</a
          >
        }
        <button (click)="api.logout()">
          <i-lucide name="log-out" />Sair da conta
        </button>
      </nav>
    </aside>
    @if (menu()) {
      <button
        aria-label="Fechar menu"
        class="cover"
        (click)="menu.set(false)"
      ></button>
    }
    <div class="workspace">
      <header>
        <button class="mobile" aria-label="Menu" (click)="menu.set(true)">
          <i-lucide name="menu" /></button
        ><strong>{{
          admin() ? "Painel do proprietário" : "Revisão espaçada"
        }}</strong>
        <div class="inline">
          <span>{{ api.user()?.name }}</span><span class="avatar">{{
            api.user()?.name?.charAt(0)
          }}</span>
        </div>
      </header>
      <main class="page"><ng-content /></main>
    </div>
    <div class="bar">
      @for (link of links().slice(0, 4); track link[0]) {
        <a
          [routerLink]="link[0]"
          routerLinkActive="active"
          [routerLinkActiveOptions]="{ exact: true }"
          ><i-lucide [name]="link[1]" />{{ link[2] }}</a
        >
      }
    </div>
  </div>`,
})
export class Shell {
  api = inject(Api);
  links = input.required<string[][]>();
  admin = input(false);
  menu = signal(false);
}
