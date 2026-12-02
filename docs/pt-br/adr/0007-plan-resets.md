# 0007. Usar os reinícios guardados de um plano
<!-- source: af9e5c8c0619 -->

**Status:** Aceito (B e C), 2026-11-30. O dono escolheu usar os reinícios a partir do cartão para
os dois provedores, dentro dos limites abaixo; A continua ao lado deles, e D não é mais esperada.

<a id="context"></a>

## Contexto

Os planos do Claude e do Codex podem guardar *reinícios*: um crédito que zera uma vez as janelas de
limite atuais do plano. Activity → Plans mostra as janelas de cada plano e, para o Codex, quantos
reinícios estão guardados (o Codex informa a contagem no seu `account/rateLimits/read`, só de
leitura). O item U9 do roadmap pergunta se o Vults também pode usar um a partir do cartão.

Usar um reinício gasta valor da conta e não pode ser desfeito. Dois dos caminhos até ele tocam
regras que o `CLAUDE.md` e a [Segurança](../safety.md) definem para o projeto todo:

- *Segredos só no chaveiro do sistema*, e a promessa da própria leitura pela CLI: o uso do plano
  vem só das CLIs, nunca de uma credencial que o Vults leia (`crates/chat/src/lib.rs`,
  `claude_usage`).
- *Uma requisição em nome do usuário só com interruptor, orçamento e registro local próprios, pelo
  único portão de rede* (`app/src/gate.rs`).

<a id="options"></a>

## Opções

<a id="a-hand-off-to-the-provider"></a>

### A. Passar para o provedor

O **Open usage page** do cartão abre as configurações de uso do claude.ai ou a página de uso do
ChatGPT no navegador do usuário, a partir de endereços fixos em `app/src/usage.rs`; para o Claude,
também indica o `/usage` no Claude Code. O Vults não faz requisição, não lê login e não gasta nada.
Continua em todo cartão.

<a id="b-codex-ask-the-cli-to-spend-one-accepted"></a>

### B. Codex: pedir à CLI que gaste um (aceita)

O `codex app-server` tem uma chamada `account/rateLimitResetCredit/consume` que recebe uma chave de
idempotência. O `codex` em que o usuário entrou faz a requisição com o próprio login: o Vults não lê
credencial nenhuma, como na leitura de uso. Como foi construída (`app/src/resets.rs`,
`crates/chat/src/codex_server.rs`):

- uma funcionalidade própria no portão, `codex-reset`, com orçamento de 10 por dia e registro
  local, atrás do interruptor **Codex usage** que já existe;
- **Use a reset** no cartão só enquanto há um reinício guardado, depois uma confirmação que diz que
  gasta um reinício e não pode ser desfeita, com o foco em Cancelar; uma linha no log de auditoria
  por tentativa, com o resultado (`plan_reset`, `external-write`);
- uma chave por tentativa, gravada em `plan-resets.json` na pasta de dados do Vults antes da
  requisição e mantida até uma resposta definitiva, para que um tempo esgotado, uma queda ou um
  reinício do app tente de novo com a mesma chave e nunca gaste dois; uma tentativa por vez por
  provedor;
- depois, a leitura de uso de novo na hora e alguns segundos depois, e uma frase simples para cada
  resultado (aplicado, nada a reiniciar, nenhum restante, já usado, ainda não confirmado, sem
  resposta);
- os parâmetros da chamada (`idempotencyKey`) e os resultados (`reset`, `nothingToReset`,
  `noCredit`, `alreadyRedeemed`) seguem o esquema publicado do protocolo do app-server; um
  resultado de outra forma é tratado como não confirmado e mantém a chave.

<a id="c-claude-call-anthropic-directly-with-claude-codes-token-accepted"></a>

### C. Claude: chamar a Anthropic diretamente com o token do Claude Code (aceita)

O Claude Code não informa os reinícios guardados por nenhuma requisição que o Vults usava antes.
Ler ou gastar esses reinícios significa:

1. ler o token de acesso OAuth do Claude Code em `~/.claude/.credentials.json` (ou
   `$CLAUDE_CONFIG_DIR`) e o id da organização em `~/.claude.json`;
2. chamar endpoints não documentados (`GET api.anthropic.com/api/oauth/usage?cedar_ember=1&skip_spend=1`
   e `POST /api/organizations/{org}/reset_rate_limits` com `program`, `grant_id` e `request_id`)
   com esse token;
3. o cabeçalho `anthropic-beta: oauth-2025-04-20` que esses endpoints esperam.

