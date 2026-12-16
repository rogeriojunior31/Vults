# Protocolo do hook
<!-- source: cea9b92e748d -->

O `vults-hook` e o app trocam um objeto JSON por linha através de um socket local.

<a id="transport"></a>

## Transporte

| Plataforma | Endpoint | Controle de acesso |
|---|---|---|
| Linux | `$XDG_RUNTIME_DIR/vults.sock` (alternativa `/tmp/vults-<uid>/`, pasta `0700`) | socket `0600`, `SO_PEERCRED` |
| Windows | `\\.\pipe\vults-<SID>` | as duas pontas verificam o SID do outro processo |
| macOS | planejado | `getpeereid` |

<a id="messages"></a>

## Mensagens

Do hook para o app, versão 10:

```json
{ "kind": "event", "v": 10, "id": "18f…-1a2b", "agent": "claude", "event": "PermissionRequest",
  "wants_reply": true,
  "terminal": { "cwd": "/home/me/project", "pid": 4242, "env": { "TERM_PROGRAM": "kitty" } },
  "payload": { "tool_name": "Bash", "tool_input": { "command": "cargo test" } } }
```

- `agent`: `claude`, `codex`, `opencode` (o nosso plugin), `qwen`, `copilot`, ou `other` para qualquer outra ferramenta (veja [Outros agentes](../guide/other-agents.md)). Antigravity, Hermes Agent, Cursor, Factory Droid, Kimi Code e Grok Build
  são nativos, mas vão como `other`, com `agent_name` `antigravity`, `hermes`, `cursor`, `droid`, `kimi` e `grok`.
- `agent_name`: só com `other`, o nome da ferramenta: de 1 a 24 caracteres entre `a-z`, `0-9` e `-`.
  São recusados os nomes para os quais o fio tem um tipo (`claude`, `codex`, `copilot`, `opencode`,
  `qwen` e `other`) e `gemini`, que não tem tipo desde a versão 7 mas segue reservado porque os hooks
  antigos do Gemini CLI podem continuar instalados. Qualquer outro nome, inclusive os desses
  seis nativos, é um `other` com nome, e um `other` nunca ganha card. Ausente nos outros casos.
- `id`: único por mensagem, opaco.
- `zeca`: `true` só num evento do próprio `claude` ou `codex` do chat (o hook vê `VULTS_ZECA=1` no
  ambiente dele), ausente nos outros. Um evento assim é trabalho do Zeca: o app nunca o transforma
  em sessão, card ou pássaro, e ele nunca tem `wants_reply`, já que o chat pergunta os próprios cards.
  Definir a variável em outro lugar só esconde aquele agente da ilha; o terminal dele continua
  perguntando. Todo processo que a CLI do chat inicia a herda: um `claude` que o chat abre por um
  comando também fica escondido.
- `terminal`: todos os campos são opcionais. `env` lista só as variáveis definidas entre as que identificam o terminal, sem metadados de execução.
  A navegação no WezTerm exige o par `WEZTERM_PANE` e `WEZTERM_UNIX_SOCKET`; só o ID do painel
  nunca seleciona um servidor padrão. O socket é contexto local, não autorização para permissões ou digitação.
  `cwd` é o `cwd` do payload, senão a primeira entrada de `workspacePaths` (Antigravity) ou `workspace_roots` (Cursor), senão a
  pasta de trabalho do próprio hook.
- `payload`: o JSON de hook do agente sem `tool_response`, `transcript_path` (e os `transcriptPath` e
  `artifactDirectoryPath` do Antigravity); as strings são limitadas
  a 2000 bytes. Duas coisas sobrevivem em `tool_response`: o `error` de uma ferramenta e, num `PostToolUse`, o
  `structuredPatch` do Claude Code, cortado nas primeiras 400 linhas (com `"cut": true` quando linhas ficaram de fora).
  Num `PostToolUse` do `apply_patch` do Codex, `tool_input.command` (o patch) guarda até 64 KiB.
  Os campos são opcionais e o envelope não mudou, então isso não precisou de uma versão nova.
  Um evento que ainda passaria do tamanho de mensagem de 1 MiB tem as strings cortadas mais curtas
  e depois fica só com os campos que dizem o que aconteceu (`hook_event_name`, `session_id`, `cwd`,
  `tool_name`…): o app descarta uma linha maior sem ler. Um evento assim nunca espera resposta
  (`wants_reply` é falso): o card dele não conseguiria mostrar tudo o que o Allow autorizaria, então
  o próprio terminal do agente pergunta.

