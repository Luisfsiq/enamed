import { catalog } from "./catalog";
import { db } from "./core";
import { areas } from "./learning";
const source =
  "https://download.inep.gov.br/enamed/edital_71_de_28_de_maio_de_2026.pdf";
async function seed() {
  await catalog(source);
  await db.examEdition.upsert({
    where: {
      year_stage_version: { year: 2026, stage: "Prova teórica", version: 1 },
    },
    create: {
      year: 2026,
      stage: "Prova teórica",
      items: 100,
      choices: 4,
      duration: 300,
      matrix: "Portaria Inep 478/2025",
      status: "PUBLISHED",
      source,
    },
    update: {},
  });
  // Exercícios de aritmética. A área indica apenas o cenário fictício.
  for (const [i, area] of areas.entries()) {
    const n = [60, 80, 40, 100, 120, 160, 200][i];
    const p = [25, 50, 75, 20, 10, 25, 50][i];
    const options = ["10%", "20%", "25%", "50%", "75%"].filter(
      (x) => x !== (p === 75 ? "10%" : "75%"),
    );
    const items = [
      {
        topic: "Leitura de proporções",
        prompt:
          "Em um encontro de " +
          area +
          ", " +
          n +
          " estudantes participaram de uma atividade. Desses, " +
          (n * p) / 100 +
          " concluíram a atividade antes do intervalo. Que percentual do grupo terminou antes do intervalo?",
        options,
        correct: options.indexOf(p + "%"),
        explanation:
          "Divida " +
          (n * p) / 100 +
          " por " +
          n +
          " e multiplique por 100. O resultado é " +
          p +
          "%.",
      },
      {
        topic: "Média aritmética",
        prompt:
          "O grupo de " +
          area +
          " registrou " +
          (n - 10) +
          ", " +
          n +
          " e " +
          (n + 10) +
          " minutos de estudo em três dias. Qual foi a média diária em minutos?",
        options: [n - 10, n, n + 5, n + 10].map(String),
        correct: 1,
        explanation:
          "A soma é " +
          3 * n +
          " minutos. Dividida pelos três dias, a média é " +
          n +
          " minutos.",
      },
    ];
    for (const [j, q] of items.entries()) {
      const id =
        "00000000-0000-4000-8000-" + String(i * 2 + j + 1).padStart(12, "0");
      await db.question.upsert({
        where: { id },
        create: {
          id,
          area,
          ...q,
          source: "Exercício aritmético autoral com dados fictícios",
          demo: true,
          status: "DEMO",
        },
        update: {},
      });
    }
  }
}
seed().finally(() => db.$disconnect());
