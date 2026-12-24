# Arquitetura e operação

## Agenda ativa

A área do estudante tem as telas **Hoje**, **Agenda** e **Calendário geral**. O navegador consulta `GET /api/study/cards` para listar os temas pessoais. `POST /api/study/cards` registra um estudo em `studiedOn` (hoje por padrão). Para criar apenas uma pendência, envie `dueOn` no lugar de `studiedOn`. `POST /api/study/cards/:id` registra uma avaliação ou edita, pausa e retoma o tema. As alterações exigem o número de revisão atual do registro para detectar gravações concorrentes.

Os temas reaproveitam os registros de `Flashcard`. A frente guarda o tema, o verso guarda uma nota opcional e `due` define o vencimento. A agenda agrupa os vencimentos por data no fuso de Brasília. `Rating` registra cada avaliação e o intervalo calculado na mesma transação que atualiza o vencimento.

A ação `study` registra o dia atual e agenda a partir dele, inclusive para estudos antecipados ou atrasados. O banco da versão 1 exige um valor em `Rating.grade`. A regra `study-v1` usa 2 para selecionar o intervalo sugerido. Esses registros entram no calendário e ficam fora da amostra de desempenho. A resposta inclui os dias estudados sem duplicatas, o instante do último estudo e até cinco avaliações explícitas. Tanto o cadastro como a ação rápida salvam o histórico e o vencimento de forma atômica.

O cadastro e as avaliações usam a matriz de 2027 em `api/review-matrix.ts` e o agendador de `api/scheduling.ts` tanto no Electron quanto na API. A identificação de cada aula usa seu título original antes de consultar o grupo histórico mais amplo. Os registros novos guardam a regra `residencia-2027:A`, `residencia-2027:B` ou `residencia-2027:C` nas avaliações explícitas. Temas fora da matriz usam `retrieval-v1`. Os registros anteriores permanecem intactos.

`GET /api/study/program` devolve as preferências da fila. `POST /api/study/program/queue` salva modo, data opcional e pesos em `User.profile.reviewQueue` ou na tabela SQLite `preferences`. Essa operação independe da importação das aulas. A fila recalcula a ordem dos itens disponíveis em `api/review-queue.ts`. As cinco avaliações mais recentes de cada cartão acompanham sua descrição. O déficit é a fração das notas 0 e 1 e os erros recentes são notas 0 nos últimos 30 dias dessa amostra.

Cada peso multiplica seu fator antes da soma. O tempo usa os dias desde a última avaliação divididos pelo intervalo-base, até duas vezes a base, mais as semanas de atraso. A proximidade multiplica a soma do déficit e dos erros por uma fração que cresce de zero a um nos 60 dias anteriores à prova e volta a zero depois dela. Empates seguem a data e a ordem do cronograma. No modo equilibrado cada área ocupa uma posição por rodada, descontando as avaliações de hoje na amostra.

As seções sobre questões, simulados, aulas e tutor documentam os módulos anteriores. Esses módulos estão fora das rotas ativas.

## Dados

```mermaid
erDiagram
  User ||--o{ Session : autentica
  User ||--o{ Code : confirma
  User ||--o{ Invitation : cria
  User o|--o| Invitation : resgata
  Invitation ||--o| Redemption : reserva
  User ||--o{ Audit : atua
  User ||--o{ Task : planeja
  User ||--o{ Reading : anota
  Lesson ||--o{ Reading : registra
  User ||--o{ Flashcard : cria
  Flashcard ||--o{ Rating : recebe
  User ||--o{ TutorReply : consulta
  EditorialReview {
    uuid itemId
    string kind
    string reviewer
    string evidence
  }
  User ||--o{ Attempt : inicia
  Attempt ||--|{ Answer : registra
  Question ||--o{ Answer : compoe
  Question ||--o{ Review : origina
  User ||--o{ Review : revisa
  ExamEdition {
    uuid id PK
    int year
    string stage
    int version
    string source
  }
```

User contém o papel, o aceite e o perfil em JSON. ExamEdition é uma referência independente. A classificação do exercício fica em Question. O catálogo de demonstração é criado de forma idempotente. A publicação de aulas clínicas e questões autorais exige fonte HTTPS e parecer registrado em EditorialReview. A chave composta por kind e itemId identifica o tipo e a versão revisada. O banco impede alterações de conteúdo publicado. O esquema completo está em [schema.prisma](../prisma/schema.prisma). As migrações também têm restrições SQL e gatilhos que o schema Prisma não expressa.

O banco impõe um proprietário único. O servidor usa uma sessão opaca com cookie HttpOnly, SameSite Strict, prazo fixo de uma hora para OWNER e oito horas para STUDENT. Grava apenas o hash do identificador. Cada chamada protegida recarrega o usuário, papel, bloqueio e confirmação. Escritas conferem origem e tipo JSON. RLS sem políticas de acesso bloqueia clientes SQL comuns. A conexão privilegiada do Prisma exige autorização e filtragem explícitas em cada operação. A proteção de rotas do Angular é adicional.