Um evento espera uma resposta (`wants_reply`) quando é um `PermissionRequest` do Claude Code, do
Codex, do OpenCode, do Qwen Code ou do Copilot CLI, ou um `PreToolUse` para `AskUserQuestion` do Claude Code ou do OpenCode enviado por uma entrada
instalada com `--ask` (`vults-hook --agent claude --ask PreToolUse`, com um timeout de 120 segundos;
o plugin do OpenCode roda o relay do mesmo jeito para a ferramenta `question` dele, nas palavras do
Claude Code). Uma entrada sem a
flag tem o timeout curto de todos os outros eventos, então ela nunca espera.

Um evento pede contexto (`wants_context`, ausente quando false) quando é um `SessionStart` ou um
`UserPromptSubmit` do Claude Code, do Codex, do Qwen Code, do Copilot CLI, do Kimi Code ou do
Factory Droid, um `UserPromptSubmit` com o pedido vindo do plugin do OpenCode ou do Hermes Agent, ou
o primeiro `PreInvocation` de um turno do Antigravity; nunca do Zeca e nunca um que `wants_reply`. O
hook o imprime no formato que cada agente lê. O app pode respondê-lo, em até 400 ms, com um texto que o agente lê antes de seguir:

```json
{ "kind": "context", "v": 10, "id": "18f…-1a2b", "text": "Vults memory: records from …" }
```

O texto tem no máximo 4.000 caracteres. Sem contexto não há resposta: o app fecha a conexão, e o
hook não imprime nada. O hook espera 800 ms no total, então um app lento, parado ou sem nada para
dar custa isso ao agente no máximo e nunca o segura. Hoje só a memória profunda responde, com o Lab
`memory-context` ligado (veja [memória](../guide/memory.md)).

Do app para o hook, só quando `wants_reply` é true:

```json
{ "kind": "waiting", "v": 10, "id": "18f…-1a2b" }
{ "kind": "decision", "v": 10, "id": "18f…-1a2b", "decision": "allow" }
{ "kind": "answer", "v": 10, "id": "18f…-1a2b", "answers": ["Blue", ["S", "M"]] }
{ "kind": "unsupported", "v": 10, "id": "18f…-1a2b" }
```

`waiting` vem primeiro, assim que o card está na tela: um humano está sendo consultado, e a decisão
pode demorar. Um hook que não ouve nem `waiting` nem a resposta em 2 s desiste, então um app parado
ou congelado (cujo socket o kernel ainda aceita) segura um agente por 2 s, não pelo prazo inteiro
de decisão. Uma decisão que chega antes do card (uma regra *Always*) vem sem ele.

`answers` tem uma entrada por pergunta, na ordem de `tool_input.questions`: uma string (o rótulo de uma
opção, ou as palavras do próprio usuário) ou, numa seleção múltipla, uma lista delas. Vai por posição porque
o app só viu as perguntas com as strings limitadas; o hook associa as respostas às
perguntas que ele leu.

Um evento de `other` nunca tem `wants_reply`: nada no app responde à permissão de outra ferramenta.

`StatusLine` é a entrada de statusLine do Claude Code, enviada por `vults-hook --agent claude --statusline`.
O payload guarda `rate_limits` (as janelas do plano), `session_id`, `cost.total_cost_usd`
(a estimativa a preços de API), `cost.total_duration_ms` (tempo em execução informado) e
`context_window.used_percentage` (ocupação atual do contexto). Caminhos da sessão, dados do modelo,
conteúdo dos tokens e outros campos de custo nunca saem do hook. As métricas numéricas são
validadas; contexto ausente ou nulo continua desconhecido. Sem métrica válida ou janela de plano,
nada é enviado. Hooks existentes que mandam só custo ou uso do plano continuam funcionando;
campos opcionais do payload não mudam o envelope.
O hook imprime só o que o status line do próprio usuário imprime
(salvo na instalação, veja [configurações](settings.md)), ou nada quando não há nenhum, então o status line
do Claude Code fica como era antes.

