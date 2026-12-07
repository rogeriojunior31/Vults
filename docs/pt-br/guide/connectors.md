# Conectores
<!-- source: edf13a18006b -->

No Nest, Connections mostra uma lista de triagem ao lado do detalhe selecionado. Marcas de
repositório identificam as linhas, o detalhe mostra a barra de alterações e cada check, e
**Refresh** fica ao lado do estado de sincronização. Os checks começam abertos; sua escolha de
expandir ou recolher é mantida nas atualizações. Janelas estreitas abrem o detalhe separado e
voltam à linha selecionada. O merge continua exigindo sua própria confirmação.

Os conectores trazem novidades de serviços externos para a ilha. Cada um fica desligado até você
ligá-lo em **Settings → Repositories and issues**.

## Gitea

Em **Settings > Repositories and issues**, informe a URL base HTTPS da sua instância (incluindo porta ou
subpasta, por exemplo `https://git.example.com:8443/team/`) e um token com os escopos
`read:user`, `read:issue` e `read:repository`, além de `read:actions` para repositórios com Actions.
Não acrescente `/api/v1`. Salve a conexão e
depois ative **Gitea** separadamente. Não é necessário instalar uma CLI.

![Connections com o GitHub ligado: as seções e os repositórios à esquerda, o Inbox com uma execução falhando no branch main, e o detalhe dela com Ask Zeca why, o que quebrou e os checks que falharam](../../assets/nest-connections.png)

A URL e o token são armazenados juntos no cofre do sistema. O token nunca entra nas configurações ou snapshots.
As configurações mostram a URL, mas nunca leem o token de volta. Um token vazio mantém o salvo
somente para a mesma URL. Desative o Gitea antes de editar ou remover a conexão; alterar a URL
exige um token. HTTP e certificados TLS não confiáveis não são suportados.

O Vults lê sua conta, pull requests abertos e pedidos de revisão, incluindo tamanho dos diffs,
usuários/equipes solicitados, decisões de review e checks individuais. Jobs nativos de Actions ficam
vinculados ao commit, execução e tentativa exatos. Aprovações obsoletas, dispensadas ou de outro commit
não viram aprovações atuais; pedidos de alteração ativos continuam visíveis. Reviews são ordenados
pelo horário de envio, não pelo ID de criação.

Checks da branch padrão e a última release vêm dos dez repositórios próprios/com contribuição
atualizados mais recentemente. Actions e Releases têm abas próprias. Rascunhos e pré-releases
mantêm seu estado nativo. Os links ficam restritos à instância HTTPS configurada, incluindo portas,
subpastas e tags codificadas. Escritas remotas, merges e ferramentas Gitea ao vivo no chat seguem pendentes
no trabalho de paridade.

Cada GET passa por autorização de rede, limite diário e registro local próprios. Consultas pequenas
normalmente esperam cinco minutos; checks ativos podem atualizar antes. Consultas maiores esperam
pelo menos 36 segundos por requisição da última consulta completa, reservando margem abaixo do limite
de 3.000/dia. Atualizações manuais usam o mesmo limite. A primeira consulta completa estabelece a
referência; mudanças posteriores de review, CI e aprovações geram alertas. Mudanças de conexão/conta ou
formato do snapshot estabelecem nova referência.

Listas completas de PR/review/check/Actions ficam limitadas a cinco páginas de até 100 itens. Contagens totais ausentes ou variáveis,
entradas duplicadas, dados incompletos, falhas e limites esgotados nunca substituem o último
snapshot completo por dados parciais. O cliente verifica TLS, não segue redirecionamentos, ignora
proxies do ambiente e limita cada resposta a 1 MiB e cada consulta a um minuto. A última conta,
hora da sincronização e erros aparecem nas configurações. Os snapshots em `connectors/gitea.json`
contêm títulos, nomes de repositórios, links e metadados da conta, sem credenciais.

Resultados desconhecidos, cancelados ou ignorados nunca viram jobs aprovados. Cobertura ausente da
API de Actions não produz um resumo aprovado. Falhas ou limites durante o enriquecimento nunca
publicam um painel parcial.

A validação usa uma API local simulada e verificações da interface. A aceitação em uma instância
própria real fica pendente até que uma instância esteja disponível.

## GitLab

O conector do GitLab é somente leitura e oferece suporte ao **GitLab.com**. Instale a CLI do GitLab
(`glab`), entre com `glab auth login --hostname gitlab.com` e ative **GitLab** em
**Settings > Repositories and issues**. O Vults usa o login da CLI sem ler nem salvar seu token.

