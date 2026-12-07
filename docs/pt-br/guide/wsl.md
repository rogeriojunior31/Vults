# Agentes no WSL
<!-- source: 04da931c6248 -->

No Windows, o Vults também mostra os agentes que rodam dentro de uma distro do WSL 2: as sessões
deles pousam na ilha com o nome da distro, os cards deles são respondidos pelo Windows, e o chat
do Zeca consegue trabalhar numa pasta da distro com os agentes instalados lá. Cada distro que você
liga é mais uma **máquina** ao lado deste computador.

Isto é um Lab, **Agents in WSL**, ainda em construção: ligue-o em **Settings → Labs**. Com ele
desligado, o Vults nunca inicia o `wsl.exe`, nem para listar as suas distros.

<a id="how-it-works"></a>

## Como funciona

Ligar uma distro coloca dois programas pequenos nela: o `vults-wsl`, uma ponte, e o `vults-hook`, o
mesmo repassador de hooks que um computador Linux roda. O Vults inicia a ponte pelo `wsl.exe` e
conversa com ela pela entrada e pela saída desse próprio processo: um canal privado, sem porta de
rede em nenhum dos lados. Dentro da distro, o hook de um agente chega à ponte por um socket que só o
seu usuário Linux consegue abrir, e a ponte passa cada evento ao app e a resposta de volta. A ponte
nunca decide nada: toda resposta continua sendo dada no Windows, por você ou por uma regra que você
criou.

O git, as buscas de arquivos e as CLIs do chat rodam dentro da distro, pela ponte, com as
ferramentas da própria distro e o `PATH` do seu shell de login (então uma CLI instalada com mise ou
nvm é encontrada).

<a id="turning-a-distro-on"></a>

## Como ligar uma distro

Abra **Settings → Machines**. Ela lista **This computer**, sempre ligado, e depois cada distro do
WSL que o Vults encontrou, com o estado dela numa frase.

- **Turn on** diz o que copia antes do clique: o `vults-wsl` e o `vults-hook`, em `~/.vults/bin`
  dentro da distro, e nada mais. Nenhuma configuração de agente é tocada.
- A partir daí, o Vults inicia essa distro junto com o app e a mantém rodando enquanto o Vults
  roda, então ela usa memória. **Turn off** para a ponte, para que o WSL possa parar a distro de
  novo.
- Depois de uma atualização do Vults, os dois programas na distro são substituídos quando a ponte
  se conecta, sem um novo clique: você deu o seu consentimento no primeiro.
- Só distros do WSL 2 podem ser ligadas. Uma distro do WSL 1 diz isso, com o comando que a converte
  (`wsl --set-version <nome> 2`).
- Uma distro é conhecida pelo nome. Uma apagada e criada de novo com o mesmo nome é a mesma
  máquina, e o que você guardou para ela volta a responder lá. **Saved rules and choices → Forget
  this machine…** remove as regras *Always*, as políticas e as escolhas de projeto dela, e devolve
  as Conexões ao `gh` deste computador se elas usavam o da distro. A distro em si não é tocada.

<a id="installing-the-hooks"></a>

## Como instalar os hooks

Assim que uma distro se conecta, o cartão dela lista **Agents in {name}**, os mesmos cartões de
**Settings → Agents**: cada agente encontrado na distro, o estado dele e **Install hooks…**,
**Update hooks…** ou **Remove hooks…**. Cada instalação mostra o diff da própria configuração do
agente dentro da distro, só a escreve quando você clica em **Write the file**, e guarda um backup
datado ao lado dela. Hooks de outras ferramentas ficam, e a confiança do Codex só é lida, nunca
escrita (confie nos nossos hooks no `/hooks` do Codex, dentro da distro). Um agente que não está no
`PATH` da distro aparece em *Not found in this distro* e ainda assim pode ser instalado.

**Settings → Agents** lista os agentes deste computador e depois cada distro ligada, e *What each
agent can do in {name}* mostra a versão de cada CLI lá e o estado dos hooks dela.

<a id="the-flock"></a>

## O bando