A versão 2 adicionou `other` e `agent_name`, depois `gemini`. A versão 3 adicionou `answer`. A versão 4
adicionou `opencode`, que um hook mais antigo mandava como `other`. A versão 5 adicionou `waiting`, depois `qwen`, que um
hook mais antigo manda como `other` (o app o lê como o de qualquer outra ferramenta, sem card). A versão 6 adicionou `zeca`. A versão 7 removeu `gemini`: os hooks que sobraram do Gemini CLI não mandam nada. A versão 8 adicionou `copilot`. A versão 9 remove os metadados antigos de `VULTS_TASK`. A versão 10 adicionou `wants_context` e `context`.
`VULTS_ZECA` continua marcando o Chat; `VULTS_RUN` mantém as permissões de `/continue`
no canal próprio do driver, para os hooks não perguntarem a mesma permissão duas vezes. O app instala o próprio hook quando inicia, então os dois
sempre falam a mesma versão; um evento de outra versão recebe `unsupported`.

Uma conexão que não recebe resposta, uma resposta para outro `id`, ou `unsupported` fazem o hook não
imprimir nada.

<a id="limits"></a>

## Limites

| Limite | Valor |
|---|---|
| Tamanho da mensagem | 1 MiB |
| Hook: conectar | 300 ms |
| Hook: evento sem resposta | 2 s no total |
| Hook: ouvindo `waiting` | 2 s |
| Hook: esperando uma decisão | 110 s |
| Hook: evento que pede contexto | 800 ms no total |
| App: encontrar o contexto | 400 ms |
| App: confirmação de um card pela UI | 800 ms |
| App: decisão | 108 s |
| App: resposta de um card aceita | 107 s a partir de quando a linha do hook foi lida (1 s para a resposta voltar) |
| App: leitura de uma mensagem | 5 s |
| App: conexões simultâneas | 32 |

<a id="agent-output"></a>

## Saída para o agente

O contexto vai para o Claude Code e o Codex na mesma saída, sob o evento que ele responde (cada um
mostrou que o lê, Claude Code 2.1.346 e Codex 0.177.4):

```json
{"hookSpecificOutput":{"hookEventName":"UserPromptSubmit","additionalContext":"Vults memory: …"}}
```

O Antigravity só o aceita no primeiro `PreInvocation` de um turno (`invocationNum` 0), no formato
estrito dele, como uma mensagem de sistema que o modelo lê (ele mostrou que a lê, Antigravity 1.5.31):

```json
{"injectSteps":[{"systemMessage":{"systemMessage":"Vults memory: …"}}]}
```

O evento dele não traz o prompt: o app lê o pedido do turno no log da própria conversa, achado pelo
`conversationId`. O OpenCode 2 e o Hermes Agent o aceitam pelo plugin que o Vults instala: ele
manda o prompt como `prompt` num `UserPromptSubmit` e lê de volta o mesmo `additionalContext`, que
o OpenCode põe no system prompt das chamadas ao modelo do turno (o gancho `context` dele, nunca
guardado na conversa) e o Hermes na mensagem do turno (o gancho `pre_llm_call` dele). Só um evento
que traz `prompt` espera por ele. O Grok Build não aceita nenhum: ele descarta o que um hook `UserPromptSubmit` que
deixa passar imprime, e no `SessionStart` lê só um `systemMessage` para o usuário.

O hook transforma uma decisão no formato que cada agente espera. O Claude Code e o Codex leem a mesma
saída de `PermissionRequest`:

```json
{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}
{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"deny","message":"Denied from Vults"}}}
```

O Copilot CLI lê a decisão sozinha:

```json
{"behavior":"allow"}
{"behavior":"deny","message":"Denied from Vults"}
```

O plugin do OpenCode lê a resposta que ele entrega ao endpoint de permissão do OpenCode, `once` ou
`reject` (nunca o `always` do OpenCode: um *Always allow* é uma regra do próprio app):

```json
{"reply":"once"}
{"reply":"reject"}
```

e, para respostas, uma lista de rótulos (ou as palavras do próprio usuário) por pergunta, em ordem,
que ele entrega ao endpoint de perguntas do OpenCode:

```json
{"answers":[["Blue"],["S","M"]]}
```

Uma resposta vira a saída de `PreToolUse` do Claude Code: a ferramenta roda com as respostas adicionadas à
própria entrada, associadas ao texto de cada pergunta (verificado com o Claude Code 2.1.286):

```json
{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow",
  "updatedInput":{"questions":[…],"answers":{"Which color?":"Blue","Which sizes?":["S","M"]}}}}
```

Quando o número de respostas não bate com o de perguntas, o hook não imprime nada e o Claude Code
pergunta no terminal dele.

<a id="the-wsl-bridge"></a>

## A ponte do WSL