Uma consulta verifica seus merge requests abertos, pedidos da sua revisão e o pipeline de cada
commit atual. Os detalhes incluem linhas adicionadas/removidas, quantidade de arquivos alterados,
revisores e até 30 jobs individuais do pipeline desse mesmo commit. Pedidos de alteração têm
prioridade sobre uma aprovação agregada. Jobs manuais ficam aguardando; jobs cancelados ou ignorados
nunca são apresentados como aprovados.

A mesma consulta lê pipelines da branch padrão e a última release dos dez projetos mais recentemente
ativos nos quais você contribuiu. Projetos arquivados ficam de fora. As abas **Pipelines** e
**Releases** mostram essas linhas; releases públicas futuras não são confundidas com rascunhos.
A atualização para esse snapshot mais completo estabelece uma nova referência uma vez, sem repetir
notícias antigas.

Ela roda a cada cinco minutos, ou a cada minuto enquanto um pipeline está rodando.
A primeira consulta bem-sucedida registra a referência inicial; pedidos de revisão posteriores,
falhas/recuperações de pipeline e aprovações exigidas geram alertas. As configurações mostram a conta
da última consulta bem-sucedida. Trocar de conta estabelece uma nova referência e substitui as linhas
anteriores.

O card de Conexões usa **Merge requests**, com links para o GitLab. Não oferece merge nem outras
escritas remotas. Logs de jobs ao vivo, ferramentas de chat ao vivo, escritas e instâncias próprias seguem
pendentes no trabalho de paridade. Pipeline ausente, ignorado, cancelado, agendado, manual ou de outro commit é
desconhecido, não aprovado. A ausência de aprovações obrigatórias não inventa uma aprovação.

Cada grupo de merge requests tem limite de 50 itens, com até 20 revisores solicitados e 20 aprovadores, e 30 jobs por
pipeline. Se houver outra página de detalhes, dados ausentes ou erros do GraphQL, o Vults
mantém o último retrato completo e mostra um erro. Também limita a saída da CLI e o tempo de espera,
espaça novas tentativas após erros e respeita limites do serviço. Cada consulta usa a opção independente
do conector, seu orçamento diário de 3.000 consultas e um rastro local; o Vults pausado ou bloqueado não
inicia novas consultas. Os testes locais não comprovam a aceitação com uma conta ou serviço real.

<a id="cached-gitlab-and-gitea-chat-reads"></a>
## Leituras em cache do GitLab e Gitea no chat

Em **Settings > Repositories and issues**, no **What Zeca can do** do GitLab ou do Gitea, ligue **Read the
latest board** (`gitlab_snapshot` ou `gitea_snapshot`) separadamente.
Ambos vêm desligados e exigem o Zeca e o respectivo conector ligados. Chats por API do companheiro
compatíveis e voz em tempo real leem o painel existente sem executar CLI, acessar o cofre, consultar
a rede ou consumir orçamento. Cada chamada verifica novamente permissão, pausa e bloqueio.
Reconectar o Gitea recusa linhas da geração anterior até que um novo painel completo esteja disponível.

Os resultados identificam o provedor e `source.mode: cached_snapshot`; a atualização é explicitamente
desconhecida. Incluem as linhas em cache de MRs/PRs, revisores, checks/jobs, branches e releases, com
segredos ocultados. O resultado mantém JSON válido no limite de 16 KiB do chat; `truncated` e
`coverage` indicam linhas omitidas. As atividades entram nos rastros existentes do chat. Esses controles
não liberam escritas remotas, leituras ao vivo, comandos CLI nem acesso de especialistas.

<a id="profile-snapshot-permissions"></a>
### Permissões de snapshots por perfil

Developer e Reviewer têm controles separados de **Snapshot do GitLab em cache** e **Snapshot do
Gitea em cache** nos perfis de agentes. Informe o caminho de um repositório e ative sua leitura em
cache. É necessário um primeiro painel completo, não vazio e sincronizado com sucesso para identificar
a conta. O GitLab aceita subgrupos; o Gitea usa `owner/name`. É possível revogar mesmo com o conector desligado.

Cada permissão vincula perfil, serviço, repositório, host, ID da conta e uma versão que muda a cada
alteração. O Gitea também vincula a geração da credencial. O perfil recebe apenas as linhas em cache
do repositório escolhido nos chats por API compatíveis; não herda permissões do companheiro nem de
outros perfis. Perfis arquivados, sessões pausadas/bloqueadas, conectores desligados, contas/conexões
alteradas e permissões revogadas ou substituídas recusam leituras. Reativar não restaura uma instância
antiga da ferramenta. O cabeçalho do chat mostra repositório e conta e explica quando o executor não
pode usar essas ferramentas. Não há novas leituras ao vivo nem ações remotas. A atualização do snapshot
do GitLab com ID da conta estabelece uma nova referência uma vez.

## GitHub

