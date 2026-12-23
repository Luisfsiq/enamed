"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.references = void 0;
exports.catalog = catalog;
const core_1 = require("./core");
const learning_1 = require("./learning");
// Somente rascunhos. A inclusão de um endereço na biblioteca não constitui revisão científica.
exports.references = [
    {
        title: "Reconhecimento do AVC",
        source: "https://www.gov.br/saude/pt-br/assuntos/saude-de-a-a-z/a/avc",
        sourceName: "Ministério da Saúde · AVC",
        n: 0,
    },
    {
        title: "Pausas de segurança na cirurgia",
        source: "https://www.gov.br/hubrasil/pt-br/hospitais-universitarios/regiao-sul/hu-furg/governanca/comissoes-internas/nucleo-de-seguranca-do-paciente/como-posso-contribuir-para-aumentar-a-seguranca-do-paciente.pdf",
        sourceName: "HU-FURG · Segurança do paciente",
        n: 1,
    },
    {
        title: "Captação precoce no pré-natal",
        source: "https://www.gov.br/mulheres/pt-br/central-de-conteudos/noticias/2026/agosto-defeso-eleitoral/pre-natal-cuidados-desde-as-primeiras-semanas-tornam-a-gestacao-mais-segura",
        sourceName: "Ministério das Mulheres · Pré-natal",
        n: 2,
    },
    {
        title: "Aleitamento exclusivo",
        source: "https://www.gov.br/saude/pt-br/assuntos/saude-de-a-a-z/a/aleitamento-materno",
        sourceName: "Ministério da Saúde · Aleitamento materno",
        n: 3,
    },
    {
        title: "Tosse e investigação de tuberculose",
        source: "https://www.gov.br/aids/pt-br/assuntos/tuberculose",
        sourceName: "Ministério da Saúde · Tuberculose",
        n: 4,
    },
    {
        title: "Acolhimento na rede psicossocial",
        source: "https://www.gov.br/saude/pt-br/composicao/saes/desmad/raps/caps",
        sourceName: "Ministério da Saúde · CAPS",
        n: 5,
    },
    {
        title: "Dengue e sinais de alarme",
        source: "https://www.gov.br/saude/pt-br/assuntos/noticias/2024/abril/entenda-o-que-e-a-dengue-grave-e-como-e-o-tratamento/",
        sourceName: "Ministério da Saúde · Dengue",
        n: 6,
    },
];
const drafts = [
    {
        title: "Reconhecimento do AVC",
        objective: "Reconhecer sinais neurológicos de início súbito.",
        body: "Uma alteração súbita na fala junto com perda de força de um lado do corpo exige atenção imediata. Registre quando a pessoa foi vista bem pela última vez e acione o atendimento de urgência.",
        prompt: "Na recepção da UBS, uma pessoa passa a falar com dificuldade e perde a força no braço direito. Qual deve ser a prioridade da equipe?",
        options: [
            "Agendar consulta de rotina",
            "Acionar imediatamente a rede de urgência por suspeita de AVC",
            "Esperar a consulta de retorno",
            "Orientar um diário de sintomas",
        ],
        correct: 1,
        explanation: "A instalação súbita de déficits focais é um alerta. As demais opções atrasam a avaliação urgente.",
    },
    {
        title: "Pausas de segurança na cirurgia",
        objective: "Ordenar os momentos de verificação da cirurgia segura.",
        body: "A equipe confere os dados em três momentos. Primeiro, antes da anestesia. Depois, antes de iniciar a incisão. Por fim, antes de o paciente sair da sala. Cada pausa verifica riscos daquela etapa.",
        prompt: "A equipe já fez a verificação antes da indução anestésica. Quando deve ocorrer a próxima pausa da lista de cirurgia segura?",
        options: [
            "Na alta hospitalar",
            "Na recuperação pós-anestésica",
            "Antes da incisão",
            "Após a saída da sala",
        ],
        correct: 2,
        explanation: "A segunda pausa antecede a incisão. As outras etapas propostas já acontecem depois do procedimento.",
    },
    {
        title: "Captação precoce no pré-natal",
        objective: "Reconhecer a oportunidade de início do acompanhamento.",
        body: "O primeiro contato com a atenção primária permite organizar o acompanhamento da gestação. Procura-se iniciar o pré-natal ainda no primeiro trimestre, preferencialmente até a 12ª semana.",
        prompt: "Uma gestante de oito semanas procura a UBS para iniciar o pré-natal. Qual proposta favorece a captação precoce?",
        options: [
            "Iniciar o acompanhamento agora",
            "Esperar o segundo trimestre",
            "Aguardar os movimentos fetais",
            "Iniciar após a 28ª semana",
        ],
        correct: 0,
        explanation: "A oportunidade já existe na primeira procura. Adiar o início ultrapassaria o período preferencial.",
    },
    {
        title: "Aleitamento exclusivo",
        objective: "Distinguir aleitamento exclusivo de alimentação complementar.",
        body: "Durante os primeiros seis meses, o leite materno atende às necessidades de alimentação e hidratação do lactente saudável em aleitamento exclusivo. A introdução de outros alimentos depois desse período pode coexistir com a amamentação.",
        prompt: "A família de um lactente saudável de três meses, em aleitamento materno exclusivo, pergunta sobre os dias quentes. Qual orientação mantém a exclusividade?",
        options: [
            "Oferecer água entre mamadas",
            "Introduzir chá sem açúcar",
            "Oferecer suco diluído",
            "Manter o leite materno sem outros líquidos",
        ],
        correct: 3,
        explanation: "A oferta rotineira de água, chá ou suco interrompe a exclusividade. O calor não exige esses complementos no cenário descrito.",
    },
    {
        title: "Tosse e investigação de tuberculose",
        objective: "Identificar quando investigar a tosse na população geral.",
        body: "Na população geral, uma tosse que chega a três semanas merece investigação para tuberculose, com ou sem expectoração. Em grupos específicos, o tempo exigido pode ser menor. Suspeita clínica não equivale a diagnóstico confirmado.",
        prompt: "Um adulto da população geral relata tosse seca há quatro semanas, sem febre. Qual interpretação é adequada?",
        options: [
            "A ausência de catarro exclui tuberculose",
            "Cabe investigar tuberculose",
            "A duração confirma o diagnóstico",
            "Só há indicação de investigação se houver febre",
        ],
        correct: 1,
        explanation: "A duração justifica investigar mesmo a tosse seca isolada. O sintoma não confirma a doença, nem exige febre associada.",
    },
    {
        title: "Acolhimento na rede psicossocial",
        objective: "Compreender o acesso comunitário aos CAPS.",
        body: "O primeiro acolhimento no CAPS pode ser solicitado diretamente ao serviço. Encaminhamentos também são possíveis. A equipe avalia a necessidade e articula o cuidado com outros pontos da rede.",
        prompt: "Em uma reunião comunitária, uma pessoa pergunta se pode procurar o CAPS do território por iniciativa própria. Qual resposta descreve o primeiro acolhimento?",
        options: [
            "Exige internação anterior",
            "Depende de encaminhamento judicial",
            "Pode ocorrer por demanda espontânea",
            "Exige consulta particular prévia",
        ],
        correct: 2,
        explanation: "O CAPS admite procura direta. Não há exigência de internação, decisão judicial ou consulta particular para o acolhimento inicial.",
    },
    {
        title: "Dengue e sinais de alarme",
        objective: "Reconhecer piora clínica durante a redução da febre.",
        body: "A queda da febre nem sempre significa recuperação na dengue. Dor abdominal forte e persistente ou vômitos repetidos nesse período são sinais de alarme que requerem avaliação imediata.",
        prompt: "Em atividade de vigilância, a equipe revisa casos suspeitos de dengue na fase de queda da febre. Qual achado é um sinal de alarme?",
        options: [
            "Dor abdominal intensa e contínua",
            "Melhora progressiva do apetite",
            "Retorno da disposição",
            "Redução isolada da febre",
        ],
        correct: 0,
        explanation: "A dor persistente e intensa exige avaliação imediata. A redução da febre isoladamente não permite concluir que houve recuperação.",
    },
];
const guides = [
    {
        title: "Proporções e denominadores",
        objective: "Escolher o denominador correto para uma porcentagem.",
        body: "Antes de calcular, identifique o grupo ao qual a pergunta se refere. A razão compara uma parte a esse grupo. Multiplique o resultado por 100 para obter a porcentagem.\n\nExemplo. De 80 estudantes, 20 revisaram um tema. Como a base é a turma, a conta é 20 ÷ 80 × 100 = 25%. Se a pergunta se restringisse a um subgrupo de 40 que inclui os mesmos 20, a resposta seria 50%.\n\nPratique. Se 12 dos 60 participantes concluíram uma tarefa, qual é a proporção? Confira dividindo 12 por 60. O resultado é 0,2 ou 20%.",
    },
    {
        title: "Média aritmética e valores extremos",
        objective: "Calcular a média e explicar sua sensibilidade a valores altos.",
        body: "Some todos os valores e divida pelo número de observações. Inclua dias com zero quando fazem parte do período observado. Um dia sem registro não equivale necessariamente a zero.\n\nExemplo. Uma semana teve três sessões de 20, 30 e 40 minutos. A soma de 90 minutos dividida por três resulta em 30 minutos.\n\nPratique. Substitua a última sessão por outra de 100 minutos. A média passa para 50 minutos, embora duas sessões permaneçam abaixo disso. Explique por que a média sozinha não descreve toda a distribuição.",
    },
    {
        title: "Tempo de prova e revisão",
        objective: "Planejar a resolução de um bloco cronometrado.",
        body: "Use como referência o edital de 2026, itens 3.1.1.1 e 3.1.1.1.1. Para 100 itens em 300 minutos, a média bruta é de três minutos por item. Essa média inclui leitura, marcação e revisão.\n\nExemplo. Se você reservar 40 minutos para conferência e preenchimento, restam 260 minutos para resolver os itens. A divisão por 100 resulta em 2 minutos e 36 segundos por item. Trata-se de uma estratégia de treino.\n\nPratique. Para dez itens em 30 minutos, reserve quatro minutos no fim. Observe em quais enunciados seu ritmo desacelera e ajuste a próxima sessão.",
    },
];
async function catalog(exam) {
    for (const { n, source, sourceName } of exports.references) {
        const { title, objective, body, ...question } = drafts[n];
        const area = learning_1.areas[n];
        const id = "20000000-0000-4000-8000-00000000000" + n;
        await core_1.db.lesson.upsert({
            where: { id },
            create: { id, area, title, objective, body, source, sourceName },
            update: {},
        });
        const qid = "30000000-0000-4000-8000-00000000000" + n;
        await core_1.db.question.upsert({
            where: { id: qid },
            create: { id: qid, area, topic: title, source, ...question },
            update: {},
        });
    }
    for (const [i, g] of guides.entries()) {
        const id = "40000000-0000-4000-8000-00000000000" + i;
        await core_1.db.lesson.upsert({
            where: { id },
            create: {
                id,
                ...g,
                status: "DEMO",
                area: i === 2 ? "Estratégias de prova" : "Fundamentos quantitativos",
                source: i === 2 ? exam : "",
                sourceName: i === 2 ? "Inep · Edital de 2026" : "Exemplo matemático autoral",
            },
            update: {},
        });
    }
}
