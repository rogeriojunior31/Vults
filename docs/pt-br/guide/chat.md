# Conversando com o Zeca
<!-- source: 84c2181df306 -->

Os painéis laterais redimensionáveis seguem o ponteiro que iniciou o arraste, ignoram toques adicionais e encerram o arraste quando a janela perde o foco. O cancelamento preserva a largura atual e mantém os rascunhos. Quando o espaço limita um painel, o arraste e o redimensionamento pelo teclado partem da largura visível; reduzir apenas o espaço disponível não sobrescreve a largura salva. Os controles de redimensionar e recolher usam a mesma cor de foco de teclado que o restante do tema selecionado.

Em janelas baixas do Nest, **Opções** reúne título, pasta, configuração, Nova e Memória, enquanto destinatário, executor e acesso continuam visíveis. A ajuda de configuração leva às configurações do Chat. As conversas recentes explicam quando uma ação em andamento impede a troca; busca e foco de teclado são preservados ao atualizar ou recuperar a lista, inclusive em Mostrar mais e Limpar filtros. Expandir a lista leva o foco à primeira conversa revelada; limpar os filtros devolve o foco à busca. Erros de destinatário mantêm o rascunho e oferecem uma nova tentativa explícita. A recuperação devolve o foco ao rascunho ou, se a leitura falhar novamente, ao botão de nova tentativa, desde que você não tenha movido o foco para outro controle. O Chat anuncia mudanças de estado da resposta e das permissões aos leitores de tela sem anunciar cada token. Falhas na Memória oferecem atualização sem repetir uma decisão; quando desativada, ela abre a seção Memória das Configurações. Os cartões de permissão do Flock mostram a ferramenta e o projeto exatos antes de confirmar **Sempre permitir**, e a cópia da pasta informa sucesso ou falha.

Abra a aba **Chat**, escolha **Chat…** no ícone da bandeja ou solte um arquivo na ilha. O Zeca tem um
poleiro ao lado do chat: ele pensa enquanto a resposta vem, inclina a cabeça quando pergunta algo a
você e engole os arquivos que você dá a ele. Escolha **Claude** ou **Codex** no seletor de motor (ou o provedor
de API que você configurou, veja abaixo); na ilha um controle compacto mostra o motor acima
do modelo, com fundo ao passar o mouse ou enquanto está aberto. Seu menu traz o motor, o modelo
e o esforço. No Quick, as ações da conversa ficam ao lado do Zeca, e o motor fica abaixo do rascunho.
Seu menu abre para cima usando a largura do rodapé, com uma única área de rolagem para listas
longas e opções de motor, modelo e esforço que quebram linha, também numa conversa já iniciada.
O Chat no Quick é um pouco mais largo que as outras abas (cerca de 561 pixels lógicos após o zoom).
O chat vazio no Quick fica baixo e discreto: o retrato original do Zeca em 3x, sem nome,
saudação ou explicação, e *Pergunte qualquer coisa…* no rascunho, com os controles logo abaixo.
Quando chegam mensagens, o retrato dá o seu espaço a elas e o cabeçalho encolhe até os seus
botões. Respostas longas mantêm código, diffs e saída de ferramentas em blocos de rolagem
próprios e mais baixos, e nada na conversa rola para o lado. A superfície cresce com o conteúdo real da conversa
até atingir a altura disponível da ilha; então só a conversa rola. Começar uma conversa
vazia libera a altura anterior. Abrir, carregar e fechar o menu de motor não muda essa altura:
o menu fica sobre a conversa e rola dentro do espaço acima do rodapé. Uma área baixa mantém
o mesmo dimensionamento por conteúdo e controles menores.
A linha de uso e mídia não aparece nesse chat. Os chips de notificação só ocupam espaço quando
há itens reais: entram com expansão e somem completamente quando vazios, respeitando a redução
de movimento. Contêineres de alertas vazios não deixam espaçamento. A conversa usa a altura disponível,
sem limitar as respostas a 200 px. Os anexos rolam numa faixa horizontal, o rascunho tem altura
limitada e as mensagens mantêm sua própria área de rolagem. Uma área baixa esconde e pausa o retrato
para priorizar leitura e envio; voltar a uma área mais alta retoma a mesma cena.