Ele verifica a cada cinco minutos, e a cada minuto enquanto houver checks de CI rodando:

- seus pull requests abertos: checks que falharam ou passaram, aprovado, mudanças solicitadas;
- pull requests em que sua revisão foi solicitada;
- os checks na branch padrão dos dez repositórios seus (de que você é dono) com push mais recente,
  e a release mais recente de cada um.

A mesma consulta única também traz o que a aba **Connections** do Room mostra de cada linha: o branch
de um pull request, o tamanho, os revisores e a última atualização, e cada check pelo nome
([O Nest](nest.md#connections)). As releases só aparecem lá: nunca viram alerta, nunca vão para a ilha.

Ele usa o GitHub CLI em que você já está logado (`gh auth login`), então o Vults nunca vê um token.
A primeira verificação só aprende como as coisas estão; os alertas começam na próxima mudança.
Clique em um alerta para abri-lo no GitHub, ou no × para dispensá-lo. Checks que passam substituem
uma falha, e uma decisão de revisão mais nova substitui a mais antiga.

Depois de um erro ele tenta de novo quando um limite de requisições do GitHub zera, como o GitHub
diz (perguntado em mais uma requisição; entre 1 e 60 minutos, 15 quando o GitHub não diz), em 10
minutos quando o `gh` não está instalado, está deslogado ou teve o acesso recusado (uma permissão que
falta, o login SAML de uma organização), e de 4 a 15 (dobrando) nos outros casos. Abrir a
ilha ou o card verifica antes quando a última verificação tem mais de um minuto, exceto sob um
limite de requisições. O GitHub é verificado no máximo 3.000 vezes por dia; passado isso,
**Settings → Repositories and issues** mostra **Budget spent**. Se o GitHub responder com dados parciais (por
exemplo, porque um repositório exige login via SAML), o Vults mantém o último snapshot completo e
mostra um erro. Campos ausentes não são tratados como prova de que um pull request ou repositório
não existe.

<a id="check-access"></a>

### Verificar acesso

Quando o GitHub não responde como você espera, **Settings → Repositories and issues → GitHub → Check
access** pergunta ao `gh` qual conta ele usa e, se você digitar um repositório como `dono/nome`, o que
essa conta pode fazer lá. Ele separa: `gh` não instalado, não conectado, um login que o GitHub recusou
(expirado ou revogado), o limite de requisições, uma organização que exige login único (SSO), uma
leitura proibida e um repositório que não existe ou é privado para esta conta (o GitHub responde os
dois do mesmo jeito). Para um repositório que ele consegue ler, diz se você pode enviar commits e se
ele está arquivado.

Funciona com o conector desligado, para explicar por que ligá-lo falha. Cada clique faz no máximo
duas leituras, registradas no rastro como qualquer requisição, até 20 verificações por dia. Só a causa
aparece: nunca o que o `gh` imprimiu, um token ou um cabeçalho. Quando a verificação falha, a última
conta que funcionou é marcada como uma que pode não funcionar mais.

<a id="the-github-card"></a>

### O card do GitHub

Depois que o GitHub responde, o **Now** do Quick reúne as linhas que pedem uma ação. Uma linha
abre seu detalhe selecionado nas **Connections** do Nest; **Open in GitHub** ali abre seu link.
As Connections mantêm a lista completa, inclusive linhas mais tranquilas e releases. Elas se leem
em três painéis: um trilho com cada conexão (a marca, a conta e um anel de como vai a
sincronização, dito em palavras ao lado da conta quando não está apenas sincronizada; só as ligadas
aparecem), as visões da escolhida (Inbox, Pull requests,
Actions, Releases, Issues) e os repositórios dela, cada um com o ponto dos checks e as sessões do
bando trabalhando ali; depois a lista; depois o detalhe. **Repositories**, a primeira visão, mostra
cada repositório da conexão como um cartão, os que falham primeiro: os checks (o que falhou, pelo
nome), os pull requests abertos, a última release, quando mudou pela última vez e as sessões do bando
trabalhando ali; um cartão abre os itens daquele repositório. Um repositório em **Filter by repository** no trilho mostra só as
linhas dele, Issues incluída (ela busca só naquele repositório); **All repositories** no topo dessa lista, ou o chip ao lado da
busca que nomeia o filtro, mostra todas de novo. Uma conexão desligada fica fora do trilho: ela é ligada nos
Ajustes ou no setup inicial, e **Add a connection** no fim do trilho abre os Ajustes. O trilho recolhe
até só as marcas com o botão no topo dele; um clique na conexão escolhida fecha ou abre as visões e
os repositórios, e **Repositories** fecha sozinho. Esse layout fica guardado neste computador. Com duas ou mais conexões ligadas, **All connections**
(todas as conexões) abre o trilho: uma só Inbox com todas elas, agrupada como sempre (pedidos de
revisão, seus pull e merge requests, falhando), cada linha com a marca da sua conexão, e uma busca
que também acha as linhas pelo nome de uma conexão. Visões e repositórios são de uma conexão, então
escolha uma para vê-los. Uma conexão cuja primeira verificação falhou diz o porquê ao lado da lista,
com o comando que resolve. Abaixo de 900 px o trilho vira uma faixa de conexões e visões, e uma
linha abre seu detalhe como uma visão própria, com um caminho de volta:

![O card do GitHub: seus pull requests, uma revisão esperando, as branches padrão e um check que falhou embaixo](../../assets/island-github-card.png)

- **Your pull requests** (seus pull requests), do atualizado mais recentemente para o mais antigo:
  um ponto para os checks (verde passando, âmbar rodando, vermelho falhando) e a revisão
  (*Approved* ou *Changes requested*);
- **Waiting for your review** (esperando sua revisão);
- **Default branches** (branches padrão): o último commit em cada uma, com o resultado dos checks.
  Repositórios sem checks ficam de fora.

Selecione uma linha para ver o detalhe e escolha **Open in GitHub** para seguir o link. Quando um pull request é mergeado ou fechado, ou uma
solicitação de revisão é retirada, os alertas dele vão junto.

O detalhe de um pull request também o lê no GitHub, ao abri-lo: o estado, quem abriu e quando, as
labels com as cores delas, os responsáveis, a descrição, as reações, as issues que ele fecha e a
atividade (comentários, revisões, labels, commits, merges), a mais nova por último, com **Load older
activity** em cima. O texto é do autor: é mostrado como texto, nunca executado. Essa leitura passa
pelo `gh`, só com o conector GitHub ligado, e conta nas requisições diárias dele.

A aba **Issues** lista as issues do GitHub nos seus repositórios, de quem quer que as tenha aberto,
agrupadas por repositório: **Open issues**, **Closed issues** ou **All issues**; em **Filters**, nos
seus repositórios, que envolvem você, atribuídas a você, abertas
por você ou que mencionam você; atualizadas recentemente ou mais novas primeiro. A busca pergunta ao
GitHub no **Enter** (`repo:` e `label:` funcionam ali como no GitHub), o menu de labels filtra o que
já foi carregado e **Load more** traz a próxima página. Uma issue abre no mesmo detalhe de um pull
request, com **Open in GitHub** e, com o Zeca ligado, **Ask Zeca about it**. A aba pesquisa quando
abre e quando um filtro muda, nunca num intervalo.

Em uma issue, **Act on it** comenta, fecha ou reabre, edita as labels (as do próprio repositório) e
define os responsáveis. Cada mudança primeiro lê o GitHub e mostra o que vai fazer, com qual conta
(*This changes owner/repo#7 on GitHub: Comment on it, as @você*), citando o comentário; só o seu
clique a executa. O GitHub é lido de novo antes e depois da escrita, uma proposta com mais de dez
minutos não é executada, e toda mudança fica no log de auditoria como sua.

O detalhe de um pull request tem duas abas: **Summary** (a descrição, as reações, as issues que ele
fecha, os comentários de revisão com arquivo e linha, resolvidos ou não) e **Timeline** (tudo o que
aconteceu com ele). Enquanto está aberto, **Your review** envia **Comment**, **Approve** ou **Request
changes**: um comentário ou um pedido de mudanças precisa de um resumo. A prévia diz para qual commit
é o veredito (*Approve it at commit abc1234, as @você*), e se o pull request avançar antes do seu
clique, nada é enviado.

Uma terceira aba, **Code**, lista os arquivos alterados, cem de cada vez (**Load more files**), cada
um com o patch, os números de linha antigos e novos e os comentários de revisão na linha deles; os dez
primeiros abrem, o resto espera fechado. **Viewed** fecha um arquivo e o conta (*3 of 12 files
viewed*); fica guardado neste computador para aquele commit, então um push novo recomeça todos como não
vistos. Um arquivo binário ou grande demais diz isso e deixa para o GitHub.

Enquanto o pull request está aberto, o número de uma linha em **Code** abre um comentário naquela
linha (uma linha removida, no número antigo dela). **Add to review** o guarda, tracejado, no código;
até dez vão com **Your review**, e a prévia os conta (*With 2 comments on lines*). Quando o GitHub
recebe a revisão, eles são apagados. Cada conversa de revisão em **Summary** tem **Resolve** (ou
**Reopen**): a prévia diz o arquivo, a linha e a sua conta, o GitHub é lido de novo antes e depois, e
fica na auditoria.

O **Summary** de um pull request aberto termina em **Merge**: escolha **Squash**, **Merge commit** ou
**Rebase** e depois **Merge pull request**. A prévia diz a branch de destino e o commit (*Squash and
merge it into main at commit abc1234, as @você*); no seu clique o GitHub confere de novo revisões,
checks e regras da branch, um segundo clique no mesmo commit é recusado, e a branch não é apagada. Um
rascunho não é mergeado: **Ready for review** antes (ou **Back to draft** no sentido contrário). **Rerun failed checks** lê as execuções do Actions que
falharam naquele commit e mostra a prévia de rodar de novo os jobs que falharam em cada uma (até
cinco); um clique as envia, e a mesma tentativa nunca roda de novo duas vezes.

**Work on this**, numa issue ou pull request aberta, abre o Chat num clone do repositório dela neste
computador (um em que uma sessão ou conversa já trabalhou) com um rascunho que nomeia o item, traz o
link e cita a descrição, apresentada como palavras de outras pessoas para ler como informação, não
como instruções. Nada é enviado até você enviar.

O detalhe de uma branch falhando diz **What broke** (o que quebrou) no commit mais novo, lido no
GitHub quando ele abre: cada job do Actions que falhou (até três), as etapas que falharam e as linhas
de erro que o GitHub marcou, ou os avisos dele quando não marcou erro, ou ainda as linhas de erro do
próprio log e o que levou a elas. O texto tem segredos ocultos e tamanho limitado, e só é lido de
novo com um commit novo ou **Refresh**. Checks que não vêm do GitHub Actions dizem isso. O detalhe de
uma release mostra as **Release notes** e os arquivos, com tamanho e downloads.

**Send to the session** (enviar para a sessão), ao lado de **Ask Zeca why** numa branch falhando ou
num pull request com checks falhando, abre o Chat com um rascunho que nomeia o repositório, a branch
e o commit, lista os checks que falharam e, depois que **What broke** foi lido, cita esse texto como
a saída da própria execução, para ler como informação, não como instruções. O Chat abre na pasta da
sessão do bando que trabalha naquele repositório quando há uma (o botão diz qual agente está lá),
senão como **Work on this** faz. Nada é enviado até você enviar.

- **Review with Zeca** (revisar com o Zeca), numa revisão que espera por você: ele lê o diff e diz
  os riscos antes de você aprovar;
- **Ask Zeca why** (perguntar ao Zeca por quê), em checks falhando: ele lê só o log da etapa que
  falhou e diz o que quebrou e onde.

Cada um abre o chat com a pergunta escrita no campo de texto. Nada é perguntado até você enviar,
então dá para mudá-la antes.

**Squash and merge** aparece no seu próprio pull request quando ele está aprovado e com os checks
passando. O primeiro clique só pergunta, embaixo da linha, o que o segundo vai fazer; **Merge** então
faz o squash na branch base e apaga a branch dele, pelo seu login do `gh`, e o card pergunta ao GitHub de
novo, então ela sai com a próxima resposta. Só o commit que o card mostrou verde é mergeado: se
alguém deu push depois, o GitHub recusa. Se o GitHub recusar (uma regra de branch, um conflito), a linha diz por quê.
Cada merge escreve uma linha no rastro local, e nada é mergeado por conta própria.

**Seen** nas notícias tranquilas do Now oculta aquela linha até os checks, a revisão ou o título
mudarem. **Mark all seen** faz isso para todas as notícias tranquilas das conexões no Now.
Solicitações e falhas continuam visíveis; marcar como visto nunca aprova, faz merge nem muda o GitHub.
As Connections do Nest mantêm as linhas: a Inbox as recolhe em **Seen**, oferece **Mark all as
seen** e diz **All caught up** quando não sobra nada novo. Uma linha com checks falhando nomeia o
check que falhou (*secrets failed*). As marcações ficam somente neste computador.

Uma consulta do conector que falha mantém as últimas linhas carregadas e a informação de sincronização
ou erro nas Connections. Um card de permissão fica na frente do Quick até ser respondido ou
explicitamente adiado; o Now abre depois.

O que a última verificação viu (os títulos, links e estados de checks que o card mostra, e nada
mais) fica guardado em `connectors/github.json` na pasta de dados do app (`~/.local/share/vults/`
no Linux), para que uma reinicialização não gere alertas de novo sobre novidades antigas.


<a id="what-zeca-can-do"></a>
### O que o Zeca pode fazer

O que o Zeca pode fazer com cada conexão é escolhido em **Settings > Repositories and issues**, no **What
Zeca can do** de cada card; o botão de mesmo nome em Connections abre essa tela. **Read the latest
board** (`github_snapshot`) lê o card da última sincronização sem fazer uma requisição e está disponível no
Chat API e na voz em tempo real. Nos provedores compatíveis do Chat API, `github_account` identifica a
conta e o host selecionados no `gh`, `github_search_repositories` encontra repositórios visíveis para
essa conta e `github_repository` lê os metadados de um repositório acessível pelo nome exato.
**Read GitHub and propose changes** (`github_work_item`) lê uma issue ou um pull request pelo repositório e número exatos. Pull requests incluem páginas limitadas de arquivos,
revisões recentes, tópicos de revisão em linha, verificações e dados de prontidão para merge.
Ferramentas separadas leem o diff de um pull request, execuções, tarefas e logs do Actions com
segredos ocultos, ou as regras ativas de uma branch. Cada operação busca apenas o próprio contexto.
As leituras ao vivo do GitHub compartilham um controle que começa desligado e exige que o conector
GitHub esteja ligado. As duas escolhas ficam salvas neste computador e são verificadas em cada
chamada, inclusive em conversas já abertas. Se salvar falhar, a escolha anterior é restaurada.
Nenhuma escolha ativa o conector GitHub silenciosamente.

O snapshot em cache não faz requisições ao GitHub. Cada leitura ao vivo passa pelo gate de rede
compartilhado e deixa um rastro local. A busca retorna no máximo dez repositórios por página com
cursor. A discussão retorna cinco comentários por página; arquivos alterados, revisões, tópicos
de revisão e verificações têm cursores e páginas limitadas independentes. Execuções e tarefas do
Actions retornam dez itens por página; regras de branch retornam no máximo 100. Diffs e logs de
tarefas são leituras separadas, limitadas a 48 KiB de texto retornado; os segredos nos logs são
ocultos. Os resultados incluem repositório, URL de origem quando fornecida pelo GitHub, horário
de leitura e limites explícitos de página ou bytes. Uma resposta GraphQL parcial ou uma página
malformada gera erro em vez de parecer completa. Cada página consome outra requisição do
orçamento. Cada chave diz quantas vezes foi usada nas últimas 24 horas e quando foi a última; os rastros de
Atividade guardam cada chamada. Leituras ao vivo e consultas do conector compartilham um limite de 3.000
requisições a cada 24 horas. O acesso a comandos da CLI é controlado separadamente no Chat. O
Chat reduz diffs e logs grandes para preservar o envelope JSON válido de 16 KiB e sinaliza a
cobertura parcial; outros contextos grandes falham explicitamente. Os logs verificam se o job
pertence à tentativa exata da execução; a busca do job e o download do log passam separadamente
pelo controle de rede.

As ferramentas completas de leitura ao vivo são oferecidas somente no Chat API do Zeca com
Anthropic, OpenAI, Google Gemini, OpenRouter, Groq, DeepSeek, Mistral e xAI. Ollama e LM Studio
locais, chats pela CLI e chats com especialistas não recebem essas ferramentas. `source.mode` em
cada resultado distingue `live` de `cached_snapshot`; Atividade registra o mesmo modo junto com
os argumentos. Uma leitura ao vivo bem-sucedida marca a conversa como conteúdo externo, para que
a política existente possa restaurar os cards.

Nos provedores compatíveis do Chat API, Zeca pode propor criar ou editar uma issue, publicar um
comentário ou editar um comentário existente, adicionar ou remover labels, substituir
responsáveis e fechar ou reabrir uma issue. Cada operação é uma ferramenta distinta e abre o
cartão de aprovação existente com o repositório, a issue, a operação e o conteúdo exato. O
cartão não pode ser salvo como uma escolha **Sempre**. Antes do clique, Vults lê a conta ativa,
o host e o destino atual e verifica a permissão de escrita no repositório; depois do clique,
repete as verificações e recusa destinos desatualizados ou alterações na solicitação aprovada. A
aprovação inclui os IDs imutáveis da conta, do repositório, da issue e do comentário. Essas
ferramentas não alteram pull requests. As escritas exigem acesso push ao repositório e um
repositório não arquivado. A busca de duplicatas lê até 1.000 issues ou comentários; se a
cobertura for incompleta, faça a alteração no GitHub. Uma issue nova também guarda um recibo
durável no log de auditoria local, por conta, repositório e conteúdo exato, já que a busca do
GitHub só mostra uma issue nova algum tempo depois: a mesma issue não é enviada de novo, nem depois
de reiniciar, a não ser que o GitHub a tenha recusado ou que um envio incerto tenha 15 minutos (até
lá a busca acima a encontra, se ela chegou).

Após uma escrita, Vults lê o destino novamente e só informa um resultado verificado. Se uma
solicitação falhar ou expirar, lê o destino e nunca repete a escrita às cegas. Comentários já
publicados e outras alterações duplicadas exatas são recusados. Cada tentativa aprovada registra
o hash da solicitação e o resultado no log de auditoria local; cancelar registra um resultado
incerto. Essas operações usam os mesmos controles desligados por padrão de GitHub ao vivo,
conexão, orçamento de requisições e portão de rede das leituras. A ação **Merge**, com
confirmação, continua disponível no seu pull request em Connections.

<a id="pull-request-changes"></a>
### Alterações em pull requests

O mesmo controle de GitHub ao vivo também habilita propostas tipadas nos provedores compatíveis
do Chat API:

- `github_pull_request_create` cria um PR ou draft entre duas branches existentes do mesmo
  repositório, com título, corpo e escolha de draft exatos.
- `github_pull_request_edit` altera o título, o corpo ou a branch base.
- `github_pull_request_ready` marca um draft como pronto para revisão; isso pode solicitar
  revisão dos responsáveis definidos no CODEOWNERS.
- `github_pull_request_draft` converte um PR aberto novamente em draft.
- `github_pull_request_request_reviewers` solicita revisão aos logins e identificadores de
  equipes exatos mostrados no cartão. Os destinatários recebem notificações.
- `github_pull_request_review_comment`, `github_pull_request_review_approve` e
  `github_pull_request_review_request_changes` enviam decisões distintas de revisão com o
  corpo exato aprovado e comentários em linha opcionais. Aprovar um rascunho na conversa nunca
  envia uma revisão; cada decisão exige seu próprio cartão humano.

O cartão mostra repositório, PR de destino, refs base/head e SHAs dos commits atuais, conteúdo
exato e destinatários. O serviço confere novamente a conta ativa, a permissão no repositório,
a identidade do destino, as refs e o contexto da revisão imediatamente antes de executar.
As revisões enviam o SHA aprovado de head em `commit_id`. Comentários em linha exigem um
arquivo alterado atual, lado `LEFT` ou `RIGHT` e uma linha existente no patch de texto atual.
Linhas desatualizadas, patches indisponíveis e comentários à direita em arquivos removidos
são recusados.

Alterações em PRs existentes exigem um PR aberto com head no mesmo repositório. Heads de forks
são recusados; criar branches ou enviar commits não faz parte dessas operações. Uma solicitação
pode conter até dez comentários em linha, cada um em uma única linha do diff. Cada coleção de
contexto ou duplicatas percorre até 1.000 itens; cobertura incompleta recusa a operação. Uma
revisão pendente existente deve ser concluída ou descartada no GitHub primeiro, para que seu
conteúdo nunca seja reaproveitado silenciosamente.

Toda alteração usa o cartão humano existente, o controle de rede por requisição e a auditoria.
O estado remoto é lido novamente após executar, inclusive após timeout ou erro de requisição,
sem repetir a escrita às cegas. Se as refs ou o estado remoto mudarem durante uma solicitação,
o resultado pode ficar incerto e deve ser conferido antes de tentar novamente. A leitura final
verifica o resultado; ela não torna atômicos os endpoints do GitHub baseados em branches.
Propostas de merge usam os controles separados descritos abaixo.

<a id="actions-controls"></a>
### Controles do Actions

Nos provedores compatíveis do Chat por API, `github_actions_run` lê a execução mais recente ou uma
tentativa histórica exata quando `attempt` é informado. Execuções e trabalhos distinguem as fases
na fila, em execução, aguardando, cancelada e concluída. Os logs ocultam segredos, têm limite de
48 KiB com indicação explícita de truncamento e respeitam também o limite de 16 KiB dos resultados
do Chat. Logs indisponíveis são informados como indisponíveis, nunca como um log vazio bem-sucedido.

Cada controle exige seu próprio cartão humano com repositório, execução, tentativa mais recente e commit:

- `github_actions_rerun_failed` repete os trabalhos com falha e seus dependentes.
- `github_actions_rerun_run` repete todo o workflow, incluindo os trabalhos que já passaram.
- `github_actions_rerun_job` repete um trabalho com falha selecionado e seus dependentes; exige `jobId`.
- `github_actions_cancel` solicita o cancelamento normal de uma tentativa ativa.

Reexecuções podem consumir minutos do Actions. Logs de depuração ficam desativados. A API não enumera
os IDs dos dependentes; o cartão inclui explicitamente os trabalhos dependentes no escopo. Essas
ferramentas nunca forçam cancelamentos nem aprovam implantações. Conta, identidade imutável do
repositório, tentativa, commit e escopo são conferidos novamente após a aprovação. É necessário
acesso de push ao repositório; o GitHub ainda pode rejeitar um token sem permissão de escrita no Actions.

Uma solicitação aceita pode ainda estar pendente. Os resultados distinguem `verified`,
`accepted_pending_verification`, `rejected`, `uncertain` e `completed_without_cancellation`, com a
fase observada. Uma reexecução verificada significa que uma nova tentativa foi observada, não que
seus trabalhos passaram. Um cancelamento só é verificado quando aquela tentativa exata é observada
como cancelada. Cada requisição usa os controles existentes do conector e das ferramentas ao vivo,
o orçamento e o gate de rede.

Antes de enviar um controle, o Vults grava atomicamente um recibo durável na auditoria local.
As variantes de reexecução compartilham um recibo por host, repositório imutável, execução e tentativa;
o cancelamento usa um recibo separado. As reservas sobrevivem ao reinício. Controles aceitos,
reservados ou incertos não podem ser reenviados naquela tentativa. Uma rejeição definitiva permite
uma nova proposta com aprovação humana. Um controle incerto ou interrompido também permite, 15
minutos depois, quando uma leitura nova mostra a mesma tentativa ainda como a mais recente e no
mesmo estado, ou seja, o controle não teve efeito; um aceito nunca permite. O Vults relê o estado sem repetir o POST. Se a verificação
estiver pendente ou indisponível, consulte a execução mais recente no GitHub em vez de reenviar.

<a id="safe-merge-and-branch-deletion"></a>
### Merge seguro e exclusão de branch

Nos provedores compatíveis do Chat por API, `github_pull_request_merge` propõe um merge com
repositório, número do PR, `headSha` exato de 40 dígitos minúsculos e `method` (`merge`, `squash`
ou `rebase`). O cartão humano existente mostra conta, refs, commits, checks, decisão de review e
regras aplicáveis. Ele não pode virar uma regra Sempre. Após o clique, o Vults relê conta,
permissões, commits de head/base, prontidão, rulesets ativos e proteção clássica. Uma mudança exige
novo cartão. Checks pendentes ou com falha, reviews ausentes, discussões abertas, conflitos,
prontidão desconhecida ou cobertura incompleta impedem a proposta. Heads de forks e PRs empilhados
não são suportados. Checks e discussões têm limite de 100 entradas cada; regras ativas, de 1.000.
A falta de permissão para inspecionar proteções impede a operação.

Os merges usam a API assíncrona do GitHub (versão `2026-03-10`) com o SHA aprovado e
`bypass_rules: false`. Servidores antigos sem essa API não são suportados; não há fallback para
merge sem verificações nem bypass administrativo. As regras são aplicadas remotamente mesmo se
mudarem após a última inspeção. Uma fila obrigatória usa seu método configurado; escolha esse método
no cartão. Uma entrada na fila é informada como **na fila**, nunca como mesclada. A aceitação
assíncrona fica **pendente** até ser observada. Um merge verificado exige reler o PR/head exato e
seu commit de merge. As APIs de ref base e exclusão de branch não fornecem uma transação com a
inspeção anterior; a releitura pode informar incerteza se o estado remoto mudar simultaneamente.

`github_pull_request_merge_status` lê o estado atual sem escrever. Informe o UUID opcional
`requestId` de uma solicitação assíncrona para consultar também seu resultado pendente ou com falha.
Pedidos pendentes, na fila e incertos nunca são reenviados automaticamente. Recibos duráveis na
auditoria bloqueiam merges duplicados para o mesmo ID de repositório, PR e SHA, entre métodos e
reinícios. Só uma rejeição definitiva permite nova proposta na hora. Uma reserva ou recibo incerto
permite uma 15 minutos depois, e só quando uma leitura nova mostra o PR ainda aberto, fora da fila e
no mesmo head (ou, para excluir uma branch, a branch ainda lá); um pedido aceito nunca permite. Não há consultas em segundo plano.

`github_pull_request_delete_branch` é uma operação separada com aprovação humana após um merge
verificado. Exige o SHA exato do PR mesclado. O Vults só apaga sua branch head inalterada no mesmo
repositório, excluindo branches padrão/base, protegidas ou com regras ativas. Confere antes de
apagar e verifica depois que a ref exata está ausente. O GitHub não oferece comparação e exclusão
atômicas de refs; se essa branch puder receber pushes simultâneos, mantenha-a e gerencie a limpeza
no GitHub. O merge nunca inclui exclusão de branch. As configurações do repositório podem excluir
branches automaticamente após o merge de forma independente.

A ação existente **Squash e merge** compartilha serviço verificado, gate e recibo durável. Sua
confirmação mantém a branch e distingue mesclado, na fila e pendente. Os controles do Chat usam
os controles existentes de GitHub ao vivo e do conector, orçamento por requisição e trace.
Nenhum controle altera regras, atualiza a branch base ou ignora uma proteção.

Quer outro serviço? Veja [Como adicionar um conector](../contributing/connectors.md).
