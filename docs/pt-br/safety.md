# Segurança
<!-- source: 290a70a32091 -->

O que o Vults promete:

- **Ele nunca bloqueia seu agente.** Se o app estiver fechado, lento ou quebrado, o hook sai em
  milissegundos sem imprimir nada, e seu agente pergunta no terminal como sempre.
- **Só você responde a uma permissão.** Nenhum timer ou padrão responde a uma. Além do seu clique,
  só estes respondem: uma regra exata que você criou com **Always**, para aquele comando ou arquivo;
  uma [política](guide/approvals.md#policies) que você escreveu, viu como diff e aceitou com um
  clique (um deny vence um allow); um telefone que você pareou, quando a resposta dele é assinada pela chave dele para aquele
  card exato, no prazo, e nunca vista antes (aprovar pede a sua biometria no telefone, negar não;
  veja [O telefone](guide/phone.md)); e, só no chat do Zeca, o acesso que você escolheu para os cards
  dele ([Quem responde os cards do Zeca](guide/chat.md#who-answers-zecas-cards)); no acesso total,
  que você confirma, tudo roda, chamadas destrutivas inclusive, e só a negação de uma política
  continua negando. Em qualquer outro lugar, uma chamada destrutiva (`rm -rf`, um push forçado)
  sempre pergunta: o card dela não oferece **Always**, e nenhuma regra ou política a responde. Uma pergunta do Claude Code só é respondida com
  a escolha ou as palavras que você deu no card dela.
- **Uma tarefa agendada nunca responde por você.** Uma
  [tarefa agendada](guide/scheduled-tasks.md) roda o Zeca ou o especialista dela sem janela aberta. A execução
  tem o acesso do especialista, nunca mais, e acesso total só quando você o deu também àquela
  tarefa; fora isso, só as suas políticas respondem. Uma chamada destrutiva e uma pergunta do agente
  sempre esperam por você como um card, e um card que ninguém responde a tempo (15 minutos) é
  recusado e para a execução.
- **Só a sua conta de usuário fala com ele.** O socket fica na sua pasta de runtime privada, com modo
  `0600`, e os dois lados verificam se o outro processo roda como você (no Windows, pelo SID).
- **Uma distro do WSL não abre nenhuma entrada.** Com o Lab *Agents in WSL* ligado, uma distro que
  você liga recebe dois programas do Vults em `~/.vults/bin`, copiados depois do seu clique e
  atualizados depois disso sem clique ([Agentes no WSL](guide/wsl.md)). A ponte só escuta em
  sockets do seu usuário Linux, com as mesmas verificações, e só conversa com o app pela entrada e
  pela saída do `wsl.exe` que o app iniciou: sem porta, sem rede. Ela nunca decide: toda resposta é
  dada no Windows, e as regras *Always* e as políticas só valem na máquina para a qual foram
  criadas. Ela só escreve a configuração de um agente para o diff em que você clicou, só faz commit
  e push no seu clique, e só inicia um programa quando o app pede: a CLI do chat para a sua
  mensagem, o `--version` de cada CLI para as Configurações, as leituras de uso que você ligou. O
  que atravessa o canal são as próprias linhas dos hooks, os resultados de git e de arquivos que o
  app mostra, os fluxos do chat e, dos logs, contagens de tokens, nunca o que foi dito. O login do
  Claude Code de uma distro só o atravessa para os reinícios guardados do Claude, e o login do
  Codex deste computador só para um Codex limpo numa pasta da distro (os dois abaixo).
- **A janela de pré-visualização é um navegador comum, isolado do Vults.** Com o Lab *Janela de
  pré-visualização* ligado, a [janela de pré-visualização](guide/preview.md) carrega só páginas
  `http` e `https`, nunca um endereço `file:`, `data:` ou `javascript:` nem as páginas do próprio
  Vults; cada navegação da página, seus redirecionamentos e as novas janelas que ela pede passam
  por essa verificação (`app/src/preview.rs`). A página é um webview que nenhuma capability nomeia
  (`app/capabilities/`), então ela não pode chamar nada no app, e a janela dela só tem a barra que o
  Vults desenha acima. Ela não guarda cookies, armazenamento nem cache depois de fechada, não baixa
  nada, e nenhum agente a controla. Ela carrega o que você abriu ou digitou, como o seu navegador
  faria, e nada por conta própria.
- **Olhar a pasta de uma sessão só a lê.** Para ver os arquivos que os comandos de uma sessão
  escreveram, no início e no fim de cada turno o app lista o repositório da pasta dela com
  `git ls-files` e ele mesmo compara o tamanho e a data de modificação de cada arquivo. O git não lê
  o conteúdo de nenhum arquivo e não escreve nada; o fsmonitor e os hooks ficam desligados, então
  nenhum filtro, hook ou monitor da configuração do repositório roda.
- **Ele nunca edita a configuração de um agente pelas suas costas.** Toda mudança ganha um backup
  datado e um diff que você aprova; os hooks de outras ferramentas são mantidos, uma status line do
  Claude Code que seja sua continua rodando ([como](reference/settings.md#agent-configs-vults-edits)),
  e o `trusted_hash` do Codex nunca é escrito (você mesmo confia nos nossos hooks, no `/hooks` do
  Codex).
- **O uso do plano vem só das CLIs.** A entrada da status line do Claude Code é reduzida no hook
  aos `rate_limits` dela e ao custo da sessão antes de qualquer coisa sair dele; o Codex é consultado com uma chamada só de leitura,
  só enquanto **Settings → Agents → Codex usage** estiver ligado. A única exceção são os reinícios
  guardados do Claude (abaixo).
- **Os reinícios guardados do Claude são a única credencial que o próprio Vults envia para fora.** Só com **Settings →
  Agents → Claude usage** ligado, o Vults lê o login do Claude
  Code no próprio arquivo dele (`~/.claude/.credentials.json`) no momento de cada chamada, para ler
  quantos reinícios estão guardados e, no seu clique confirmado, usar um. O token fica em memória
  durante essa chamada, vai só para `api.anthropic.com` e nunca é guardado, registrado em log ou em
  traces. Com uma distro do WSL ligada (o Lab *Agents in WSL*), o mesmo interruptor cobre o Claude
  Code conectado dentro dela: o programa do próprio Vults na distro lê esse login do arquivo do
  Claude Code de lá no momento de uma chamada e o entrega ao app em memória, pelo canal privado
  entre os dois; ele também não é gravado, registrado em log nem guardado na distro, e a requisição
  continua saindo do app. Os reinícios do Codex passam pelo `codex` em que você fez login, que não lê credencial
  nenhuma. Usar um reinício não pode ser desfeito: cada tentativa pergunta antes e fica no log de
  auditoria ([ADR 0007](adr/0007-plan-resets.md)).
- **Um Codex limpo recebe o seu login do Codex só em memória.** Um chat com configuração limpa, e
  um especialista, rodam o Codex numa pasta própria. Quando ele inicia, o Vults lê o login do Codex
  deste computador (`~/.codex/auth.json`, ou a entrada que o Codex guarda no chaveiro), fica só com
  o token de acesso e a conta, e os entrega a esse Codex pela entrada padrão dele; ele os guarda em
  memória (`cli_auth_credentials_store = "ephemeral"`). O token de renovação e qualquer chave de API
  nunca vão. Com o Lab *Agents in WSL* ligado e a pasta numa distro, esse Codex é o da própria
  distro, a pasta dele fica no `~/.vults/codex/` da distro, e o token atravessa o canal privado uma
  vez a cada início. Ele nunca é gravado, registrado em log nem posto numa linha de comando na
  distro.
- **O Uso neste computador só lê contagens.** A cada dez minutos o app lê as linhas que o Claude
  Code e o Codex acrescentaram aos próprios logs (`~/.claude/projects`, `~/.codex/sessions`) e guarda
  só o modelo, a hora e as contagens de tokens de cada resposta (e um custo que o agente escreveu),
  pelos dias que você escolheu em **Settings → Usage and budget → Prices**. O que foi dito nunca é
  guardado nem enviado; essa leitura não faz nenhuma requisição. Numa distro do WSL que você ligou,
  a ponte lê os mesmos logs dentro da distro e só entrega ao app esses números.
- **O chat usa as CLIs em que você fez login** (`claude`, `codex`), e o Vults nunca lê as
  credenciais delas para isso; todo comando e toda edição que suas próprias regras não liberam esperam o seu
  Allow (veja [Sua configuração](guide/chat.md#your-setup)).
- **As chaves de API ficam no chaveiro do sistema.** Se você der ao chat a chave de API de um provedor, ela é gravada
  só no chaveiro (Secret Service no Linux), nunca em um arquivo ou log, nunca devolvida a uma
  janela, e só é enviada para aquele provedor. Modelos locais (Ollama, LM Studio) são acessados só em
  `127.0.0.1`. O chat pela API não executa comandos nem edita arquivos. As ferramentas dele leem o
  que a ilha mostra (sessões, cards esperando, uso, snapshots de repositórios explicitamente ativados); com a memória ligada, o
  `recall` lê o diário e o `memory_propose` só escreve uma proposta; com a web ligada, ele recebe as
  ferramentas da web. O que elas devolvem vai para aquele provedor junto com a conversa, comandos
  com os segredos redigidos.
- **Cada mensagem do chat diz o que a ilha mostra.** Por uma CLI ou por uma API, uma mensagem ao
  Zeca leva a data e a hora e uma linha para cada sessão (agente, projeto, estado, o passo dela com
  os segredos redigidos), nunca o comando de um card. Com a memória ligada, o que o Zeca lembra
  entra quando uma conversa começa, e até 3 trechos lembrados vão com cada mensagem.
- **A memória profunda só lê as sessões dos seus agentes com o Lab dela ligado.** Com a memória do
  Zeca ligada e **Settings → Labs → Deep memory** ligado, o app lê o que você e os seus agentes
  disseram nas sessões para o `vults.sqlite`, com os segredos ocultos, por 90 dias; o que um agente
  disse depois que a sessão leu a web ou uma ferramenta MCP fica à parte e nunca é entregue. As
  palavras dela só saem deste computador de três jeitos, cada um atrás do próprio interruptor: uma
  parte de uma sessão quieta para o menor modelo do seu Claude Code no resumo (20 por dia, pelo
  portão), um trecho lembrado junto da sua mensagem para o provedor do chat, e um item para um dos
  seus agentes que pergunta ao servidor só de leitura dela ou cujo hook o recebe num prompt, marcado
  como registro. Um item que soa como instrução, contém uma chave ou baixaria a guarda dos seus
  agentes nunca é guardado da resposta de um modelo nem entregue; a memória nunca responde uma
  permissão. Veja [o que ela lê, guarda e entrega](guide/memory.md#what-it-reads-keeps-and-gives),
  e como desligar e limpar cada parte.
- **A voz do Chat grava apenas na memória.** A voz do Chat fica desligada até você baixar um
  modelo; depois o mic grava só na memória enquanto o botão dele está vermelho (no máximo um minuto), e
  o whisper.cpp transcreve neste computador. O áudio do Chat e do ditado nunca é salvo nem enviado para lugar nenhum.
- **Perguntas de texto exigem um Enviar humano separado.** No Linux, a ferramenta `ask_user` do Zeca aceita apenas
  um solicitante ativo verificado (para um agente numa distro do WSL, verificado pela ponte dessa
  distro, que o confere de novo enquanto ele pergunta). Clientes externos precisam do consentimento separado em Ditado > Agentes,
  desligado por padrão; o servidor exclusivo de perguntas não tem ferramentas de bando ou memória. A resposta é consumida uma vez e auditada
  sem uma segunda cópia do texto, antes da entrega. Sair, bloquear, expirar e desconectar invalidam
  rascunhos pendentes; uma resposta consumida nunca é reenviada após uma entrega incerta. Ela nunca
  responde a uma permissão. O [ditado em perguntas de agentes](guide/voice.md#answer-an-agents-question)
  começa somente pela tecla física e edita o rascunho por transcrição local, somente na memória.
  Desativar o acesso externo invalida perguntas pendentes; reativar não as retoma. Alterar a
  configuração de agentes exige seu próprio diff, backup e clique. Um agente não pode abrir o mic
  nem habilitar voz por configuração MCP.
- **Verificações de gravação de reuniões exigem consentimento explícito.** No Linux, Ditado > Reuniões
  captura um microfone e um monitor da saída do sistema conferidos por até um minuto em WAVs temporários
  privados. A transcrição local mantém a trava de limpeza; concluir/cancelar remove o áudio e a
  inicialização limpa sobras de interrupções. A transcrição não salva fica apenas na página atual.
  Sair da página ou bloquear a tela cancela o trabalho pendente e descarta o texto não salvo.
  **Salvar reunião** mantém explicitamente uma cópia somente de texto da transcrição e das notas
  concluídas atuais; não há arquivo de áudio. Apagar todo o histórico também remove reuniões salvas,
  enquanto arquivos exportados permanecem como cópias independentes. Veja
  [Reuniões salvas e exportação](guide/meetings.md#saved-meetings-and-export). O backend de resumos tem consentimento próprio,
  desligado por padrão, e envia apenas o texto da transcrição ao modelo escolhido do chat por API,
  sem ferramentas e com prazo de 120 segundos. Ative em Ditado > Configurações de reuniões e
  depois escolha explicitamente Gerar resumo na aba Resumo; gravar/transcrever sozinho nunca pede
  um resumo. Cancelar as notas ou
  uma falha na requisição preserva a transcrição local.
- **Verificar uma frase de voz nunca a executa.** A checagem digitada do Ditado usa o mesmo parser
  local e resolvedor de nomes dos comandos falados. Não grava áudio, responde cards, executa ações,
  escreve no histórico de comandos nem envia ao Chat. A busca de aplicativos exige a opção já
  existente. Reconhecimento não verifica disponibilidade nativa. Silenciar notificações do projeto,
  áudio do reprodutor selecionado e saída padrão do computador são escopos separados
  ([Comandos de voz](guide/voice.md#voice-commands)).
- **O Now playing fica desligado até você ligar.** Aí o app lê seus players de mídia pelo
  session bus (MPRIS no Linux) para mostrar a música; isso nunca é guardado nem enviado para lugar nenhum.
- **O que o app pede por conta própria passa por um portão só.** Uma requisição feita sem um
  clique naquele momento (a verificação de um conector, a leitura de uso do Codex, os cards e as
  respostas de um telefone pareado, as ferramentas da web, o resumo do diário, as sugestões de
  memória, o resumo da memória profunda, o sono do Zeca e as execuções das tarefas agendadas) pergunta antes ao portão de rede do app: só um recurso que você ligou,
  cada um com o próprio limite diário (veja a tabela), cada requisição guardada como uma linha no
  `vults.sqlite` (quando, qual recurso, se respondeu; 30 dias). Um conector que passa do limite
  espera e diz isso em Settings → Repositories and issues.

O que ele guarda fica neste computador, nunca é enviado para lugar nenhum e está listado em
[Configurações e arquivos](reference/settings.md#where-things-live-linux); o
[Clear history](guide/activity.md#the-history) apaga quase tudo:

- **As edições que ele mostra ficam na memória**: as linhas alteradas de uma edição concluída (no
  máximo 400), das últimas 32 edições da sessão, e os caminhos dos arquivos que ela alterou com
  suas contagens, nunca gravados em um arquivo ou log.
- **Os conectores guardam só a última resposta**, para que um reinício não repita notícias antigas
  ([Conectores](guide/connectors.md#the-github-card)).
- **O histórico de atividade é só contagem**: nunca um prompt, uma resposta, um comando, um nome de
  arquivo ou um caminho ([Atividade](guide/activity.md#what-a-turn-is)).
- **Os turnos do Zeca ficam registrados** por 30 dias: motor, modelo, tokens, custo e o alvo
  redigido de cada ferramenta, nunca um prompt ou uma resposta ([O Nest](guide/nest.md#activity)).
- **As conversas do Zeca ficam guardadas**, as 200 mais recentes, nunca a resposta a um card nem uma
  regra *Always in this chat* ([Conversas](guide/chat.md#conversations)).
- **A memória do Zeca fica desligada até você ligá-la**, e só você a escreve: o que o Zeca, um
  modelo ou o servidor MCP dele adicionariam espera o seu sim, e o `CLAUDE.md` de um projeto só muda
  sobre o arquivo que você viu, depois de um backup datado ([A memória do Zeca](guide/memory.md)).
- **Toda resposta fica registrada.** Um log de auditoria guarda, por 90 dias, cada resposta a um
  card, do bando e do chat do Zeca: quem a deu (você, o seu telefone pareado, uma regra *Always*, o *Always in this chat* do
  chat, uma [política](guide/approvals.md#policies) com o consentimento dela, o
  [acesso total](guide/chat.md#who-answers-zecas-cards) do chat, ou o app quando o tempo de um card
  acabou ou o *Paused* o mandou para o terminal), o que ela fez (permitir, negar, sempre permitir,
  permitir nesta conversa, responder, mandar para o terminal, ou o tempo acabou), o agente, o nome da pasta do
  projeto, a ferramenta e o comando ou caminho exato, com tokens e valores `NOME=segredo` redigidos
  antes. Uma resposta dada no próprio terminal do agente não entra. Cada configuração de agente que
  o instalador escreve também fica. Uma linha nunca é alterada e nenhuma sai antes de 90 dias,
  exceto pelo **Clear history**, que deixa uma linha: que você o limpou, e quando. Ele também
  mantém o último recibo de um merge, rerun, cancelamento ou exclusão de branch no GitHub que o
  GitHub pode ter feito, para a mesma escrita nunca ser enviada duas vezes. Fica sempre
  ligado.
- **O que você aceita fica guardado para sempre.** Cada política que você aceita é uma linha nos
  consentimentos do `vults.sqlite`: quando, sobre o que é, as palavras que você aceitou e um SHA-256
  do diff que você viu. Uma linha nunca é alterada nem apagada, e o **Clear history** não mexe nela:
  uma política nunca pode perder a prova de que você disse sim. Revogar desliga a política na hora;
  a linha fica, marcada como revogada. As palavras da linha são a própria política, e uma cujo diff
  não termina nessas palavras nunca responde.
- **Os segredos ficam no chaveiro do sistema**, e não há telemetria. A única exceção é a leitura
  do próprio login do Claude Code para os reinícios guardados do Claude, só com esse interruptor
  ligado.

<a id="every-request-vults-makes"></a>

## Toda requisição que o Vults faz

Nada mais chega à rede. O CI confere: o `scripts/check-network.sh` falha num crate que depende de um
cliente HTTP, ou num arquivo que nomeia um ou inicia um comando de rede, fora do
`scripts/network-allowlist.txt`, que nomeia cada um e o motivo; e num webview que possa se conectar a
qualquer lugar além do próprio app. O único webview que se conecta é a página da
[janela de pré-visualização](guide/preview.md), um navegador que você mesmo aponta (abaixo), sem
acesso ao app.

| Requisição | Quem inicia | O que a liga | Onde |
|---|---|---|---|
| Um turno do chat por uma API (Anthropic, OpenAI, Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI; Ollama e LM Studio em `127.0.0.1`) | Você, a cada mensagem | O provedor e a chave que você escolheu; enviado só a esse provedor | `crates/chat/src/api.rs`, `openai.rs`, `providers.rs` |
| Limpeza opcional do texto ditado | O app, após o ditado local, somente com **Ditado > Estilos > Limpar com um modelo** ligado (preferência separada `dictation_cleanup`, desligada por padrão) | O provedor de API selecionado em Settings → Agents, ou Ollama/LM Studio em IP literal de loopback; o portão reserva uma das 2.000 tentativas em 24 horas móveis antes do envio, incluindo falhas e chamadas locais. Sem ferramentas, proxies, redirecionamentos ou novas tentativas automáticas; falha/prazo esgotado mantém o texto local | `crates/chat/src/filter.rs`, `app/src/dictation/cleanup.rs`, `app/src/gate.rs` |
| Resumos opcionais de reuniões | Um pedido explícito do Ninho após consentimento separado em `meeting_summary`; nunca iniciado apenas pela gravação | Provedor/modelo escolhido do chat por API, incluindo Ollama/LM Studio em IP literal de loopback; `meeting-summary` registra de forma durável até 20 tentativas por 24 horas móveis, incluindo falhas/chamadas locais. Sem ferramentas, proxies, redirecionamentos ou novas tentativas automáticas; cancelamento, bloqueio/saída da página ou mudanças de provedor/modelo/chave revogam trabalho pendente. Apenas notas validadas e limitadas podem aparecer; falhas preservam a transcrição | `app/src/meetings/summary.rs`, `app/src/gate.rs`, `crates/chat/src/filter.rs` |
| Consulta opcional pela voz nativa (ainda sem controle do renderer) | O modelo realtime após consentimento independente `voice_consultation` ou `voice_codex_consultation`, desligado por padrão; escrita somente em Configurações | Pergunta textual ao Claude ou Codex sem ferramentas, cada qual com cota própria de até 20 tentativas admitidas de forma durável por 24 horas móveis, com traces só de metadados. Sem contexto de projeto/sessão, expansão de arquivos, descoberta de memória nem resposta a permissões. Exige controles suportados na CLI; políticas gerenciadas continuam valendo. Cancelamento retém a posse nativa até a saída do processo. Ambos compartilham uma vaga; adesão, oferta, gate e execução do helper Codex são recusados pela capacidade não qualificada até garantir autenticação exclusiva da assinatura | `app/src/realtime/consultation.rs`, `app/src/gate.rs`, `crates/chat/src/summary.rs`, `crates/chat/src/consult_codex.rs` |
| Backend de voz realtime (V6; sem entrada do renderer) | Apenas o responsável nativo de voz após consentimento independente desligado por padrão; escrita só em Configurações, limite móvel padrão de US$1, zero desativa | WebSocket TLS fixo da OpenAI; reserva monetária persistente antes de chaveiro/conexão/PCM, sem proxy/redirecionamento/repetição; PCM/filas/prazos limitados e revogação por escolha/bloqueio/encerramento. Custos desconhecidos mantêm o teto; posse exclusiva no Linux permite conciliação atômica de reservas órfãs pelo custo desconhecido integral, e cada worker desacoplado mantém a trava. Turnos completos que falham ficam em memória para recuperação local revisável pelo Whisper, sem download ou envio automático ao Chat/outro provedor; uma resposta de ferramenta consumida libera a entrada original. As leituras em cache do bando e dos serviços continuam sem escritas, com permissões independentes; cada continuação tem reserva própria, identidades/resultados limitados e nenhuma repetição. Testes sintéticos duplex/de processos não chamam o provedor | `crates/chat/src/realtime/transport.rs`, `app/src/realtime.rs`, `app/src/realtime/local.rs`, `app/src/gate/realtime.rs` |
| A lista de modelos de um provedor | Você, ao abrir **Settings → Agents** com uma chave salva (ou um Ollama ou LM Studio local), ou com **Try again** | O provedor e a chave que você escolheu | `crates/chat/src/providers.rs` |
| Uma busca na web (a web do Zeca, **Settings → Web**, desligada até você ligar) | O modelo do chat por API, num turno que você mandou; pelo portão de rede (200 por dia, com as leituras de página) | Brave Search ou Tavily com a sua chave, ou o seu SearXNG | `crates/chat/src/web.rs`, `app/src/web_tools.rs` |
| Uma tarefa que o Zeca passa a um especialista (**Settings → Labs → Zeca passa tarefas a especialistas**, desligado até você ligar) | O modelo do Zeca pede (Claude Code ou Codex por um servidor MCP do app a cada turno, ou o chat por API); só roda depois do seu clique no card | A tarefa do card, e nada da memória ou da conversa do Zeca, vai para o motor do próprio especialista (a CLI ou o provedor de API dele) numa conversa nova dele, com as permissões dele; a resposta, cortada em 12 KB e citada como não confiável, volta para o motor do Zeca | `app/src/delegate.rs`, `app/src/chat.rs` |
| A leitura de uma página (o mesmo interruptor) | O modelo do chat por API, num turno que você mandou; pelo portão de rede (os mesmos 200) | O site da página, só endereços públicos; o texto dela então vai para o seu provedor de API numa chamada própria, sem ferramentas | `crates/chat/src/web.rs`, `app/src/web_tools.rs` |
| Uma página na janela de pré-visualização (o Lab *Janela de pré-visualização*, desligado até você ligar) | Você: um link que abriu ali (com **Configurações → Geral → Abrir links em** apontando para ela), um endereço que digitou, ou um link que a própria página segue | Só `http` e `https`, nunca as páginas do próprio Vults; a página é uma vista de navegador sem acesso ao app, não guarda nada depois de fechada e nenhum agente a controla | `app/src/preview.rs` |
| Os cards e as respostas de um telefone pareado (**Settings → Phone**, desligado até você ligar) | O app: cada card que ele manda, e uma leitura da caixa de cada telefone a cada 25 s; pelo portão de rede (10.000 por dia) | O relay que você escolheu, que só vê mensagens seladas; em **Direto**, este computador escuta no endereço que você deu | `crates/relay/src/client.rs`, `app/src/phone.rs` |
| A lista de modelos do Codex | Você, abrindo o seletor de modelo do chat com o Codex (uma vez por execução) | O `codex` em que você fez login, pelo `model/list` do `codex app-server` | `crates/chat/src/codex_server.rs` |
| Um turno do chat pelo `claude` ou pelo `codex` | Você, a cada mensagem | O motor que você escolheu; a CLI fala com o próprio serviço no seu login | `crates/chat/src/claude.rs`, `codex.rs`, `codex_server.rs` |
| Uma pergunta paralela (`/btw <pergunta>` no Chat) | Você, ao digitá-la | O motor da conversa, numa execução única, sem ferramentas e sem salvar: `claude -p` sem ferramentas, configurações, servidores MCP nem comandos de barra, ou `codex exec` somente leitura numa conversa do Codex | `crates/chat/src/btw.rs`, `app/src/chat/btw_ops.rs` |
| Uma sessão retomada (o `claude` ou o `codex app-server` na pasta existente dela) | Você, ao digitar `/continue <palavras>` no Chat; `/continue stop` para apenas essa execução | A CLI fala com o próprio serviço no seu login, no sandbox dela, cada comando perguntando antes | `app/src/continuation.rs`, `crates/chat/src/claude.rs`, `codex_server.rs` |
| A leitura de uso do Codex (`account/rateLimits/read`, pelo `codex app-server`) | O app, a cada 5 minutos e meio minuto depois que uma janela reinicia, nunca com a tela bloqueada | **Settings → Agents → Codex usage**, pelo portão de rede (400 por dia). Com o Lab *Agents in WSL* ligado, o `codex` de cada distro que você ligou é consultado do mesmo jeito lá, para a conta com login lá, com os próprios 400 | `app/src/usage.rs`, `app/src/usage_machines.rs` |
| A leitura de uso do Antigravity (`agy usage --json`) | O app, a cada poucos minutos, nunca com a tela bloqueada nem sem o `agy` | **Settings → Agents → Antigravity usage**, pelo portão de rede (400 por dia) | `app/src/usage.rs`, `app/src/antigravity_usage.rs` |
| A leitura de uso do Grok Build (`grok usage --json`) | O app, a cada poucos minutos, nunca com a tela bloqueada nem sem o `grok` | **Settings → Agents → Grok usage**, desligado até você ligar, pelo portão de rede (400 por dia); o Grok pergunta ao serviço dele com a conta dele | `app/src/usage.rs`, `app/src/grok_usage.rs` |
| Leitura nativa da franquia do Claude (`get_usage`; uma vez por execução, a resposta de `initialize` com o nome do plano) | O app, a cada 5 minutos, nunca com a tela bloqueada; sem criar prompt de modelo ou sessão | **Settings → Agents → Claude usage**, independente e desligado por padrão, pelo portão de rede (400 por dia). Relatórios locais da linha de status continuam independentes. Com o Lab *Agents in WSL* ligado, o Claude Code de cada distro que você ligou é consultado do mesmo jeito lá, com os próprios 400; os reinícios guardados dele também, cada máquina com os próprios limites | `app/src/usage.rs`, `app/src/usage_machines.rs`, `crates/chat/src/claude_account.rs` |
| Usar um dos reinícios guardados do Codex (`account/rateLimitResetCredit/consume`, pelo `codex app-server`) | Você, com **Use a reset** em **Activity → Plans** e a confirmação dele | **Settings → Agents → Codex usage**, pelo portão de rede (10 por dia); uma chave de idempotência por tentativa até uma resposta definitiva, uma linha de auditoria por tentativa | `app/src/resets.rs`, `crates/chat/src/codex_server.rs` |
| Reinícios guardados do Claude: a contagem (`GET api.anthropic.com/api/oauth/usage`) e o uso de um (`POST /api/organizations/{org}/reset_rate_limits`) | O app, no máximo a cada 30 minutos, nunca com a tela bloqueada; para usar um, você, com **Use a reset** e a confirmação dele | **Settings → Agents → Claude usage**; desligado, nada é lido; o login do Claude Code lido a cada chamada e enviado só para lá, o user agent do Claude Code com a versão instalada (os endpoints só respondem os reinícios a ele), sem proxies ou redirecionamentos, pelo portão de rede (60 leituras e 10 usos por dia); uma chave de idempotência por tentativa, uma linha de auditoria por tentativa | `app/src/resets.rs`, `crates/chat/src/claude_resets.rs` |
| Aviso de atualização | O app, cerca de 30 segundos após abrir e depois no máximo uma vez por dia; ou você, com **Check now** em **Settings → General → Updates** (4 por dia) | Perguntado uma vez na ilha ("May Vults look at its releases on GitHub?") e ligado ou desligado em **Settings → General → Updates**, nada antes do seu sim; um único `GET` sem autenticação da lista fixa `https://api.github.com/repos/rogeriojunior31/Vults/releases`, sem credenciais, cookies ou dados de sessão, proxies ou redirecionamentos, limite de 2 MiB e 4 requisições por dia. Ele só avisa que existe uma versão mais nova: nada é baixado nem instalado. Os pacotes de distribuição (AUR) são compilados sem ele | `app/src/update.rs`, `crates/chat/src/releases.rs` |
| Catálogo público de preços dos modelos | O app, a cada 15 minutos ou quando você escolhe atualizar os preços | **Settings → Usage and budget → Automatic model prices**, independente e desligado por padrão; endereço fixo `https://models.dev/api.json`, requisições condicionais, sem credenciais/dados de sessão, proxies ou redirecionamentos, limite de 16 MiB e 120 requisições por dia. O cache expira após 24 horas. Estimativas pelos preços atuais de API padrão são separadas do gasto nativo e das cobranças da assinatura | `app/src/pricing.rs`, `crates/chat/src/model_prices.rs` |
| Pacotes de skills da comunidade | Você, a cada **Instalar** ou **Atualizar** em **Pacotes de skills** no Nest | Um clique por vez, então sem interruptor; um `GET raw.githubusercontent.com/<repo>/<commit fixado>/<arquivo>` por arquivo, cada um conferido contra o SHA-256 dele antes de qualquer coisa ser guardada, sem credenciais, proxies ou redirecionamentos, 64 KiB por arquivo e 100 requisições por dia. Só texto é guardado (`SKILL.md`, as referências `.md` dele, a licença e o NOTICE) | `app/src/skill_library.rs`, `crates/chat/src/skill_packs.rs` |
| Um dia passado do diário do Zeca resumido (**Settings → Memory → A summary of each day**, desligado até você ligar) | O app, numa passada de hora em hora: cada dia passado sem resumo desde que você ligou, até 3 por passada; pelo portão de rede (8 por dia) | O `claude` em que você entrou, o menor modelo dele, sem ferramentas e sem nenhuma das suas configurações | `crates/chat/src/summary.rs`, `app/src/journal.rs` |
| O resumo de uma sessão quieta pela memória profunda (**Settings → Labs → Deep memory digest**, desligado até você ligar) | O app, depois da passada do índice, para uma sessão quieta há meia hora e ativa nos últimos 7 dias; pelo portão de rede (20 por dia) | O `claude` em que você entrou, o menor modelo dele, sem ferramentas e sem nenhuma das suas configurações; a parte ainda não lida, com os segredos ocultos | `crates/zeca/src/digest.rs`, `app/src/memory_digest.rs` |
| O título de uma conversa (**Settings → Chat → Name conversations with a model**, desligado até você ligar) | O app, depois da primeira resposta de uma conversa no Claude Code, no Codex ou pela API, e você com *Name again*; pelo portão de rede (40 por dia). Só pelo motor com que a conversa já fala: as palavras dela não vão para nenhum lugar novo | O motor da conversa, lendo a primeira mensagem e a resposta (1.500 caracteres cada): o `claude` em que você entrou, o menor modelo dele, sem ferramentas e sem nenhuma das suas configurações; o seu `codex`, só leitura, sem hooks nem servidores MCP, sem ficar entre as sessões dele; ou o provedor e o modelo da API, com a chave do chaveiro | `crates/chat/src/summary.rs`, `app/src/titles.rs` |
| Um embedding de um resumo do diário, de um item da memória profunda ou da sua mensagem, para lembrar (**Recall by meaning**, desligado até você ligar) | O app, na passada de hora em hora do diário para cada resumo sem um e, com a **Deep memory** ligada, até 200 itens sem um; e antes de cada mensagem do chat | Um Ollama em `127.0.0.1` com o `nomic-embed-text`, nunca por um proxy; nada sai do computador | `crates/chat/src/embed.rs`, `app/src/recall.rs` |
| Sugestões de memória de uma conversa que você deixou (**Suggest what to remember**, desligado até você ligar) | O app, quando você começa uma conversa nova ou abre outra; pelo portão de rede (20 por dia), só com pelo menos 2 mensagens suas, nunca para uma que leu conteúdo de fora | O `claude` em que você entrou, o menor modelo dele, sem ferramentas e sem nenhuma das suas configurações; o que ele propõe espera o seu sim | `crates/chat/src/summary.rs`, `app/src/memory.rs` |
| A execução de uma tarefa agendada (**Settings → Tarefas agendadas → Execuções agendadas**, desligado até você ligar) | O app, no horário da tarefa; ou você, com **Executar agora** | O prompt da tarefa vai para o próprio motor do Zeca ou do especialista (a CLI dele ou o provedor de API), como se você o enviasse pela janela do especialista, com o acesso dele limitado como [Tarefas agendadas](guide/scheduled-tasks.md#what-a-run-may-do-without-you) explica; pelo portão de rede (48 execuções por dia), cada execução no rastro; **Executar agora** é o seu clique e não precisa de chave | `app/src/routines.rs`, `app/src/chat.rs` |
| O sono do Zeca (**Let Zeca sleep on it**, desligado até você ligar): o que ele lembra sobre você e entre projetos, os resumos dos últimos 7 dias e, com a **Deep memory** ligada, até 20 itens dela sobre você | O app, uma vez por dia a partir das 2h enquanto nada trabalha; pelo portão de rede (4 por dia) | O `claude` em que você entrou, o menor modelo dele, sem ferramentas e sem nenhuma das suas configurações; as junções dele esperam o seu sim | `app/src/sleep.rs`, `crates/chat/src/summary.rs` |
| A verificação de um conector (GitHub, pelo `gh`) | O app, no seu próprio ritmo | O interruptor de cada conector em **Settings → Repositories and issues**, pelo portão de rede (3.000 por dia). Com o Lab *Agents in WSL* ligado e a CLI do GitHub de uma distro escolhida em **Settings → Machines**, esta e todas as outras requisições pelo `gh` abaixo rodam o mesmo comando dentro dessa distro, no login que o `gh` tem lá; o portão, os limites e o rastro são os mesmos, e nenhum token é lido em nenhum dos lados | `crates/connectors/src/github.rs`, `app/src/machines/gh.rs` |
| Consulta do conector GitLab.com (pelo `glab`) | O app, na própria agenda | Opção independente do GitLab em **Settings > Repositories and issues**, gate de rede (3.000 por dia), uma consulta limitada e somente leitura; autenticação pela CLI, sem leitura de tokens nem escritas remotas | `crates/connectors/src/gitlab.rs` |
| Conta, pull requests, reviews, checks, jobs do Actions, branches padrão e releases do Gitea | O app; consultas adaptadas à atividade e à quantidade de requisições | Opção independente do Gitea; cada GET passa pelo gate de rede (3.000 por dia), URL/token vinculados no cofre do sistema, apenas HTTPS verificado, sem redirecionamentos/proxies nem escritas remotas; paginação completa e limitada, vínculo ao commit/run/tentativa, resposta e duração limitadas | `crates/connectors/src/gitea.rs`, `crates/connectors/src/gitea/` |
| O *Check access* do GitHub: a conta do `gh` e, se você indicar um, as permissões de um repositório (pelo `gh`) | Você, ao clicar em **Check access** no GitHub em **Settings → Repositories and issues** | Funciona com o conector desligado; no máximo duas leituras por clique, registradas no rastro, 20 verificações por dia; só a causa aparece, nunca a saída do `gh` ou um token | `crates/connectors/src/github/diagnose.rs`, `app/src/connectors.rs` |
| O seu calendário de contribuições do GitHub (pelo `gh`) | Você, ao abrir a aba GitHub da grade do ano em **Activity → Week**, no Nest | O conector do GitHub ligado | `crates/connectors/src/github.rs` |
| Um squash merge do seu pull request (pelo `gh`), com uma linha no rastro local | Você, ao clicar em **Squash and merge** na linha dele nas Connections da ilha, e depois em **Merge** | O conector do GitHub ligado; só o seu próprio pull request, aprovado, com os checks passando | `crates/connectors/src/github.rs`, `app/src/connectors.rs` |
| A leitura de uma issue ou pull request nas Connections do Nest: o detalhe, a linha do tempo, a busca da aba Issues, os arquivos alterados, as labels de um repositório, as execuções que falharam num commit, a branch do Chat com a sua pull request e os checks (pelo `gh`) | Você, ao abrir um item, uma aba, *Load older* ou *Load more*, um seletor, *Rerun failed checks*, ou uma pasta do Chat numa branch do GitHub | O conector do GitHub ligado, só a página do próprio Nest, pelo gate da rede; o texto do item é mostrado como texto, nunca executado | `crates/connectors/src/github/item.rs`, `app/src/connectors.rs` |
| Uma mudança no GitHub pelas Connections do Nest: um comentário, fechar ou reabrir, labels, responsáveis, uma revisão com comentários de linha, resolver uma conversa, pronta ou rascunho, um merge com o método, rodar de novo jobs que falharam, uma pull request criada pela barra do Chat (pelo `gh`) | Você: cada uma é lida no GitHub antes e mostrada numa prévia (o quê, onde, qual conta e qual commit), e só é enviada no seu clique | O conector do GitHub ligado; o GitHub lido de novo antes e depois da escrita; uma proposta com mais de dez minutos não é enviada; um merge ou um rerun é reservado para nunca ir duas vezes; toda mudança no log de auditoria como sua | `app/src/issue_acts.rs`, `crates/connectors/src/github.rs`, `app/src/flock_tools/` |
| O download de um modelo de voz | Você, com um clique em **Dictation > Voice** | Nada até você clicar; do Hugging Face (`ggerganov/whisper.cpp`), conferido pelo SHA-256 | `crates/voice/src/models.rs` |
| Downloads opcionais dos modelos/runtime de reuniões | Você, depois de revisar fontes/licenças e confirmar em **Ditado > Configurações de reuniões**; sem início ou retomada automática | Revisão de uso único, válida por um minuto e vinculada ao manifesto e ao registro; o gate do app reserva cada tentativa HTTPS, incluindo redirecionamentos, no limite de 24 em qualquer janela de 24 horas. Rastros locais sem conteúdo; hashes/licenças fixos; a navegação mantém a tarefa explícita, cancelar ou encerrar a interrompe; nenhuma análise de falantes é ativada | `crates/voice/src/meeting/assets/download.rs`, `app/src/meeting_assets.rs`, `app/src/gate/meeting_assets.rs` |
| O download do detector de fala (Silero VAD, menos de 1 MB) | O app, sozinho, fora do portão, enquanto a voz está ligada e ele falta | Um modelo de voz que você escolheu; do Hugging Face (`ggml-org/whisper-vad`), conferido pelo SHA-256 | `crates/voice/src/models.rs`, `app/src/voice.rs` |
| Um servidor local testado antes de abrir, para uma sessão em uma distro do WSL (atrás do Lab *Agents in WSL*) | Você, ao clicar no endereço do servidor no cartão dessa sessão | Uma conexão ao loopback deste próprio computador naquela porta, e uma da ponte da distro ao loopback dela: nada é enviado em nenhuma das duas, e nenhum outro endereço é tentado. Uma sessão neste computador abre o servidor sem esse teste | `app/src/machines/servers.rs`, `crates/wsl/src/extra.rs` |
| O uso do plano do Claude Code | O Claude Code, que o entrega à nossa status line | Nenhuma requisição nossa | o hook |
| A checagem de atualização | Ainda não existe | Vai ficar desligada até você ligar, pelo portão | — |
