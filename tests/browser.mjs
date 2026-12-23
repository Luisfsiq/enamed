import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { fixture, officialExample } from "./fixture.mjs";
test("proprietário, convite e jornada do estudante em 360 px", async (t) => {
  const { origin, owner, otp, secret, code, db } = await fixture(t, 3272);
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    headless: true,
  });
  const context = await browser.newContext({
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
    await page.screenshot({ path: ".local/" + name + ".png", fullPage: true });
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
    await shot("panel");
    await page.goto(origin + "/admin/conteudo");
    await expect(page.locator("summary")).toHaveCount(7);
    await page.locator("summary").first().click();
    await expect(button("Registrar revisão")).toBeVisible();
    await shot("editorial");
    await db.question.create({
      data: {
        area: "Pediatria",
        topic: "Teste de importação",
        prompt: "Exemplo",
        options: ["A", "B", "C", "D"],
        correct: null,
        keyStatus: "PENDING",
        exam: "Prova de teste",
        number1: 9,
        explanation: "Sem gabarito",
        source: "https://example.org/prova",
      },
    });
    await page.reload();
    await page
      .getByLabel("Prova", { exact: true })
      .selectOption("Prova de teste");
    await page.getByLabel("Área de estudo").selectOption("Pediatria");
    await page
      .getByLabel("Gabarito", { exact: true })
      .first()
      .selectOption("PENDING");
    await expect(page.locator("summary")).toHaveCount(1);
    await page.locator("summary").click();
    await expect(page.getByText(/publicação está bloqueada/)).toBeVisible();
    await expect(button("Registrar revisão")).toHaveCount(0);
    await button("Sair da conta").click();
    await expect(button("Entrar")).toBeVisible();
    await page.setViewportSize({ width: 768, height: 1024 });
    await shot("tablet");
    await page.setViewportSize({ width: 360, height: 800 });
    await expect(page.locator(".intro")).toBeHidden();
    await shot("mobile");
    await page.getByText("Tenho um token de convite").click();
    const email = "ana@example.test";
    await field("token").fill(token);
    await field("name").fill("Ana Souza");
    await field("email").fill(email);
    await field("password").fill(secret);
    await field("terms").check();
    await button("Criar conta").click();
    await expect(button("Confirmar e-mail")).toBeVisible();
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    await field("code").fill(code(user.id));
    await button("Confirmar e-mail").click();
    await expect(button("Entrar")).toBeVisible();
    await field("password").fill(secret);
    await button("Entrar").click();
    await page.locator('input[name="batch"]').fill("5");
    await button("Gerar plano de 7 dias").click();
    await expect(page.getByText("Comece sua primeira revisão")).toBeVisible();
    await expect(page.getByText("Blocos de 5")).toBeVisible();
    await shot("today-first");
    await page.goto(origin + "/app/plano");
    await expect(page.getByText("Agenda de estudos")).toBeVisible();
    await shot("plan");
    const official = await db.question.create({ data: officialExample });
    await db.question.update({
      where: { id: official.id },
      data: { status: "PUBLISHED", inepOfficial: true },
    });
    await page.getByRole("link", { name: "Questões" }).last().click();
    await page.locator('select[name="catalog"]').selectOption("inep");
    await expect(page.getByText("1 questão(ões) disponíveis.")).toBeVisible();
    await button("Iniciar treino").click();
    await page.locator(".option").first().waitFor();
    await expect(
      page.getByText(/Inep · sem revisão adicional da MedTrilha/),
    ).toBeVisible();
    await page.keyboard.press("a");
    await button("Confirmar resposta").click();
    await expect(page.getByText(/Gabarito/)).toBeVisible();
    await shot("question");
    await button("Encerrar sessão").click();
    await expect(page.getByText("Acertos / total")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Acertos / total")).toBeVisible();
    await expect(page.getByText(/Revisão agendada ao encerrar/)).toBeVisible();
    await db.review.updateMany({
      where: { userId: user.id },
      data: { due: new Date(Date.now() - 86400000) },
    });
    await page.goto(origin + "/admin/convites");
    await expect(page).toHaveURL(origin + "/app");
    await expect(page.getByText("Questões respondidas")).toBeVisible();
    await expect(button("Revisar 1 questão")).toBeVisible();
    await shot("dashboard");
    await page.setViewportSize({ width: 1366, height: 768 });
    await shot("desktop");
    await button("Revisar 1 questão").click();
    await page.locator(".option").nth(1).click();
    await button("Confirmar resposta").click();
    await expect(page.getByText(/volta em 10 minutos/)).toBeVisible();
    await button("Encerrar sessão").click();
    await page.getByText("Continuar revisões →").click();
    await expect(page.getByText("Revisões em dia")).toBeVisible();
    await button("Todas as datas").click();
    await expect(
      page.getByText(officialExample.topic, { exact: true }),
    ).toBeVisible();
    await page.getByLabel("Tipo de revisão").selectOption("card");
    await expect(page.getByText("Sem revisões nesta seleção.")).toBeVisible();
    await page.goto(origin + "/app/simulados");
    await button("Iniciar simulado").click();
    await page.locator(".option").nth(2).click();
    await expect(page.getByText(/Resposta salva/)).toBeVisible();
    await page.reload();
    await expect(page.locator(".option").nth(2)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByText(/Gabarito/)).toHaveCount(0);
    await button("Encerrar sessão").click();
    await expect(page.getByText(/Gabarito/)).toBeVisible();
    await page.goto(origin + "/app/aulas");
    await expect(page.locator(".tile")).toHaveCount(3);
    await shot("lessons");
    await page.setViewportSize({ width: 360, height: 800 });
    await shot("lessons-mobile");
    await page.locator(".tile").first().click();
    await page.getByLabel("Anotação pessoal").fill("Minha anotação");
    await page.getByLabel("Aula concluída").check();
    await button("Salvar progresso").click();
    await expect(page.getByText("Progresso e anotação salvos.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Anotação pessoal")).toHaveValue(
      "Minha anotação",
    );
    await button("Criar flashcard").click();
    await button("Salvar cartão").click();
    await expect(page.getByText("Cartão salvo.")).toBeVisible();
    await page.goto(origin + "/app");
    await page
      .getByRole("link", { name: "Revisar flashcards", exact: true })
      .click();
    await button("Mostrar resposta").click();
    await expect(button("Bom")).toContainText("1 dia");
    await shot("cards");
    await button("Bom").click();
    await expect(page.getByText("Revisões em dia")).toBeVisible();
    await page.goto(origin + "/app/revisoes");
    await page.locator(".week button").nth(1).click();
    await expect(page.locator(".agenda .violet")).toHaveCount(1);
    await shot("agenda-mobile");
    await page.goto(origin + "/app/desempenho");
    await page.getByRole("link", { name: "Ver resultado" }).last().click();
    await button("Criar flashcard da questão").click();
    await page
      .getByLabel("Pergunta de revisão")
      .fill("O que preciso recordar?");
    await page
      .getByLabel("Resposta nas suas palavras")
      .fill("Resposta de teste");
    await button("Adicionar à fila de hoje").click();
    await expect(
      page.getByText("Flashcard adicionado à fila de hoje."),
    ).toBeVisible();
    await page.goto(origin + "/app");
    await expect(page.getByText("O que preciso recordar?")).toBeVisible();
    await page.goto(origin + "/app/tutor");
    await button("Consultar tutor").click();
    await expect(page.getByText("Consultas recentes")).toBeVisible();
    await shot("tutor");
    await button("Limpar histórico").click();
    await expect(page.getByText("Consultas recentes")).toHaveCount(0);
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