Uma sessão de uma distro pousa como qualquer outra, com um pontinho no fio junto aos pés que a
distingue das deste computador. O cartão dela, a linha dela no Nest e o card de
permissão dizem *Runs in the WSL distro {name}*. Duas sessões com o mesmo id no Windows e na distro
continuam sendo duas. Quando um agente na distro termina, o pássaro dele vai embora; quando a
distro ou a ponte dela para, todos os pássaros dela vão embora e os cards deles voltam para os
terminais dos agentes.

As escolhas de projeto (silenciar, fixar, esconder, o pássaro) pertencem à máquina: silenciar um
projeto da distro não silencia um do Windows com o mesmo nome. Uma pasta da distro num disco do
Windows (`/mnt/c/...`) é o mesmo projeto que aquela pasta do Windows.

<a id="approvals-rules-and-policies"></a>

## Aprovações, regras e políticas

Os cards de uma distro são respondidos como quaisquer outros, pela ilha ou por um telefone
pareado, cujo card diz o nome da distro. O que responde por você pertence a uma só máquina:

- Uma regra *Always* criada no card de uma distro só responde naquela distro, nunca no Windows nem
  em outra distro. **Settings → Approvals** diz *Answers only in the WSL distro {name}*.
- Uma política pergunta onde vale assim que uma distro está ligada. A política de uma distro só
  responde pelos agentes de lá; as pastas dela são escritas como a distro as chama, e `~` é a pasta
  pessoal de lá. O diff que você aceita diz a máquina.
- Os caminhos são comparados exatamente. `/mnt/c/Proj` e `/mnt/c/proj` são duas pastas para uma
  regra, mesmo que o disco as trate como uma: uma grafia diferente mostra um card em vez de casar.
- Toda resposta fica no log de auditoria com a máquina dela.

<a id="chatting-in-a-distro-folder"></a>

## Conversando numa pasta da distro

Escolha no chat uma pasta dentro de uma distro (o Windows a chama de
`\\wsl.localhost\<distro>\...`) e o agente da conversa roda dentro dessa distro: o próprio Claude
Code, Codex ou outro motor de lá, com o login de lá e os modelos dele. A barra do workspace diz
*This folder is in the WSL distro {name}: its git and the chat's agents run there.*

- O menu de motores lista as CLIs encontradas na distro. Quando uma falta ou está sem login, o chat
  diz isso; **Sign in** abre um terminal da distro.
- Os arquivos que você anexa são copiados para a distro, em `~/.vults/inbox/`, uma pasta por
  conversa, antes do turno. Uma cópia que falha não envia nada.
- Cards, *Always in this chat*, as suas políticas ou o acesso total funcionam como neste computador,
  pela pasta da distro, e cada resposta é auditada com a máquina.
- As ferramentas do Zeca (ler partes anteriores da conversa, o bando, a memória) chegam ao Claude
  Code, ao Codex e aos motores ACP de uma distro pela ponte. O próprio Claude Code do chat lá
  também pode fazer uma pergunta de texto para você, como no Windows; a sua resposta é texto e
  nunca responde a um card.
- A lista `/` oferece as skills do Claude Code da distro: as suas em `~/.claude/skills` da distro e
  as da pasta em `.claude/skills`.
- Com os títulos por modelo ligados, uma conversa é nomeada pelo Claude Code ou pelo Codex da
  distro, o mesmo com quem ela conversa.
- Uma ação de projeto roda num terminal da distro, depois de você ver o comando dela.
- `/continue` escolhe entre as sessões daquela distro e continua uma delas lá.
- A **configuração limpa** também funciona lá. O Claude Code não lê nada da sua configuração na
  distro. O Codex ganha uma pasta própria dentro da distro, em `~/.vults/codex/`, e o login do
  Codex deste computador é passado a ele no início de cada conversa: só o token de acesso e a
  conta, pela entrada padrão dele, guardados na memória dele. Ele nunca é gravado, registrado em
  log nem posto numa linha de comando na distro.
