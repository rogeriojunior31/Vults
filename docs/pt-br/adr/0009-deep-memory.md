# 0009. Memória profunda, para todos os agentes
<!-- source: f2ee16d74eac -->

**Status:** Proposta, 2026-12-14. Aguarda o dono nas seis decisões abaixo; cada uma tem uma
resposta proposta. As tarefas da base que não dependem delas (`MEM-1`, `MEM-2`, `MEM-3`) seguem.
O plano e as suas tarefas estão em `docs/dev/memory.md`.

<a id="context"></a>

## Contexto

O Zeca lembra o que passa pelo chat do próprio Vults: um diário de 90 dias, uma busca sobre ele e
uma memória curada pequena em git, que só muda com o clique da pessoa. Uma decisão tomada numa
sessão do Codex, um erro que o Claude Code já pagou, uma preferência dita uma vez ao Cursor: nada
disso fica, e nenhum agente que o Vults observa fica sabendo.

O objetivo é uma memória por projeto, alimentada pelas sessões de todos os agentes, que a pessoa
pode buscar e que é entregue a qualquer agente que trabalhe naquele projeto depois. Ela é feita
em três níveis:

- **L0, índice bruto:** as mensagens de cada sessão, redigidas, buscáveis, sem chamada de modelo.
- **L1, itens:** decisões, fatos, lições, armadilhas, tarefas e preferências que um modelo lê
  nessas mensagens, cada um com data, origem e substituível.
- **L2, fatos curados:** a memória em git de hoje, sem mudança, ainda escrita só com um clique.

A memória é organizada por projeto, nunca por agente: o agente é só de onde um item veio. É isso
que deixa uma lição aprendida com um agente chegar a outro.

Três coisas que isto toca são guardadas pelas regras que nunca dobram: ler os arquivos dos
próprios agentes (regra 4: nenhum segredo sai do chaveiro, nenhuma requisição por conta própria),
escrever uma entrada de MCP na configuração de um agente (regra 3) e responder ao hook de um agente
com mais do que uma decisão (regra 1: nunca bloquear um agente).

<a id="decisions"></a>

## Decisões

<a id="d1-how-an-extracted-item-is-saved"></a>

### D1. Como um item extraído é gravado

- **A (proposta).** Sozinho, como *observado*, com a sua origem. Ele só é mostrado a um modelo
  como conteúdo não confiável, nunca como instrução, e a pessoa pode descartá-lo. Os fatos
  curados continuam precisando de um clique.
- B. Cada item espera um clique, como uma proposta hoje.

B mantém cada palavra da pessoa, mas uma digestão rende vários itens por sessão, e uma fila que
ninguém esvazia é uma memória que ninguém tem. A mantém o clique onde ele significa algo: no que o
Zeca acredita.

<a id="d2-how-memory-reaches-a-watched-agent"></a>

### D2. Como a memória chega a um agente observado

- **A (proposta).** Por MCP para todos os agentes desde o início (o agente pergunta); pela
  resposta do hook (o agente é avisado) agente por agente, à medida que uma sessão gravada prova
  que o hook dele aceita contexto, atrás de um Lab.
- B. Só MCP.
- C. Os dois ao mesmo tempo, para todos os agentes.

C entregaria uma resposta que ninguém viu um agente aceitar. B deixa de fora o que torna uma
memória útil sem que o agente precise lembrar de perguntar.

<a id="d3-how-long-raw-text-is-kept"></a>

### D3. Quanto tempo o texto bruto fica guardado

- **A (proposta).** 90 dias, como o diário. Os itens ficam até serem substituídos, descartados ou
  apagados.
- B. Tudo, até o *Clear history*.

<a id="d4-sessions-in-a-wsl-distro"></a>

### D4. Sessões numa distro WSL

- **A (proposta).** Entram: a ponte lê lá, e o texto redigido atravessa sob o mesmo interruptor.
  Hoje só números atravessam.
- B. Depois.

A segue a regra de que o suporte ao WSL só está pronto quando todo recurso funciona lá.

<a id="d5-the-model-that-digests"></a>

### D5. O modelo que digere

- **A (proposta).** O que o resumo do dia já usa (`claude -p`, o modelo pequeno, sem
  ferramentas), então nenhum login ou chave novos. Uma segunda engine depois, por capacidade.
- B. A pessoa escolhe qualquer engine do chat.

<a id="d6-clear-history"></a>

### D6. *Clear history*

- **A (proposta).** Apaga o índice bruto e os itens, como já apaga o diário. A memória em git
  fica, como hoje.
- B. Os itens ficam.

<a id="consequences"></a>

## Consequências

- Nenhum crate novo e nenhum runtime novo. Leitores e capacidades vão para `agents`; tabelas e
  busca para `store`; o prompt da digestão, a leitura da resposta e a escolha do que entregar para
  `zeca`, puros; os laços, o gate e o servidor MCP para `app`.
- Todo agente ganha uma linha `MemoryCaps` (leitura, pull, push) com o que o código faz hoje. Uma
  capacidade que ninguém testou é `No`.
- A redação passa para a escrita do store para tudo o que uma transcrição contém, nunca para cada
  leitor.
- A digestão vem desligada, passa pelo gate como recurso próprio com orçamento diário e para num
  limite de uso sem marcar nada como falha.
- O modelo devolve operações sobre IDs que lhe foram mostrados (`add`, `confirm`, `supersede`,
  `close`), nunca itens soltos. O store as aplica e recusa o resto.
- Entregar contexto pelo hook exige o protocolo versão 10, com prazo próprio; em qualquer falha o
  hook não imprime nada.
- Uma evidência nunca atravessa para outro agente vinda de uma sessão que leu conteúdo de fora,
  nem com texto que a verificação da memória recusa.