No Windows, com o Lab *Agents in WSL* ligado, um agente dentro de uma distro do WSL roda o
`vults-hook` de Linux, sem mudança. Ele chega ao `vults-wsl`, uma ponte que o app inicia naquela
distro, pelo socket de Linux acima. A ponte repassa cada conexão ao app pela própria entrada e saída
padrão: o app a inicia com `wsl.exe --distribution <distro> --cd ~ --exec <home>/.vults/bin/vults-wsl`
e mantém um canal por distro. O protocolo do hook dentro do repasse é o de cima; esta seção é o
canal em volta dele. Veja [Agentes no WSL](../guide/wsl.md).

A ponte escuta em todo caminho que o hook pode calcular na distro: `$XDG_RUNTIME_DIR/vults.sock`,
`/run/user/<uid>/vults.sock`, `/mnt/wslg/runtime-dir/vults.sock` e a alternativa
`vults-<uid>/vults.sock` sob `$TMPDIR` e sob `/tmp`, cada um com as regras de Linux acima (pasta
privada, socket `0600`, `SO_PEERCRED`). Um caminho em que outro servidor já responde fica como está.
Sem ponte rodando, o hook não encontra socket e não imprime nada.

<a id="framing"></a>

### Enquadramento

- Um objeto JSON por linha, só em ASCII: um caractere acima de 127 é escrito como um escape `\u`, e
  bytes (a linha de um hook, a saída de um processo, um arquivo) viajam em base64. Um `\r` no fim é
  descartado.
- Todo quadro tem `t`, o tipo dele. Pedidos levam `id`; processos e conexões repassadas levam `ch`.
- Uma linha tem no máximo cerca de 1,33 MiB: uma mensagem de hook de 1 MiB em base64 e o quadro em
  volta dela. Uma linha mais longa, ou uma linha que não é um quadro, é descartada inteira, nunca
  um erro.
- O que o `wsl.exe` imprime antes do hello (um banner, um aviso) é pulado, até 64 KiB. Depois dele,
  a ponte só escreve quadros na saída padrão; o log dela vai para a saída de erro, que o app guarda
  no próprio log.
- O app nunca tira uma máquina de um quadro: tudo o que é lido de um canal é marcado com a distro
  para a qual aquele canal foi iniciado.

<a id="hello-and-versions"></a>

### Hello e versões

A ponte fala primeiro:

```json
{ "t": "hello", "magic": "vults-bridge", "bridge": 13, "min": 1, "hook": 9, "build": "0.1.0",
  "uid": 1000, "user": "me", "home": "/home/me", "distro": "Ubuntu", "kernel": "6.6.87.2-microsoft-standard-WSL2",
  "arch": "x86_64", "sockets": ["/run/user/1000/vults.sock", "/tmp/vults-1000/vults.sock"],
  "busy": [], "relay": "/run/user/1000/vults-relay.sock" }
```