- Um especialista cujo projeto é uma pasta da distro roda o Claude Code da distro ou um Codex
  limpo lá, como acima. As ferramentas dele chegam pela ponte, e cada escrita continua pedindo a
  você antes.
- Com **Zeca hands tasks to specialists** ligado em **Settings → Labs**, o Claude Code ou o Codex do
  Zeca numa pasta da distro recebe a passagem ao lado das ferramentas dele, pela ponte. O card fica
  neste computador, e o especialista roda onde está o projeto dele.

<a id="git-changes-and-worktrees"></a>

## Git, mudanças e worktrees

Numa pasta da distro, cada passo do git roda na distro, com o `git`, a configuração e as credenciais
dela: o repositório e a branch no cartão de uma sessão, os arquivos que um turno mudou,
**Changes** (This conversation, Uncommitted, Branch), commit, push, worktrees, a busca do `@` e a
barra do workspace. Nada no Windows roda git sobre os arquivos de uma distro.

**Open in** abre uma pasta da distro no VS Code, no VS Code Insiders, no Cursor e no Windsurf como
uma janela WSL (o editor pode pedir para instalar a extensão WSL dele); os outros editores e o
gerenciador de arquivos a abrem pelo caminho de rede. Um push precisa de uma credencial que o git
consiga usar sem perguntar, como um credential helper. Uma chave atrás de um `ssh-agent` que você
inicia num terminal não é vista, e o git diz por que o push falhou.

Na página **Roosts** do Nest, um repositório da distro cujo `CLAUDE.md` não importa o `AGENTS.md`
dele oferece compartilhá-lo, como um repositório do Windows: você vê o diff, e só o seu clique o
escreve, dentro da distro, com um backup datado em `~/.vults/backups` da distro.

<a id="usage-and-plans"></a>

## Uso e planos

Cada máquina tem as próprias contas. Com **Codex usage** ou **Claude usage** ligado em
**Settings → Agents**, o Vults também pergunta às CLIs com login dentro de cada distro conectada,
e **Activity → Plans** as mostra em cartões próprios, sob *Plans in the WSL distro {name}*. Um
agente com login na mesma conta do Windows é lido e mostrado uma vez só, no cartão deste
computador: o Vults distingue as duas por um hash do id da conta de cada lado, nunca pelo id em si.
Os medidores da ilha continuam sendo os deste computador.

- **Use a reset** no cartão de uma distro gasta um reinício da conta com login lá, e a confirmação
  diz isso.
- Com **Claude usage** ligado, o Vults lê o login do Claude Code da distro no próprio arquivo dele
  lá, no momento de cada chamada, para os reinícios guardados. Ele atravessa o canal privado uma
  vez, em memória, nunca é gravado nem registrado em log na distro ou no Windows, e vai só para a
  Anthropic ([Segurança](../safety.md)).
- Cada máquina tem o próprio limite diário dessas leituras no portão de rede.
- O Custo conta os tokens das sessões do Claude Code e do Codex na distro, lidos dos logs deles lá:
  só números, nunca o que foi dito. Quando uma distro tem uso, o Custo pode mostrar todas as
  máquinas, este computador ou uma distro. Os turnos de uma distro aparecem em Activity, no resumo
  da semana e no diário do Zeca como *{project} · WSL distro {name}*, e um turno do chat numa pasta
  da distro mostra essa distro em **Activity → Log → Zeca**.

<a id="connections"></a>

## Conexões

Uma distro ligada tem **GitHub CLI for Connections** no cartão dela. Ligado, as Conexões rodam o
`gh` instalado nessa distro, com o login dele, enquanto a distro está conectada; desligado, usam o
deste computador. Uma máquina por vez. O portão de rede, os limites dele e o trace são os mesmos
nos dois casos, e nenhum token é lido em nenhum dos lados. Quando a distro escolhida não está
conectada, as Conexões dizem isso em vez de usar o `gh` deste computador, que pode ter outro login.

**GitLab CLI for Connections** faz o mesmo para o `glab` do GitLab, escolhido separado do `gh`: o
seu login do GitLab pode estar em outro lugar que o do GitHub.

<a id="local-servers"></a>

## Servidores locais

