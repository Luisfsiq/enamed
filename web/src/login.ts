import { Component, inject, signal } from "@angular/core";
import { FormBuilder, Validators } from "@angular/forms";
import { Api, ui } from "./common";
import { Credit } from "./credit";
interface InvitationPolicy {
  local: boolean;
  requireConfirmation: boolean;
}
@Component({ imports: [...ui, Credit], templateUrl: "login.html" })
export class Login {
  api = inject(Api);
  page = this.api.router.url.slice(1).split("?")[0];
  signup = this.page === "cadastro";
  login = this.page === "entrar";
  reset = this.page === "recuperar-senha";
  verify = this.page === "confirmar";
  titles: Record<string, string> = {
    entrar: "Acesse sua conta",
    cadastro: "Ative seu convite",
    confirmar: "Confirme seu e-mail",
    "recuperar-senha": "Recupere sua senha",
    termos: "Termos de uso",
  };
  form = inject(FormBuilder).nonNullable.group({
    email: [
      history.state?.email || "",
      [Validators.required, Validators.email],
    ],
    password: [""],
    name: [""],
    token: [""],
    terms: [false],
    code: [""],
  });
  show = false;
  mfa = signal(false);
  sent = signal(false);
  local = signal(Boolean(history.state?.local));
  notice = signal(history.state?.notice || "");
  requireConfirmation = signal(false);
  constructor() {
    if (this.signup || this.verify) void this.loadPolicy();
  }
  private async loadPolicy() {
    try {
      const policy = await this.api.request<InvitationPolicy>(
        "auth/invitation-policy",
      );
      if (this.api.router.url.split("?")[0] !== "/" + this.page) return;
      this.requireConfirmation.set(policy.requireConfirmation);
      this.local.set(policy.local);
      if (this.verify && !policy.requireConfirmation) {
        await this.api.router.navigateByUrl("/entrar", {
          replaceUrl: true,
          state: {
            email: this.form.controls.email.value,
            notice:
              "Se você já usou seu convite, entre com o e-mail e a senha do cadastro.",
          },
        });
      }
    } catch {
      if (this.verify)
        this.api.error.set(
          "Não foi possível consultar o cadastro. Atualize a página.",
        );
    }
  }
  requestCode() {
    this.api.act(async () => {
      const { email } = this.form.getRawValue();
      const result = await this.api.request<{ local: boolean }>(
        "auth/request-code",
        { email, purpose: this.reset ? "reset" : "verify" },
      );
      this.local.set(result.local);
      this.sent.set(true);
      this.notice.set(
        "Se houver uma conta elegível, o código ficará disponível por tempo limitado.",
      );
    });
  }
  submit() {
    if (this.reset && !this.sent()) return this.requestCode();
    this.api.act(async () => {
      const { email, password, name, token, terms, code } =
        this.form.getRawValue();
      const router = this.api.router;
      if (this.login) {
        const result = await this.api.request<{ mfa: boolean }>("auth/login", {
          email,
          password,
          otp: this.mfa() ? code : undefined,
        });
        if (result.mfa) {
          this.mfa.set(true);
          return;
        }
        const u = await this.api.me();
        await router.navigateByUrl(
          u.role === "OWNER" ? "/admin/convites" : "/app",
        );
      } else if (this.signup) {
        const policy = await this.api.request<InvitationPolicy>(
          "auth/register-with-invitation",
          { email, password, name, token, terms },
        );
        if (policy.requireConfirmation) {
          await router.navigateByUrl("/confirmar", {
            state: { email, local: policy.local },
          });
        } else {
          await router.navigateByUrl("/app", { replaceUrl: true });
        }
      } else {
        await this.api.request("auth/confirm", {
          email,
          code,
          purpose: this.reset ? "reset" : "verify",
          password: this.reset ? password : undefined,
        });
        await router.navigateByUrl("/entrar", {
          state: {
            email,
            notice: this.reset
              ? "Senha atualizada. Entre com sua nova senha."
              : "E-mail confirmado. Agora você pode entrar.",
          },
        });
      }
    });
  }
}
