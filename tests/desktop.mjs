import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect } from "@playwright/test";
import project from "../package.json" with { type: "json" };

test("Electron offline: revisões, cronograma e bancos independentes", async (t) => {
  const base = mkdtempSync(join(tmpdir(), "medtrilha-test-"));
  t.after(() => rmSync(base, { recursive: true, force: true, maxRetries: 5 }));
  const executablePath =
    process.env.MEDTRILHA_EXE ||
    resolve("desktop/node_modules/electron/dist/electron.exe");
  const env = { ...process.env };
  for (const key of Object.keys(env))
    if (
      /^(ELECTRON_RUN_AS_NODE|DATABASE_URL|SUPABASE_|AUTH_MODE|OPENAI_)/.test(
        key,
      )
    )
      delete env[key];

  async function run(profile, exercise) {
    const data = join(base, profile);
    const application = await electron.launch({
      executablePath,
      env,
      timeout: 20000,
      args: [
        "--user-data-dir=" + data,
        "--host-resolver-rules=MAP * ~NOTFOUND",
        ...(process.env.MEDTRILHA_EXE ? [] : [resolve("desktop/build/app")]),
      ],
    });
    const external = [];
    try {
      const page = await application.firstWindow({ timeout: 15000 });
      page.setDefaultTimeout(6000);
      const context = page.context();
      context.on("request", (req) => {
        if (/^(https?|wss?):/.test(req.url())) external.push(req.url());
      });
      await context.setOffline(true);
      page.on("pageerror", (error) => console.error(error.message));
      page.on("console", (event) => {
        if (event.type() === "error") console.error(event.text().slice(0, 240));
      });
      const path = await application.evaluate(({ app }) =>
        app.getPath("userData"),
      );
      assert.equal(resolve(path), resolve(data));
      assert.equal(
        await application.evaluate(({ app }) => app.getName()),
        "MedTrilha",
      );
      assert.equal(
        await application.evaluate(({ app }) => app.getVersion()),
        project.version,
      );
      await page.waitForURL("medtrilha://app/app");
      await expect(
        page.getByRole("heading", { name: "Revisão de hoje" }),
      ).toBeVisible();
      assert.equal(await page.evaluate(() => navigator.onLine), false);
      await expect(page.getByText("Perfil local")).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Fechar MedTrilha" }),
      ).toBeVisible();
      const fullscreen = () =>
        application.evaluate(({ BrowserWindow, screen }) => {
          const [win] = BrowserWindow.getAllWindows();
          const bounds = win.getContentBounds();
          const display = screen.getDisplayMatching(bounds).bounds;
          return (
            win.isFullScreen() &&
            bounds.x === display.x &&
            bounds.y === display.y &&
            bounds.width === display.width &&
            bounds.height === display.height
          );
        });
      // Send the shortcut through Electron, where before-input-event runs.
      const toggle = () =>
        application.evaluate(({ BrowserWindow }) => {
          const [win] = BrowserWindow.getAllWindows();
          win.focus();
          win.webContents.sendInputEvent({ type: "keyDown", keyCode: "F11" });
          win.webContents.sendInputEvent({ type: "keyUp", keyCode: "F11" });
        });
      await expect.poll(fullscreen).toBe(true);
      await toggle();
      await expect
        .poll(() =>
          application.evaluate(({ BrowserWindow }) =>
            BrowserWindow.getAllWindows()[0].isFullScreen(),
          ),
        )
        .toBe(false);
      await toggle();
      await expect.poll(fullscreen).toBe(true);
      await expect(page.locator("input[type=email]")).toHaveCount(0);
      const button = (name) =>
        page.getByRole("button", { name, exact: true }).first();
      await exercise(page, button);
      assert.deepEqual(external, []);
    } finally {
      await application.close();
    }
  }
  await run("aluno A", async (page, button) => {
    await page.locator(".preferences summary").click();
    await page.getByLabel("Ordem da fila").selectOption("focused");
    await button("Salvar preferências").click();
    await expect(page.getByText(/Preferências salvas/)).toBeVisible();
    await button("Adicionar tema próprio").click();
    await page.getByLabel("Tema", { exact: true }).fill("Trauma abdominal");
    await expect(page.locator(".plan-hint")).toContainText("Prioridade A");
    await page.getByLabel("Já estudei este tema").uncheck();
    await page.getByLabel("Primeira revisão").fill("2020-01-01");
    await button("Programar revisão").click();
    await button("Revisar agora").click();
    await button("Concluí a tentativa").click();
    await expect(button("Lembrei")).toContainText("7 dias");
    await button("Lembrei").click();
    await expect(page.getByText(/Próxima revisão em/)).toBeVisible();
    await button("Adicionar tema").click();
    await page.getByLabel("Tema", { exact: true }).fill("Queimaduras");
    await button("Registrar estudo").click();
    await expect(page.locator(".completed")).toContainText("Queimaduras");
    await button("Cronograma e recorrência").click();
    await expect(page.getByText(/441 aulas em 48 blocos/)).toBeVisible();
    await page.getByLabel("Início do cronograma").fill("2031-01-06");
    await button("Usar cronograma").click();
    await expect(page.getByText(/Cronograma atualizado/)).toBeVisible();
    await page.getByRole("searchbox").fill("trauma de torax");
    await button("Estudei hoje · Trauma de Tórax").click();
    await expect(page.locator(".completed")).toContainText("Trauma de Tórax");
    await page
      .getByRole("link", { name: "Calendário geral", exact: true })
      .click();
    await expect(page.locator(".cube").first()).toBeVisible();
  });
  await run("aluno B", async (_page, button) => {
    await expect(button("Adicionar tema próprio")).toBeVisible();
  });
  await run("aluno A", async (page, button) => {
    await expect(
      page.getByRole("heading", { name: "Revisões em dia" }),
    ).toBeVisible();
    await expect(page.locator(".completed")).toContainText("Queimaduras");
    await button("Cronograma e recorrência").click();
    await expect(page.getByLabel("Início do cronograma")).toHaveValue(
      "2031-01-06",
    );
    await button("Redistribuir aulas").click();
    await expect(page.locator(".preferences summary")).toContainText(
      "Direcionado",
    );
    await expect(page.getByText(/Cronograma atualizado/)).toBeVisible();
  });
  const db = new DatabaseSync(join(base, "aluno A", "dados", "medtrilha.db"), {
    readOnly: true,
  });
  try {
    assert.equal(db.prepare("SELECT count(*) AS n FROM cards").get().n, 443);
    assert.equal(db.prepare("SELECT count(*) AS n FROM ratings").get().n, 3);
    assert.equal(
      db
        .prepare("SELECT interval FROM ratings WHERE rule='residencia-2027:A'")
        .get().interval,
      7,
    );
    assert.equal(
      db.prepare("PRAGMA integrity_check").get().integrity_check,
      "ok",
    );
  } finally {
    db.close();
  }
});
