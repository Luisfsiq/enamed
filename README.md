# MedTrilha

Agenda de revisão espaçada para o ENAMED por Luís Felipe Romão Bernardo Siqueira.

## Aplicativo offline para Windows x64

Baixe [MedTrilha-Setup-1.0.2-x64.exe](https://github.com/Luisfsiq/enamed/releases/download/v1.0.2/MedTrilha-Setup-1.0.2-x64.exe) ou receba o instalador diretamente. Instale e abra **MedTrilha**. A agenda funciona desde o primeiro acesso sem internet, e-mail, senha, convite ou servidor. O instalador inclui as aulas do cronograma e a matriz de prioridades para 2027.

O aplicativo abre em tela cheia sem bordas. Use **F11** para alternar entre tela cheia e janela. Para fechar, clique no **X** do cabeçalho ou pressione **Alt+F4**.

Cada conta do Windows tem uma agenda própria. Quem usa a mesma conta do Windows compartilha os dados. O banco fica em `%APPDATA%\MedTrilha\dados\medtrilha.db`. A agenda começa vazia e não sincroniza com o site. Para transferir o progresso ou fazer uma cópia de segurança, veja o [guia do aplicativo](docs/desktop.md).

## Versão web

O Angular e a API NestJS compartilham a mesma origem. O PostgreSQL armazena contas, convites, temas e avaliações pelo Prisma. As instruções sobre servidor, Supabase e autenticação abaixo são exclusivas da versão web.

## Rotina de revisão

Em **Hoje**, abra **Ver cronograma** ou **Cronograma e recorrência**. O Extensivo Programado 2026 tem 441 aulas identificadas em 48 blocos. Escolha a data de início e os dias para receber novos temas. A opção de antecipação coloca as aulas indicadas na página 5 do levantamento no começo de cada bloco, ordenadas pela frequência do tema nas provas regulares de 2025 e 2026. Desmarque a opção para seguir a sequência original. O bloco 31 está reservado para revisões, pois aparece como “Em breve” na grade.

Confira a distribuição semanal. Em **Usar cronograma**, a MedTrilha grava os temas na agenda da sua conta. **Redistribuir aulas** ajusta as datas dos temas originais ainda sem intervenções. Temas próprios, avaliados, editados ou pausados conservam os seus agendamentos.

### Registrar o que você estudou

A partir da versão 1.0.2, a agenda mostra separadamente o dia em que você estudou e a data da próxima revisão.

- **Tema novo** — Em **Adicionar tema**, mantenha **Já estudei este tema** marcado. Confira a data do estudo e o retorno sugerido. **Registrar estudo** salva os dois juntos. Você pode informar uma data passada.
- **Tema existente** — Em **Hoje**, busque o nome na agenda ou localize o tema no dia previsto. **Estudei hoje** registra a atividade de hoje e substitui o vencimento pelo retorno sugerido, inclusive quando você antecipa ou atrasa o estudo. O botão mostra o intervalo e só pode ser usado uma vez por tema no mesmo dia.
- **Planejamento** — Desmarque **Já estudei este tema** para agendar uma atividade sem registrar o estudo. Esse é o padrão ao escolher uma data futura. Aulas importadas também começam como pendentes.
- **Histórico** — Em **Agenda** e **Calendário geral**, o símbolo ✓ indica que houve estudo naquele dia. As quantidades de pendências consideram apenas os próximos vencimentos. Editar a data do próximo retorno preserva os dias estudados.
- Durante a revisão, tente explicar o tema de memória. Confira a nota que cadastrou, se houver, e indique como foi lembrar. A avaliação programa o retorno. Se você não lembrou, tente novamente em 10 minutos.

### Revisões para as provas de 2027

A partir da versão 1.0.1, a agenda usa a matriz de prioridades para 2027. Ao atualizar, as datas já marcadas e o histórico ficam preservados.

Em **Adicionar tema**, use **Escolher da matriz 2027** ou digite um título. São 69 grupos de temas em cinco áreas. A prioridade é uma estratégia de estudo, sem representar percentual de cobrança em prova. Por exemplo, trauma abdominal é A, trauma torácico é B e queimaduras é C. Para diferenciar pneumonia em Clínica Médica (B) e Pediatria (A), informe a área ou selecione o tema completo.

| Prioridade | Peso | Primeira revisão | Retornos com “Lembrei” em sequência |
| --- | --- | --- | --- |
| A · Máxima | 3 | 7 dias | 7, 10 e até 14 dias |
| B · Alta | 2 | 15 dias | 15, 22 e até 30 dias |
| C · Moderada | 1 | 30 dias | 30, 45 e até 60 dias |
| Fora da matriz | 1 na fila | 1 dia | Ciclo padrão de 1, 3, 7 e 14 dias, seguido de intervalos adaptativos |

Os intervalos contam a partir do dia do estudo no fuso de Brasília. Por exemplo, estudar Dengue em 24/12 agenda a revisão para 31/12. Ao registrar o próximo estudo em 02/01 com a sugestão de 10 dias, o retorno passa para 12/01. O registro rápido usa o intervalo de “Lembrei” e não entra no cálculo de acertos ou erros. Só as avaliações explícitas contam para esse cálculo.

O documento define as frequências-base e deixa a progressão em aberto. Nos temas da matriz, **Foi fácil** pode adiantar uma etapa, **Com dificuldade** reduz o intervalo e **Não lembrei** agenda nova tentativa em dez minutos. Depois de um erro recente, **Lembrei** programa um reforço em 4 dias para A ou 7 dias para B e C. Se o erro se repetir, esse reforço cai para 2 dias. Acertos seguintes recuperam o intervalo gradualmente.

### Fila de hoje

Em **Hoje → Preferências de revisão**, escolha o modo e, se desejar, a data da prova. O modo equilibrado alterna as áreas, considerando as revisões já realizadas no dia. O direcionado ordena os temas pela pontuação. Ambos respeitam as pausas e o horário de liberação. Alterar os pesos reorganiza a fila e preserva o cronograma.

Os pesos iniciais são 2 para prioridade, 4 para dificuldade, 2 para tempo e atraso, 3 para erros e 3 para proximidade da prova. O desempenho usa as últimas cinco avaliações de cada tema. “Lembrei” e “Foi fácil” contam como recordações sem dificuldade. Cada “Não lembrei” nessa amostra nos últimos 30 dias aumenta a pontuação. Nos 60 dias anteriores à prova, o reforço cresce para quem teve dificuldade ou errou. A data da prova é opcional.

## Hospedagem

Para publicar a interface e a API juntas, siga o [guia de deploy da MedTrilha no Railway](docs/railway.md). O pacote usa o Supabase existente e não inclui os arquivos de credenciais.

## Banco remoto no Supabase

O projeto `medtrilha` usa o esquema privado `medtrilha`. Nesta máquina, os comandos abaixo usam as credenciais próprias de cada papel em `.local/`. O fluxo padrão continua usando o banco local do `.env`.

```powershell
npm.cmd run remote:status
npm.cmd run remote:db
```

O primeiro comando confere o histórico do Prisma. O segundo testa a conexão TLS da API, as permissões e o RLS, lê uma aula se houver e reverte uma gravação temporária de auditoria. Ambos funcionam antes de configurar o Supabase Auth.

Para aplicar novas migrações revisadas, use `npm.cmd run remote:migrate`. O comando não importa dados locais nem executa o seed. Para habilitar login e iniciar a API remota, siga a [homologação do Supabase](docs/arquitetura.md#homologação-com-supabase). Mantenha os arquivos de credenciais fora do Git.

### Entrar na MedTrilha

Após o build, use `npm.cmd run remote:preview` para abrir a [prévia com Supabase](http://127.0.0.1:4201/entrar). Entre com a senha criada em `remote:owner` e o código atual da entrada remota do autenticador. Os dados desta prévia são gravados no Supabase. O servidor escuta somente na interface local.

O comando `npm.cmd run preview` abre a [prévia com PostgreSQL local](http://localhost:4200/entrar). Ela usa a senha e o autenticador locais. Use os endereços exatos para manter as sessões separadas e a origem correta.

### Acesso por convite

Por padrão, o estudante informa um convite válido, nome, e-mail e senha e aceita os termos. **Criar conta** abre a agenda diretamente. O servidor consome o convite uma única vez e ativa a conta sem enviar e-mail. Se o convite estiver vinculado a um endereço, informe esse mesmo endereço. A ativação não comprova que o estudante controla a caixa de entrada. Compartilhe o convite em privado.

Para voltar a exigir um código nos novos cadastros, configure `INVITE_EMAIL_CONFIRMATION=true` no ambiente do servidor e reinicie a aplicação. Prepare o envio antes de reativar essa etapa. A recuperação de senha e a autenticação do proprietário são independentes dessa opção.

### Código de confirmação por e-mail (opcional para estudantes)

A tela `/confirmar` e o comando `remote:owner` aceitam o código enviado pelo Supabase. O modelo de cadastro fica em [supabase/templates/confirmation.html](supabase/templates/confirmation.html). Alterar o arquivo ou executar o build não publica o modelo no painel.

1. Se o projeto usa o plano Free e foi criado a partir de 3 de junho de 2026, configure um [remetente SMTP próprio](https://supabase.com/dashboard/project/_/auth/smtp) antes de editar o modelo. O [serviço padrão tem restrições de personalização](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier).
2. No projeto correto, abra [Email Templates](https://supabase.com/dashboard/project/_/auth/templates) e selecione **Confirm signup**. Use o assunto **Seu código de confirmação da MedTrilha**. Substitua o corpo pelo conteúdo do arquivo e salve. Mantenha a confirmação de e-mail habilitada. O Supabase preenche `{{ .Token }}` a cada envio.
3. Com `INVITE_EMAIL_CONFIRMATION=true`, teste com uma nova conta por convite. Na tela de confirmação, digite o código do e-mail mais recente e selecione **Confirmar e-mail**. Para uma conta ainda pendente, use **Solicitar novo código**. Contas já confirmadas podem entrar normalmente.

### Primeiro proprietário no Supabase

Use um terminal privado. Execute `npm.cmd run remote:check` e, se o proprietário estiver pendente, `npm.cmd run remote:owner`. É possível usar o mesmo endereço de e-mail da conta local. Escolha uma senha exclusiva para o Supabase. O comando pede autorização antes de criar a identidade e enviar o e-mail. Confirme pelo link ou informe o código recebido no terminal. Cadastre uma entrada separada no autenticador e informe o código de seis dígitos. Repita `npm.cmd run remote:check` para conferir o resultado.

Se interromper a configuração depois da criação, execute `npm.cmd run remote:owner` com o mesmo endereço e senha. Uma identidade comum já existente não pode ser promovida por esse comando. Sem SMTP personalizado, o [envio padrão do Supabase](https://supabase.com/docs/guides/auth/auth-smtp) atende apenas endereços da equipe do projeto.

## Como executar

Use Node.js 24, npm 11 e um aplicativo autenticador TOTP. O fluxo local foi testado no Windows x64 com Chrome instalado. No PowerShell, execute na pasta do projeto.

```powershell
npm.cmd ci
npm.cmd run setup
npm.cmd run build
npm.cmd run owner
npm.cmd run preview
```

Se esta pasta já tem dependências instaladas, banco inicializado e build, basta executar `npm.cmd run db`, criar o proprietário uma vez com `npm.cmd run owner` e iniciar `npm.cmd run preview`. Se a prévia já estiver aberta, basta criar o proprietário em outro terminal. O login fica em [localhost:4200](http://localhost:4200/entrar). Use esse endereço exato para que a origem das requisições coincida com APP_ORIGIN.

- Na primeira execução, o comando de banco cria .env com uma senha aleatória e inicia um PostgreSQL de desenvolvimento restrito a 127.0.0.1 na porta 55437. Deixe o arquivo .env.example apenas como referência. O banco fica em .local/postgres. Preserve esse diretório e o .env entre execuções.
- Para alterar o código com recompilação do frontend, pare a prévia e use `npm.cmd run dev`. O Angular encaminha /api ao Nest na porta 3100. Reinicie o comando após mudar o servidor.
- Pare o servidor web com Ctrl+C. Pare o PostgreSQL separadamente com `npm.cmd run db -- stop`. Após reiniciar a máquina, rode `npm.cmd run db` antes de abrir a aplicação.
- Os dados locais são de desenvolvimento. Quem acessa os arquivos e o banco local pode acessar códigos temporários e a chave TOTP local. Use apenas dados de teste e mantenha .env e .local privados.

## Primeiro acesso e administração

O comando `npm.cmd run owner` cria o proprietário local. Para substituir uma chave TOTP local exposta, execute `npm.cmd run owner:rotate` com o banco local ativo. Informe e-mail, senha atual e um código ainda não usado. Crie outra entrada no autenticador com a nova chave. A troca só entra em vigor após a validação do novo código e encerra as sessões locais do proprietário. Depois da confirmação, remova a entrada antiga e aguarde o próximo código para entrar. Mantenha chaves e códigos fora de conversas e capturas de tela.

1. No comando owner, informe seu e-mail e uma senha de 12 a 128 caracteres. Adicione a chave exibida ao autenticador como TOTP e digite o código atual. O comando aceita apenas o primeiro proprietário. Nenhuma senha padrão acompanha o projeto.
2. Entre com e-mail, senha e código de seis dígitos. O segundo fator é obrigatório para o proprietário. O sistema local recusa reutilização de um código já empregado no login.
3. Em **Convites**, selecione **Gerar token**, vincule um e-mail se desejar, defina a validade e confirme. Copie o token e compartilhe por um canal privado. A tela mostra o segredo apenas durante a criação. Se o perder, revogue o convite disponível e gere outro.
4. Em outra janela privada, use **Tenho um token de convite**, preencha o cadastro e selecione **Criar conta**. Use **Hoje** para programar o primeiro tema. Nos próximos acessos, entre com e-mail e senha.
5. Para recuperar a senha no ambiente local, abra o arquivo mais recente com sufixo `reset` em `.local/mail`. A primeira linha identifica o destinatário e a segunda traz o código. Ele expira em 30 minutos e só funciona uma vez.
6. Em **Usuários**, bloquear uma conta encerra suas sessões. Reativá-la exige novo login. Convites consumidos continuam usados. **Auditoria** mostra os eventos administrativos mais recentes.

## Validação

Com o banco local ativo, use `npm.cmd run check`. O comando roda lint, checagem de tipos, testes unitários, build, integração HTTP e Playwright com Chrome. Os testes de integração e navegador usam esquemas PostgreSQL aleatórios temporários nas portas HTTP 3271 e 3272. As capturas ficam em `.local`. É possível definir `CHROME_CHANNEL=msedge` para usar Edge.

Os testes cobrem convites, bloqueio, recuperação de senha, isolamento de temas, agendamento na data escolhida, avaliações concorrentes e a jornada do estudante em desktop e celular. Questões e tentativas dos módulos anteriores permanecem armazenadas como histórico. A agenda reaproveita os cartões privados já existentes.

Consulte [arquitetura, API e implantação](docs/arquitetura.md) para os detalhes operacionais.
