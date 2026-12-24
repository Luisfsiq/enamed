import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { fixture } from "./fixture.mjs";
test("proprietário, convite e jornada do estudante em 360 px", async (t) => {
  const { origin, owner, otp, secret, db } = await fixture(t, 3272);
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    headless: true,
  });
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 1440, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("dialog", (dialog) => dialog.accept());
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const field = (name) => page.locator('[formcontrolname="' + name + '"]');
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    const credit = page.locator("header mt-credit");
    await expect(credit).toBeVisible();
    await expect(credit).toContainText("Luís Felipe Romão Bernardo Siqueira");
    await page.screenshot({
      path: ".local/" + name + ".png",
      fullPage: true,
      animations: "disabled",
    });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      name + " com rolagem horizontal",
    );
  };
  try {
    await page.goto(origin);
    await expect(button("Entrar")).toBeVisible();
    await expect(page.locator(".gateway")).toHaveCSS("display", "grid");
    await expect(page.locator(".brand img")).toHaveCSS("width", "41px");
    await shot("login");
    await field("email").fill(owner.email);
    await field("password").fill(secret);
    await field("password").press("Enter");
    await field("code").fill(otp.generate());
    await button("Entrar").click();
    await button("Gerar token").click();
    await button("Gerar convite de uso único").click();
    await button("Copiar token").click();
    await expect(button("Copiado")).toBeVisible();
    const token = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(token.length, 43);
    await button("Fechar").click();
    await page.reload();
    await expect(page.getByText("Sem vínculo", { exact: false })).toBeVisible();
    assert.ok(!(await page.locator("body").innerText()).includes(token));
    const adminTab = (name) =>
      page
        .getByRole("navigation", { name: "Administração" })
        .getByRole("link", { name, exact: true });
    await button("Gerar token").click();
    await page
      .getByLabel("E-mail vinculado (opcional)")
      .fill("bruna@example.test");
    await page.getByLabel("Observação interna").fill("Turma de revisão");
    await button("Gerar convite de uso único").click();
    await button("Fechar").click();
    await page
      .locator(".record")
      .filter({ hasText: "bruna@example.test" })
      .getByRole("button", { name: "Revogar" })
      .click();
    await expect(page.getByRole("dialog")).toContainText("bruna@example.test");
    await button("Cancelar").click();
    await expect(page.locator(".record .danger")).toHaveCount(2);
    await page
      .locator(".record")
      .filter({ hasText: "bruna@example.test" })
      .getByRole("button", { name: "Revogar" })
      .click();
    await button("Revogar convite").click();
    await expect(page.locator(".record .danger")).toHaveCount(1);
    await shot("panel");
    await page.locator('.stat[data-tone="REVOKED"]').click();
    await expect(page.getByLabel("Status", { exact: true })).toHaveValue(
      "REVOKED",
    );
    await expect(page.locator(".record")).toHaveCount(1);
    await db.user.create({
      data: { name: "Bia Silva", email: "bia@example.test", verified: true },
    });
    await adminTab("Visão geral").click();
    await expect(page.getByText(/2 contas cadastradas/)).toBeVisible();
    await shot("admin-overview");
    await page.locator('.stat[data-tone="AVAILABLE"]').click();
    await expect(page.getByText("Sem vínculo")).toBeVisible();
    await page.getByLabel("Status", { exact: true }).selectOption("");
    await page.setViewportSize({ width: 360, height: 800 });
    await shot("admin-mobile");
    await button("Gerar token").click();
    await expect(button("Gerar convite de uso único")).toBeInViewport({
      ratio: 1,
    });
    await shot("admin-new");
    await button("Cancelar").click();
    await adminTab("Usuários").click();
    await expect(button("Bloquear")).toBeVisible();
    await shot("admin-users");
    await page.getByLabel("Buscar usuário").fill("bia");
    await expect(page.locator(".record")).toHaveCount(1);
    await button("Bloquear").click();
    await expect(page.getByRole("dialog")).toContainText("bia@example.test");
    await shot("admin-block");
    await button("Bloquear conta").click();
    await button("Reativar").click();
    await button("Reativar conta").click();
    await expect(button("Bloquear")).toBeVisible();
    await adminTab("Auditoria").click();
    await expect(page.getByText("Conta reativada")).toBeVisible();
    await shot("admin-audit");
    await page.getByLabel("Buscar evento").fill("revogado");
    await expect(page.locator(".event")).toHaveCount(1);
    await button("Minha conta").click();
    await page.getByRole("link", { name: "Espaço de estudo" }).click();
    await expect(page).toHaveURL(origin + "/app");
    await button("Minha conta").click();
    await page.getByRole("link", { name: "Administração" }).click();
    await expect(page).toHaveURL(origin + "/admin/convites");
    await button("Minha conta").click();
    await button("Sair da conta").click();
    await expect(button("Entrar")).toBeVisible();
    await page.setViewportSize({ width: 768, height: 1024 });
    await shot("tablet");
    await page.setViewportSize({ width: 360, height: 800 });
    await expect(page.locator(".intro")).toBeHidden();
    await shot("mobile");
    await page.goto(origin + "/confirmar");
    await expect(page).toHaveURL(origin + "/entrar");
    await page.getByText("Tenho um token de convite").click();
    const email = "ana@example.test";
    await field("token").fill(token);
    await field("name").fill("Ana Souza");
    await field("email").fill(email);
    await field("password").fill(secret);
    await field("terms").check();
    await expect(
      page.getByText("Já tenho um código de confirmação"),
    ).toHaveCount(0);
    await button("Criar conta").click();
    await expect(page).toHaveURL(origin + "/app");
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    assert.equal(user.verified, true);
    await expect(
      page.getByRole("heading", { name: "Revisão de hoje" }),
    ).toBeVisible();
    await expect(page.locator(".study-nav a")).toHaveText([
      "Hoje",
      "Agenda",
      "Calendário geral",
    ]);
    await expect(page.getByRole("link", { name: "Questões" })).toHaveCount(0);
    await page.goto(origin + "/app/questoes");
    await expect(page).toHaveURL(origin + "/app");
    await shot("today-first");
    await button("Ver cronograma").click();
    await expect(
      page.getByText("Trauma: Vias Aéreas", { exact: true }),
    ).toBeVisible();
    await page.getByText("Recorrência por área · 2025 e 2026").click();
    await page
      .getByLabel("Grande área")
      .selectOption({ label: "Cirurgia e Trauma" });
    await expect(
      page.getByRole("row", { name: "Trauma e queimaduras 4 6 10" }),
    ).toBeVisible();
    await shot("cronograma-mobile");
    await page
      .getByLabel("Bloco do cronograma")
      .selectOption({ label: "Bloco 31" });
    await expect(page.getByText(/Semana de revisão/)).toBeVisible();
    await button("Voltar").click();
    await button("Adicionar tema próprio").click();
    const title = page.getByLabel("Tema", { exact: true });
    const studiedOn = page.getByLabel("Data do estudo");
    const base = await studiedOn.inputValue();
    const afterDays = (days) =>
      new Date(Date.parse(base) + days * 86400000).toISOString().slice(0, 10);
    const fullDay = (date) =>
      new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "full",
        timeZone: "UTC",
      }).format(new Date(date));
    const hint = page.locator(".plan-hint");
    await page
      .getByLabel("Escolher da matriz 2027")
      .selectOption("Queimaduras");
    await expect(title).toHaveValue("Queimaduras");
    await expect(hint).toContainText(fullDay(afterDays(30)));
    await title.fill("Pneumonia");
    await expect(hint).toContainText(fullDay(afterDays(15)));
    await title.fill("Dengue");
    await expect(hint).toContainText(fullDay(afterDays(7)));
    await expect(hint).toContainText("Prioridade A");
    await shot("incidencia-mobile");
    await studiedOn.fill(afterDays(-2));
    await expect(hint).toContainText(fullDay(afterDays(5)));
    await title.fill("Eletrocardiograma");
    await expect(hint).toContainText(fullDay(afterDays(-1)));
    await page.getByLabel("Já estudei este tema").uncheck();
    await expect(page.getByLabel("Primeira revisão")).toHaveValue(base);
    await page.getByLabel("Área (opcional)").fill("Cardiologia");
    await page
      .getByLabel("Nota para conferir depois (opcional)")
      .fill("Relembrar como avaliar o ritmo.");
    await button("Programar revisão").click();
    await expect(button("Revisar agora")).toBeVisible();
    await expect(
      page.getByText("Eletrocardiograma", { exact: true }).last(),
    ).toBeVisible();
    await page.locator(".preferences summary").click();
    await page.getByLabel("Ordem da fila").selectOption("focused");
    await page.getByLabel("Data da prova (opcional)").fill("2027-09-01");
    await page.getByLabel("Erros recentes", { exact: true }).fill("6");
    await shot("pesos-mobile");
    await button("Salvar preferências").click();
    await expect(page.getByText(/Preferências salvas/)).toBeVisible();
    await page.reload();
    await expect(page.locator(".preferences summary")).toContainText(
      "Direcionado",
    );
    await expect(
      page.getByLabel("Erros recentes", { exact: true }),
    ).toHaveValue("6");
    await shot("dashboard");
    await button("Revisar agora").click();
    await expect(page.getByText("Relembrar como avaliar o ritmo.")).toHaveCount(
      0,
    );
    await button("Conferir minha nota").click();
    await expect(
      page.getByText("Relembrar como avaliar o ritmo."),
    ).toBeVisible();
    await expect(button("Lembrei")).toContainText("1 dia");
    await button("Lembrei").click();
    await expect(page.getByText(/Próxima revisão em/)).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Revisões em dia" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Ver na agenda" }).click();
    await expect(page).toHaveURL(origin + "/app/agenda");
    await expect(
      page.getByRole("heading", { name: "O que revisar neste dia" }),
    ).toBeVisible();
    await expect(
      page.getByText("Eletrocardiograma", { exact: true }),
    ).toBeVisible();
    await shot("agenda-mobile");
    const datePicker = page.getByLabel("Escolher dia da agenda");
    const nextDay = await datePicker.inputValue();
    const later = new Date(nextDay + "T12:00:00Z");
    later.setUTCDate(later.getUTCDate() + 5);
    const newDay = later.toISOString().slice(0, 10);
    await button("Editar Eletrocardiograma").click();
    await page.getByLabel("Próxima revisão").fill(newDay);
    await button("Salvar alterações").click();
    await expect(datePicker).toHaveValue(newDay);
    await page.getByRole("link", { name: "Hoje", exact: true }).click();
    await button("Adicionar tema").click();
    await title.fill("Dengue");
    await button("Registrar estudo").click();
    await expect(page.getByText(/Estudo registrado em/)).toContainText(
      fullDay(afterDays(7)),
    );
    await expect(page.locator(".completed")).toContainText("Dengue");
    await page.reload();
    await page.getByRole("link", { name: "Agenda", exact: true }).click();
    await expect(page.locator(".completed")).toContainText("Dengue");
    await datePicker.fill(afterDays(7));
    await expect(button("Editar Dengue")).toBeVisible();
    await expect(button("Estudei hoje · Dengue")).toHaveCount(0);
    await button("Adicionar tema").click();
    await title.fill("Queimaduras");
    await button("Programar revisão").click();
    await expect(button("Estudei hoje · Queimaduras")).toContainText("30 dias");
    await button("Estudei hoje · Queimaduras").click();
    await expect(datePicker).toHaveValue(base);
    await expect(page.locator(".completed")).toContainText("Queimaduras");
    await expect(page.getByText(/Estudo registrado em/)).toContainText(
      fullDay(afterDays(30)),
    );
    await shot("estudados-mobile");
    await expect(
      page.getByText("Nenhum tema programado para este dia."),
    ).toHaveCount(0);
    await page
      .getByRole("link", { name: "Calendário geral", exact: true })
      .click();
    await page.locator('[data-date="' + base + '"]').tap();
    await expect(page.getByRole("dialog")).toContainText("Queimaduras");
    await expect(page.getByRole("dialog")).toContainText("Estudado");
    await button("Abrir na agenda").click();
    await datePicker.fill(newDay);
    await expect(
      page.getByText("Eletrocardiograma", { exact: true }),
    ).toBeVisible();
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.getByRole("link", { name: "Hoje", exact: true }).click();
    await shot("hoje-desktop");
    await page.getByRole("link", { name: "Agenda", exact: true }).click();
    await shot("desktop");
    await button("Pausar Eletrocardiograma").click();
    await expect(page.getByText("Temas pausados (1)")).toBeVisible();
    await page.getByText("Temas pausados (1)").click();
    await button("Retomar tema").click();
    await expect(
      page.getByText("Eletrocardiograma", { exact: true }),
    ).toBeVisible();
    await button("Cronograma e recorrência").click();
    await page.getByLabel("Início do cronograma").fill("2031-01-06");
    await button("Dom").click();
    await shot("cronograma-desktop");
    await button("Usar cronograma").click();
    await expect(datePicker).toHaveValue("2031-01-06");
    await expect(
      page.getByText("Trauma: Vias Aéreas", { exact: true }),
    ).toBeVisible();
    await page.reload();
    await datePicker.fill("2031-01-06");
    await expect(
      page.getByText("Trauma: Vias Aéreas", { exact: true }),
    ).toBeVisible();
    await shot("cronograma-agenda");
    const calendar = page.getByRole("link", {
      name: "Calendário geral",
      exact: true,
    });
    const cube = (day) => page.locator('[data-date="' + day + '"]');
    const dialog = page.getByRole("dialog");
    await calendar.click();
    await expect(page).toHaveURL(origin + "/app/calendario");
    await expect(cube("2031-01-06")).toBeVisible();
    await expect(page.locator(".cube")).toHaveCount(31);
    await shot("calendario-mensal");
    await cube("2031-01-06").hover();
    await expect(dialog).toContainText("Trauma: Vias Aéreas");
    await expect(dialog).toHaveCSS("opacity", "1");
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: ".local/calendario-hover.png" });
    await expect(dialog).toBeVisible();
    await cube("2031-01-05").hover();
    await expect(dialog).toContainText("Nenhum tema programado");
    await page.mouse.move(0, 0);
    await expect(dialog).toBeHidden();
    await button("Mês anterior").click();
    await expect(cube("2030-12-31")).toBeVisible();
    await cube("2030-12-31").press("ArrowRight");
    await expect(cube("2031-01-01")).toBeFocused();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await button("Ano").click();
    await expect(page.locator(".cube")).toHaveCount(365);
    await shot("calendario-anual");
    await button("Próximo ano").click();
    await expect(page.locator(".cube")).toHaveCount(366);
    await button("Ano anterior").click();
    await cube("2031-01-06").hover();
    await expect(dialog).toContainText("Trauma: Vias Aéreas");
    await cube("2031-01-06").press("Enter");
    await expect(button("Fechar dia")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(cube("2031-01-06")).toBeFocused();
    await page.locator(".month-link").first().click();
    await expect(page.locator(".cube")).toHaveCount(31);
    await page.setViewportSize({ width: 360, height: 800 });
    await shot("calendario-mobile");
    await cube("2031-01-06").tap();
    await expect(dialog).toContainText("Trauma: Vias Aéreas");
    await shot("calendario-toque");
    await button("Abrir na agenda").click();
    await expect(datePicker).toHaveValue("2031-01-06");
    await calendar.click();
    await cube("2031-01-05").tap();
    await button("Adicionar tema neste dia").click();
    await expect(page.getByLabel("Primeira revisão")).toHaveValue("2031-01-05");
    await page.getByLabel("Tema", { exact: true }).fill("Revisão de teste");
    await button("Programar revisão").click();
    await expect(cube("2031-01-05")).toHaveAttribute("data-level", "1");
    await cube("2031-01-05").tap();
    await expect(dialog).toContainText("Revisão de teste");
    await button("Fechar dia").click();
    // A crowded day must scroll inside the preview, even in the last column.
    await db.flashcard.createMany({
      data: Array.from({ length: 12 }, (_, i) => ({
        userId: user.id,
        front: "Tema extra " + i,
        back: "",
        deck: "Medicina",
        due: new Date("2031-01-26T03:00:00Z"),
      })),
    });
    await page.goto(origin + "/app/agenda");
    await datePicker.fill("2031-01-26");
    await calendar.click();
    await expect(cube("2031-01-26")).toHaveAttribute("data-level", "3");
    await cube("2031-01-26").tap();
    await expect(dialog.locator(".item")).toHaveCount(12);
    await dialog.locator(".item").last().scrollIntoViewIfNeeded();
    await expect(dialog.locator(".item").last()).toBeInViewport();
    await expect(button("Abrir na agenda")).toBeInViewport();
    await button("Fechar dia").click();
    await page.setViewportSize({ width: 1024, height: 670 });
    await expect(page.locator(".study-nav")).toHaveCSS("position", "static");
    await cube("2031-01-26").hover();
    await expect(dialog).toHaveCSS("opacity", "1");
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await expect(button("Abrir na agenda")).toBeInViewport();
    await page.mouse.move(0, 0);
    await expect(dialog).toBeHidden();
    await button("Minha conta").click();
    await expect(button("Sair da conta")).toBeVisible();
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(
      "Falha em",
      page.url(),
      errors,
      await page.locator(".toast").allTextContents(),
    );
    throw e;
  } finally {
    await browser.close();
  }
});