O modo local usa scrypt com sal aleatório. A reserva usa uma atualização condicional em transação. O cadastro e resgate locais são atômicos. O login do proprietário exige TOTP. O código de e-mail local é gravado em arquivo para substituir o envio durante os testes. A entrega remota usa Supabase Auth.

Em uma tentativa, a API bloqueia a linha da sessão ao responder ou finalizar. O prazo é conferido no servidor e há uma varredura a cada 30 segundos. O servidor omite a chave e a explicação antes da correção. Uma sessão aberta por usuário evita iniciar outro treino paralelo. O caderno só registra erros de respostas entregues. A agenda usa o fuso America/Sao_Paulo. A regra coverage-v1 distribui os minutos pelos dias escolhidos e cobre as sete áreas. Ao recalcular, tarefas concluídas e atrasadas são mantidas.

## Revisão espaçada

O fechamento de cada sessão atualiza `Review` por aluno e questão, na mesma transação da tentativa. A coluna `resolved` indica se o último erro foi corrigido. O vencimento governa a fila mesmo se o erro foi resolvido. A migração 0007 preserva as pendências antigas e atribui um intervalo inicial de um dia ao último acerto registrado, sem inventar avaliações anteriores.

| Avaliação do cartão | Questão | Intervalos iniciais |
|---|---|---|
| Errei | Erro | 10 min e reinício do ciclo |
| Difícil | Acerto com chute ou bandeira | 1, 2, 4 e 8 dias |
| Bom | Acerto incerto ou sem confiança registrada | 1, 3, 7 e 14 dias |
| Fácil | Acerto seguro | 1, 4, 9 e 21 dias |

Os intervalos seguintes crescem conforme a avaliação e a facilidade adaptada de SM-2 em `api/scheduling.ts`. Novas avaliações de cartões usam `retrieval-v1`. Um acerto antecipado mantém o intervalo já marcado. Questões omitidas conservam a data anterior. O campo `Answer.nextDue` registra o vencimento ao encerrar a sessão. `Answer.wasDue` identifica questões que estavam disponíveis para revisão no início da sessão e foram respondidas.

A migração 0008 acrescenta à resposta a causa do erro, uma nota opcional e a referência ao cartão gerado. A gravação usa o bloqueio da tentativa para impedir cartões duplicados em reenvios. Em desempenho, o indicador de acerto de retorno considera a primeira resposta disponível para revisão após o erro e ignora os treinos antecipados.

O filtro `status=due` seleciona apenas revisões disponíveis. O modo `review` usa correção imediata e prioriza o vencimento mais antigo. A agenda diária reúne questões válidas e cartões ativos no fuso de Brasília. A meta dinâmica é a soma das revisões já feitas no dia, das disponíveis e das que ainda vencem hoje. Um item que precisa voltar no mesmo dia gera nova atividade. O indicador de acerto nas revisões usa apenas questões com `wasDue`.

## Questões de provas

Em Conteúdo, filtre as questões por prova, área e situação do gabarito. Cada questão importada guarda a aplicação em `exam`, a numeração dos cadernos em `number1` e `number2`, uma área principal e o tema. A classificação é editorial. A referência identifica as páginas dos PDFs. A figura em JPEG fica separada em `QuestionFigure` e é carregada sob demanda.

Somente `VALID` permite avançar para revisão, com uma alternativa correta de 0 a 3. Os estados `ANNULLED`, `ADMIN_ANNULLED`, `EXCLUDED` e `PENDING` ficam em rascunho. Uma letra indicada pelo Inep em um item fora do cálculo pode ser preservada sem liberar o item para correção. Para um item pendente, a atualização do gabarito e a mudança para `VALID` devem ocorrer juntas após conferir a prova de origem.

A [migração 0006](../prisma/migrations/0006_inep_official_release/migration.sql) permite uma exceção ao parecer para as aplicações regulares do ENAMED 2025 e 2026. Apenas o proprietário SQL da tabela pode marcar `inepOfficial` ao publicar um rascunho conferido, mantendo o conteúdo intacto. A regra verifica a fonte do Inep, a numeração dos dois cadernos e a resposta no gabarito definitivo do caderno 1. A publicação é registrada na auditoria, sem criar parecer. A API não pode conceder a exceção. O arquivamento preserva o aviso nas tentativas passadas.

Em questões e simulados, `catalog=inep` seleciona as oficiais publicadas e `catalog=clinical` seleciona as demais publicadas com parecer. O aviso “Inep · sem revisão adicional da MedTrilha” acompanha cada questão oficial.

## API HTTP

