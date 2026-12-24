import { Component, inject, input, signal } from "@angular/core";
import { Api, ui } from "./common";
import { Credit } from "./credit";

@Component({
  selector: "mt-study-shell",
  imports: [...ui, Credit],
  styleUrl: "study-shell.css",
  template: `
    <header [class.desktop]="api.offline">
      <div class="top">
        <div class="signature">
          <a class="brand" [routerLink]="adminLinks() ? '/admin' : '/app'"
            ><img src="mark.svg" alt="" />MedTrilha</a
          >
          <mt-credit />
        </div>
        <nav
          [attr.aria-label]="adminLinks() ? 'Administração' : 'Estudos'"
          class="study-nav"
          [class.admin]="adminLinks()"
        >
          @for (link of adminLinks() ?? links; track link[0]) {
            <a
              [routerLink]="link[0]"
              routerLinkActive="active"
              ariaCurrentWhenActive="page"
              [routerLinkActiveOptions]="{ exact: true }"
            >
              <i-lucide [name]="link[1]" />{{ link[2] }}
            </a>
          }
        </nav>
        @if (api.offline) {
          <span class="local" title="Agenda salva neste computador">
            <i-lucide name="monitor" [size]="17" /> <span>Perfil local</span>
            <button
              aria-label="Fechar MedTrilha"
              title="Fechar MedTrilha (Alt+F4)"
              (click)="closeDesktop()"
            >
              <i-lucide name="x" [size]="18" />
            </button>
          </span>
        } @else {
          <div
            class="account"
            (keydown.escape)="open.set(false); toggle.focus()"
            (focusout)="onBlur($event)"
          >
            <button
              #toggle
              class="identity"
              aria-label="Minha conta"
              [attr.aria-expanded]="open()"
              (click)="open.set(!open())"
            >
              <span class="avatar">{{ api.user()?.name?.charAt(0) }}</span>
              <span class="name">{{ api.user()?.name }}</span>
              <i-lucide name="chevron-down" [size]="16" />
            </button>
            @if (open()) {
              <div class="dropdown">
                <strong>{{ api.user()?.name }}</strong>
                @if (api.user()?.role === "OWNER") {
                  <a [routerLink]="adminLinks() ? '/app' : '/admin/convites'">
                    <i-lucide name="layers" />{{
                      adminLinks() ? "Espaço de estudo" : "Administração"
                    }}
                  </a>
                }
                <button (click)="api.logout()">
                  <i-lucide name="log-out" />Sair da conta
                </button>
              </div>
            }
          </div>
        }
      </div>
    </header>
    <main><ng-content /></main>
  `,
})
export class StudyShell {
  api = inject(Api);
  adminLinks = input<string[][]>();
  links = [
    ["/app", "house", "Hoje"],
    ["/app/agenda", "calendar-range", "Agenda"],
    ["/app/calendario", "layout-grid", "Calendário geral"],
  ];
  open = signal(false);
  closeDesktop() {
    window.close();
  }
  onBlur(event: FocusEvent) {
    if (
      !(event.currentTarget as HTMLElement).contains(
        event.relatedTarget as Node | null,
      )
    ) {
      this.open.set(false);
    }
  }
}