`bridge` é o protocolo dela e `min` o mais antigo que ela ainda fala; `hook` é o protocolo do hook
do `vults-hook` ao lado dela; `sockets` os caminhos em que ela escuta, `busy` aqueles em que outro
servidor responde, e `relay` o socket do [repasse](#the-relay). `distro` é como a distro chama a si
mesma: mostrado, nunca confiado. O app responde:

```json
{ "t": "welcome", "magic": "vults-bridge", "speak": 13, "app": "0.1.0" }
```

`speak` é o protocolo que os dois usam dali em diante. Nenhuma conexão de hook é aceita antes do
welcome, e uma ponte sem welcome em 10 s sai. O protocolo da ponte é o **13**, e o mais antigo ainda
falado é o **1**:

| O hello da ponte | O app |
|---|---|
| O protocolo do app, um hook e um build que batem, pelo menos um socket | Dá as boas-vindas: tudo roda |
| Outro protocolo que os dois ainda falam | Dá as boas-vindas no menor, repassa hooks e não manda pedido; copia uma vez o próprio par de programas por cima do da distro, sem clique, e então inicia a ponte de novo |
| Nenhum protocolo em comum | Fecha o canal, copia o par dele por cima, inicia de novo |
| Outro build, ou outro protocolo de hook | Copia o par dele por cima uma vez. Um hook de outro protocolo recebe `unsupported`, como um local |

O hello, o welcome, o heartbeat e o repasse de hooks nunca mudam de forma. Um protocolo mais novo
acrescenta tipos de quadro, que um lado mais antigo descarta sem ler, e tipos de pedido, cada um com
a própria versão.

<a id="frames"></a>

### Quadros

| Família | Quadros | Sentido | Uso |
|---|---|---|---|
| Handshake | `hello`, depois `welcome` | a ponte primeiro | Acima |
| Heartbeat | `ping {n}`, `pong {n}` | o app, e a volta | A cada 5 s. Qualquer quadro conta como sinal de vida; depois de 15 s de silêncio cada lado dá o outro por perdido, e a ponte para junto com os processos dela |
| Repasse de hooks | `hook.open {conn}`, `hook.line {conn, data}`, `hook.reply {conn, data}`, `hook.close {conn}` | `open` e `line` da ponte, `reply` do app, `close` dos dois lados | Um hook se conectou (numerado, nunca reutilizado), a única linha dele, cada linha de volta para ele, o fim. As linhas são as do próprio hook, intactas, em base64. O app passa cada conexão ao mesmo tratador de um hook local, então a confirmação, os prazos e o `unsupported` são os mesmos |
| Pedidos | `req {id, op, v, args}`, `res {id, ok}` ou `res {id, err}` | o app, e a volta | Uma chamada curta do tipo `op` na versão `v` (abaixo) |
| Processos (desde o 5) | `proc.start {ch, argv, env, unset, cwd, stdin, stderr}`, `proc.in {ch, data}`, `proc.eof {ch}`, `proc.stop {ch}` | do app para a ponte | Um programa para rodar na distro: `argv` inteiro, nunca lido por um shell; `env` e `unset` mudam o ambiente da ponte com as variáveis guardadas do shell de login; `cwd` um caminho absoluto da distro. `proc.stop` manda `SIGTERM` ao grupo de processos dele, `SIGKILL` 3 s depois. Com `clean: true` (desde o 13) ele recebe só o `env` e o `PATH` do shell de login, nada mais de nenhum dos dois ambientes (um Codex limpo) |
| | `proc.started {ch, pid}`, `proc.out {ch, fd, data}`, `proc.exit {ch, code \| signal \| err}` | da ponte para o app | Ele roda; o que ele escreveu no `fd` 1 ou 2; o fim dele, depois de toda a saída. `err` quando nada iniciou: `not_found`, `limit`, `args`, `cwd`, `failed` |
| | `proc.ack {ch, n}` | nos dois sentidos | Mais `n` bytes foram consumidos. Cada lado só manda o que o outro confirmou, 256 KiB no máximo por processo; um pedaço de dados tem no máximo 32 KiB |
| Repasse (desde o 5) | `relay.open {ch, token}`, `relay.data {ch, data}`, `relay.close {ch}` | `open` da ponte, o resto nos dois sentidos | Um processo da distro que conversa com o app ([abaixo](#the-relay)) |
| | `relay.ask {ch, asker}` (desde o 9), `relay.chat {ch, token, asker}` (desde o 12) | da ponte para o app, no lugar de `relay.open` | Uma conexão só de perguntas de um agente, e uma conexão com a palavra do app cujo cliente é um processo que a ponte iniciou (a própria CLI do chat). `asker` é o processo do repasse e o cliente acima dele, como a ponte os leu; a ponte os lê de novo enquanto ela dura e a fecha quando deixam de valer |

Cada lado escreve em duas filas: o repasse de hooks e o heartbeat primeiro, pedidos, processos e
repasses depois. Um quadro de hook espera atrás de no máximo um outro quadro, então um diff grande
ou um processo falante nunca atrasa a confirmação de um card.

<a id="requests"></a>

### Pedidos

`res` leva `ok` com a resposta, ou `err` com um código: `unsupported` (um tipo ou uma versão que
essa ponte não tem; uma ponte do protocolo 1 responde isso a tudo), `args`, `busy` (oito pedidos são
respondidos ao mesmo tempo), `too_large` (a resposta não cabe em nenhum quadro) ou `failed`. Um
`err` nunca leva uma frase: o app a escreve nas quatro línguas dele. O que um tipo recusa pelas
próprias regras não é um `err`: `ok` leva `{"done": …}` ou `{"refused": "…"}`. Uma pasta ou um
caminho nos argumentos é um caminho absoluto da distro. Todo tipo está na versão 1:

| Grupo | Tipos | Desde |
|---|---|---|
| Agentes | `config.status`, `config.preview`, `config.apply` (o instalador, com o fingerprint da prévia que o usuário viu), `which` (cada comando encontrado no `PATH` do shell de login), `cli.versions`, `machine.diag` | 2; os dois últimos 7 |
| Processos | `proc.alive` (quais pids ainda rodam, com os horários de início) | 3 |
| Git e arquivos | `repo.of`, `repo.look`, `repo.changed`, `repo.diff`, `repo.branch`, `repo.changes`, `repo.commit`, `repo.push`, `repo.worktrees`, `repo.worktree.plan`, `repo.worktree.add`, `repo.worktree.remove`, `repo.project`, `repo.actions`, `files.search`, `files.stat`, `path.translate` (pelo próprio `wslpath` da distro), `files.words` | 4; `files.words` 7 |
| O chat | `own.put`, `own.clear` (os arquivos do próprio app em `~/.vults/`: anexos, um pedaço por vez), `chat.mcp`, `chat.servers` (a configuração de MCP de uma conversa) | 5; `chat.servers` 7 |
| Uso | `usage.logs`, `usage.read` (contagens de tokens dos logs do Claude Code e do Codex, nunca o texto deles), `metrics.prices`, `metrics.read`, `account.claude` (o login do Claude Code, só com **Claude usage** ligado, para uma chamada) | 6 |
| Servidores locais | `net.listens` (quais portas aceitam conexão no loopback da distro; nada é enviado) | 7 |
| Bancos dos agentes | `usage.dbs`, `usage.db` (contagens de tokens dos bancos SQLite do OpenCode e do Antigravity) | 8 |
| Perguntas | `questions.status`, `questions.preview`, `questions.apply` (a entrada do MCP só de perguntas na configuração de um agente, com a impressão digital da prévia que o usuário viu) | 9 |
| Sessões | `session.name` (o nome de uma sessão escrito no agente dela), `agy.card` (se um comando do Antigravity vai para um cartão) | 10; `agy.card` 11 |
| O chat e os poleiros | `skills.list` (as skills do Claude Code da home da distro e de uma pasta: nomes e descrições), `roost.share`, `roost.share.preview`, `roost.share.apply` (o `CLAUDE.md` de um repositório importando o `AGENTS.md` dele, escrito com a impressão digital da prévia que o usuário viu, com o backup em `~/.vults/backups`) | 12 |
| Codex limpo | `codex.home` (a pasta própria de um Codex limpo em `~/.vults/codex/<scope>/accounts/<account>`, privada, recusada quando tem uma configuração, hooks ou regras; com uma thread conferida ou registrada como dela). Ela não guarda login nenhum: o app o entrega à CLI pela entrada padrão, em memória | 13 |
| Memória profunda | `memory.sessions`, `memory.read` (o que foi dito nas sessões dos agentes da distro, lido lá pelos próprios leitores do app, cada texto redigido antes de atravessar e cortado em 4000 caracteres; pedido só com a memória do Zeca e o **Deep memory** ligados) | 16 |

Só o `config.apply` e o `questions.apply` escrevem a configuração de um agente, e só o
`repo.commit`, o `repo.push`, os tipos de worktree e o `roost.share.apply` escrevem num
repositório: cada um é mandado depois do clique do usuário.

<a id="the-relay"></a>

### O repasse

`vults-wsl --mcp-relay <config> <server>` é o comando que uma CLI na distro recebe para o servidor
MCP do Zeca. Ele lê o socket do repasse e uma palavra da configuração de MCP que a ponte escreveu
(um arquivo que mais ninguém pode escrever, numa pasta privada), conecta, diz a palavra e leva as
entradas e saídas padrão dele como quadros `relay.*`. O próprio app responde às linhas JSON-RPC,
para a conversa a que deu aquela palavra; uma palavra que ele não deu para aquela distro é
descartada. Quando a ponte lê que o processo acima do repasse é um que ela iniciou (a própria CLI
do chat), ela abre a conexão como `relay.chat`, e o app oferece também a essa CLI as ferramentas de
pergunta do chat, como faz com o próprio filho no Windows; uma resposta é texto e nunca responde a
uma permissão. O turno de um especialista ganha uma palavra própria, com o nome `vults-specialist`
numa configuração daquele turno: o app responde às linhas dele com as ferramentas do especialista
naquele turno, cada escrita atrás de um card, e esquece a palavra quando o turno acaba.

<a id="bridge-limits"></a>

### Limites da ponte

| Limite | Valor |
|---|---|
| Conexões de hook ao mesmo tempo | 32 |
| Leitura da linha de um hook | 5 s |
| Vida de uma conexão de hook | 115 s |
| Pedidos respondidos ao mesmo tempo | 8 |
| Processos ao mesmo tempo | 16 |
| Espera pelo welcome | 10 s |
| Heartbeat | a cada 5 s; perdido depois de 15 s de silêncio |