Prefixo /api. Requisições POST exigem JSON e Origin igual a APP_ORIGIN. Os formatos de entrada são validados em api/accounts.ts e api/study.ts.

| Método e rota | Acesso | Uso |
|---|---|---|
| GET /auth/invitation-policy | Público | Retorna requireConfirmation e local |
| POST /auth/register-with-invitation | Público | token, name, email, password e terms=true. Abre a sessão do estudante quando requireConfirmation é falso |
| POST /auth/login | Público | email, password e otp na segunda etapa do proprietário |
| POST /auth/request-code | Público | email e purpose verify ou reset |
| POST /auth/confirm | Público | email, purpose, code e password para redefinição |
| GET /auth/me | Sessão | Conta e perfil |
| POST /auth/logout | Cookie atual | Revogar sessão |
| GET e POST /admin/invitations | OWNER | Listar ou gerar com days, email e note opcionais salvo days obrigatório |
| POST /admin/invitations/:id/revoke | OWNER | Revogar disponível |
| GET /admin/users | OWNER | Listar contas |
| POST /admin/users/:id/status | OWNER | Alterar blocked de um estudante |
| GET /admin/audit | OWNER | Eventos recentes |
| GET e POST /admin/questions | OWNER | Listar ou criar rascunho |
| GET /study/questions/:id/figure | OWNER ou participante | Figura de uma questão do próprio treino ou simulado, ou prévia administrativa |
| POST /study/profile | Sessão | semester, goal, hours, days de 0 a 6 e batch de 1 a 50 questões |
| GET /study/home | Sessão | Plano, dados por área, revisões, edições e tentativas |
| POST /study/tasks/:id | Sessão | action done, undo ou later |
| POST /study/count | Sessão | Filtros area, search, catalog, status e questionId |
| POST /study/runs | Sessão | Filtros, size, mode review, study, blind ou mock e minutes opcional |
| GET /study/runs/:id | Sessão | Estado, respostas e relógio do servidor |
| POST /study/runs/:id/answer | Sessão | position e selected de base zero, confidence ou flagged |
| POST /study/runs/:id/finish | Sessão | Encerrar e corrigir uma única vez |

## Rotas de aprendizagem e edição

| Método e rota | Acesso | Uso |
|---|---|---|
| GET /study/library | Sessão | Aulas visíveis, progresso pessoal e fontes externas |
| POST /study/lessons/:id | Sessão | Atualizar done, favorite e note |
| GET e POST /study/cards | Sessão | Buscar cartões pessoais ou criar com front, back e deck |
| POST /study/cards/:id | Sessão | revision atual e action edit, pause, resume, restart, study ou rate com grade de 0 a 3 |
| GET e POST /study/tutor | Sessão | Histórico ou consulta por lessonId e mode explain, hint ou quiz |
| POST /study/tutor/:id/report | Sessão | Sinalizar resposta |
| POST /study/tutor/clear | Sessão | Excluir histórico pessoal |
| GET /admin/editorial | OWNER | Conteúdo, revisões e denúncias |
| POST /admin/editorial/lessons | OWNER | Nova aula em rascunho |
| POST /admin/editorial/:kind/:id | OWNER | Question ou Lesson, action review com review, publish ou archive |

A geração remota usa a API Responses com store desativado. A busca é por identificador de aula e objetivo. Não há busca vetorial nem análise livre de prontuários. O modo explicação utiliza o primeiro parágrafo e os modos de pista e pergunta usam o objetivo da aula. O servidor constrói a referência da resposta com os dados da fonte registrada. Respostas automáticas precisam ser conferidas.

## Banco remoto com Prisma

O projeto `medtrilha` já tem o esquema privado, os dois papéis e as migrações do Prisma. O histórico das tabelas fica em `medtrilha._prisma_migrations`. Consulte-o com `npm run remote:status`. O histórico do Supabase registra a criação do esquema e dos papéis. Não reaplique o bootstrap neste projeto.

O papel `medtrilha_migrate` cria e altera os objetos da aplicação. O papel `medtrilha_api` usa políticas RLS exclusivas do servidor. A API continua responsável pelo isolamento entre usuários. As funções de gatilho usam o esquema privado. A tabela `Code` só serve ao modo local e fica sem políticas nem permissões para a API remota. Ao adicionar tabelas, inclua RLS, permissões e políticas específicas na migração. O cliente Angular não precisa de chaves do Supabase.

