# MedTrilha no Railway

Use um serviço para a interface e a API. O Supabase continua hospedando o banco e o login. O pacote foi preparado em `output/railway`. Ele contém o código compilado, o certificado **público** da CA, o esquema do Prisma, os manifestos npm e os arquivos de inicialização. O [Railway detecta o Dockerfile](https://docs.railway.com/builds/dockerfiles) e gera a imagem Linux. Não é preciso instalar Docker no Windows.

## 1. Prepare a conta e o serviço

1. Se a chave do autenticador compartilhada na conversa ainda estiver ativa, substitua-a antes de expor o serviço. O comando `npm.cmd run owner:rotate` atende apenas o proprietário local. Para a conta remota, confirme a disponibilidade de outro fator verificado e de um fluxo de recuperação antes de remover um fator.
2. Entre no [Railway](https://railway.com/dashboard), confira os custos do plano e crie um projeto vazio. Adicione um serviço vazio com o nome `medtrilha`.
3. Nas configurações do serviço, em **Networking**, ative [Enable Outbound IPv6](https://docs.railway.com/networking/outbound-networking) para a [conexão direta ao Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres).
4. Em **Variables**, defina `PORT` como `8080` e cadastre as variáveis abaixo. Abra `.local/supabase.env` no editor e copie apenas o valor de cada variável para o campo correspondente no Railway. Não inclua as aspas externas ao preencher um valor individual.

| Variável | Conteúdo |
| --- | --- |
| `DATABASE_URL` | Conexão completa do usuário `medtrilha_api`. O pacote ajusta o caminho do certificado para Linux. |
| `SUPABASE_URL` | URL HTTPS do projeto atual. |
| `SUPABASE_ANON_KEY` | Chave de acesso do cliente Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave administrativa restrita ao servidor. |
| `OPENAI_API_KEY` e `OPENAI_MODEL` | Opcionais. Configure ambas para habilitar o tutor com IA, sujeito a cobrança. |

5. Em **Settings → Networking → Public Networking**, use [Generate Domain](https://docs.railway.com/networking/domains/working-with-domains) e selecione a porta interna `8080` se for solicitada. Aplique as alterações. Se o painel só permitir gerar o domínio depois do primeiro envio, gere-o em seguida e refaça o deploy. A inicialização exige um domínio HTTPS.

O contêiner define `NODE_ENV=production` e `AUTH_MODE=supabase`. A origem HTTPS é derivada de [RAILWAY_PUBLIC_DOMAIN](https://docs.railway.com/variables/reference). Deixe `APP_ORIGIN` sem cadastrar para usar o domínio gerado. Para usar um domínio próprio, configure-o no Railway e defina `APP_ORIGIN` com o endereço HTTPS exato, sem barra final e sem caminho. Abra sempre essa mesma origem para fazer login.

## 2. Envie o pacote

No PowerShell, use a [CLI do Railway](https://docs.railway.com/cli). Instale uma vez e autentique-se no navegador.

```powershell
npm.cmd install -g @railway/cli
railway.cmd login
Set-Location -LiteralPath 'C:\Users\luisf\Documents\enamed\output\railway' -ErrorAction Stop
railway.cmd link
railway.cmd status
```

No [vínculo](https://docs.railway.com/cli/link), escolha o projeto criado, o ambiente de produção e o serviço `medtrilha`. Confira o destino e confirme que a pasta atual contém `Dockerfile`, `start.cjs` e `dist`. Envie somente essa pasta com [railway up](https://docs.railway.com/cli/up).

```powershell
railway.cmd up --service medtrilha
```

Nunca envie a raiz do projeto, arquivos de ambiente, credenciais de migração, PDFs ou a pasta `.local`. Não execute `setup`, `seed` ou a criação do proprietário no deploy.

## 3. Valide o acesso

- Abra o domínio gerado com o caminho `/entrar`. Faça login com a conta remota e confira **Questões → Origem → ENAMED · Inep**. Sem outros filtros, o lote inicial tem 184 questões.
- No Supabase, ajuste **Authentication → URL Configuration → Site URL** para o endereço HTTPS. Mantenha o cadastro público e o acesso anônimo desativados e a confirmação de e-mail ativa.
- Para cadastrar alunos fora da equipe do projeto, configure [SMTP próprio](https://supabase.com/docs/guides/auth/auth-smtp). Use `{{ .Token }}` nos [modelos de confirmação e recuperação](https://supabase.com/docs/guides/auth/auth-email-templates). Teste com um convite antes de divulgar.
- Para um piloto, mantenha uma instância. Antes de ampliar o acesso, valide os limites por IP atrás do proxy e os demais controles de [produção](arquitetura.md#homologação-com-supabase).

## Atualizações

Na raiz do projeto, execute os comandos abaixo. Cada nova geração preserva a pasta anterior. Entre na pasta indicada no terminal, repita o vínculo, confira o destino e faça o envio. Se houver mudanças de banco, revise e aplique as migrações separadamente.

```powershell
Set-Location -LiteralPath 'C:\Users\luisf\Documents\enamed' -ErrorAction Stop
npm.cmd run build
if ($LASTEXITCODE -eq 0) { node scripts/prepare-railway.mjs }
```