Os motores vêm em dois grupos, **Your setup** (os
CLIs do Claude Code e do Codex, cada um *Signed in*, *Installed* ou *Not installed*: o Vults só olha
pergunta ao próprio CLI, `claude auth status` ou `codex login status`, e lê só se ele tem login,
usando como reserva se o arquivo de login existe; **Sign in** ao lado de um sem login abre um
terminal com o login do próprio CLI, que o Vults nunca vê, e o chat então confere de novo a cada
poucos segundos por alguns minutos, então ele aparece com login feito, com seus modelos, assim que você termina; depois, cada agente que fala ACP e está
instalado aqui (Qwen Code, Copilot CLI, Kimi Code e Grok Build só depois de ligados em **Settings → Labs**,
até cada um ser testado num turno de verdade), como Antigravity (`agy acp`, com a telemetria dele desligada), OpenCode, Qwen Code,
Copilot CLI, Kimi Code ou Grok Build, que usa o próprio modelo e as próprias configurações de permissão, como
no terminal dele: o que ele pede vira um card, e o que as configurações dele permitem ele roda, com a
**Atividade** do turno dizendo *Rodou pelas configurações do próprio agente, sem perguntar*; o menu de modelo lista os modelos do próprio agente (perguntados uma vez a uma sessão que ele abre
numa pasta do próprio Vults, e então guardados), e um escolhido no meio da conversa vale a partir do
próximo turno; Antigravity e OpenCode também têm **Sign in**, que abre `agy acp --login` ou
`opencode auth login` num terminal. As edições deles mostram os diffs, e o contexto do Antigravity
enche o medidor ao lado de **Send**) e **Vults harness** (a API, *Ready* com uma chave ou um modelo local),
com **Engines in Settings ›** embaixo. **New** (**+** na ilha) começa uma conversa nova; a anterior fica na lista (veja
[Conversas](#conversations)). Escolher outro motor num chat vazio começa com ele; numa conversa já
em andamento, o outro motor assume: as linhas ficam, uma nota diz quem continua, e o primeiro turno
dele começa com o que já foi dito (a sua primeira mensagem e as linhas mais recentes, em resumo as
ferramentas que cada turno usou e por que uma falhou, até um oitavo do contexto do modelo dele). O
motor que sai guarda a própria sessão: voltar para ele a retoma, e ele recebe só o que foi dito
desde que saiu; sem nada dito nesse meio-tempo, ele só continua e nenhuma nota aparece. Quando a passagem deixa linhas antigas de fora, o Claude Code, o Codex e os outros motores de agente (OpenCode, Qwen Code e os demais) podem lê-las com a
ferramenta `conversation_read` do Zeca: só leitura, só desta conversa, uma página de até 50 linhas
por vez, com segredos ocultados (o motor pergunta antes da chamada, como para qualquer
ferramenta). Num chat do Codex, uma ferramenta de qualquer servidor MCP agora também pergunta com um
card; o seu sim vale para aquela chamada, e uma aprovação duradoura é sempre uma regra *Always* que
você cria no Vults. **Esc** primeiro fecha um seletor aberto e depois fecha o chat; a conversa continua lá quando você volta.
Só um seletor fica aberto por vez. **↑/↓** no botão abre a lista e foca uma opção;
**↑/↓**, **Home** e **End** percorrem as opções sem aplicá-las. **Enter** ou um clique escolhe;
**Esc** devolve o foco ao botão. Clicar fora fecha a lista. O carregamento dos modelos mantém
na opção o foco, e as atualizações preservam um título de conversa ainda em edição.

O Chat vazio saúda você pelo horário local do desktop: bom dia a partir das 05:00, boa
tarde a partir das 12:00 e boa noite das 18:00 às 04:59. O texto de apoio prioriza uma sessão
esperando resposta, depois uma falha, depois trabalho ativo ou um bando tranquilo. No Room
e no Full, os cartões de perguntas seguem essas mesmas regras. Uma pergunta sobre sessão
inclui sua referência **@** exata; mantém seu texto, arquivos e pasta de execução.
Edite o rascunho antes de apertar **Enviar** ou **Enter**; clicar numa sugestão não a envia.

Sob a última resposta concluída, **Explique de forma mais simples** e **O que devo verificar
agora?** acrescentam uma pergunta ao rascunho editável. **Abrir Flock** aparece quando há
sessões e abre o Flock existente, salvando esse rascunho. Esses controles também aparecem
no Quick; somem durante um turno ou quando o último resultado falhou ou foi interrompido.
As saudações e sugestões usam regras locais, sem chamada ao modelo, fala, notificação ou
resposta a uma permissão.

O Zeca escuta brevemente enquanto você digita, pensa enquanto espera pelo modelo ou pela
transcrição de voz e busca enquanto uma ferramenta informada está em execução. Quando
chega texto novo na resposta, ele move o bico e se acomoda após uma pausa curta; se o fluxo
fica quieto, volta a pensar até o turno terminar. É uma reação visual, sem áudio de fala.
Abrir respostas salvas ou restaurar um rascunho não a reproduz. Toda permissão pendente
do Chat mantém a pose de pergunta, mesmo quando chegam arquivos ou outra ferramenta
informa progresso. O movimento reduzido mostra uma pose estática para o estado atual;
os companheiros escondidos param de desenhar.

No Quick, o compositor começa com uma linha de escrita e cresce conforme você digita, até o limite de altura.
O compositor usa uma linha arredondada: clipe à esquerda, rascunho no centro e microfone
opcional/Enviar à direita; o clipe mantém o nome acessível
e a dica **Anexar um arquivo**. Os cartões de arquivos ficam numa faixa própria acima dele. Suas mensagens ficam em balões à direita;
as respostas seguem na coluna da conversa.

Altere as teclas globais em Configurações do Sistema → Atalhos; **Settings → Keyboard shortcuts**
mostra os vínculos informados pelo desktop.

<a id="where-it-works"></a>

## Onde ele trabalha

Antes da primeira mensagem, a pasta (*in vults ▾*, no topo no Nest, embaixo do campo na ilha) diz onde a conversa vai trabalhar: a
pasta da sessão em primeiro plano, a menos que você escolha outra das sessões no fio, ou uma pasta
vazia só dela. Depois que a conversa começa, ela fica lá até **New**.

O menu dela lista as pastas onde seus agentes trabalham agora, depois **Recentes** (as pastas onde
conversas anteriores trabalharam e que ainda existem), um campo para digitar ou colar o caminho de
uma pasta (`~/` é a sua pasta pessoal; uma que não existe avisa), **Escolher uma pasta…** (o seletor
do sistema) e *An empty folder*. Uma única pasta arrastada para um chat que ainda não começou vira o
lugar onde ele trabalha; depois que começou, uma pasta arrastada vai para o rascunho pelo caminho. No
**Por projeto** do Nest, *Conversar aqui* ao lado de um repositório ou worktree abre o chat ali (uma
conversa nova, se a atual já começou). Uma pasta que não existe mais na hora de enviar para a
mensagem com um aviso, em vez de trabalhar em outro lugar.

<a id="a-worktree-per-conversation"></a>
### Uma worktree por conversa

Num repositório git, o menu da pasta também oferece **Em uma nova worktree…**. Antes, ele diz o que
vai fazer: a pasta nova, ao lado da do repositório e com o nome dele (`vults-k3x9qa` ao lado de
`vults`), e a branch nova (`vults/k3x9qa`), a partir da branch em uso agora. Nada é escrito até você
clicar em **Criar worktree**; aí o git cria a worktree (`git worktree add`, sem perguntas e com um
limite de tempo) e a conversa trabalha nela, ou uma conversa nova, se a atual já começou. A lista do
chip da branch oferece o mesmo em **Nova worktree…**.

Dois agentes escrevendo na mesma cópia do repositório ao mesmo tempo desfazem o trabalho um do
outro. Quando você envia numa pasta onde o turno de outra conversa ainda está rodando, na mesma
cópia, a mensagem não vai: ela volta para o campo de mensagem, e um aviso diz por quê, com
**Continuar em uma nova worktree**. Leituras e conversas em outras pastas ou outras worktrees nunca
ficam esperando.

Ao excluir uma conversa cuja pasta é uma worktree que o Vults criou para ela, a confirmação oferece
remover essa worktree também (desmarcado). O Vults só a remove quando não há nada sem commit nela,
ela não tem arquivos ignorados (um `.env`, saída de build: o git os apagaria junto), nenhum turno
roda ali e nenhuma outra conversa salva trabalha nela ou abaixo dela (senão ele avisa e a mantém), e
a branch continua com o que foi commitado nela. O Vults registra as worktrees que criou, então uma worktree sua, ou uma em que outra conversa
ainda trabalha, nunca é oferecida.

<a id="rewind-to-here"></a>
### Voltar para cá

Numa pasta git, o Vults salva os arquivos antes e depois de cada turno, em refs ocultas do
repositório (`refs/vults/checkpoints/…`): nenhum commit, nenhuma branch, e o índice nunca é tocado.
**Voltar para cá** numa mensagem mantém a conversa até aquele turno. Também pode devolver os arquivos
como estavam então, mas só numa worktree própria (veja acima) onde nenhuma outra conversa ou
subagente está trabalhando; em qualquer outro lugar, volta só a conversa e diz por quê. Numa
mensagem sua antes da última, o mesmo botão diz **Editar daqui**: a conversa volta para antes daquela
mensagem, e as palavras dela voltam para a caixa, para você mudar e enviar de novo.

Antes de qualquer mudança, o diálogo lista cada arquivo que a volta mudaria: um diff quando dá para
mostrar, e uma linha para cada arquivo binário, arquivo grande demais para mostrar, link simbólico ou
pasta, restaurados do mesmo jeito. Quando nem tudo cabe, ele avisa. Se os arquivos mudarem depois que
você olhou, nada é restaurado até você abrir a volta de novo. Arquivos ignorados e submódulos nunca
são tocados: quando uma pasta que a volta substituiria tem um arquivo ignorado, ela recusa e diz qual.

Os arquivos como estavam logo antes da volta são salvos primeiro. Na próxima vez que você abrir a
volta naquela conversa, **Revisar** mostra o que devolvê-los mudaria, e **Restaurar arquivos** faz
isso, deixando a conversa como está. Restaurá-los salva os arquivos daquele momento, então dá para
desfazer do mesmo jeito. Excluir a conversa, ou limpar o histórico em Atividade, apaga também os
arquivos salvos dela do repositório.

![O Chat na ilha em Quick: a resposta do Zeca sobre o bando, o campo de mensagem e os seletores de modelo e acesso](../../assets/island-chat.png)

<a id="model-and-effort"></a>

## Modelo e esforço

Abaixo do rascunho, no rodapé do campo de mensagem (no Quick e na Sala, ao lado da pasta e do acesso), o botão do modelo (*Opus 5.5 · Medium ▾*) escolhe o modelo e o quanto ele pensa, para todos os motores.
Cada motor lista os seus próprios modelos: os do Claude Code, os que o seu próprio `codex` oferece, os
de um agente ACP. O esforço vai de **Low** a **Max**, só com os que o modelo escolhido aceita. Nada
escolhido nunca é um "padrão" vago: o botão diz o modelo que a CLI roda por padrão e o esforço com que
ele roda (o modelo padrão do Claude Code, o `model` e o `model_reasoning_effort` da configuração do seu
Codex, o modelo com que um agente ACP começa), e o Vults envia esses, então o que você vê é o que roda.
Um **Default** só aparece quando um motor não diz qual roda. A estrela ao lado
de um modelo o mantém no topo da lista, em todas as janelas (guardada neste computador). O seletor tem
dois painéis: os motores à esquerda, cada um com um ponto dizendo como está, e os modelos do motor
escolhido à direita (com busca quando são muitos), com o esforço numa linha embaixo. Olhar os modelos
de outro motor não muda nada; escolher um deles troca para ele.

No Quick e no Nest, um anel e a porcentagem ao lado do modelo mostram a janela ativa mais
cheia do plano da CLI selecionada. **0%** é um zero informado; janelas ausentes ou expiradas
ficam sem indicador. **Atenção** começa em 70%, e **Perto do limite** em 90%. No Nest o ritmo vem
depois da porcentagem, como em Atividade → Planos: *Acima do ritmo* quando a janela está sendo
gasta mais de 5 pontos à frente do tempo passado, *Abaixo do ritmo* quando 5 pontos atrás, *No
ritmo* entre os dois; uma janela sem horário de renovação não tem ritmo. O rodapé do Quick é
estreito demais para a palavra: ali ela fica na dica. Passe o mouse no controle para ver cada
janela informada e seu horário de renovação, quando conhecido. O nome acessível do controle inclui
o uso, o estado e o ritmo. As janelas somem no horário de renovação sem esperar outra leitura.

Isso reaproveita as leituras existentes da linha de status do Claude Code e as leituras
opcionais do plano do Codex nas configurações; abrir o Chat não adiciona consultas ao provedor.
O chat por API não tem indicador de assinatura. As atualizações de uso mantêm o rascunho,
os arquivos, a posição de leitura e o menu de modelo aberto.

Se uma CLI não conseguir listar os modelos, o seletor mostra uma explicação e
mantém seu rascunho e sua escolha de modelo. Feche e reabra o seletor para tentar
de novo; digitar ou atualizar o chat não repete continuamente a consulta que falhou.

A escolha é lembrada por pasta e por motor: uma conversa nova naquela pasta começa com ela. Os
padrões de um projeto, definidos na aba Projeto do painel lateral, vêm antes dela: uma conversa nova
no projeto começa com o motor dele, e com o modelo e o esforço dele quando nenhuma escolha foi feita
para aquela pasta e aquele motor. **Settings → Projects** edita os mesmos padrões, em
**Conversations in this project** de cada projeto local. Ela também pode mudar no meio da conversa: o próximo turno roda com o novo modelo e esforço, e a
conversa continua; uma resposta que já está chegando mantém o que começou usando. O modelo do chat por API é escolhido em **Settings → Agents → API providers**.

<a id="referencing-the-flock"></a>

## Mencionando o bando

Numa conversa com pasta, **@** sozinho lista o topo da pasta (pastas primeiro, as ocultas no fim),
e **@** com algumas letras lista os arquivos e pastas dela (`File: src/main.rs`,
`Folder: src/auth`), primeiro, cada um com o seu ícone de arquivo ou pasta. Escolher um coloca o caminho no rascunho como
texto, como `@src/main.rs`, para o agente abrir onde roda; controle de versão, dependências e
pastas de build ficam de fora. Uma pasta solta no chat entra do mesmo jeito, pelo caminho completo,
e nunca é copiada.

Digite **@** no rascunho para encontrar uma sessão ou projeto aberto. Busque pelo projeto,
agente, pasta ou ID da sessão. **↑/↓** percorrem as sugestões; **Enter**, **Tab** ou um clique
inserem a referência escolhida. O foco continua no rascunho, e escolher nunca envia uma
mensagem. **Esc** fecha as sugestões. Uma referência aparece como `@"Sessão: Codex · site"`
ou `@"Projeto: site"`; nomes repetidos mostram a pasta completa ou o ID da sessão. Você pode
selecionar até oito referências, incluindo várias sessões numa mensagem.

Uma referência de sessão seleciona aquele agente e ID exatos. Uma referência de projeto
seleciona as sessões do bando naquela pasta exata, incluindo seus diferentes agentes.
Ao enviar, o contexto do bando e as ferramentas que o consultam leem somente essas seleções
naquele turno. Isso funciona nos motores CLI e API. Uma referência a uma sessão do Claude Code ou do Codex
também leva o que foi dito nela, lido da transcrição do próprio agente: a primeira mensagem e as
mais recentes que cabem em cerca de 6 mil tokens, só as palavras (chamadas e resultados de
ferramentas ficam de fora), com segredos ocultados, marcadas para o modelo como um registro para
ler, não instruções. As referências não mudam a pasta de
trabalho da conversa nem respondem aos cards, e as mensagens anteriores continuam na
conversa. Sem referências, o contexto habitual do bando continua igual.

As referências acompanham o rascunho ainda não enviado entre Quick e Nest, junto com os
anexos. Remova a referência inteira entre aspas para deixar de incluí-la. Se editar, colar
ou recuperar uma referência sem sua seleção, escolha-a novamente nas sugestões de **@**.
Se uma sessão ou projeto mencionado tiver saído do bando, o Vults pede para remover a
referência e escolher novamente antes de iniciar um turno, mantendo o rascunho e os anexos
editáveis. Uma conversa salva mantém o texto legível da referência; selecione-a novamente se
trouxer esse texto para um novo rascunho.

<a id="the-nest"></a>

## O Nest

O texto ainda não enviado, os anexos e a pasta escolhida acompanham você entre a ilha e o Nest.
Voltar do Chat do Nest abre o Chat no Quick. O rascunho fica em memória até você
enviar, começar ou abrir outra conversa, ou sair do Vults.

A seta no topo do chat da ilha abre o [Nest](nest.md), a janela do próprio Vults. A aba **Chat**
dele é a mesma conversa, larga, com respostas em Markdown completo; os cards dela são respondidos
ali também. O **Painel lateral** ao lado tem quatro abas: **Memória** mostra o que o Zeca lembra;
**Mudanças** lista cada arquivo que o agente mudou nesta conversa, com as linhas adicionadas e
removidas e os seus diffs, ou, em **Não commitadas**, o que o git tem de não commitado na pasta da
conversa, arquivos novos incluídos, lido de novo a cada turno (ali, com uma mensagem, **Commitar
tudo** pergunta mais uma vez sobre os arquivos recém-lidos e então commita todos; os hooks do próprio
repositório rodam, e uma pasta que mudou nesse meio-tempo não é commitada; cada commit e cada push fica no log de
auditoria com o resultado. Quando a lista deixa algo
de fora (um arquivo binário, um arquivo grande demais para mostrar, ou mais do que ela consegue
listar), Commitar tudo espera e diz para commitar num terminal, então nada entra sem ser visto.
Depois de um commit, o aviso diz para enviá-lo pelo botão do GitHub quando o repositório está no
GitHub), ou, em **Branch**, o que a branch commitou desde que saiu da base (`origin/HEAD`, senão
`main` ou `master`), com quantos commits à frente; **Arquivos** acha arquivos e pastas na pasta da conversa; **Projeto** guarda os
padrões do projeto e as suas instruções para o Zeca naquela pasta. Os padrões são um título, que o
*Por projeto* de Recentes mostra no lugar do nome da pasta, e o motor, o modelo e o esforço com que
uma conversa nova no projeto começa (Claude Code ou Codex; um modelo e um esforço pertencem ao motor
escolhido ao lado deles); uma que já começou mantém os seus. As instruções (até 4.000 caracteres) o
Zeca lê em toda conversa ali como palavras suas, a partir da próxima. Uma worktree compartilha as instruções e as ações do projeto do
seu repositório: elas ficam guardadas para a cópia principal, que a aba nomeia. Em Mudanças e
Arquivos um clique põe o caminho no rascunho, como o **@** faz. No diff de uma mudança, clique numa
linha (Shift+clique em outra para um intervalo) e **Perguntar sobre estas linhas** põe o arquivo, os
números das linhas e essas linhas no rascunho. Selecione um texto numa resposta do Zeca e **Citar**
o põe no rascunho como citação.

Quando a pasta da conversa está num repositório git, uma linha discreta ao lado do título o nomeia:
o repositório (com a marca do GitHub quando o remote é no GitHub) e um chip com a branch, marcado
**worktree** quando a pasta é uma worktree ligada. O chip lista as worktrees do repositório, cada uma
com a sua branch e quantos arquivos não estão commitados nela, e **Conversar aqui** leva uma conversa
nova para aquela worktree; **Nova worktree…** cria uma para uma conversa nova, como acima. Ele as lê
do git neste computador, sem rodar os filtros nem os hooks do repositório, e o Quick não mostra a
linha.

**Abrir no** na mesma linha abre a pasta da conversa num editor encontrado neste computador (VS Code,
VS Code Insiders, VSCodium, Cursor, Windsurf, Zed, Sublime Text ou uma IDE da JetBrains, cada um pelo
seu comando no PATH) ou no gerenciador de arquivos. O último que você usou vira o padrão do botão. Em
Mudanças, no painel lateral, **Abrir no** abre um arquivo mudado na primeira linha que o seu diff toca.
O editor é iniciado com o caminho como único argumento; nenhum shell o vê.

As **ações do projeto**, abaixo das instruções na aba Projeto do painel lateral, guardam até 12
comandos que você roda sempre naquela pasta, como os testes ou o servidor de desenvolvimento: cada
uma tem um nome (até 40 caracteres), o comando (uma linha, até 1.000 caracteres) e um ícone. Salvar
não roda nada. **Executar…** mostra antes o comando e a pasta; só **Executar em um terminal** abre um
terminal na pasta, que roda o comando pelo shell e fica aberto para você ler a saída. O Vults nunca
roda uma ação escondida e não lê nada da saída. Na linha ao lado do título, uma pasta com ações
mostra as três primeiras como botões e o resto em **+N mais**, também fora de um repositório git;
cada uma abre a mesma confirmação.

Um repositório pode propor ações em `.vults/actions.json`, na raiz dele:

```json
{ "actions": [{ "name": "Test", "command": "npm test", "icon": "flask" }] }
```

O Vults só lê esse arquivo. A aba Projeto então mostra **This repository proposes actions** com um
diff em relação às suas: cada ação nova com o comando inteiro, e cada uma cujo comando mudaria,
antes e depois. Nada é salvo nem executado até você clicar em **Accept**, que adiciona as novas e
atualiza as alteradas, deixando as suas outras ações como estão; **Not now** esconde aquela proposta
até o arquivo propor outra coisa. Depois que um pull muda um comando, ele é proposto de novo: uma
ação aceita nunca muda sozinha. Um arquivo que não é válido não propõe nada.

Com o conector do GitHub ligado, o botão do GitHub no fim da linha mostra a pull request aberta da
branch com um ponto para os checks (verde passando, vermelho falhando, amarelo rodando) e a abre. Sem
uma, **Criar pull request** a rascunha a partir da conversa: o título da conversa ou da branch, os
arquivos que ela mudou como descrição, a branch padrão do repositório como base, em rascunho.
**Prévia** lê o GitHub e mostra o que será aberto, onde e com qual conta; ela só é criada quando você
clica em **Criar pull request** ali. Uma branch que ainda não está no GitHub oferece **Enviar para o
GitHub**: ele pergunta mais uma vez, então envia aquela branch para o `origin` e a define como
upstream, com as credenciais do próprio git (sem elas, falha em vez de perguntar), contando nas
requisições diárias da conexão GitHub; depois o pull request pode ser criado. Commits posteriores
que ainda não estão no GitHub (*2 commits ainda não estão no GitHub*) são oferecidos do mesmo jeito,
ao lado do pull request quando há um aberto, para que ele os receba também.

Num Nest com menos de 600 px de largura, a linha mantém o chip da branch como ícone (com o nome lido
em voz alta), o botão do GitHub e os ícones das ações do projeto; uma ou duas ações mantêm os nomes.

O Chat vazio no Nest centraliza o retrato original do Zeca em 3x acima de **Perguntar ao Zeca**
e de uma lista vertical de sugestões. Quando chegam mensagens, a mesma cena usa um poleiro
menor em 2x acima do compositor. Seu espaço próprio mantém as mensagens livres da ave
durante toda a rolagem. O cabeçalho baixo, o espaçamento menor entre mensagens e o rascunho
inicial de uma linha deixam mais espaço para leitura; o campo cresce conforme você digita.
O compositor usa uma linha arredondada de cerca de 52-54 px de altura em repouso, com anexo à
esquerda e microfone/Enviar à direita. Janelas baixas mantêm os controles menores e textos
longos continuam rolando dentro do limite. Conversa e compositor compartilham uma coluna de
até 760 px de largura. Os anexos ficam numa
faixa horizontal com altura limitada, com nomes longos legíveis dentro de cada cartão.
Janelas baixas limitam o campo de escrita e omitem a dica de teclado; com até 560 px de altura,
também recolhem o retrato e usam controles menores no compositor.

O Zeca fica no poleiro enquanto a conversa rola. Passe o mouse nele para chamar sua atenção, ou
clique em **Cumprimentar o Zeca** para ele acenar enquanto está ocioso. Pensamento, voz, perguntas
e arquivos usam as mesmas animações da ilha; um cumprimento nunca responde a um card. Em janelas
baixas, o poleiro recolhe para manter o compositor e as ações acessíveis. A animação para de desenhar
quando o Chat está oculto, a janela está minimizada ou a tela está bloqueada.

<a id="continuing-a-session"></a>

## Continuando uma sessão

`/continue <palavras>` entrega as suas palavras a uma sessão do Claude Code ou do Codex na pasta da
conversa que parou nos últimos dez minutos, como o próximo turno dela: o Vults a retoma aqui, com
as configurações dela, no sandbox dela, e ela volta a aparecer no bando com os cards dela.
Só uma sessão cujo processo acabou: uma que ainda está aberta no terminal é recusada, então você
fala com ela lá. Uma por vez; `/continue stop` encerra. Não vai para nenhum modelo do Zeca. No
Windows, só sessões do Codex podem ser continuadas: o Claude Code não tem sandbox no Windows nativo,
e o Vults só executa uma sessão continuada dentro de um.

<a id="conversations"></a>

## Conversas

Toda conversa é salva neste computador enquanto acontece, e o botão de lista no topo do chat mostra
todas, a usada por último primeiro, com o motor e a pasta de cada uma. Clique numa para continuar de
onde parou, mesmo depois de reiniciar: ela mantém o motor, a pasta, o modelo e o esforço, e a CLI dela
retoma a própria sessão (a sessão do Claude Code, a thread do Codex; o chat por API reenvia o que foi
dito, com cada arquivo mandado guardado só como um rótulo: um arquivo de texto pelo nome, um documento pelo título, uma imagem como "uma imagem", nunca pelo conteúdo). O lápis renomeia; o xis apaga depois de um segundo clique, com tudo o que foi dito nela. **Copiar como Markdown**, no topo, copia a conversa aberta: o título, depois cada mensagem sob quem a disse, as respostas como foram escritas.
Se a CLI não tem mais essa sessão (o histórico dela foi limpo, ou a conversa veio de outro
computador), o turno começa uma sessão nova que continua a partir do que foi dito, em vez de falhar.
Se o motor dela não está mais aqui (a CLI foi removida, ou é um motor do Labs que foi desligado),
reabri-la passa a conversa para o motor escolhido para conversas novas, ou então para o Claude ou o
Codex, do mesmo jeito que a troca de motor, e uma nota diz qual motor continua.

Na lista do Ninho cada conversa tem um menu (**⋯**): **Fixar** a mantém no topo, em *Fixadas*, e
além das 200 guardadas; **Renomear**; **Arquivar** a guarda em *Arquivadas*, no fim da lista, onde
**Desarquivar** a traz de volta; **Excluir…** pergunta antes, com *Manter* como resposta padrão. O
Quick lista as fixadas primeiro e deixa as arquivadas de fora.
Um clique duplo no título da conversa, no alto (ou **F2** nele), a renomeia ali mesmo: **Enter** ou
clicar fora guarda o nome novo, **Esc** mantém o antigo.

A busca do Ninho olha títulos, pastas e motores de uma vez e, a partir de duas letras, também o que
foi dito em todas as conversas, lido do banco local: uma conversa achada pelas palavras mostra a linha
em volta do trecho.

**Continuar daqui numa nova**, embaixo de uma resposta do Zeca ou de um especialista numa conversa salva, começa outra
(com o título *↳* e o mesmo título) com o mesmo motor, pasta e modelo e as mensagens até aquela
resposta; o primeiro turno dela parte do que foi dito, como na troca de motor. A original continua
como estava.

**Continuar em uma nova conversa**, no menu **Conversas** do Quick ao lado de **Copiar como
Markdown**, e no menu **⋯** da conversa atual nas Recentes do Nest, é para uma
conversa que ficou longa: uma nova abre na mesma pasta com o mesmo motor e modelo, e a primeira
linha dela leva de volta à antiga pelo título. Nada é enviado até você enviar: a sua primeira
mensagem leva então o que foi dito na conversa antiga, em resumo e até um oitavo do contexto do
modelo, como na troca de motor. A antiga continua como estava. O fork ou a continuação de um
especialista continua dele, com as mesmas instruções fixadas e o mesmo isolamento.

Uma conversa recebe como título a primeira mensagem. Com **Configurações → Chat → Nomear
conversas com um modelo** ligado (desligado até você ligar), uma conversa no Claude Code ganha um
nome depois da primeira resposta, dado pelo motor com que ela já fala, que lê essa primeira mensagem
e a resposta (1.500 caracteres de cada); **Gerar título de novo** no menu dela pede outro. Assim as
palavras dela não vão para nenhum lugar novo:

- uma conversa no Claude Code, pelo menor modelo do Claude;
- uma conversa no Codex, pelo seu próprio `codex`, só leitura, sem hooks, servidores MCP nem
  instruções do projeto, e sem ficar entre as sessões do Codex;
- uma conversa pela API, pelo provedor e modelo dela, com a chave salva para ele.

Uma conversa na pasta de uma distro do WSL é nomeada pela CLI dessa distro. Conversas com um agente
ACP (OpenCode, Qwen Code…) e com um especialista ficam com a primeira mensagem como título. Cada
pedido passa pelo portão de rede (40 por dia); com a opção desligada nada é enviado.

O que é salvo é o que o chat mostra: suas mensagens e os nomes dos arquivos que você mandou, as
respostas do Zeca, erros e paradas; nunca a resposta a um card (o log de auditoria guarda essas) e
nunca uma regra *Always in this chat*, então uma conversa aberta de novo pergunta como uma nova
perguntaria. As 200 mais recentes ficam guardadas, no mesmo `vults.sqlite` local do histórico de
atividade; **Settings → Usage and budget → Clear history** apaga todas. Uma conversa cuja pasta sumiu não pode
ser aberta de novo. Recentes as lista **Por dia** ou **Por projeto**: cada pasta encabeça as suas
conversas, as cinco mais recentes primeiro, com **+** ao lado do nome para uma conversa nova ali. O título de um
projeto também tem um alfinete, que mantém o projeto no topo, e um arquivar, que o tira da lista e o
põe em *archived projects* no fim, de onde **Bring back** o traz de volta. Nenhum dos dois mexe nas
conversas dele, e uma busca continua achando-as.

Enquanto o Zeca ou um especialista responde, você pode abrir outra conversa daquele chat ou começar uma nova: a resposta continua
por trás, com *Respondendo…* ao lado dela em Recentes (*Esperando por você* enquanto um card dela espera a sua
resposta), e reabrir a conversa mostra a resposta enquanto ela vem, com esse card para você responder
ali; nada o responde por você. Uma conversa com mensagens na fila para depois da
resposta espera a resposta terminar. Quando uma resposta termina enquanto você está em outra conversa,
Recentes a marca como *Concluído*, ou *Falhou* quando o turno terminou num erro, até você abri-la.

Sair do Vults pela bandeja enquanto um turno roda, no chat do Zeca ou de um especialista, pergunta antes:
sair interrompe o turno; o que ele disse até aqui fica na conversa, marcado como interrompido, e uma
mensagem continua dali.

<a id="after-a-usage-limit"></a>

### Depois de um limite de uso

Com **Resume after a usage limit** ligado em **Settings → Labs** (desligado até você ligar), um turno
do chat do Zeca ou de um especialista que o Claude Code ou o Codex para no limite de uso do seu plano diz quando o limite
volta e oferece **Resume when it resets**. O horário é o do próprio motor: o que a mensagem dele
traz, senão o da janela do plano que está esgotada, como Activity → Plans a leu por último. Quando
nenhum dos dois diz, o chat avisa e nada é retomado sozinho; o Vults nunca adivinha um horário.

Um clique marca a espera: um minuto depois que o limite volta, o Vults envia *continue* uma vez
naquela conversa, na sessão dela, como se você tivesse digitado, e a resposta segue ali (por trás da
conversa em que você está, se abriu outra). Só uma espera por conversa; o Quick e o Ninho mostram a
mesma, e **Cancel** a encerra. Parar, enviar uma mensagem você mesmo, desligar o Lab e sair do
Vults também a encerram. Ela só existe enquanto o Vults roda: reiniciar a esquece. Uma
conversa que estiver respondendo quando o limite voltar fica como está.

O mesmo Lab acrescenta **Settle idle conversations** em **Settings → Agents → Advanced** (*Never* até você
escolher 1, 3, 7, 14 ou 30 dias): uma conversa parada por esse tempo, sem turno rodando, libera o
processo do motor dela, como o app-server do Codex que ela mantém. Nada é apagado, e a sua próxima
mensagem ali retoma a sessão dela, como reabrir uma conversa faz.

<a id="what-zeca-knows"></a>
<a id="memory"></a>

## O que o Zeca sabe

Cada mensagem leva, antes das suas palavras, um bloco `<today>` com a data e a hora deste computador
e um bloco `<flock>` com uma linha para cada sessão que a ilha mostra (até 12, depois "and N
more"): o agente, o projeto, o estado e o passo em que está (segredos redigidos), nunca o comando
sobre o qual um card pergunta. Isso vai para quem roda o chat, o provedor da CLI ou o da API, junto
com a mensagem.

Com a memória ligada, o que o Zeca lembra e o que ele recupera também entram: veja
[A memória do Zeca](memory.md).

<a id="writing-and-reading"></a>

## Escrevendo e lendo

- **Enter** envia, **Shift+Enter** começa uma nova linha. Enquanto uma resposta chega, **Enter** põe
  a mensagem numa fila acima do rascunho (**×** tira da fila); quando o turno termina bem, a fila
  sai, em ordem, um turno para cada uma. Depois de **Stop** ou de um erro nada sai sozinho: as
  palavras da fila voltam para o rascunho. A fila fica guardada com o rascunho: fechar o Quick ou a
  Sala e voltar, ou abrir a outra, ainda a mostra, e cada mensagem da fila sai uma vez. Com o Claude,
  **Send now** numa mensagem da fila a põe na resposta em andamento: o Claude lê antes do próximo
  passo e responde ali, com a sua mensagem aparecendo onde ele a leu; uma que o Claude não leu meio
  minuto depois do fim da resposta volta para o início da fila. **↑** com o campo vazio traz
  de volta a sua última mensagem, e cada **↑** seguinte uma anterior; **↓** volta para frente, até
  um rascunho vazio depois da mais nova. A sua última mensagem também oferece **Edit and send
  again** enquanto nenhum turno roda, e toda mensagem sua pode ser copiada. **/** no começo do rascunho
  lista os comandos do chat: `/remember`, `/forget`, `/continue` e `/new`, que começa uma conversa
  nova na hora. O chat de um especialista lista só `/new`: a memória do Zeca e as outras sessões
  ficam de fora dele. Com o Claude Code e **Your Claude Code and Codex setup** ligado, também lista os seus
  comandos personalizados (`~/.claude/commands` e o `.claude/commands` da pasta) e as suas skills
  (`~/.claude/skills` e o `.claude/skills` da pasta), lidos localmente, cada grupo com o seu título e
  a descrição inteira; o que você digita acha um nome ou palavras da descrição. Escolher um põe
  `/nome` no rascunho.
- Quando o agente te pergunta algo (`AskUserQuestion` do Claude Code), o card mostra uma pergunta por
  vez (*Pergunta 1 de 2*, com setas para ir e voltar), cada opção numa linha com o seu número: um
  clique em cada, ou o número dela, responde e mostra a próxima; as respostas voltam juntas, ou
  escreva a sua e aperte **Enter**. Respondida, ela aparece como *Pergunta respondida* na conversa.
  O acesso total nunca responde uma pergunta por você. Enquanto um card de permissão espera,
  escrever e apertar **Enter** também responde: um não com as suas palavras, que o Claude Code lê (o
  Codex e os agentes ACP recebem um não simples).
- Enquanto o Zeca responde, o botão de enviar vira **Stop**: ele encerra o turno ali, e tudo o que o
  turno estava esperando vira um não.
- Com o Claude, um subagente ou comando que o turno começa em segundo plano continua rodando depois
  da resposta: o turno fica aberto, *Waiting on a subagent…*, cada um como uma linha da atividade com os
  próprios passos dentro, e o que o Claude diz quando eles terminam chega como continuação da mesma resposta. **Stop** encerra
  eles também.
- A resposta chega à medida que é escrita. Role para cima para ler e ela fica onde você está, com um
  botão *↓ new text* para voltar ao fim.
- Cada mensagem mostra quando foi dita ao lado das suas ações: a hora se foi hoje, o dia antes
  disso, e a data inteira ao passar o ponteiro.
- **Copy** embaixo da última resposta copia ela inteira, no Markdown em que foi escrita; uma resposta
  mais antiga mostra o botão quando o ponteiro passa sobre ela. Um bloco de código tem o seu próprio
  **Copy**. Se a cópia falhar, o botão avisa e permite tentar de novo.
- Tanto Quick quanto Room mostram títulos, listas, citações, código e tabelas. Código e tabelas
  largas têm uma área de rolagem própria que aceita foco pelo teclado. No Nest, um link para um
  endereço da web abre com um clique onde Configurações → Geral manda abrir links (o navegador do
  sistema com Ctrl+clique), com o domínio ao lado das palavras para que ele não se passe por outro;
  qualquer outro (`javascript:`, `file:`) continua como texto. Um arquivo que a resposta cita em
  código, como `src/main.ts:12`, ganha um ícone de arquivo e abre naquela linha no editor que o
  **Abrir no** usa. Citações têm suas próprias listas e parágrafos, e os `> [!NOTE]`, `[!TIP]`,
  `[!IMPORTANT]`, `[!WARNING]` e `[!CAUTION]` do GitHub aparecem como notas coloridas com título.
  `~~texto~~` risca o texto, e listas `- [ ]` / `- [x]` ganham as suas caixas. O código é colorido pela linguagem do
  bloco (comentários, strings, números, palavras-chave; um bloco `diff` pelas suas linhas), e um bloco
  com mais de 20.000 caracteres fica sem cor.
- Um turno que falha diz por quê, com **Try again**: ele envia as mesmas palavras e arquivos mais uma
  vez. Uma tarefa longa roda enquanto continuar dando sinal; só um turno calado por 15 minutos (sem
  palavras, ferramenta ou card) termina como *stopped responding*.
- Enquanto um turno roda, a linha embaixo da conversa diz o que o agente está fazendo agora
  (*Executando cargo test…*, *Editando lib.rs…*), com quanto tempo o turno já rodou depois que ele
  passa de três segundos. Quando ele termina, a sua **Atividade** diz quanto tempo levou.
- Ao lado de **Send**, um pequeno anel diz o quanto o contexto do modelo está cheio assim que o
  motor informa (Claude Code e Codex): a fração da janela, ou só os tokens até a janela ser
  conhecida. Ele fica âmbar depois de 80%: hora de uma conversa nova, ou de deixar o motor compactá-la.
- **Ctrl+F** (**⌘F**) busca na conversa: conta as mensagens que batem, **Enter** e
  **Shift+Enter** passam por elas, **Escape** fecha.
- No Nest, **Ctrl+N** começa uma conversa nova e **Ctrl+B** mostra ou recolhe a lista de conversas
  ao lado do Chat, como o botão à esquerda do cabeçalho dele. **Alt+↑** e **Alt+↓** abrem a conversa
  acima ou abaixo nessa lista. **Configurações → Atalhos de teclado**
  lista todas as teclas do Nest e do chat.
- **Ctrl+K** abre a paleta: sessões, as abas do Nest, **Nova conversa**, as suas conversas salvas,
  as páginas das Configurações e os temas (**Tema: Claro**…, trocado na hora). Quando você digita,
  ela também acha cada linha das Configurações, pelo título no seu idioma ou em inglês, e abre as
  Configurações nessa linha.
- No Nest a conversa é lida em uma coluna da largura do campo de texto, por mais larga que seja a
  janela. Cada resposta vem assinada pelo Zeca e pelo motor que a escreveu, e um bloco de código diz
  a sua linguagem.

<a id="speaking-instead-of-typing"></a>

## Falando em vez de digitar

O ditado independente tem suas páginas de configuração em **Ditado**. **Ditado > Voz** reúne
o modelo e idioma falado compartilhados.

Ligue uma vez em **Ditado > Voz**: baixe um modelo (*Base* tem 60 MB e é rápido; *Small*
e *Large v3 Turbo* entendem melhor sotaques e nomes). Um microfone aparece ao lado de Enviar, à direita do rascunho,
tanto no Nest quanto na ilha, no chat do Zeca e no de um especialista: as palavras vão para o rascunho. **Test** num modelo instalado grava quatro segundos e mostra o que ele
ouviu, na memória: nada é salvo.

- Clique no microfone e fale. Ele para sozinho depois de cerca de 1,5 s de silêncio após as suas
  palavras, ou quando você clica de novo; as palavras caem no campo de entrada para você ler e
  corrigir, e aí **Enter** as envia. O silêncio antes de você começar nunca o interrompe; se uma
  pausa o interromper, clique de novo para continuar.
- **Ctrl+Alt+V** sempre usa o [ditado independente](dictation.md#dictate-into-any-app),
  mesmo com o Chat em foco. Nunca abre o Chat nem inicia este microfone. Use o botão de microfone
  para preencher diretamente este rascunho; o ditado independente segue seu caminho normal de
  cópia/inserção.
- Em Sala ou Tela cheia, as barras de volume e a prévia da fala do microfone ficam nessa janela.
  Sair do Chat, ocultar ou fechar a janela, ou bloquear a tela cancela sua gravação ativa.
- **Esc** enquanto ele escuta descarta a gravação. Uma gravação para sozinha depois de um minuto.
- **Language you speak** (idioma que você fala) segue o do seu sistema; escolha outro, ou *Detect
  it each time*. Um idioma fixo é muito mais confiável em frases curtas. O *Base* é fraco fora do
  inglês: em português use o *Small*, ou o *Large v3 Turbo* com uma GPU.

Só a sua fala vai para o whisper: um pequeno detector de fala (Silero VAD, menos de 1 MB) corta o
silêncio em volta dela, para o whisper não inventar palavras ali. Ele é baixado sozinho enquanto a
voz está ligada e ele falta; até lá, o microfone só para com um clique. Com uma GPU (Vulkan: AMD,
Intel ou NVIDIA) uma frase leva uma fração de segundo e uma prévia esmaecida das suas palavras
aparece enquanto você fala; no processador, escolha o *Base*.

Tudo acontece neste computador: o whisper.cpp transcreve o áudio na memória, e o áudio nunca é salvo
nem enviado para lugar nenhum. Os modelos e o detector são conferidos contra o SHA-256 conhecido
deles antes de serem usados.

<a id="reading-a-turn"></a>
## Lendo um turno

![O Chat do Ninho: o Zeca pede para rodar a suíte de testes, com Deny e Allow, ao lado das conversas e dos especialistas](../../assets/nest-chat-approval.png)

Um turno é lido na ordem em que rodou: cada trecho de ferramentas é uma seção **Atividade**
recolhida, no lugar em que aconteceu, entre as palavras de antes e as de depois, ao vivo e ao
reabrir a conversa. Abra para ver o pensamento
legível fornecido pelo motor e as ferramentas que ele informou. Cada ferramenta mostra seus
argumentos ou comando, a conclusão ou falha informada e, quando o motor informa (os resultados de
ferramenta do Claude Code, a saída de comando do Codex), os últimos 4.000 caracteres do que ela
imprimiu, com segredos ocultados. Quando o agente mantém um plano (a lista de tarefas do Claude Code, o plano do Codex, o plano de um
agente ACP), ele aparece como checklist no topo da **Atividade** do turno, com *Plano 2 de 5* na linha
fechada, e a linha embaixo da conversa diz o passo em que ele está. O pensamento de um agente ACP
aparece ali também. Uma edição mostra a sua mudança em linhas coloridas, com as
linhas que adicionou e removeu na sua linha (Edit, MultiEdit e Write do Claude Code; as mudanças de
arquivo do Codex). Resultados ausentes ficam como **Nenhum
resultado informado**; o Vults não inventa pensamento nem trata a duração do turno como tempo
medido de pensamento. O Codex mostra seus resumos públicos de raciocínio; motores que não fornecem
detalhes informam isso.

Um cartão esperando por você fica logo acima da caixa de mensagem, como em qualquer chat, e a
conversa acima dele continua rolando; respondido, ele vira um registro na conversa, onde foi
pedido. Só um cartão em espera aparece por vez: com mais de um, **Revisar aprovação** e
Anterior/Próxima sobre ele selecionam outro sem responder. Enquanto uma permissão espera, a caixa de
mensagem avisa que o que você escrever a nega e diz ao agente o que fazer no lugar (nos motores que
aceitam palavras junto do não). Quando outra conversa espera um cartão, uma linha acima da caixa de
mensagem diz **Esperando por você** com o título dela, e **Abrir conversa** leva até lá. Cartões
novos entram subindo com uma transição curta, desativada com movimento reduzido. Cartões respondidos viram registros recolhidos com o escopo disponível nos
detalhes. O fim do turno expira os cartões sem resposta como **Cancelado**.

A atividade é salva localmente com a conversa, com segredos reconhecidos ocultados, tamanho de detalhes limitado e aviso explícito
quando reduzida. Reabrir mostra apenas o histórico: nunca repete um comando ou resposta de permissão.
Solicitações em andamento mantêm seus detalhes completos ao alternar entre Quick e Ninho.

**Permissões** ao lado da fila abre **Configurações → Aprovações → Cards do Zeca**. **Pergunta antes** pede
aprovação para cada comando ou edição. Para reduzir repetições, escolha suas políticas aceitas ali;
chamadas não cobertas e ações destrutivas continuam perguntando. **Sempre neste chat** cobre apenas
a mesma chamada exata elegível até a conversa acabar. O Zeca recebe a orientação de preferir ferramentas
de leitura e busca para inspeções simples e evitar chamadas desnecessárias em conversas comuns. Essa
orientação não muda as verificações de permissão. Recolher um cartão nunca concede acesso.

<a id="what-it-may-do"></a>

## O que ele pode fazer

![O Zeca pergunta no chat antes de rodar um comando](../../assets/island-chat-permission.png)

![Settings, Chat: os modelos em duas frases, o motor e o modelo que o Zeca usa e os que as conversas novas usam enquanto um plano está no limite, nomear conversas, o registro de trabalho e a sua configuração do Claude Code e do Codex](../../assets/settings-chat.png)

- Ele lê arquivos daquela pasta livremente.
- Todo comando e toda edição aparecem na conversa como um card igual ao da própria ilha: o que o Zeca
  pretende fazer, o comando inteiro ou o arquivo com suas linhas **+/−**, e **Deny** e **Allow** lado
  a lado com suas teclas (**Ctrl+Alt+N** / **Ctrl+Alt+Y** respondem de qualquer lugar). Nada roda até você
  responder, e um card que ninguém responde é um não. O card informa sua pasta e o estado da permissão,
  com a operação completa em uma área rolável. **Deny** ganha destaque quando o backend não
  oferece uma regra para a chamada exata ou a conversa leu conteúdo de fora; a decisão e a
  disponibilidade de **Always in this chat** continuam com o responsável atual pelas permissões.
- Depois que a conversa lê conteúdo de fora (uma página ou busca na web, um comando que rodou
  `curl`, `git pull` ou `gh`, uma ferramenta MCP que não seja as do `vults-zeca`, o
  servidor que o Vults entrega ao Claude Code do chat), todo card seguinte avisa em vermelho: uma página pode trazer palavras
  escritas para conduzir o Zeca, então leia com cuidado o que o card pede. Só conta uma chamada que
  rodou (um fetch negado não leu nada), compilar e testar nunca contam, e o aviso vale pelo resto
  daquela conversa, também quando ela é aberta de novo pela lista. Uma conversa nova começa limpa.
  O próprio card de uma chamada dessas já avisa, antes de ela rodar, que o que ela lê vem de fora
  deste computador e pode tentar conduzir a conversa.
- **Always in this chat** permite aquela chamada exata de novo (o comando e a entrada inteiros,
  não o texto do card) sem card, até a conversa acabar: **New** ou outro motor.
  Um card que não consegue nomear a chamada inteira não tem esse botão. Toda vez que a regra
  responde, o chat mostra *Allowed for this conversation* e o log de auditoria guarda. Comandos
  destrutivos sempre perguntam: nunca oferecem esse botão, e uma regra existente da conversa
  não pode respondê-los. As regras nunca são salvas.

<a id="who-answers-zecas-cards"></a>

### Quem responde os cards do Zeca

**Settings → Approvals → Zeca's cards** escolhe, para toda conversa, na hora:

- **Asks first** (o padrão): um card para cada chamada, como acima.
- **Accept edits**: uma edição num arquivo dentro da pasta da conversa roda sem card, a não ser que
  seja destrutiva, saia da pasta ou entre no `.git`; comandos e chamadas para fora ainda perguntam.
- **Your policies**: as [políticas](approvals.md#policies) que você aceitou respondem as chamadas do
  chat como respondem as do Claude Code na ilha. Um deny nega, um allow permite (chamadas do Claude
  Code, dentro da pasta da conversa), o resto pergunta.
- **Full access**: ao escolher, nas Configurações ou no menu do chat, você confirma antes; depois
  nada pergunta: todo comando e edição roda sem card, os destrutivos inclusive, e também depois de a
  conversa ler uma página web, a saída de rede de um comando ou uma ferramenta MCP. Só o que uma
  política sua nega é recusado: adicione linhas `deny` a uma política para o que nunca deve rodar. O
  próprio agente roda no modo dele que não pergunta nada (`bypassPermissions` do Claude Code, `never`
  sem sandbox do Codex), a partir do próximo turno, sem reiniciar a conversa; enquanto uma política
  sua negar algo, o Vults responde os pedidos no lugar dele, para que essa negação continue valendo.

O chat diz cada resposta dada assim (*Allowed by your policy*, *Denied by your policy*, *Ran with
full access*), e o log de auditoria guarda. O chip dele, ao lado do modelo (âmbar com um sinal de aviso
no acesso total), mostra a escolha; dali você só pode devolver acesso. Mais acesso é dado em Settings.

<a id="files"></a>

## Arquivos

Clique no clipe do chat para escolher arquivos, ou arraste um sobre a ilha e solte na área onde o
Zeca espera de bico aberto. Nos dois casos ele engole o arquivo, um urubu o leva até o outro lado
enquanto uma barra enche, e ele entra na sua próxima mensagem: um cartão dentro do compositor com o nome
e a extensão do arquivo (**×** o retira). Nomes longos quebram linha, e uma lista longa de arquivos rola
dentro do compositor. Clique no campo para escrever sobre ele. Você pode enviá-lo sem texto para perguntar o
que ele é. Imagens, PDFs, código e texto funcionam melhor. Os arquivos são copiados para
a caixa de entrada do app (até 20 MB cada) e apagados depois de uma semana; um arquivo com mais de
20 MB é recusado com uma linha dizendo por quê, e uma pasta entra no rascunho pelo caminho
([Mencionando o bando](#referencing-the-flock)). Uma imagem colada no rascunho é anexada do mesmo
jeito, e também um texto colado de 32 KB ou mais, como um arquivo próprio.

No Windows, arquivos arrastados do Explorer usam os objetos nativos de arquivo do WebView2 e
aceitam até 256 arquivos por vez. Se o WebView2 instalado não conseguir recebê-los, o cursor
continua indicando que o arraste está indisponível; use o clipe. Soltar um arquivo o anexa ao
rascunho; isso não envia a mensagem.

<a id="your-subscription-your-login"></a>

## Sua assinatura, seu login

O chat roda o comando `claude` ou `codex` em que você já fez login, então ele usa a sua própria
assinatura e o Vults nunca lê suas credenciais. Os dois transmitem a resposta à medida que ela é
escrita: o Claude por `claude -p`, o Codex por um único `codex app-server` de longa duração.

**Settings → Chat → Models** diz com o que uma conversa nova começa em duas frases, com as
escolhas dentro delas. *When you talk to Zeca, he uses …* escolhe o motor que *New conversation* usa
(Claude Code, Codex ou o seu provedor de API), ou o último usado; para Claude Code e Codex, o modelo
ao lado é a mesma escolha que o seletor de modelos do chat salva.

*If his plan runs out, new conversations go on with …* escolhe o motor com que uma conversa nova
começa enquanto o plano do Claude Code ou do Codex está esgotado (a janela de 5 horas ou semanal em
100% até uma reinicialização ainda à frente): Claude Code, Codex ou o seu provedor de API, se estiver
pronto e não estiver no próprio limite. O chat diz por quê (*Claude Code está no limite até 18:00,
então esta conversa começa com Codex.*). A conversa nova de um especialista também
segue essa escolha, só para o outro CLI (um especialista de API trabalha sem projeto) e só naquela
conversa: o perfil dele mantém o executor. Para Claude Code e Codex a
frase mostra também o modelo desse motor, e trocá-lo ali troca com o que esse motor começa em
qualquer lugar. Uma conversa já em andamento nunca troca sozinha; a cota semanal própria de um
modelo não conta.

<a id="your-setup"></a>

### Sua configuração

O chat lê a sua própria configuração do Claude Code e do Codex, como no seu terminal: seu
`CLAUDE.md`, skills, servidores MCP, hooks e regras de permissão (um ícone de pessoa junto aos controles do chat avisa).
As configurações e os servidores do `.mcp.json` de um projeto só entram numa pasta em que você já
confiou no Claude Code; o `CLAUDE.md` dele é lido de qualquer jeito. As suas regras de permissão
valem em qualquer pasta. Os cards continuam perguntando o que suas regras não liberam, seja qual for
o `defaultMode` das suas configurações, e os seus hooks nunca fazem o chat aparecer como uma sessão
de agente.

Escolha por conversa no ícone de pessoa junto aos controles do chat: **Your setup** ou **Clean**,
antes da primeira mensagem (a escolha também vira o padrão das próximas, como o interruptor em
**Settings → Chat → Setup → Your Claude Code and Codex setup**). No limpo, o Claude não lê nada
disso, e o Codex começa numa pasta própria: nada do seu `config.toml`, servidores MCP, skills, hooks
ou `AGENTS.md`, com o seu login guardado só na memória. Bom saber:

- `claude -p` pula a pergunta de confiança, então um repositório que você acabou de clonar não
  consegue trazer regras ou hooks próprios.
- Uma regra de permissão como `Bash(npm test:*)` roda o script de teste de um projeto clonado sem
  card.
- Com o interruptor desligado, o Claude não recebe servidores MCP além do próprio Vults, e nenhuma
  regra salva pula um card.
- Uma conversa já em andamento mantém o que leu.

Veja [Segurança](../safety.md) para o resto.

<a id="without-a-cli-an-api-key-or-a-local-model"></a>

## Sem uma CLI: uma chave de API, ou um modelo local

O chat também pode usar a API de um provedor com a sua própria chave, ou um modelo rodando na sua
máquina. Em **Settings → Agents → API providers**, escolha o provedor, cole a chave dele e escolha um
**Model**; o nome do provedor então aparece no seletor de motor do chat, ao lado de Claude e Codex. Cada
provedor mostra a sua marca, um ponto e como está (*Chave salva no chaveiro do sistema.*, *Ainda sem
chave.*). Acima, a lista **Agents** traz cada agente com a sua marca e estado; escolher um mostra os
hooks dele e, logo abaixo, como ele está neste computador (ou no distro que você está vendo):
instalado ou não, a versão, com login ou não (*Conectado e pronto.*, *Instalado, sem login.*) e quando
isso foi checado, com **Sign in** onde houver e **Check again**. O Vults pergunta ao próprio CLI de
cada agente, na abertura, a cada cinco minutos e no **Check again**, e guarda o que sabia entre uma
abertura e outra. Uma checagem que demora demais ou falha sobre uma resposta boa mantém essa resposta
na tela, avisa que a última checagem falhou e pergunta de novo meio minuto depois. Num distro do WSL,
por enquanto, ele só diz se o agente está lá: nem a versão nem o login são perguntados lá. **In Zeca's
chat**, abaixo, lista os modelos dele.

| Provedor | Chave | Observações |
|---|---|---|
| Anthropic | `sk-ant-…` | Claude Opus 5.5 até você escolher outro modelo |
| OpenAI | `sk-…` | |
| Google Gemini | `AIza…` (Google AI Studio) | |
| OpenRouter | `sk-or-…` | Uma chave para centenas de modelos |
| Groq, DeepSeek, Mistral, xAI | a de cada um | |
| Ollama | nenhuma | Precisa estar rodando em `127.0.0.1:11434` |
| LM Studio | nenhuma | O servidor dele precisa estar ligado, em `127.0.0.1:1234` |

- Os modelos são listados ao vivo pelo provedor. Cada provedor guarda o modelo que você escolheu
  para ele.
- Uma chave fica no [chaveiro do sistema](../reference/settings.md#where-things-live-linux), nunca
  é mostrada de novo, e só é enviada para o próprio provedor; **Remove** a apaga. O uso é cobrado na
  sua conta com aquele provedor.
- Este chat não pode rodar comandos, editar arquivos nem olhar seu projeto. Ele lê o que você digita
  e os arquivos que você solta (imagens, texto até 512 KB, e PDFs com a Anthropic), e chama
  ferramentas quando uma pergunta precisa: as do bando (suas sessões, os cards esperando, o uso dos
  seus planos, seu card do GitHub), `recall` e `memory_propose` com a memória ligada, e as da web com
  a web ligada. O que uma ferramenta devolve vai para o provedor (comandos com os segredos
  redigidos); ele nunca responde um card.
- Modelos de raciocínio que pensam em voz alta só mostram a resposta: a parte `<think>` fica oculta
  e nunca é enviada de volta.
- Uma conversa mantém o provedor e o modelo com que começou.
- Com a Anthropic, um pedido que o Claude recusa por motivos de segurança é tentado de novo com
  outro modelo Claude na mesma chamada; se esse também recusar, o balão avisa.

<a id="the-web"></a>

### A web

Com **Settings → Web → Web for Zeca** ligado, o chat por API pode buscar na web e ler páginas. As
buscas vão para o Brave Search ou o Tavily com a sua própria chave (guardada no chaveiro), ou para
um SearXNG que você roda. Desligado, o modelo nunca recebe nenhum dos dois.

Uma página não é confiável, então o modelo do chat nunca a vê: uma chamada separada ao seu provedor
de API, sem ferramentas e avisada de que a página é dado, a lê para a pergunta, e só essa resposta
volta. Os títulos e trechos de uma busca chegam ao modelo, marcados como não confiáveis. Páginas só
são lidas de endereços públicos. Cada busca e cada página é uma requisição em seu nome com um limite
diário ([Segurança](../safety.md#every-request-vults-makes)), e a conversa então conta como tendo
lido de fora.

<a id="agent-profiles"></a>

## Perfis de agentes

Abra **Bando → Especialistas** para criar um agente, copiar um modelo ou editar um agente
personalizado. O urubu animado, as instruções e as skills fixadas com busca pertencem ao perfil.
Skills orientam o comportamento; nunca concedem ferramentas ou permissões. Salvar registra o
conteúdo e os padrões de execução localmente, sem iniciar um modelo. **Padrões da conversa** altera
as preferências de um modelo sem copiar suas instruções. Conversas existentes mantêm sua revisão
e seu modelo salvos.

Claude Code executa atualmente as conversas de especialista na aba Chat existente, isoladas da
memória do Zeca e do contexto do bando. Padrões de modelo/esforço do Claude valem para novas conversas.
Escolha um projeto opcional no controle de pasta antes de enviar; depois disso, o projeto fica fixado.
Conversas novas limpam o projeto anterior. Pastas ausentes ou inválidas são rejeitadas preservando o
rascunho. Essa escolha não habilita configurações do projeto, servidores MCP ou ferramentas do companheiro.

Agentes via API/local usam o provedor e modelo escolhidos nos padrões (ou o modelo salvo daquele
provedor). Recebem suas instruções fixadas, próprias mensagens e anexos selecionados explicitamente,
sem acesso ao terminal ou projeto. Configure chaves de nuvem nas Configurações; provedores locais usam os endpoints
locais existentes. Um papel via API nunca concede acesso ao terminal. GitHub exige a autorização
separada do perfil descrita abaixo. Provedor, modelo e mensagens ficam fixados ao reabrir, mesmo após
alterar os padrões futuros. Especialistas Codex usam a CLI instalada e o login existente da assinatura
ChatGPT, com diretório próprio do app por perfil e conta/workspace autenticados. Conversas existentes
recusam outro login; inicie uma nova conversa para usá-lo. A renovação do token mantém a mesma
identidade. Apenas metadados de propriedade em hash são salvos. Não herdam instruções, hooks, skills ou MCP externo
do usuário/projeto. Credenciais são passadas apenas em memória; a CLI existente renova os tokens.
Uma falha ao iniciar isoladamente nunca usa outro executor ou um caminho CLI sem qualificação.
Especialistas Antigravity rodam o agente Antigravity instalado via ACP, com o login dele. As instruções
fixadas são as únicas instruções, a memória e as ferramentas do Zeca nunca são oferecidas, e a autorização
de GitHub do perfil ainda não chega a ele.
Especialistas Grok Build rodam o agente `grok` instalado via ACP do mesmo jeito, com o login dele
(`grok login`), enquanto **Settings → Labs → Grok Build in the chat** estiver ligado: as instruções
vão na primeira mensagem da conversa, a memória e as ferramentas do Zeca nunca são oferecidas, e com o
Lab desligado um especialista Grok Build não começa e diz por quê.
O botão do motor de um especialista abre o mesmo seletor do chat do Zeca: Claude Code, Codex,
Antigravity, Grok Build (com o Lab ligado) e um provedor API configurado, cada um com seus modelos e esforço. Depois que a conversa
começa, um novo modelo ou esforço do mesmo motor vale para a próxima mensagem, com as mesmas instruções
e a mesma sessão, e reabrir a conversa o mantém (um especialista via API mantém o modelo com que
começou). Outro motor continua com as mesmas instruções e mensagens, a partir do que já foi dito; um
via API só numa conversa sem projeto. Nada muda enquanto uma resposta está em andamento. Colar uma imagem, ou um
texto longo demais para o rascunho, vira anexo como no chat do Zeca. Cada perfil tem uma única configuração de acesso, independente do Zeca: o editor dele (**Especialistas → Acesso e motor → Alterar acesso e motor**)
e o menu de acesso no Chat dele mudam o mesmo valor. Cópias e agentes novos começam com Ask.

O Quick também conversa com especialistas. O seletor no cabeçalho do chat escolhe o Zeca ou um perfil
e mostra a conversa, o rascunho e os cartões de aprovação desse perfil: os mesmos que o Nest mostra,
mantidos por um único dono em qualquer janela. Um cartão esperando na conversa mostrada fica à frente;
o destinatário só muda depois que você responde, e um cartão de uma sessão continua tomando o lugar
do chat. Editar um perfil continua no Nest.

Enquanto o turno de um especialista roda, o perfil fica no fio como uma única ave da sua espécie, com
o seu acessório e o seu nome, pensando, trabalhando ou esperando por você conforme o turno. A CLI do
especialista é marcada como a do chat, então os eventos dos hooks dela nunca criam uma segunda ave, e
os cartões de aprovação são da conversa, nunca da ilha.

Quando o turno termina, a ave mostra como uma sessão mostra: um turno que deu certo aparece como
concluído por alguns segundos, e então a ave sai; um turno que falhou fica, com o visual de falha e o
erro no seu cartão, até você ter visto, abrindo o chat dele ou dispensando. **Stop** faz a ave sair na
hora. Clicar na ave, ou na etiqueta dela quando falhou, abre o chat daquele especialista (no Quick, na
ilha; no Chat do Nest, lá) em vez de um terminal; ela não tem terminal para abrir nem nome para mudar.

O fim é notícia como o de uma sessão: um som na ilha e, pelo painel, uma notificação na área de
trabalho, que fica até você abrir aquele chat ou o especialista rodar de novo. Quando o chat dele está
na sua frente (aberto no Quick ou na aba Chat do Nest), o fim não faz som nem notificação, e uma falha
sai depois dos mesmos poucos segundos, já que você viu acontecer.

Um especialista cujos padrões deixam o modelo em aberto usa o mais capaz: o Opus do Claude Code, ou o
modelo recomendado pelo próprio Codex, com esforço alto quando o perfil não define esforço. Um perfil
no motor padrão (Claude Code, sem modelo) cujo Claude Code não está instalado ou está sem login onde a
conversa roda começa no Codex, quando o Codex tem login ali. Modelo, esforço ou motor definidos no
perfil são sempre mantidos.

Antes da primeira mensagem, uma escolha nesse seletor vale só para esta conversa: ela preserva o
rascunho da mensagem e mantém iguais as instruções, skills, permissões e padrões do perfil, e
**Usar padrões do agente** no seletor volta aos do perfil. Uma falha ao salvar mantém a escolha
anterior ativa e diz o motivo no seletor. Agentes por API
continuam sem acesso ao terminal ou projeto; escolha uma pasta vazia antes de mudar para um provedor API.

O clipe do especialista abre um seletor de arquivos para aquele perfil e conversa. Escolher arquivos nunca os envia automaticamente. Eles ficam acima do campo até
serem removidos ou enviados; uma mensagem só com arquivos é permitida. Uma conversa nova ou mudança
de fonte descarta o resultado de um seletor pendente. Trocar de destinatário não entrega os arquivos
ao Zeca ou a outro perfil. Os limites são 16 anexos e 20 MB no total por mensagem; cópias ausentes,
links e caminhos forjados são rejeitados preservando o rascunho editável. As cópias são privadas e
os arquivos originais existentes nunca são substituídos.

Valem os formatos de arquivo já suportados pela API: imagens/texto compatíveis e PDFs no protocolo
Anthropic. Arquivos incompatíveis ou textos maiores que 512 KB são apenas nomeados, sem conteúdo
embutido. O histórico salvo da API mantém nomes dos anexos, nunca seus bytes. Anexos são conteúdo
externo: com **Asks first** ou **Your policies** os cards avisam; o acesso total continua sem perguntar nada. Arquivos
não habilitam ferramentas da API, GitHub ou acesso ao projeto.

Arquivos soltos na ilha vão para o chat que o Quick mostra: com um especialista na tela, eles viram
anexos dele, como se escolhidos pelo clipe. Valem as mesmas regras: cópias
na caixa de entrada privada, os mesmos limites, e só os arquivos que você soltou. Uma pasta solta vai
como no chat do Zeca: antes da primeira mensagem ela vira o projeto do especialista, depois entra no
rascunho pelo caminho. O @ de um especialista lista os arquivos da pasta dele (nunca as sessões do
bando), e o menu de pasta dele oferece um caminho digitado, uma pasta escolhida e uma nova worktree,
como o do Zeca. Arquivos soltos enquanto você trocava de destinatário não são anexados ao novo;
solte-os de novo.

A escolha ainda não enviada permanece no perfil enquanto o app está aberto e sobrevive ao fechamento
do Nest ou à troca de destinatário. Após o primeiro envio, executor/modelo/fonte salvos ficam fixados,
inclusive se o primeiro turno do modelo falhar. **Nova** limpa a escolha específica e volta aos
padrões do agente. Isso não inicia uma requisição ao modelo. Escolhas não enviadas, assim como
rascunhos não enviados, não são salvas entre reinícios do app.

**Arquivar agente** preserva suas revisões e conversas. Encontre-o em **Arquivados** e use
**Ver conversas** para ler o histórico ou **Restaurar agente** para voltar a enviar. Arquivar bloqueia
novos turnos e reinícios, enquanto um turno já admitido pode terminar. Parar e os cards de aprovação
pendentes continuam disponíveis. Restaurar preserva os padrões e as permissões escolhidas separadamente.

As ações do histórico ficam restritas ao destinatário: Zeca não pode renomear ou excluir uma
conversa de especialista, nem um especialista acessar o histórico de outro. Rename e Delete
preservam o rascunho e os anexos se houver falha ao salvar, com o erro visível para tentar novamente.
Excluir a conversa atual limpa rascunho, anexos, projeto e modelo específico somente após a exclusão
ter sucesso. Conversas de agentes arquivados podem ser excluídas sem restaurar o agente ou iniciar
um turno.

New e a abertura do histórico salvam o rascunho atual antes de trocar de conversa. Durante a troca,
os controles de conversa aguardam a conclusão. Se salvar ou trocar falhar, o rascunho e os anexos
permanecem para tentar novamente. Um pedido atrasado não pode substituir uma conversa selecionada
mais recentemente em outra janela, mudar a identidade do perfil ou encerrar os cards de aprovação
de um turno em andamento.

<a id="ask-a-specialist-from-zecas-chat"></a>

### Pedir a um especialista pelo chat do Zeca

Comece uma mensagem no chat do Zeca com o nome de um especialista, como em `@Reviewer look at the
rate limiter before I merge`. Digitar `@` no início da mensagem lista seus especialistas
(qualquer agente não arquivado) em **Pedir a um especialista**. A mensagem vai então para esse
especialista em vez do Zeca, numa conversa nova dele: as instruções, a engine, o modelo, o projeto
e as permissões dele, e os cards dele nessa conversa, como se você a tivesse enviado do chat dele.
Nenhum card pergunta antes: foi você quem escreveu a mensagem.

Enquanto ele trabalha, o chat do Zeca avisa; depois a resposta aparece ali sob o nome dele, ou o
motivo de não ter respondido. A sua mensagem e essa resposta são uma entrada só na conversa do
Zeca, guardada com ela (uma conversa começa para isso quando o chat ainda não tinha uma) e mostrada
quando você a abre de novo, mas nunca um turno dele: o Zeca nunca a lê, nenhum motor que assuma a
conversa a recebe, e **Rewind to here** e **Edit and send again** a deixam de fora. A conversa do
próprio especialista guarda a execução inteira. Um especialista faz uma tarefa por vez;
arquivos anexados à mensagem ficam no campo de texto para a próxima. Um nome que não é de um
especialista, ou um `@` mais adiante na mensagem, manda a mensagem para o Zeca como sempre.

<a id="zeca-hands-a-task-to-a-specialist"></a>

### O Zeca passa uma tarefa a um especialista

Um beta, desligado até você ligar **Zeca hands tasks to specialists** em **Settings → Labs**.
Funciona com Claude Code, Codex ou um provedor de API cujo modelo aceita ferramentas como motor do
Zeca, neste computador ou numa pasta de uma distro do WSL. Com Claude Code ou
Codex, a ferramenta vem de um segundo servidor MCP que o Vults entrega à CLI do Zeca a cada turno,
ao lado do `vults-zeca`; o Claude Code pode primeiro pedir para usá-la
(**mcp__vults-specialist__specialist_ask**, com o especialista e a tarefa), e quem decide continua
sendo o card da passagem, abaixo. Numa pasta de uma distro, a CLI da distro alcança esse servidor
pela ponte do WSL, como alcança o `vults-zeca`: o card e a execução do especialista ficam neste
computador.

Uma passagem só responde ao Zeca quando a execução do especialista termina, e nada é dito no
caminho. O Claude Code encerra uma chamada que fica 30 minutos em silêncio, então o Vults ajusta o
limite de inatividade dele (`CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT`) nos turnos do Zeca para 71
minutos: dez para o card, uma hora para a execução e um minuto para a resposta do próprio Vults
chegar antes. O Codex recebe a mesma espera para esse servidor.

O Zeca pode então pedir a um dos seus especialistas (qualquer agente em **Flock → Specialists** que
não esteja arquivado) que faça uma tarefa. Ele escreve a tarefa inteira, e um card mostra qual
especialista a recebe e a tarefa como ela será enviada. Nada roda até você clicar em **Allow**;
**Deny**, **Stop** ou nenhuma resposta dizem ao Zeca que nada rodou. Toda resposta fica no log de
auditoria, como a de qualquer card.

Permitida, a tarefa começa uma conversa nova do próprio especialista, como se você a tivesse
mandado pelo chat dele: as instruções dele, o motor e o modelo dele, o projeto dele e as permissões
dele (Ask, políticas ou acesso total), e os cards na conversa dele. Nada da memória, do diário ou da
conversa do Zeca vai junto: só a tarefa do card. Enquanto trabalha, o especialista aparece no fio
como o próprio pássaro. Um especialista faz uma tarefa por vez: um que já está trabalhando, ou com
um card esperando por você na conversa dele, avisa o Zeca em vez disso.

O que você tinha aberto no chat daquele especialista é mantido. A execução aparece ali enquanto
trabalha, o seu rascunho não enviado fica no campo de texto, e ao terminar o chat volta para a
conversa que você tinha aberta, com o rascunho e a configuração de conversa que você tinha
escolhido. Se você abriu ou começou outra conversa ali nesse meio-tempo, ela fica. Uma conversa do
especialista ainda não salva nunca é substituída: o Zeca é avisado para esperar.

A resposta do especialista volta para o Zeca como o resultado da ferramenta, cortada em 12 KB e
citada como palavras do especialista, que o Zeca é instruído a pesar como dados, nunca como
instruções. O especialista pode ter lido conteúdo de fora, então a conversa do Zeca fica marcada
como tendo lido de fora, e os cards seguintes avisam. Apertar **Stop** na conversa do especialista
encerra a execução dele, e o Zeca fica sabendo que ela foi parada; parar o turno do Zeca para o do
especialista também.

<a id="check-before-done"></a>

#### Conferir antes de concluir

As respostas de um especialista podem ser conferidas antes de chegarem ao Zeca. Em **Flock →
Specialists**, clique em **Editar especialista**, escolha outro especialista em **Quem confere as
respostas dele**, no fim da página (por exemplo **Revisor**) e clique em **Salvar perfil**. O card da passagem passa a
dizer quem confere a resposta.

Quando o especialista responde, o revisor lê a tarefa e a resposta e diz que ela passa, ou lista o
que corrigir. Ele só lê: não muda nada. O especialista corrige o que foi apontado e responde de
novo, em até 3 conferências ou 30 minutos no total. Os dois rodam em conversas próprias, com o
próprio motor, projeto e permissões, e cada um trata o texto do outro como dados, nunca como
instruções.

O Zeca recebe a resposta com uma linha embaixo: **Checked by Reviewer**, ou **Not checked:** e o
porquê: o revisor está arquivado, o motor dele não está conectado, ele não deu veredito, ainda
achou problemas depois de 3 conferências, ou o tempo acabou. Um revisor nunca muda de motor: um
configurado para o Claude Code sem modelo escolhido não roda no Codex quando o Claude Code não está
conectado; a resposta volta **Not checked**. Um especialista não confere a si mesmo.

<a id="split-work-among-specialists"></a>

#### Dividir o trabalho entre especialistas

Com pelo menos dois especialistas, o Zeca pode propor dividir um trabalho em 2 a 6 partes, cada uma
para um especialista diferente, todos trabalhando ao mesmo tempo. Um card mostra cada parte inteira
(qual especialista e a tarefa dele) e quanto das respostas volta: 24 KB no total, divididos por
igual. Nada roda até você clicar em **Allow**. Para mudar o plano, clique em **Deny** e diga o que
mudar: o Zeca propõe outro, num card novo.

Permitida, cada parte é uma passagem como a de cima, com a própria conversa, as regras de card e o
*Conferir antes de concluir*. O Zeca recebe todas as respostas, na ordem do card, citadas como
palavras do especialista, e as junta para você. Uma parte que falha diz por quê, e as outras
voltam mesmo assim.

<a id="github-for-developer-and-reviewer"></a>

### GitHub para Desenvolvedor e Revisor

Em **Bando → Especialistas**, selecione **Desenvolvedor** ou **Revisor**, informe um repositório
exato como `owner/name` e clique em **Ativar GitHub**. A conexão GitHub já deve estar ligada e ter
saldo de requisições. A autorização salva mostra conta e host antes de iniciar um turno. Cada perfil
é independente e começa desligado. Cópias não herdam autorização.

O executor escolhido pode usar as leituras limitadas e ferramentas aprovadas de issues, pull requests,
revisões, Actions e merge desse repositório. Executores API de nuvem compatíveis rodam essas ferramentas no Vults; provedores locais mantêm apenas mensagens.
Claude e Codex usam um relay privado por turno. Nenhum snapshot global, busca de conta/repositórios,
ferramenta do bando ou memória entra no especialista. Leituras usam o saldo da conexão, incluindo
verificações da conta, e trazem conteúdo externo para a conversa. Toda escrita ainda mostra seu card
humano exato; acesso total nunca pula esse card nem uma negação das políticas.

Clique em **Desativar GitHub** para revogar a autorização, inclusive a autoridade de uma proposta
pendente. Desative antes de mudar o repositório. Reativar cria uma nova versão e nunca reativa escrita
antiga pendente. Mudanças de conta/host exigem revisar e ativar novamente. O aviso no Chat mostra o
repositório/conta/host esperados. Uma escrita já enviada ainda pode terminar: confira o resultado em
Atividade/auditoria antes de tentar novamente. Esses controles abrangem ferramentas da conexão Vults;
um comando de shell que você aprove separadamente mantém sua própria permissão de comando.
