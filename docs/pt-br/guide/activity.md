# Atividade
<!-- source: 1cb6fea39998 -->

Week compara os números com a semana anterior do calendário, mostra os turnos registrados por
agente e identifica os meses e dias da semana na grade anual. Uma base de comparação ausente ou
zerada é informada explicitamente, e uma semana anterior com menos de cinco turnos é pouco para
comparar: nenhuma porcentagem é mostrada contra ela. Um histórico ilegível gera erro com nova tentativa, nunca uma
tela vazia. **History settings** abre Configurações; retenção e limpeza do histórico ficam lá.
A imagem do resumo tem sua própria opção de exportação **Hide project names**.

**Activity → Week** do Nest mostra o que os seus agentes fizeram: o resumo de uma semana e o último
ano numa grade. **Settings → Usage and budget** mantém os controles de histórico e de orçamento diário
e um botão
**Open Activity in the Nest**; o resumo e o calendário ficam no Nest. Tudo é contado neste
computador, a partir de um histórico local que o Vults guarda enquanto os seus agentes trabalham.

O Nest organiza Atividade em seis telas, com o mesmo estilo de navegação e resumo:

- **Week**: totais, tempo por dia, a grade anual e um resumo para salvar. Selecione um dia para
  ler a duração exata; **Como a atividade é contada** explica as regras de contagem.
- **Ditado**: palavras medidas, estimativa de tempo economizado, velocidade, barras diárias e
  aplicativos mais usados. Semana também mostra as palavras ditadas na semana do calendário
  selecionada, independentemente do histórico dos agentes.
