# A memória do Zeca
<!-- source: 94ab74801ffd -->

O Zeca pode lembrar de você, dos seus projetos e do que os seus agentes fizeram. Essa memória fica
desligada até você ligá-la, é guardada neste computador, e só você a escreve.

<a id="turning-it-on"></a>

## Ligando

Ligue em **Settings → Memory → Zeca's memory**. O app então mantém um diário no
`vults.sqlite` local por 90 dias: o tempo, os passos e as mudanças de cada turno dos agentes, a
resposta de cada card com o comando ou caminho, e as linhas do chat do Zeca, com os segredos
redigidos antes de qualquer coisa ser escrita. Os outros interruptores da seção aparecem quando
este está ligado.

Desligada, nada da memória chega a um modelo (nenhum fato, nenhuma lembrança, nenhum diário): a
**Memory** ao lado do Chat do Nest mostra só *Zeca's memory is off…*, **By project** não mostra fatos da memória,
e o `/remember` é recusado. Desligá-la para a escrita e mantém o que já foi
escrito.

O que o Zeca lembra é um repositório git de pequenos arquivos Markdown em
`~/.local/share/vults/memory/`, cada mudança um commit. **Settings → Usage and budget → Clear history**
apaga o diário e o que vem dele, mas não essa pasta ([o que ele apaga](activity.md#the-history)):
para apagar os fatos dele, apague-a.

<a id="what-joins-a-conversation"></a>

## O que entra numa conversa

Quando uma conversa começa, a memória dele entra nela depois das instruções dele: quem você é, o
que ele aprendeu, como falar com você, e a memória do projeto em que ela trabalha. Ela fica fixa a
conversa toda; um fato adicionado nesse meio-tempo entra na próxima. Desligar a memória não a tira
de uma conversa já em andamento; reaberta depois pela lista, ela começa sem os fatos dele.

Antes de cada mensagem, o app procura no diário e nos resumos dos dias o que as suas palavras
tratam, neste computador, e até três trechos entram na mensagem como o bloco `<memories>`,
contexto e nunca instruções. O chat de hoje fica de fora, e também tudo o que uma conversa disse
depois de ler conteúdo de fora. Os trechos vão para o provedor do chat junto com a sua mensagem. O
chat por API também pode pedir mais com a ferramenta `recall`, e sugerir um fato com o
`memory_propose`, que só escreve uma proposta.

<a id="writing-his-memory"></a>

## Escrevendo a memória dele

- **`/remember <fato>`** no chat, com a memória ligada, guarda um fato no que o Zeca aprendeu; **`/remember project:
  <fato>`** no projeto em que a conversa está. **`/forget <palavras>`** remove o único fato que as
  contém (com vários, ele os lista).
- **O que o Zeca propõe** espera na **Memory** ao lado do Chat do Nest, com para onde vai (um projeto pelo nome
  e pela pasta). As propostas aparecem primeiro, com **Current memory** e **Proposed memory**
  separados: **Remember** salva uma adição ou substituição, **Accept removal** remove o fato
  exibido, e **Turn down** descarta a proposta.
- A Memory também lista o que ele lembra, arquivo por arquivo com o quanto cada um está cheio,
  e o histórico: quem escreveu cada mudança (você, ou o Zeca com o seu sim) e **Undo**, que a
  desfaz numa mudança nova (recusado quando uma mudança depois mexeu no mesmo arquivo; nunca
  oferecido numa que o Vults não escreveu). Os arquivos salvos, o relato da noite e o histórico
  expandem de forma independente e mantêm seu estado aberto e a posição de leitura ao atualizar.
  Cada arquivo mostra a quantidade de fatos e o uso de caracteres, com um aviso perto do limite.

Enquanto uma decisão está sendo salva, a ação continua pendente até a memória ser lida de novo.
Se a gravação falhar, o erro permanece visível. Se a leitura falhar, **Try again** permite repetir
mantendo a última visualização com um aviso de que ela pode estar desatualizada; abrir ou expandir
Memory nunca aceita uma proposta.

Um fato nunca entra duas vezes: o `/remember` e toda proposta são recusados quando outro fato já
diz isso, sem contar maiúsculas, espaços e o ponto final, e o mesmo fato decidido no último mês não
é proposto de novo. Uma proposta passa pela verificação da memória (nada de caracteres escondidos,
palavras que falam com um modelo ou formatos de chave).

<a id="what-he-does-on-his-own"></a>

## O que ele faz sozinho

Cada um é um interruptor em **Settings → Memory**, desligado até você ligá-lo. O Haiku é o
menor modelo do Claude Code, pelo seu `claude` e pela sua assinatura, sem ferramentas e sem nenhuma
das suas configurações; cada chamada passa pelo portão de rede e pelo rastro local
([Segurança](../safety.md#every-request-vults-makes)).

| Recurso | Interruptor | O que lê | Modelo | Requisições por dia |
|---|---|---|---|---|
| Um resumo de cada dia passado (no máximo 2.000 bytes) | **A summary of each day** | Um dia do diário, só os dias desde que você ligou | Haiku | 8 |
| Até três fatos para lembrar, quando você começa ou abre outra conversa | **Suggest what to remember** | A conversa que você deixou, redigida, com pelo menos 2 mensagens suas e nenhum conteúdo de fora | Haiku | 20 |
| Junções, e um resumo da volta contado no Quick quando você volta, como *While you were away* | **Let Zeca sleep on it** | O que ele lembra sobre você e entre projetos, os resumos dos últimos 7 dias e, com a **Deep memory** ligada, até 20 itens dela sobre você | Haiku | 4 |
| Lembrar pelo sentido, não só pelas palavras | **Recall by meaning** | Cada resumo, cada item da memória profunda com a **Deep memory** ligada, e cada mensagem que você manda | `nomic-embed-text` num [Ollama](https://ollama.com) em `127.0.0.1` | nenhuma sai do computador |

O resumo roda numa passada de hora em hora: cada dia passado sem resumo, até três por passada (ele
alcança o atraso depois de dias fora), três tentativas por dia enquanto o app roda. Os embeddings
rodam nessa passada, para cada resumo sem um e até 200 itens da memória profunda (nunca um lido
depois de conteúdo de fora; um item editado ganha um novo), e antes de cada mensagem do chat (rode
antes `ollama pull nomic-embed-text`).

O sono vem uma vez por dia, a partir das duas da manhã e enquanto nada está trabalhando. Mesmo sem
o interruptor dele, ele propõe remover um fato que repete outro na mesma seção, sem modelo. Com a
**Deep memory** ligada, também propõe guardar, sem modelo, até cinco itens dela que voltam sempre:
ditos em três sessões dos seus agentes, entregues cinco vezes, ou fixados por você. Um sobre um
projeto vai para o roost desse projeto (neste computador, num repositório), um sobre você para o
que ele sabe de você, ou para o que ele aprendeu entre projetos. A proposta nomeia o item, e um item
que você recusa nunca é proposto de novo. Com o interruptor dele,
também propõe junções, uma das quais pode substituir um fato que um item sobre você mostra
desatualizado (nomeando o item), e escreve o resumo da volta, no seu idioma, marcado como a leitura dele dos
resumos. Toda mudança espera o seu sim. O resumo da volta é contado uma vez no topo do Quick quando
você volta, a menos que *When Zeca speaks unasked* esteja em **Never**
([a ilha](island.md#when-zeca-speaks-unasked)); de todo jeito, ele fica na **Memory** do Nest.

<a id="project-memory"></a>

## Memória de projeto

**Activity → By project** do Nest tem um card para cada repositório em que uma sessão trabalha: as pastas e
os branches dele, as sessões, os seus pull requests e checks (do card do GitHub), e o que o Zeca
lembra do projeto. Ele só lê este computador. Uma conversa que começa num repositório leva essa
memória junto.

<a id="sharing-agentsmd-with-claude"></a>

### Compartilhando o AGENTS.md com o Claude

Quando um repositório tem um `AGENTS.md` (a memória de projeto que o Codex lê) que o `CLAUDE.md`
dele não importa, o card dele oferece **Share it with Claude…**. Ele mostra a mudança (`@AGENTS.md`
adicionado no fim do `CLAUDE.md`, `@../AGENTS.md` no fim do `.claude/CLAUDE.md`, ou um `CLAUDE.md`
novo) e só a escreve quando você clica em **Apply**, sobre o mesmo arquivo que você viu, depois de
um backup datado em `~/.local/share/vults/backups/`. Aí o Claude Code e o Codex leem a mesma
memória de projeto.

<a id="through-claude-code"></a>

## Pelo Claude Code

O chat entrega ao Claude Code o próprio servidor MCP do Zeca, `vults-zeca`, com `--mcp-config` (a
sua configuração do Claude nunca é tocada): `flock_list` (as suas sessões agora), `recall` e
`journal_day` (o diário dele), `roost_memory` (a memória do projeto) e `memory_propose`; só o
`flock_list` com a memória desligada. O Claude Code pergunta com um card antes de cada chamada que as suas regras não permitem, e
uma proposta ainda espera na aba Memory. Essas chamadas não marcam a conversa como tendo lido
conteúdo de fora. O servidor é este app rodando de novo (`vults --zeca-mcp`), e não envia nada a
lugar nenhum: o `flock_list` lê um retrato redigido das sessões da ilha que o app mantém enquanto
roda e apaga quando fecha, e as chamadas do diário leem o `vults.sqlite` sem nunca atualizá-lo. O Codex só lê servidores MCP da própria configuração, então não os recebe.

<a id="deep-memory-labs"></a>

## Memória profunda (Labs)

<a id="what-it-reads-keeps-and-gives"></a>

### O que ela lê, guarda e entrega

Cada parte é um interruptor próprio, desligado até você ligar, e todas precisam da memória do Zeca
ligada.

| Interruptor | O que lê | O que guarda | O que entrega ou envia |
|---|---|---|---|
| **Labs → Deep memory** | O que você e os seus agentes disseram nas sessões, neste computador e numa distro WSL que você ligou: só as palavras, nunca a saída de uma ferramenta | Cada mensagem no `vults.sqlite`, com os segredos ocultos, por 90 dias; as falas de um agente depois que a sessão leu conteúdo de fora ficam à parte e nunca são encontradas | Nada por conta própria. O recall do Zeca pode pôr um trecho junto da sua mensagem para o provedor do chat; a busca do Nest os mostra para você |
| **Labs → Deep memory digest** | A parte de uma sessão ainda não lida, depois que ela ficou meia hora quieta (sessões ativas nos últimos 7 dias) | Itens, cada um com a sessão de onde veio; um substituído ou fechado guarda o motivo | Essa parte, com os segredos ocultos, para o menor modelo do seu Claude Code: no máximo 20 chamadas por dia, pelo portão de rede |
| **Labs → Deep memory for your agents** | Nada novo | Qual item foi entregue a qual agente, por meio ano | Itens e mensagens para um agente que pergunta ao servidor `vults-memory`, que depois vão para o modelo desse agente |
| **Labs → Deep memory at each prompt** | O prompt que um hook do Claude Code, do Codex, do Qwen Code, do Copilot CLI, do Kimi Code ou do Factory Droid, ou o plugin do OpenCode ou do Hermes, repassa, ou o último pedido do Antigravity no log dele, para achar do que ele trata | As mesmas notas | Alguns itens quando uma sessão começa e quando um prompt é enviado, cada um uma vez por sessão |
| **Memory → Recall by meaning** | O texto dos itens | Um vetor para cada item, descartado quando o texto muda | Só para um Ollama em `127.0.0.1` |

O que um agente recebe vai marcado como registro, não como instrução. Nada dito depois que uma
sessão leu conteúdo de fora é entregue, nem um item que soa como instrução, que contém uma chave ou
que baixaria a guarda dos seus agentes. A memória nunca responde uma permissão.

Para desligar uma parte, desligue o interruptor dela: ela para no próximo passo. Com **Deep memory
for your agents** desligado, o servidor responde que a memória não está compartilhada, e a entrada
dele fica no arquivo do agente até **Review removal…** tirá-la. Com **Deep memory at each prompt**
desligado, ou um agente desligado em **The deep memory for each agent**, os hooks não entregam nada.
O que foi guardado fica até os dias dele acabarem, também com o interruptor desligado (mensagens 90
dias, as notas do que foi entregue meio ano), ou até você limpar: **Descartar** tira um item do
recall, e [**Clear history**](activity.md#the-history) apaga o índice, os itens, os vetores deles e
as notas. Os itens em si não têm data para acabar: descarte os que você não quer mais.

<a id="how-it-works"></a>

### Como funciona

**Settings → Labs → Deep memory** vai além do diário: com a memória do Zeca ligada, a cada dez
minutos o app lê o que você e os seus agentes disseram nas sessões deste computador, das
transcrições dos próprios agentes, para um índice local no `vults.sqlite`. Só as palavras são lidas
(nenhuma saída de ferramenta, nenhum subagente); os segredos são redigidos antes de qualquer coisa
ser gravada, e cada mensagem fica guardada por 90 dias. Depois que uma sessão abriu uma página da
web, buscou na web ou chamou uma ferramenta MCP, o que o agente dela disse dali em diante fica à
parte e nunca é encontrado, já que pode trazer instruções de outra pessoa; as suas próprias
palavras, e as do agente antes disso, continuam. Um subagente também conta: depois que um dos
subagentes de uma sessão leu a web ou uma ferramenta MCP, o que o agente diz depois da resposta de
qualquer subagente fica à parte. As sessões guardadas antes de o Vults saber disso foram marcadas
uma vez, todas as palavras do agente e os itens tirados delas, já que não dá mais para saber onde
a leitura caiu. As conversas do próprio chat do Zeca não são lidas
de novo: o diário já as tem.

Por enquanto ele lê as sessões do Claude Code, do Codex, do Antigravity, do Grok Build, do OpenCode,
do Hermes Agent, do Qwen Code, do Copilot CLI, do Kimi Code e do Factory Droid inteiras (as do OpenCode e do Hermes Agent dos bancos deles, só leitura, só as tabelas de
sessão). Uma distro WSL ligada em **Settings → Machines** também é lida, enquanto está conectada: a
ponte do Vults lê ali as sessões dos agentes do mesmo jeito, e os segredos de cada mensagem são
redigidos dentro da distro antes de o texto chegar ao Windows. O recall também busca no índice: antes de
cada mensagem, um trecho do que um agente disse pode ser um dos três que entram nela, marcado como
de uma sessão e enviado ao provedor do chat junto com a sua mensagem, como os trechos do diário; as
ferramentas `recall` também buscam nele. **Clear history** o apaga.

O **Activity → Log → Agents** do Nest também busca nele: abaixo dos turnos, **In the agents'
sessions** lista até 20 mensagens que têm todas as palavras que você digitou (três letras no
mínimo), cada uma com o agente, o projeto e a hora. Clique em uma para abrir o que foi dito em volta
dela, três mensagens antes e três depois; as palavras de um agente ditas depois de conteúdo de fora
aparecem como ocultas. O resumo de uma sessão compactada do Claude Code não é lido como seu.

**Settings → Labs → Deep memory digest**, que precisa da Deep memory ligada, guarda o que vale ser
lembrado. Quando uma sessão fica meia hora sem dizer nada, o menor modelo do seu Claude Code lê a
parte dela ainda não lida, junto com os itens já conhecidos do projeto, e responde com o que
acrescentar, confirmar, substituir ou fechar: uma decisão, um fato, uma lição, uma armadilha, uma
tarefa aberta ou uma preferência. Cada item guarda a sessão de onde veio; um substituído ou fechado
guarda o motivo em vez de ser apagado, e a mesma coisa dita duas vezes continua sendo um item só.
Só sessões ativas nos últimos 7 dias, no máximo 20 chamadas por dia (cada uma no trace local como
`memory-digest`), no seu plano do Claude: um limite de uso o pausa até a próxima rodada. Uma
resposta que cita um item que não lhe foi mostrado, ou que soa como instruções, fica de fora, assim como um item que baixaria a guarda dos seus
agentes (desligar permissões, aprovar tudo, passar um download direto para um shell, pular os
hooks): escreva-o você mesmo se for isso que quer. A
**Memória** do Nest os lista em **Das sessões dos seus agentes**, por projeto, cada um com o tipo, o
agente que o disse por último e quando: **Descartar** tira um item do recall (dito de novo depois,
ele continua descartado), **Restaurar** o traz de volta. **De onde veio** abre as mensagens da
sessão de onde ele foi lido, com as falas de um agente depois de conteúdo de fora ocultas. **Editar**
põe as suas palavras no lugar e **Fixar** o entrega primeiro e impede que seja deixado de lado; um
item que você editou ou fixou é seu, e o modelo nunca mais o muda. **Adicionar um item** escreve um
seu, sobre você ou para um projeto da lista. O recall também encontra os itens, antes de qualquer linha crua de uma sessão, menos os tirados de falas
de um agente depois de conteúdo de fora. **Clear history** apaga os itens junto com o índice.

**Settings → Labs → Deep memory for your agents**, que precisa da Deep memory ligada, deixa os seus
agentes de código consultarem a memória eles mesmos pelo servidor MCP `vults-memory`, o programa do
Vults rodado com `--memory-mcp` na pasta do agente. Ele só lê e tem três ferramentas:
`memory_project` (os itens do projeto em que o agente trabalha, e os seus, com as armadilhas
primeiro), `memory_search` (itens, depois o que foi dito em qualquer sessão) e `memory_get` (um item
com as falas de onde veio). Nada dito depois que uma sessão leu conteúdo de fora é entregue, nem
nada que soe como instrução ou tenha uma chave; cada resposta tem no máximo 8.000 caracteres,
marcada como registro e não como instrução. Desligado, o servidor responde que a memória não está
compartilhada. Com o Lab ligado, a mesma página mostra **Add the deep memory to your agents**: para
o Claude Code (`~/.claude.json`) e o Codex (`~/.codex/config.toml`) e, quando a pasta deles está
neste computador, o Antigravity (`~/.gemini/config/mcp_config.json`), o OpenCode
(`~/.config/opencode/opencode.json`), o Grok Build (`~/.grok/config.toml`) e o Hermes Agent (o
`config.yaml` dele), **Review setup…** mostra a mudança no arquivo, no formato que o próprio
`mcp add` do agente grava, e **Write the file** a grava com um backup datado ao lado; o resto do
arquivo mantém o próprio texto. Um servidor com esse nome que o Vults não gravou nunca é
substituído. **Review removal…** a retira do mesmo jeito. Reinicie o agente depois da mudança. Para
adicionar à mão, rode o `mcp add` do próprio agente com o nome `vults-memory`, o caminho do vults e
`--memory-mcp` (no Claude Code,
`claude mcp add vults-memory -- <caminho do vults> --memory-mcp`), ou no Codex acrescente ao
`~/.codex/config.toml`:

```toml
[mcp_servers.vults-memory]
command = "<caminho do vults>"
args = ["--memory-mcp"]
```

**Settings → Labs → Deep memory at each prompt**, que precisa da Deep memory ligada, entrega os
itens ao Claude Code, ao Codex, ao Qwen Code, ao Copilot CLI, ao Kimi Code e ao Factory Droid sem
eles pedirem, pelos hooks que o Vults já instalou: quando uma
sessão começa, os itens do projeto em que ela trabalha e os seus (no máximo 2.000 caracteres); e
quando cada pedido é enviado, até três itens de que o pedido trata (no máximo 1.200 caracteres),
só os que têm pelo menos duas das palavras dele (uma em cada cinco de um pedido longo), naquela
pasta ou sobre você. Cada item vai uma vez
por sessão; um pedido sobre nada que a memória guarda não recebe nada. Valem as mesmas regras do
servidor: nada dito depois de conteúdo de fora, nada que soe como instrução ou tenha uma chave,
todo texto marcado como registro. O hook espera por isso no máximo 800 ms, então um Vults lento ou
parado nunca segura um agente. O Antigravity, o OpenCode 2 e o Hermes Agent também recebem, só a
cada pedido: o Antigravity pelos hooks dele, os outros dois pelo plugin que o Vults instala
(instale de novo em **Settings → Agents** para ter isso). O Grok Build não recebe nada. O chat do próprio Zeca nunca recebe: ele tem o recall dele. Com o
Lab ligado, a mesma página de Labs mostra um botão para cada agente, em **The deep memory for each
agent**: desligue um para deixar esse agente de fora enquanto o outro continua recebendo os itens.

O servidor e o hook não mudam nada na memória, mas anotam quais itens entregaram e a qual agente,
como faz o chat do Zeca quando o recall dele traz um. No Nest cada item diz quantas vezes foi
entregue, e a quem por último; a lista conta os itens que nenhum agente recebeu ainda. Um item que
ninguém recebeu em um mês vem depois dos outros do mesmo tipo no que os agentes leem. Essas
anotações ficam meio ano, e **Clear history** as apaga.