Um servidor local que uma sessão da distro iniciou (`npm run dev`) abre pelo cartão dela quando o
Windows consegue alcançá-lo em `localhost`. O Vults pergunta à distro se a porta ainda escuta e a
testa pelo Windows antes; quando o WSL não a encaminha, o cartão diz isso numa frase. Só o
`localhost` deste próprio computador é aberto.

<a id="what-does-not-work-in-a-distro-yet"></a>

## O que ainda não funciona numa distro

- Trazer para a frente o terminal de uma sessão da distro. Encontre a janela você mesmo; a pasta
  dela continua abrindo pelo cartão. Um fim nunca fica em silêncio por você estar olhando para esse
  terminal.
- O custo do OpenCode e do Antigravity, lido dos bancos de dados deles; o contexto e o custo das
  sessões do OpenCode e do Hermes Agent (os cartões delas mostram o que os hooks informam).
- Um repositório grande num disco do Windows montado (`/mnt/c`) é lento de ler pela distro, e uma
  leitura pode falhar por demorar demais.

<a id="troubleshooting"></a>

## Resolvendo problemas

O cartão de cada distro em **Settings → Machines** diz o que está acontecendo:

| Ele diz | O que fazer |
|---|---|
| *Off. The distro is running* ou *is stopped* | Nada: o Vults não mexe nela. **Turn on** para ver os agentes dela |
| *Copying the two programs into the distro…* | Espere um segundo |
| *Starting, attempt {n}…* | Espere. O primeiro início pode demorar quando o WSL precisa subir a distro |
| *Connected as {user}. Build…* | Funciona. Se nenhuma sessão chegar, instale os hooks do agente abaixo do cartão |
| *Another version ({build}) was found in the distro and is being replaced* | Espere: o Vults está atualizando os dois programas dele lá |
| *Reconnecting, attempt {n}* | O Vults tenta de novo sozinho, até cinco vezes |
| *On, but the two programs are not in the distro yet* | Eles foram removidos. **Turn off** e depois **Turn on** para copiá-los de novo |
| *The two programs could not be copied into the distro* | **Retry**. Confira se a distro inicia (`wsl -d <nome>` num terminal) e se tem espaço na pasta pessoal |
| *The distro could not be started* | Abra-a com `wsl -d <nome>` para ver o erro do próprio WSL, depois **Retry** |
| *Vults started in the distro but did not answer* | **Retry**. Uma distro que demora muito para iniciar pode precisar de uma segunda tentativa |
| *Vults could not open the socket that agents reach it through* | Outra cópia do Vults pode estar respondendo nessa distro. Feche-a, depois **Retry** |
| *The distro still speaks another version, even after being replaced* | **Turn off** e **Turn on** na distro, depois **Retry** |
| *The connection kept ending* | Confira se a distro continua de pé (`wsl --list --running`), depois **Retry** |
| *This distro no longer exists* | As regras guardadas dela ficam até **Forget this machine** |
| *WSL is not installed on this computer* | Instale o WSL 2, depois **Refresh** |

Uma pasta de uma distro que não pode ser consultada diz o porquê no chat, como *This folder is in a
WSL distro that is not connected*. **Settings → About → Help** copia um relatório com uma seção por
distro ligada: o estado dela, as versões dos dois programas, a versão do git e a versão e os hooks
de cada agente, com a sua pasta pessoal escrita como `~`.

<a id="removing-it"></a>

## Como remover

**Turn off** numa distro para parar a ponte dela. Para remover tudo o que o Vults colocou nela,
primeiro clique em **Remove hooks…** para cada agente no cartão dela (cada um com o seu diff e
backup), depois apague `~/.vults` dentro da distro. Hooks que ficarem depois que o Vults sair não
imprimem nada e não deixam o agente mais lento. Desinstalar o Vults no Windows não alcança uma
distro.

Onde cada arquivo fica está em [Configurações e arquivos](../reference/settings.md#in-a-wsl-distro),
e o canal entre o app e a ponte no [protocolo do hook](../reference/protocol.md#the-wsl-bridge).