- **By project**: tempo por repositório, worktrees, sessões, pull requests e memória do projeto.
- **Cost**: o custo de hoje diante do seu orçamento, e o que os agentes usaram nas suas máquinas,
  por hora ou por dia, por provedor e por modelo ([Custo e um orçamento diário](#cost-and-a-daily-budget)).
- **Plans**: as janelas de cada plano, quando reiniciam, o ritmo e os reinícios guardados ([Planos](#plans)).
- **Registro**: os registros, um de cada vez pelo seletor. **Agentes**: turnos concluídos agrupados
  por projeto, com resultado, agente, contagens e duração. **Zeca**: os turnos do chat dele e suas
  chamadas de ferramentas, com estado, tempo e contagens de tokens disponíveis. **Respostas e
  alterações**: a resposta de cada card e quem a deu, e cada commit, push e mudança de instalação, com filtros e busca
  ([O que foi respondido](approvals.md#what-was-answered)). **Settings → Approvals** guarda as regras e
  políticas que respondem sem card, e as cinco respostas mais recentes.

O Histórico, como a Auditoria, mostra os 200 registros mais recentes. Seus resumos descrevem os registros
carregados naquela tela, e a busca filtra a lista sem alterar esses totais. Os títulos dos grupos
mostram a quantidade de registros encontrados. Navegar, buscar e redimensionar não modificam o histórico guardado.

A prévia compacta de **Week** na ilha usa o mesmo estilo de resumo: a semana e suas datas no topo,
quatro totais e o tempo por projeto (até quatro projetos), ou um pequeno gráfico diário quando
nenhum projeto tem nome. As setas alternam entre a semana anterior e a atual; **Open in the Nest**
abre a tela completa de Atividade. As horas no resumo do topo são arredondadas; passe o mouse no
valor para ver a duração completa. Uma semana ainda não lida mostra uma mensagem de carregamento
ou erro em vez de totais zerados.

<a id="dictation-statistics"></a>

## Estatísticas do ditado

Abra **Atividade → Ditado** ou **Ditado → Estatísticas**. Escolha **Últimos 7 dias**, **Últimos 30 dias**
ou **Todo o período**. Os totais locais continuam disponíveis após apagar ou expirar transcrições,
ou escolher **Não guardar**; reutilizar um ditado não conta outra vez. Períodos vazios mostram
números desconhecidos, com indicações explícitas de carregamento, nova tentativa e dados antigos
quando a leitura falha.

O tempo economizado é `max(0, palavras / 45 - segundos de áudio / 60)` minutos. A velocidade usa a
duração medida do áudio, com zero abaixo de um segundo. As barras usam datas do calendário local;
os números de todo o período incluem todos os dias registrados, enquanto o gráfico mostra no máximo
os últimos 90 dias. Selecione uma barra para ler o valor. Os oito aplicativos mais usados são ordenados
por palavras, com indicação explícita de aplicativo desconhecido quando necessário.

A migração 24 inicia os totais diários independentes por aplicativo. Os totais antigos de todo o
período são preservados; o detalhamento semanal/mensal sem essas medições antigas é indicado como
parcial. Nenhuma transcrição, sessão ou título de janela é acrescentado a esses agregados. Os tempos
por etapa ainda seguem a retenção das transcrições e aparecem em
[Configurações > Sobre > Diagnóstico do ditado](dictation.md#diagnostics). Os totais de uso e os contadores
somente na memória da execução têm durações independentes. **Configurações do ditado** abre essa página. Room/Full mantêm o período de estatísticas.

![Estatísticas de ditado com uso sintético no app nativo](../../assets/dictation-statistics.png)

Exemplo de validação nativa com totais sintéticos; esses números não são o uso de quem está lendo.

<a id="cost-and-a-daily-budget"></a>

## Custo e um orçamento diário

**Activity → Cost** mostra o gasto registrado de hoje diante do seu orçamento diário e o que os
agentes usaram; as janelas dos planos ficam em [Planos](#plans). Custos de assinatura aparecem a preços de API; não são uma cobrança adicional do plano.
Medições ausentes continuam desconhecidas. O histórico de gastos existente continua legível.

![Activity, Cost: o custo de hoje, depois Usage on your machines em 30 dias, empilhado por provedor (Claude Code, Codex, Antigravity, OpenCode, Grok Build), os blocos de tokens, o custo por tipo e a tabela por modelo](../../assets/nest-activity-cost.png)

**Usage on this computer** (**Usage on your machines** quando uma distro WSL está ligada, com a
escolha entre todas as máquinas, este computador ou uma distro) é o que o Claude Code, o Codex, o
OpenCode, o Antigravity e o Grok Build usaram aqui, lido a cada dez minutos dos próprios logs (`~/.claude/projects`, `~/.codex/sessions`),
bancos de dados (o `opencode.db` do OpenCode em `~/.local/share/opencode`, um por conversa do
Antigravity em `~/.gemini/antigravity-cli/conversations`, abertos só para leitura) e do `usage.json`
que o Grok guarda ao lado de cada sessão em `~/.grok/agent-host/sessions`, incluindo sessões
que o Vults não acompanhou. Os modelos do OpenCode aparecem como `<provedor>/<modelo>` e têm o preço
desse provedor; os modelos Gemini do Antigravity, o do Google; os do Grok, o da xAI. Só as contagens de tokens são
guardadas (90 dias); o que foi dito fica nos arquivos dos agentes e nada sai do computador. Escolha **Custo** ou **Tokens** e 24 horas (por hora)
ou 7, 30 ou 90 dias (por dia): o total, um gráfico, a parte de cada provedor, blocos com os tokens
processados, a entrada do cache e a nova, a saída e o que o cache economizou, o custo por tipo
(entrada, leituras de cache, escritas de cache, saída), e uma tabela por
modelo com uma barra para a parte de cada modelo. Em **Custo** o gráfico empilha a coluna de cada provedor na
cor dele, então uma coluna é o total do período; em **Tokens** cada provedor é uma faixa suave
empilhada sobre as outras, então a borda de cima é o total; a escala tem passos redondos, e apontar para uma
coluna, ou focar o gráfico e usar as setas (Home e End para as pontas), lê aquela hora ou dia com o
valor exato de cada provedor presente nela e o total; um leitor de tela ouve a coluna que o teclado
escolhe. Passar o mouse no nome de um provedor destaca a parte dele
em todas as colunas. Dias mais antigos que **Keep usage for** aparecem hachurados e são lidos como
*não guardado*: desconhecido, não zero. Em Custo, tokens sem preço são um toco hachurado e a
leitura diz quantos são. Trocar o período mantém o gráfico anterior, esmaecido, até o novo ser lido.
Uma tabela com os mesmos números fica disponível para leitores de tela. Os custos são preços de API para os mesmos tokens, por tipo (incluindo a escrita
de cache de uma hora), a partir dos preços de modelos em **Settings → Usage and budget → Prices** (automáticos, ou os seus ali); um custo
que um agente informou vale mais. Um modelo sem preço aparece como *sem preço* e nunca conta como
grátis; sem nenhum preço, os números mostram tokens.

Em **Settings → Usage and budget → Prices**, **Keep usage for** define por quanto tempo essas
contagens ficam (30, 90, 180 ou 365 dias), e **Your prices** dá preço a um modelo que o catálogo não
conhece, ou um preço diferente: comparado a outro modelo do catálogo (um apelido), ou pelos seus dólares
por milhão de tokens de entrada e de saída (e, se quiser, de leitura e escrita de cache). O seu preço
vale mais que o do catálogo, e as suas tarifas funcionam com os preços automáticos desligados.

**Configurar orçamento** abre **Settings → Usage and budget**, o único lugar para editar o orçamento diário.
Digite dólares, de $0,01 a $10.000, ou deixe vazio para não ter orçamento. Salvar desabilita os
controles até a escrita terminar; uma falha mantém seu rascunho para outra tentativa.
Em 80% o Vults avisa; quando acaba, avisa novamente e não inicia sessões novas até amanhã,
incluindo `/continue`. Nunca para uma sessão em andamento nem bloqueia um agente que você iniciou.
O Chat do Zeca, os resumos e o sono têm limites próprios e não entram neste orçamento.

<a id="plans"></a>

## Planos

**Activity → Plans** mostra cada plano que o Vults consegue ler, um cartão por provedor com a marca
dele: o do Claude Code (com **Settings → Agents → Claude usage** ligado, ou pela linha de status
de uma sessão) e o do Codex (com **Settings → Agents → Codex usage** ligado), o do Antigravity
(**Antigravity usage**) e o do Grok Build (**Grok usage**). Cada interruptor fica no Status do seu
agente em **Settings → Agents**, desligado até você ligar. O Vults pergunta às
próprias CLIs, pelo portão de rede; para as janelas, nunca lê um login (os reinícios guardados do
Claude, abaixo, são a única exceção). Cada cartão diz o nome do plano (Pro, Max,
Plus…) quando a CLI informa, e quão recentes são os números: *Lido há 2 min*, *Da linha de status*,
ou *Desatualizado* quando a última leitura falhou ou tem mais de meia hora. As barras de um cartão
desatualizado ficam apagadas e deixam de fora o ritmo e a projeção, que uma leitura antiga não dá.
**Read again** pergunta às CLIs agora (ainda atrás dos seus interruptores e do portão). Os
horários e o ritmo andam a cada minuto enquanto a aba está aberta, sem nova leitura.
Com o Lab *Agents in WSL* ligado, os planos de cada distro que você ligou vêm depois, sob um
título próprio, lidos das CLIs instaladas lá ([Agentes no WSL](wsl.md)).

![Activity, Plans: as janelas de 5 horas, semanal e do Fable do Claude Code, os 30 dias do Codex com um reset guardado, as janelas Gemini e Claude & GPT do Antigravity, a semana do Grok Build, depois os planos numa distro WSL](../../assets/nest-activity-plans.png)

Cada janela (5 horas, uma semana, a semana própria de um modelo, um teto mensal de gasto ou de
créditos) mostra quanto foi usado, o horário exato do reinício no seu idioma (*Reinicia qui 14:00 ·
em 2 d 3 h*) e o ritmo: *Acima do ritmo*, *No ritmo* ou *Abaixo do ritmo*, comparado a um gasto
constante ao longo da janela. Na barra, um traço marca onde um gasto constante estaria agora e uma
faixa hachurada para onde a janela vai neste ritmo; quando isso chega a 100% antes do reinício, o
cartão diz quando acaba. A partir de 70% a janela diz *Atenção*, a partir de 90% *Perto do limite*.
Uma janela que passou do reinício mostra *—* até a próxima leitura, nunca o número antigo nem zero.
O cartão de um plano desligado diz como ligá-lo; um login com chave de API diz que não tem limites
de plano. Acima dos cartões, uma linha diz qual janela está mais perto do limite quando ela está em
70% ou mais, ou acaba antes do reinício neste ritmo.

**Reinícios guardados.** Um reinício zera uma vez os limites atuais de um plano. O Codex informa
quantos o seu plano guardou junto com a leitura de uso. O Claude Code não os informa, então a
contagem do Claude é lida com **Settings → Agents → Claude usage** ligado: aí o Vults lê o login do Claude Code no próprio arquivo dele
(`~/.claude/.credentials.json`) a cada chamada e o envia só para a Anthropic, sem nunca guardar nem
registrar em log ([Segurança](../safety.md)). A contagem é lida quando o interruptor liga, em **Read again**, e no máximo a cada 30 minutos depois.

Enquanto há um reinício guardado, o cartão oferece **Use a reset**. O Claude guarda tipos separados,
e oferece cada um por si, como o Claude Code faz: um reinício **completo** (as 5 horas e a semana),
um **semanal**, um **de 5 horas** e um **do Fable**, que devolve o que o Fable usou da semana sem
reiniciar a semana inteira. Ele pergunta antes: a
confirmação diz que gasta um reinício e não pode ser desfeita, e começa em **Cancel**. O reinício do
Codex passa pelo `codex` em que você fez login; o do Claude vai para a Anthropic com o login do
Claude Code. Cada tentativa passa pelo portão de rede (10 por dia para cada um), fica no log de
auditoria com o resultado e é seguida de uma nova leitura do plano. O cartão então diz, numa frase,
o que aconteceu: os limites foram zerados, não havia nada a reiniciar, não sobrou reinício, ele já
tinha sido usado, ou o provedor não confirmou ou não respondeu. Uma tentativa sem resposta clara
mantém a chave, então tentar de novo nunca gasta um segundo reinício. **Open usage page** continua
abrindo a página do próprio provedor no seu navegador (claude.ai, ou as configurações de uso do
ChatGPT); no Claude Code, `/usage` também os mostra ([ADR 0007](../adr/0007-plan-resets.md)).

<a id="what-a-turn-is"></a>

## O que é um turno

Um turno é o que um prompt pôs para andar, até o agente parar. Para cada um o Vults guarda quando
ele rodou, o agente, o nome da pasta do projeto e contagens (passos, comandos, linhas mudadas, as
suas respostas). Nunca um prompt, uma resposta, um comando, um nome de arquivo ou um caminho, e nada
sai deste computador ([Segurança](../safety.md)). Um turno ainda rodando quando o Vults fecha (uma
atualização, um reinício) é guardado, terminando no seu último evento.

<a id="the-week"></a>

## A semana

O card mostra uma semana, de segunda a domingo, pelos seus dias locais: esta semana primeiro, e
**‹ ›** para passar pelas semanas que o histórico guarda (12).

![A semana em Activity: tempo com o bando, turnos, linhas alteradas e respostas, o gráfico por dia, turnos por agente e Save as image](../../assets/nest-activity.png)

- **Tempo com os seus agentes**: turnos rodando lado a lado contam uma vez só.
- **Turnos** e os passos deles, **linhas** adicionadas e removidas e os arquivos mexidos,
  **comandos**, **respostas** (permitidas, negadas, perguntas respondidas), e **turnos que
  falharam**.
- O tempo por dia em barras (turnos lado a lado contam uma vez, como no total), o agente e o projeto com mais turnos, o dia mais movimentado e o turno
  mais longo.

<a id="sharing-the-week"></a>

## Compartilhando a semana

**Save as image…** embaixo da semana a desenha como uma imagem (1080 × 1350), com o Zeca no fio
dele. **Hide project names** tira o projeto dela. O diálogo *Salvar como* do desktop pergunta onde
(no Windows ele abre na sua pasta Imagens, onde quer que ela esteja), e nada é enviado.
O botão mostra **Salvando imagem…** até a geração e o salvamento terminarem; cliques repetidos não
iniciam outra exportação. A semana selecionada e a opção **Hide project names** ficam fixadas
nessa imagem. O sucesso ou a falha aparece apenas na mesma semana; mudar de semana nunca mostra
um resultado antigo no novo período. Cancelar não mostra erro, e uma falha permite tentar de novo.

<a id="on-monday-morning"></a>

## Na segunda de manhã

A partir das 08:00 de segunda, a ilha conta a semana passada numa linha (*Last week: 41 turns, 6 h
20 min with your agents, most on site.*), uma vez, se os seus agentes tiveram algum turno naquela
semana. Ela aparece em cada preset como a linha que vem depois de uma tela bloqueada
([A ilha](island.md#while-you-were-away)), nunca no *Paused*. **Open Activity** mostra a semana
inteira no Nest; ele e o **×** a marcam como lida.

<a id="the-grid"></a>

## A grade

O último ano, uma coluna por semana e uma linha por dia, com a segunda em cima. O tom de um dia
segue o tempo com os seus agentes (turnos lado a lado contam uma vez nas últimas 12 semanas), em quatro degraus pelos quartis dos seus dias ativos. Passe o
mouse num dia para ver os turnos e o tempo.

A aba **GitHub** mostra o seu calendário de contribuições do GitHub, com os níveis do próprio GitHub
e as semanas começando no domingo, como no seu perfil. Ela precisa do conector GitHub ligado
(**Settings → Repositories and issues**) e é pedida pelo `gh` uma vez quando a aba abre, depois guardada por uma
hora na memória, nunca em disco.

<a id="the-history"></a>

## O histórico

- **Keep a history** vem ligado. Desligado, nada novo é guardado e o que existe fica.
- **Clear history…** pergunta uma vez, depois apaga os turnos e dias, o log de auditoria das suas
  respostas, o trace local de pedidos (os turnos do Zeca e cada pedido feito em seu nome), as
  conversas salvas do Zeca, o diário dele, os resumos dos dias e os dados de lembrança deles, as
  propostas de memória, as execuções do sono, o índice das sessões dos seus agentes e os itens da
  [memória profunda](memory.md#deep-memory-labs), as transcrições salvas de ditado e o retrato do bando
  guardado para o servidor MCP do
  Zeca, tudo de uma vez, deixando uma linha no log de
  auditoria: que você o limpou, e quando. O que fica: o que o Zeca lembra (os arquivos de memória
  dele, **Settings → Memory**), as políticas que você aceitou, os seus telefones
  pareados, os custos registrados dos agentes, os totais medidos de ditado e o dicionário, as
  substituições, os trechos e os estilos por aplicativo mantidos pelo usuário, as admissões de cota da limpeza sem conteúdo e o recibo
  de um merge, rerun, cancelamento ou exclusão de branch no GitHub que o GitHub pode ter feito, para
  nunca ser enviado duas vezes ([Segurança](../safety.md)). As tabelas de recursos
  removidos ficam intactas; os custos antigos continuam disponíveis em **Cost**.
- O histórico fica num banco local, `vults.sqlite` (cada turno por 12 semanas, os totais de cada
  dia por um ano), em `~/.local/share/vults/` (`%LOCALAPPDATA%\Vults\` no Windows). Veja
  [Configurações e arquivos](../reference/settings.md).
