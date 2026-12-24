# MedTrilha para Windows

## Instalação e primeiro acesso

Use o instalador **MedTrilha-Setup-1.0.2-x64.exe** da [release v1.0.2](https://github.com/Luisfsiq/enamed/releases/tag/v1.0.2) em um computador Windows x64. Depois de obter o arquivo, você pode instalar e estudar sem conexão. O instalador não tem assinatura digital. Você pode conferir o SHA-256 com `Get-FileHash .\MedTrilha-Setup-1.0.2-x64.exe` e comparar com o arquivo de verificação da release.

Se já usa a versão 1.0.0 ou 1.0.1, feche o aplicativo e faça uma cópia da pasta de dados antes da atualização. Instale a nova versão na mesma conta do Windows. A atualização preserva as datas e o histórico da agenda.

Abra **MedTrilha** no menu Iniciar. Em **Hoje**, escolha **Ver cronograma** ou **Adicionar tema próprio**. O indicador **Perfil local** identifica a versão que salva os dados no computador. Não é necessário instalar Node.js, PostgreSQL ou qualquer outro serviço para estudar.

### Tela cheia

Ao iniciar, a MedTrilha ocupa a tela inteira, sem bordas. Use **F11** para alternar entre tela cheia e janela. Em janela, arraste o cabeçalho para movê-la. Para fechar, use o **X** no cabeçalho ou **Alt+F4**.

## Onde está minha agenda?

O aplicativo cria um banco SQLite por conta do Windows. Duas pessoas que compartilham a mesma sessão do Windows veem a mesma agenda. Para manter agendas separadas no mesmo computador, use contas distintas do Windows.

O arquivo fica em `%APPDATA%\MedTrilha\dados\medtrilha.db`. Ele contém seus temas, notas, datas, configurações e histórico de avaliações. Não existe cópia no servidor nem importação automática do histórico da versão web. O arquivo não tem senha própria. Mantenha sua conta do Windows e as cópias do banco protegidas.

### Fazer backup ou trocar de computador

1. Feche a MedTrilha antes de copiar os dados. No Explorador de Arquivos, abra `%APPDATA%\MedTrilha\dados`.
2. Copie a pasta inteira para um local seguro fora do computador. Guarde uma cópia antes de atualizar ou desinstalar o aplicativo.
3. No computador de destino, instale a mesma versão, abra uma vez e feche. Faça uma cópia da pasta de destino se já tiver uma agenda.
4. Com o aplicativo fechado, substitua a pasta `dados` no destino pela cópia guardada e reabra a MedTrilha. A restauração substitui a agenda inteira e não combina históricos.

## Desenvolvimento

Use Windows x64, Node.js 24 e npm 11. A preparação das dependências e do instalador requer conexão. Na raiz do repositório, execute em PowerShell:

```powershell
npm.cmd ci
npm.cmd run generate
npm.cmd --prefix desktop ci
npm.cmd run desktop:release
npm.cmd test
$env:MEDTRILHA_EXE = (Resolve-Path .\release\win-unpacked\MedTrilha.exe).Path
npm.cmd run desktop:test
Remove-Item Env:MEDTRILHA_EXE
```

O instalador fica em `release\`. Distribua apenas o instalador e o arquivo de verificação. A compilação web e os scripts de implantação continuam independentes.

### Organização

- O processo principal do Electron atende o protocolo interno `medtrilha://app` e abre diretamente a agenda. Nenhuma porta HTTP é aberta pelo aplicativo.
- A interface usa os mesmos componentes Angular de agenda, calendário e cronograma. As rotas web de login e administração ficam fora do roteamento desktop.
- Os módulos `api/reviews.ts`, `api/scheduling.ts`, `api/course-plan.ts` e `api/course-data.ts` são compartilhados. A versão web persiste as alterações via Prisma. A versão desktop usa `desktop/store.ts` com SQLite e transações locais.
- O teste de desktop usa diretórios temporários independentes, desativa a rede na interface e verifica a persistência ao reabrir o aplicativo.