É a primeira vez que o Vults lê a credencial de outro aplicativo, então a regra 4 do `CLAUDE.md` a
nomeia como a única exceção. Os limites, como foram construídos (`crates/chat/src/claude_resets.rs`,
`app/src/resets.rs`; os arquivos são lidos por `vults_agents::resets::claude_sign_in`): o interruptor **Settings → General → Claude usage** (antes um interruptor
próprio, desligado por padrão; unido ao Claude usage em 2026-11-30 a pedido do dono), cujas palavras
dizem que o Vults lê o login do Claude Code, e desligado nada é lido; o token lido só
no momento de uma chamada, mantido em memória dentro dessa chamada, enviado só para
api.anthropic.com, nunca guardado, registrado em log ou em traces; funcionalidades e orçamentos
próprios no portão, `claude-resets-read` (60 por dia, no máximo a cada 30 minutos) e `claude-reset`
(10 por dia), com a mesma confirmação, chave e auditoria de B; o user agent do Claude Code com a versão
instalada (`claude --version`), porque os endpoints só respondem os reinícios a ele; sem proxy e sem redirecionamentos; leitores que falham fechados quando a resposta
muda de forma; só Linux e Windows (num Mac o login fica no Keychain, que o Vults não abre). A
Anthropic pode mudar esses endpoints a qualquer momento, sem aviso; o cartão então diz que a
contagem não é informada e não oferece reinício.

<a id="the-account-of-a-wsl-distro-2026-12-02-with-wsl-10"></a>

### A conta de uma distro do WSL (2026-12-02, com a WSL-10)

Um plano é da sua conta, e uma conta mora onde a CLI dela está conectada. Com o Lab `wsl` ligado
e uma distro ligada em **Settings → Machines**, a aba Plans mostra as contas dessa distro sob o
nome dela, e B e C valem para elas com os mesmos limites e um caminho a mais
([wsl.md, seção F](../../dev/wsl.md#what-wsl-10-built)):

- **B, Codex.** O `codex` perguntado, e mandado gastar um reinício, é o instalado e conectado
  dentro da distro, iniciado lá pela ponte. O Vults continua sem ler nenhuma credencial.
- **C, Claude.** O login é o do Claude Code da distro. O app pede esse login à ponte
  (`account.claude`) no momento de uma chamada, só com **Claude usage** ligado; a ponte o lê do
  próprio arquivo do Claude Code na distro (`~/.claude/.credentials.json`, ou
  `$CLAUDE_CONFIG_DIR` como o shell de login de lá define) com o mesmo leitor estrito que o app
  roda para este computador, e responde uma vez. O token atravessa o canal privado da ponte (a
  entrada e a saída padrão do `wsl.exe` que o app iniciou, nunca um socket ou um arquivo) em
  memória, fica com o app dentro daquela única chamada e vai só para api.anthropic.com no
  cabeçalho `Authorization`. A ponte não guarda nada dele: não o grava em nenhum arquivo, não o
  imprime em nenhuma linha de log e não o põe em nenhum erro (um arquivo ilegível é respondido
  como *ilegível*, sem nada do conteúdo). O app confere o formato de novo antes de ele chegar a um
  cabeçalho. O id da organização só é lido para usar um reinício, nunca para ler a contagem.
- **A requisição continua saindo do app**, pelo seu único portão de rede: a ponte não abre
  nenhuma conexão e não inclui TLS. O user agent leva a versão do Claude Code da distro
  (`claude --version`, rodado lá).
- **Um orçamento e um trace por máquina** (decisão do dono, wsl.md Q11): as chaves do portão para
  `codex-usage`, `claude-usage`, `codex-reset`, `claude-resets-read` e `claude-reset` nomeiam a
  distro (`claude-reset@wsl:<distro>`), cada uma com o orçamento da própria funcionalidade, então
  as leituras de uma distro nunca gastam o deste computador. Os interruptores continuam um por
  funcionalidade: **Codex usage** e **Claude usage** cobrem todas as máquinas, e Settings diz isso
  quando o Lab está ligado.
- **A chave da tentativa, a confirmação e a linha de auditoria** são por conta: a chave fica
  guardada sob o provedor e a máquina, a confirmação nomeia a distro cuja conta paga, e a linha de
  auditoria nomeia a máquina.
- Uma distro desligada, não conectada, ou atrás do Lab desligado nunca é perguntada, e o que foi
  lido das contas dela é descartado.

<a id="d-wait-for-a-cli-path"></a>

### D. Esperar um caminho pela CLI

Usar os reinícios do Claude quando o Claude Code os informar pelas próprias requisições de
controle (como o `get_usage` informa as janelas hoje). Não escolhida: C cobre isso agora. Se o
Claude Code ganhar uma requisição assim, a leitura do token de C deve passar para ela.

<a id="decision"></a>

## Decisão

Construir B e C dentro dos limites acima, e manter A em todo cartão.

<a id="consequences"></a>

## Consequências

- A aba Plans agora pode gastar valor da conta: só num clique confirmado, pelo portão, auditado, e
  nunca duas vezes para uma tentativa.
- O caminho do Codex não lê credencial. O do Claude lê o login do Claude Code, só com o seu
  interruptor ligado: o deste computador, e o do Claude Code de uma distro do WSL que o usuário
  ligou, lido lá pela ponte para a chamada. A regra 4 do `CLAUDE.md` e a
  [Segurança](../safety.md) dizem isso.
- Nenhum dos caminhos foi exercitado contra uma conta real quando foi construído: as duas respostas
  vêm das formas publicadas pelos provedores, e qualquer outra forma não gasta nada novo e mantém a
  chave.
