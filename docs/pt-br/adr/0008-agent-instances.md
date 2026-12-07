# 0008. Mais de um do mesmo agente, e um comando ACP local
<!-- source: 3cc796af7753 -->

**Status:** Proposta, 2026-12-06. Aguarda o dono; nada abaixo foi construído. Configurações →
Agentes adiciona um agente do jeito que já instala um (um por tipo) até que isto seja decidido.

<a id="context"></a>

## Contexto

O *Add provider* do t3code adiciona *instâncias*: um segundo Claude Code com a sua própria pasta de
configuração (outra conta), ou qualquer agente que fale ACP, iniciado por um comando que a pessoa
digita. O Vults conhece cada agente pelo seu tipo (`crates/agents/src/registry.rs`), e esse tipo é a
identidade do agente no app inteiro:

- o instalador escreve um conjunto de hooks por tipo, no arquivo de configuração que o registro
  indica (`~/.claude/settings.json` para o Claude Code);
- uma sessão é informada pelo relay de hooks com o seu tipo, e o bando, os cartões, o uso e o
  registro de auditoria agrupam por ele;
- o chat inicia um motor pelo tipo (`claude`, `codex`, `acp:<id>`), e as escolhas, os favoritos e o
  login dele usam esse nome como chave.

Duas coisas que o t3code permite dariam, cada uma, mais de uma identidade a um tipo, e uma delas
rodaria um programa que o Vults não conhece.

<a id="options"></a>

## Opções

<a id="a-one-per-kind-today"></a>

### A. Um por tipo (hoje)

O assistente escolhe entre os agentes do registro, escreve os hooks com a revisão que já existe
(diff, backup, clique) e oferece o login do próprio agente. Uma segunda conta fica na ferramenta do
agente: `claude /login` troca a conta, e o Vults acompanha a que estiver conectada.

<a id="b-more-than-one-instance-of-a-known-agent"></a>

### B. Mais de uma instância de um agente conhecido

Uma instância seria um tipo mais a sua própria pasta de configuração (`CLAUDE_CONFIG_DIR`,
`CODEX_HOME`). Ela precisa de:

- um id de instância no payload do hook (o relay o lê do ambiente em que roda), para o core
  distinguir duas sessões do Claude Code de contas diferentes;
- o instalador escrevendo e removendo hooks por pasta, cada uma com o seu backup e o seu diff;
- o chat, as escolhas e os favoritos, as leituras de uso e os cartões de plano com a instância como
  chave, não o tipo;
- um nome e um ícone por instância, em todo lugar onde hoje aparece o nome do tipo.

Isso muda o protocolo (`crates/protocol`) e a chave de sessão do core, então é uma nova versão do
formato e uma migração das escolhas guardadas.

<a id="c-a-local-acp-command"></a>

### C. Um comando ACP local

A pessoa digita um comando (`my-agent --acp`) e o Vults o roda como motor do chat. Ele precisa de:

- um passo de confiança antes da primeira execução: o comando, onde roda e o que pode alcançar, como
  as políticas já dizem para as ferramentas;
- capacidades próprias (nenhuma conhecida em `capabilities.gen.ts`), para o compositor oferecer só
  o que todo agente ACP tem;
- nenhum hook: o Vults o acompanha só pelo chat que ele roda.

Isso acrescenta um programa que o Vults inicia e que não está no registro, uma nova questão de
confiança.

<a id="decision"></a>

## Decisão

Nenhuma ainda. A (o comportamento de hoje) é o que o assistente constrói agora. B e C aguardam, cada
uma, a escolha do dono, e cada uma teria o seu próprio desenho antes do código.

<a id="consequences"></a>

## Consequências

- O assistente de adicionar agente continua sendo um caminho guiado para o que as Configurações já
  faziam: nenhuma identidade nova, nenhum programa novo, nenhuma requisição nova.
- Se B for escolhida, o protocolo e o core mudam primeiro; o assistente ganha um passo *Identidade*
  (um nome e uma pasta) depois disso.
- Se C for escolhida, o passo de confiança é desenhado junto com as políticas, e o assistente ganha
  *Comando* como opção ao lado dos agentes do registro.
