# MedTrilha

Plataforma privada de revisão espaçada para o ENAMED. O Angular e a API NestJS compartilham a mesma origem. O PostgreSQL persiste usuários, convites, planos, respostas, revisões e auditoria pelo Prisma.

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
4. Em outra janela privada, use **Tenho um token de convite**, preencha o cadastro e confirme. No ambiente local, abra o arquivo de verificação mais recente em .local/mail. A primeira linha identifica o destinatário e a segunda traz o código. Ele expira em 30 minutos e só funciona uma vez. A recuperação de senha usa o mesmo mecanismo com sufixo reset.
5. Entre como estudante e indique a etapa, o objetivo, as horas e os dias disponíveis. No plano, conclua ou adie tarefas. Em Questões, escolha o modo e os filtros. Em Simulados, escolha tempo e tamanho. O prazo continua correndo fora da página. O resultado mostra as omissões separadamente. Refaça um erro para resolver a pendência.
6. Em **Usuários**, bloquear uma conta encerra suas sessões. Reativá-la exige novo login. Convites consumidos continuam usados. **Conteúdo** aceita rascunhos privados. **Auditoria** mostra os 150 eventos mais recentes.

## Novos módulos

Para atualizar uma instalação local anterior, pare a prévia e execute `npm.cmd run setup` e `npm.cmd run build`. Os dados de demonstração são inseridos sem substituir materiais existentes. Inicie com `npm.cmd run preview`.

- Em **Conteúdo**, alterne entre questões e aulas. Para publicar aulas clínicas e questões autorais, confira o material e a fonte. Registre nome, identificação profissional, parecer e link privado para o comprovante do revisor. O arquivamento retira a versão de novas sessões e preserva as tentativas passadas. O acervo autoral inicial foi elaborado com auxílio de IA e aguarda revisão.
- No banco remoto, selecione **Origem → ENAMED · Inep** em **Questões** ou **Simulados** para estudar as provas regulares de 2025 e 2026. As 184 questões com gabarito definitivo válido são identificadas como “Inep · sem revisão adicional da MedTrilha”. A [regra de publicação](docs/arquitetura.md#questões-de-provas) exclui os itens anulados, fora do cálculo e a reaplicação. O seed local não importa essas provas.
- Em **Aulas**, busque assuntos, favorite materiais, registre uma anotação e marque a conclusão. Salve o progresso antes de sair. É possível converter uma nota em cartão privado e editar a proposta.
- **Hoje** reúne questões e flashcards por vencimento, com prioridade para sessões abertas. O progresso soma revisões de questões já disponíveis e avaliações de cartões. A previsão inclui o que ainda vence hoje e os atrasos. Uma questão nova respondida cria uma data futura e ainda não conta como revisão concluída.
- Em **Revisões**, escolha um dia ou todas as datas. Na configuração inicial, defina blocos de 1 a 50 questões (padrão de 10). Se a fila estiver vazia, comece com questões inéditas ou crie um cartão. Aulas e anotações podem virar flashcards.
- Ao encerrar um treino ou simulado, o erro volta em 10 minutos. A confiança e a bandeira ajustam o intervalo de acertos. Itens em branco ficam como estavam. Acertar antes da data mantém o agendamento anterior. O resultado guarda a data definida naquela sessão. Consulte **Revisões** para ver o agendamento atual.
- Em **Flashcards**, tente lembrar antes de revelar a resposta e escolha uma das quatro avaliações. Os botões mostram o próximo intervalo. Suspender e reiniciar preservam o histórico. A tela mostra as doze últimas avaliações por cartão.
- Em **Tutor**, selecione uma aula e peça uma explicação, pista ou pergunta. A entrada é estruturada para não transmitir texto de pacientes. O servidor recupera um trecho da aula, bloqueia consultas em simulados ou treinos cegos ativos e permite denunciar e apagar respostas. A exclusão do histórico apaga também as denúncias correspondentes. Os cartões, anotações, respostas de provas e dados da conta não entram nas solicitações à IA.
- Para usar a [API da OpenAI](https://developers.openai.com/api/docs/quickstart), defina OPENAI_API_KEY e OPENAI_MODEL somente no servidor e reinicie o Nest. Escolha um modelo disponível para sua conta e compatível com Responses. Chamadas podem ter custo. Até 15 requisições POST por IP em dez minutos, com limite de 600 tokens de saída por geração. O modo local e as falhas de conexão são identificados. A geração exige uma aula publicada com parecer. Conteúdos demonstrativos usam somente a referência local.
- Para validar uma instalação remota após as migrações, rode `npm.cmd run supabase:check`. O teste consulta as [configurações do Supabase Auth](https://github.com/supabase/auth/blob/master/openapi.yaml), API administrativa e conexão do banco. Também verifica o segundo fator se houver proprietário. Consulte os passos de homologação em docs/arquitetura.md.

## Validação

Com o banco local ativo, use `npm.cmd run check`. O comando roda lint, checagem de tipos, testes unitários, build, integração HTTP e Playwright com Chrome. Os testes de integração e navegador usam esquemas PostgreSQL aleatórios temporários nas portas HTTP 3271 e 3272. As capturas de teste ficam em .local. É possível definir CHROME_CHANNEL=msedge para usar Edge.

O teste de integração verifica convite ausente, inválido, expirado, revogado, reutilizado, com e-mail incompatível, tentativa de elevar privilégios e dois resgates simultâneos. Verifica também MFA, isolamento, bloqueio, recuperação, omissões, término idempotente e RLS local. O teste de navegador percorre as telas de proprietário e estudante, teclado, larguras de 360, 768 e 1440 px, persistência da resposta e recarga do simulado.

## Limites desta entrega

- Há 3 aulas não clínicas, 7 links para materiais oficiais, 7 aulas clínicas e 7 questões médicas em rascunho. O proprietário deve conferir e registrar parecer profissional e autorização antes de publicar cada item. O sistema não verifica a autenticidade do registro profissional.
- O banco contém ainda 14 exercícios autorais de aritmética em cenários fictícios, com duas questões por área. Servem para validar o fluxo. Não são questões clínicas, oficiais ou validadas. Os resultados não estimam proficiência nem nota do ENAMED.
- A referência de formato de 2026 usa os itens 3.1.1.1 e 3.1.1.1.1 do [edital republicado pelo Inep](https://download.inep.gov.br/enamed/edital_71_de_28_de_maio_de_2026.pdf). Os formatos futuros e as condições de elegibilidade ficam em aberto. Consulte o [portal do Inep](https://www.gov.br/inep/pt-br/areas-de-atuacao/avaliacao-e-exames-educacionais/enamed) e as retificações. A plataforma é independente.
- O plano cobre sete dias a cada geração. A ordenação prioriza áreas com revisões disponíveis e erros em aberto. O algoritmo não faz diagnóstico ou estimativa psicométrica.
- Permanecem pendentes a matriz integral versionada, diagnóstico extenso, edição e comparação de versões, importação licenciada, prova completa, anulações, notas e favoritos nas questões, aulas em vídeo, cartões com imagens e lacunas, chat aberto, PWA e relatórios avançados.
- A interface usa CSS próprio, Manrope e Lucide. PrimeNG, Tailwind, ECharts e Swagger ainda não estão integrados. O backend inicial organiza os domínios em controladores dentro de um módulo Nest.
- O banco remoto foi validado com o Prisma. A homologação de Auth, e-mail e MFA ainda está pendente. Use apenas dados de teste até concluí-la. Consulte [arquitetura, API e implantação](docs/arquitetura.md).
