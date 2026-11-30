# 0007. Usar os reinícios guardados de um plano
<!-- source: 21115d714e98 -->

**Status:** Proposto, 2026-11-30. Nada aqui foi aceito ainda; até ser, o Vults só abre a página do
próprio provedor (opção A).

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

<a id="a-hand-off-to-the-provider-shipped-now"></a>

### A. Passar para o provedor (já entregue)

O **Open usage page** do cartão abre as configurações de uso do claude.ai ou a página de uso do
ChatGPT no navegador do usuário, a partir de endereços fixos em `app/src/usage.rs`; para o Claude,
também indica o `/usage` no Claude Code. O Vults não faz requisição, não lê login e não gasta nada.
O cartão diz isso antes do clique, e não mostra controle para usar um reinício até que uma das
opções abaixo seja aceita: um botão sempre desabilitado apresentaria um recurso planejado como
controle.

<a id="b-codex-ask-the-cli-to-spend-one"></a>

### B. Codex: pedir à CLI que gaste um

O `codex app-server` tem uma chamada `account/rateLimitResetCredit/consume` que recebe uma chave de
idempotência. O `codex` em que o usuário entrou faz a requisição com o próprio login: o Vults não lê
credencial nenhuma, como na leitura de uso. O que seria preciso:

- uma funcionalidade própria no portão (por exemplo `codex-reset`) com um orçamento diário pequeno
  (cerca de 10) e registro local, atrás do interruptor **Codex usage** que já existe;
- um clique em **Use a reset here**, depois uma confirmação que diz o que é gasto e que não pode ser
  desfeito, com o foco em Cancelar; uma linha no log de auditoria por tentativa, com o resultado;
- uma chave por tentativa, guardada no banco até uma resposta definitiva, para que um tempo
  esgotado ou um reinício do app tente de novo com a mesma chave e nunca gaste dois; tentativas em
  fila por pasta do Codex;
- depois, a leitura de uso de novo com uma espera curta crescente, e uma frase simples para cada
  resultado (aplicado, nada a reiniciar, nenhum restante, já usado, ainda não confirmado);
- antes de ser entregue, as respostas da CLI instalada gravadas como fixture: a chamada não é
  documentada.

<a id="c-claude-call-anthropic-directly-with-claude-codes-token"></a>

### C. Claude: chamar a Anthropic diretamente com o token do Claude Code

O Claude Code não informa os reinícios guardados por nenhuma requisição que o Vults usa hoje. Ler
ou gastar esses reinícios significaria:

1. ler o token de acesso OAuth do Claude Code em `~/.claude/.credentials.json` (o Keychain, num
   Mac) e o id da organização em `~/.claude.json`;
2. chamar endpoints não documentados (`GET api.anthropic.com/api/oauth/usage` e
   `POST /api/organizations/{org}/reset_rate_limits`) com esse token;
3. um cabeçalho beta que esses endpoints esperam, e uma escolha sobre o user agent.

Isso quebra a primeira regra acima, então precisa de uma mudança na regra 4 do `CLAUDE.md` antes de
qualquer código. Se um dia fosse aceito, os limites seriam: um interruptor próprio, desligado por
padrão, cujas palavras dizem que o Vults lê o login do Claude Code; o token lido só no momento de
uma chamada, mantido em memória, nunca guardado, registrado em log ou em traces; funcionalidades e
orçamentos próprios no portão para a leitura e para o resgate, com a mesma confirmação, chave e
auditoria de B; o user agent do próprio Vults, nunca o do Claude Code; leitores que falham fechados
quando a resposta muda de forma; só Linux e Windows. A Anthropic pode mudar esses endpoints a
qualquer momento, sem aviso.

<a id="d-wait-for-a-cli-path"></a>

### D. Esperar um caminho pela CLI

Usar os reinícios do Claude quando o Claude Code os informar pelas próprias requisições de
controle (como o `get_usage` informa as janelas hoje). Até lá, a opção A cobre isso.

<a id="proposal"></a>

## Proposta

Manter A. Adotar D como padrão para o Claude, e deixar C rejeitada, a menos que o dono decida
diferente depois de ler este registro. Construir B para o Codex em seguida, quando as respostas
dele estiverem gravadas a partir da CLI instalada.

<a id="consequences"></a>

## Consequências

- Com A, a aba Plans nunca gasta nada e as regras de rede e de segredos do Vults ficam como estão.
- B traz a primeira ação que gasta valor da conta; continua sendo um clique, pelo portão, auditado.
- C seria a primeira vez que o Vults lê a credencial de outro aplicativo; não é construída.
