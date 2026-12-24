// Estratégia de estudo para as provas de 2027, seções 3 e 4.
// Cada linha começa pelo nome selecionável e pode incluir subtemas e títulos
// equivalentes. A classificação não depende das contagens do Extensivo.
export const levels = {
  A: { weight: 3, first: 7, returns: [7, 10, 14] },
  B: { weight: 2, first: 15, returns: [15, 22, 30] },
  C: { weight: 1, first: 30, returns: [30, 45, 60] },
} as const;
export type Priority = keyof typeof levels;

function group(area: string, entries: Record<Priority, string[][]>) {
  return (Object.keys(entries) as Priority[]).flatMap((priority) =>
    entries[priority].map(([title, ...aliases]) => ({
      plan: { area, title, priority, ...levels[priority] },
      aliases,
    })),
  );
}

export const matrix = [
  ...group("Clínica Médica", {
    A: [
      [
        "Cardiologia: HAS, insuficiência cardíaca, DAC e síndrome coronariana aguda",
        "Cardiologia",
        "HAS",
        "Hipertensão arterial",
        "Hipertensão arterial sistêmica",
        "Hipertensão Arterial Sistêmica (HAS)",
        "HAS: Ambulatorial e Emergências",
        "IC",
        "Insuficiência cardíaca",
        "DAC",
        "Doença arterial coronariana",
        "Síndrome coronariana aguda",
        "SCA",
        "Dor torácica coronariana",
        "Dor torácica e síndromes coronarianas",
        "Cardiologia: IC, HAS e arritmias",
      ],
      [
        "Distúrbios hidroeletrolíticos",
        "Distúrbios do sódio",
        "Distúrbios do potássio",
      ],
      [
        "Gasometria arterial e equilíbrio ácido-base",
        "Gasometria",
        "Gasometria arterial",
        "Equilíbrio ácido-base",
        "Nefrologia e equilíbrio ácido-base",
      ],
      [
        "Nefrologia: lesão renal aguda e doença renal crônica",
        "Nefrologia",
        "Lesão renal aguda",
        "LRA",
        "Injúria renal",
        "Doença renal crônica",
        "DRC",
        "Doença Renal Crônica e Lesão Renal Aguda",
      ],
      [
        "Infectologia: dengue, Zika e chikungunya",
        "Infectologia",
        "Arboviroses",
        "Dengue",
        "Zika",
        "Chikungunya",
      ],
    ],
    B: [
      [
        "Diabetes mellitus e complicações",
        "Diabetes",
        "Diabetes mellitus",
        "Diabetes e urgências hiperglicêmicas",
        "Cetoacidose diabética",
      ],
      [
        "Hematologia: anemias e leucemias",
        "Hematologia",
        "Anemia",
        "Anemias",
        "Leucemia",
        "Leucemias",
        "Anemias hipoproliferativas I",
        "Anemias hipoproliferativas II",
        "Anemias hemolíticas",
      ],
      [
        "Pneumologia: asma, DPOC e pneumonia",
        "Pneumologia",
        "Asma",
        "DPOC",
        "Pneumonia",
        "Pneumonia e doenças pleurais",
        "Pneumonia: Adquirida na Comunidade",
        "Espirometria e Asma",
        "Doença Pulmonar Obstrutiva Crônica (DPOC)",
      ],
      [
        "Neurologia: AVC, cefaleia e convulsões",
        "Neurologia",
        "AVC",
        "Cefaleia",
        "Cefaleias",
        "Convulsão",
        "Convulsões",
        "Neurologia: AVC, Parkinson e cefaleias",
        "Neurovascular I: AIT e AVCi",
        "Neurovascular II: HSA e AVCh",
      ],
      [
        "Endocrinologia: tireoide e suprarrenal",
        "Endocrinologia",
        "Tireoide",
        "Suprarrenal",
        "Adrenal",
        "Doenças da tireoide",
        "Hipotireoidismo",
        "Fisiologia da Tireoide e Hipotireoidismo",
        "Hipertireoidismo e Tireoidite",
      ],
      [
        "Gastroenterologia e hepatopatias",
        "Gastroenterologia",
        "Hepatopatias",
        "Gastroenterologia e hepatologia",
        "Cirrose Hepática I",
        "Cirrose Hepática II",
      ],
    ],
    C: [
      [
        "Reumatologia",
        "Osteoartrite",
        "Fibromialgia",
        "Artrite reumatoide",
        "Lúpus eritematoso sistêmico",
        "Vasculites",
        "Espondiloartrites",
      ],
      [
        "Geriatria",
        "Geriatria: osteoporose e polifarmácia",
        "Avaliação geriátrica ampla",
        "Grandes síndromes geriátricas",
        "Iatrogenia no idoso",
        "Depressão no idoso",
      ],
    ],
  }),
  ...group("Cirurgia", {
    A: [
      [
        "Pré e pós-operatório",
        "Pré-operatório",
        "Pós-operatório",
        "Perioperatório",
        "Pós-operatório e complicações",
        "REMIT e pós-operatório",
        "Perioperatório: Complicações gerais",
      ],
      [
        "Abdome agudo",
        "Abdome agudo e coloproctologia",
        "Abdome agudo: introdução",
        "Abdome Agudo Perfurativo, Vascular e Hemorrágico",
      ],
      [
        "Trauma abdominal",
        "Trauma Abdominal - Vísceras Parenquimatosas",
        "Trauma Abdominal - Demais Órgãos",
      ],
      [
        "Anestesia e anestésicos locais",
        "Anestesia",
        "Anestésicos locais",
        "Anestesia geral",
        "Anestesiologia",
        "Anestésicos locais e anestesia regional",
      ],
      ["Gasometria no paciente cirúrgico", "Gasometria cirúrgica"],
    ],
    B: [
      [
        "Cicatrização e feridas",
        "Cicatrização",
        "Feridas",
        "Cicatrização e Lesões por Pressão",
      ],
      [
        "Doenças das vias biliares",
        "Vias biliares",
        "Doenças da vesícula biliar",
        "Urgências da vesícula biliar",
      ],
      [
        "Hérnias",
        "Hérnia",
        "Hérnia inguinal",
        "Anatomia da Parede Abdominal e Hérnia Inguinal",
        "Outras hérnias",
        "Hérnias Incisionais e Fechamento de Parede",
      ],
      ["Obstrução intestinal", "Abdome agudo obstrutivo"],
      ["Hemorragia digestiva"],
      ["Pancreatite", "Pancreatite aguda", "Pancreatite crônica"],
      ["Trauma torácico", "Trauma de tórax"],
      [
        "TCE",
        "Trauma cranioencefálico",
        "Traumatismo cranioencefálico",
        "Traumatismo Cranioencefálico e Hipertensão Intracraniana",
      ],
      ["Trauma vascular"],
    ],
    C: [
      ["Queimaduras", "Queimadura"],
      [
        "Urologia: escroto agudo e torção testicular",
        "Escroto agudo",
        "Torção testicular",
      ],
    ],
  }),
  ...group("Ginecologia e Obstetrícia", {
    A: [
      [
        "Pré-natal",
        "Pré natal",
        "Assistência ao pré-natal",
        "Assistência ao Pré-Natal na APS",
        "Pré-natal: sorologias, anemia e risco",
      ],
      [
        "Assistência ao parto",
        "Parto",
        "Mecanismo e Assistência ao Parto - Parte 1",
        "Mecanismo e Assistência ao Parto - Parte 2",
      ],
      ["Fisiologia menstrual", "Ciclo menstrual"],
      [
        "Anticoncepção e planejamento familiar",
        "Anticoncepção",
        "Planejamento familiar",
        "Contracepção",
        "Contracepção e planejamento familiar",
      ],
      [
        "HPV e câncer do colo uterino",
        "HPV",
        "Câncer do colo uterino",
        "Rastreamento do câncer do colo uterino",
        "Câncer de Colo de Útero - Diagnóstico e Tratamento",
      ],
      ["IST e sífilis", "IST", "ISTs", "Sífilis"],
    ],
    B: [
      [
        "Síndromes hipertensivas da gestação",
        "Síndromes hipertensivas na gestação",
        "Pré-eclâmpsia",
      ],
      ["Diabetes gestacional", "Diabetes na gestação"],
      ["Hemorragias da primeira metade da gestação"],
      ["Abortamento"],
      ["Gestação ectópica"],
      [
        "DIP",
        "Doença inflamatória pélvica",
        "Doença inflamatória pélvica aguda",
      ],
      [
        "Ruptura prematura de membranas (RPM)",
        "RPM",
        "Ruptura prematura de membranas",
        "Rotura prematura de membranas",
        "Rotura prematura de membranas ovulares",
      ],
    ],
    C: [["Climatério", "Síndrome climatérica"]],
  }),
  ...group("Pediatria", {
    A: [
      ["Imunizações", "Imunização", "Vacinação", "Vacinas"],
      ["Infectologia pediátrica"],
      [
        "Pneumonia e infecções respiratórias",
        "Pneumonia pediátrica",
        "Pneumonia na infância",
        "Infecções respiratórias na infância",
        "Infecções respiratórias",
        "Pneumonias",
        "Infecções de Vias Aéreas Superiores (IVAS)",
      ],
      ["Diarreia aguda e desidratação", "Diarreia aguda", "Desidratação"],
      [
        "Puericultura e desenvolvimento",
        "Puericultura",
        "Desenvolvimento infantil",
        "Crescimento e desenvolvimento",
      ],
    ],
    B: [
      [
        "Aleitamento materno e alimentação infantil",
        "Aleitamento materno",
        "Alimentação infantil",
      ],
      [
        "Neonatologia e reanimação neonatal",
        "Neonatologia",
        "Reanimação neonatal",
        "Triagens neonatais",
        "Outras doenças neonatais",
        "Distúrbios metabólicos neonatais",
      ],
      ["Doenças exantemáticas", "Exantemas e infecções virais"],
      [
        "Asma e bronquiolite",
        "Asma na infância",
        "Bronquiolite",
        "Bronquiolite e coqueluche",
      ],
      [
        "Sepse e emergências pediátricas",
        "Sepse pediátrica",
        "Emergências pediátricas",
        "Sepse neonatal",
        "Suporte Avançado de Vida em Pediatria (PALS)",
      ],
      ["Cardiopatias congênitas"],
      [
        "Crescimento e desenvolvimento puberal",
        "Puberdade",
        "Desenvolvimento puberal",
        "Crescimento e baixa estatura",
      ],
    ],
    C: [
      [
        "Maus-tratos e violência infantil",
        "Maus-tratos",
        "Violência infantil",
        "Violência Contra a Criança e o Adolescente",
      ],
    ],
  }),
  ...group("Medicina Preventiva / Saúde Coletiva", {
    A: [
      [
        "SUS: princípios, diretrizes e organização",
        "SUS",
        "Princípios do SUS",
        "Diretrizes do SUS",
        "Organização do SUS",
        "Atenção primária e organização do SUS",
      ],
      [
        "APS",
        "Atenção primária",
        "Atenção primária à saúde",
        "Estratégia da Saúde da Família",
        "Financiamento da APS",
        "Ferramentas da APS/ESF",
      ],
      [
        "Epidemiologia e tipos de estudo",
        "Epidemiologia",
        "Tipos de estudo",
        "Epidemiologia e testes diagnósticos",
        "Estudos transversais",
        "Ensaios clínicos",
        "Ensaios clínicos II",
      ],
      [
        "MBE",
        "Medicina baseada em evidências",
        "Revisão sistemática e metanálise",
      ],
      [
        "Testes diagnósticos: sensibilidade, especificidade, VPP e VPN",
        "Testes diagnósticos",
        "Sensibilidade",
        "Especificidade",
        "VPP",
        "VPN",
        "Revisando testes diagnósticos",
      ],
      ["Rastreamento", "Rastreamentos", "Promoção da saúde e rastreamento"],
      ["Indicadores de saúde"],
      ["Níveis de prevenção"],
      [
        "Ética médica e Código de Ética",
        "Ética médica",
        "Código de ética",
        "Código de ética médica",
        "Ética, sigilo e comunicação",
        "Ética em pediatria",
        "Ética em pediatria - Parte 2",
      ],
    ],
    B: [
      [
        "Vigilância epidemiológica",
        "Vigilância em saúde",
        "Vigilância em saúde e saúde do trabalhador",
      ],
      [
        "Saúde do trabalhador",
        "Acidente de trabalho",
        "Saúde do Trabalhador: Dermatoses",
      ],
      ["Declaração de óbito", "Declaração de Óbito, Atestados e Laudos"],
      [
        "Redes de atenção à saúde",
        "Redes de Atenção à Saúde e Níveis de Atenção",
      ],
    ],
    C: [],
  }),
];
export type ReviewPlan = (typeof matrix)[number]["plan"];

export function normalize(title: string) {
  return title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
const byTitle = new Map<string, ReviewPlan>();
for (const { plan, aliases } of matrix) {
  for (const title of [plan.title, ...aliases])
    byTitle.set(normalize(title), plan);
}

export function reviewPlan(title: string, area = "") {
  const key = normalize(title);
  if (normalize(area) === "pediatria") {
    if (key === "pneumonia") return byTitle.get("pneumonia pediatrica");
    if (key === "asma") return byTitle.get("asma na infancia");
    if (key === "sepse") return byTitle.get("sepse pediatrica");
  }
  return byTitle.get(key);
}