Para reproduzir a instalação em outro projeto vazio, execute [o bootstrap](../prisma/supabase-bootstrap.sql) como administrador e atribua senhas aleatórias distintas aos dois papéis. Baixe o [certificado da autoridade do banco](https://supabase.com/docs/guides/platform/ssl-enforcement). Use os modelos abaixo apenas em arquivos privados e substitua os campos em maiúsculas. Codifique as senhas para uso em URL e informe o caminho absoluto do certificado com barras normais. Os scripts usam a [conexão direta](https://supabase.com/docs/guides/database/connecting-to-postgres) com IPv6.

Em `.local/supabase-migrate.env`, configure somente o acesso das migrações.

```dotenv
DATABASE_URL=postgresql://medtrilha_migrate:SENHA_MIGRACOES@db.REF.supabase.co:5432/postgres?schema=medtrilha&sslmode=require&sslaccept=strict&sslcert=CAMINHO_CA&connection_limit=4&connect_timeout=10
```

Em `.local/supabase.env`, configure o acesso do servidor. A chave pública do projeto vai em `SUPABASE_ANON_KEY`. Mantenha a chave administrativa exclusivamente no servidor.

```dotenv
DATABASE_URL=postgresql://medtrilha_api:SENHA_API@db.REF.supabase.co:5432/postgres?schema=medtrilha&sslmode=require&sslaccept=strict&sslcert=CAMINHO_CA&connection_limit=4&connect_timeout=10
AUTH_MODE=supabase
APP_ORIGIN=http://localhost:4200
SUPABASE_URL=https://REF.supabase.co
SUPABASE_ANON_KEY=CHAVE_PUBLICA
SUPABASE_SERVICE_ROLE_KEY=
```

Execute `npm run generate`, `npm run remote:migrate`, `npm run remote:status` e `npm run remote:db`. O teste usa a conta da API e uma transação revertida. Para produção, injete apenas as variáveis do servidor no ambiente de execução. Guarde a credencial de migração separadamente.

## Homologação com Supabase

O teste do banco é independente do Auth. O modo local recusa NODE_ENV=production e endereços de banco externos.

1. Desabilite o cadastro aberto e provedores alternativos. Confira a [configuração de Auth](https://supabase.com/docs/guides/self-hosting/auth/config). Em homologação, teste que signup direto com chave pública falha. Não dê acesso de leitura às tabelas da aplicação via Data API.
2. Mantenha a confirmação global do Supabase ligada. Por padrão, após reservar o convite, a API usa [criação administrativa](https://supabase.com/docs/reference/javascript/auth-admin-createuser) com `email_confirm: true` somente para o novo estudante. O campo `verified` indica acesso liberado, sem comprovar posse da caixa de entrada. Para exigir confirmação nos novos convites, defina `INVITE_EMAIL_CONFIRMATION=true`. Nesse modo, a API cria o usuário com `email_confirm: false` e solicita o [envio da confirmação](https://supabase.com/docs/reference/javascript/auth-resend). Configure SMTP e os modelos de e-mail com `{{ .Token }}` para envio de códigos de recuperação e confirmação.
3. Preencha SUPABASE_SERVICE_ROLE_KEY no arquivo privado da API. Para implantação, use APP_ORIGIN HTTPS sem barra final.
4. Execute `npm run build` e `npm run remote:check` para verificar Auth e banco. Em ambiente com variáveis já injetadas, use `npm run supabase:check`. Não rode setup com banco externo. O seed inclui conteúdo demonstrativo e é exclusivo para testes. Sem seed e sem publicação editorial não há exercícios disponíveis.
5. Em terminal privado, rode `npm run remote:owner`. Para uma identidade nova, confirme a criação e o envio do e-mail. O comando registra medtrilha_owner como booleano true em app_metadata, exige confirmação do e-mail e valida o [segundo fator](https://supabase.com/docs/reference/javascript/auth-mfa-challengeandverify) antes de inserir o proprietário no banco. Uma identidade preexistente só é aceita com a mesma marca administrativa e sem o campo redemption. Repita `npm run remote:check`. A conta local tem senha e autenticador independentes.
6. Para testar o servidor compilado use `npm run remote:start` atrás de um proxy HTTPS de mesma origem, com PORT apontando para a porta interna. O Nest serve dist/web/browser. Valide o encaminhamento seguro do IP antes de escolher limites por cliente. A implementação atual limita tentativas na memória de uma instância.
7. O servidor cria o usuário remoto com o identificador da reserva em app_metadata. Se a chamada externa falhar de forma ambígua, a reserva permanece fechada. Execute npm run reconcile para concluir apenas correspondências de e-mail e identificador. Sem identidade correspondente, investigue a reserva e emita outro convite manualmente se necessário. Não reabra um token antigo. A compensação automática de falhas definitivas ainda está pendente.

A identidade remota é verificada no login e convertida em sessão local no servidor. A API não aceita um JWT arbitrário enviado pelo navegador. Antes de produção, validar revogações externas durante uma sessão ativa, recuperação com MFA, política de senhas, tratamento de falhas parciais, expiração e limpeza de sessões, auditoria de recusas, limites distribuídos, backups, restauração, monitoramento e privacidade. O conteúdo médico requer revisão humana qualificada, referências verificáveis e direitos de uso.
