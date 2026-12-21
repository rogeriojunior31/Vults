<!-- source: 8e0398e4a39d -->
<div align="center">

<img src="docs/assets/zeca.png" width="128" height="128" alt="Zeca, um urubu-preto em 8 bits" />

# Vults

**Seu QG de IA no desktop. Acompanhe seus agentes, converse com eles e meça o que eles usam.**

[![CI](https://github.com/rogeriojunior31/Vults/actions/workflows/ci.yml/badge.svg)](https://github.com/rogeriojunior31/Vults/actions/workflows/ci.yml)
[![Última versão](https://img.shields.io/github/v/release/rogeriojunior31/Vults?label=download&color=f2984a)](https://github.com/rogeriojunior31/Vults/releases/latest)
[![Licença: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![Linux](https://img.shields.io/badge/Linux-KDE%20%7C%20GNOME%20%7C%20Hyprland%20%7C%20Sway-informational?logo=linux)
![Windows 10/11](https://img.shields.io/badge/Windows-10%20%7C%2011%20(preview)-0078D6?logo=windows)
![Feito com Rust](https://img.shields.io/badge/built%20with-Rust%20%2B%20Tauri-orange?logo=rust)

[English](README.md) · **Português (Brasil)**

[Baixar](https://github.com/rogeriojunior31/Vults/releases/latest) · [Documentação](https://rogeriojunior31.github.io/en/docs/vults/) · [Changelog](CHANGELOG.md) · [Como contribuir](CONTRIBUTING.md)

<img src="docs/assets/island-tour.gif" alt="A barra no topo da tela se abre em Quick: quatro agentes como urubus no fio, então o Codex pede para dar push no branch do checkout, o card mostra o comando inteiro, Allow é clicado e a ilha se recolhe de volta à barra" width="560" />

</div>

---

<a id="what-is-vults"></a>

## O que é o Vults?

O Vults é o seu QG de IA: um lugar só, livre e de código aberto, no seu desktop, para todos os
agentes de programação que você usa. Ele fica no topo da tela como uma barra, abre no Quick quando
você precisa e vira o Nest, uma janela inteira, quando você quer ver tudo. Com ele você:

- **Acompanha seus agentes.** Cada sessão do Claude Code, Codex, OpenCode, Qwen Code, Copilot CLI,
  Cursor, Antigravity, Factory Droid, Kimi Code, Grok Build ou Hermes vira um urubu animado em 8 bits. Você vê
  quem está trabalhando, quem terminou, quem falhou e quem precisa de você, sem trocar de terminal.
- **Responde o que eles pedem.** Um card de permissão mostra exatamente o que **Allow**
  autoriza: o comando inteiro, o arquivo, o plano. Você responde com um clique ou uma tecla, e toda
  resposta fica numa trilha de auditoria.
- **Conversa com eles.** O **Zeca**, o urubu-preto, é um chat pelo login do Claude Code ou do Codex
  que você já tem, uma chave de API ou um modelo local. Ele conhece seu bando e seu trabalho no GitHub,
  passa tarefas para os seus especialistas (um Desenvolvedor, um Revisor, um Pesquisador ou os seus) e,
  se você deixar, lembra das coisas.
- **Mede o seu uso.** Tempo, turnos, linhas alteradas e respostas por dia, agente e projeto; quanto
  cada agente custa a preço de API contra um orçamento diário; e as janelas de cada plano, quando
  renovam e se você está acima do ritmo.
- **Fala em vez de digitar.** Segure uma tecla e fale: a transcrição local escreve no app em que você está, ou
  copia o texto. Comandos de voz, reuniões e uma conversa por voz com o Zeca estão lá quando você
  quiser.

> [!IMPORTANT]
> O Vults nunca responde por você. Uma permissão é respondida pelo seu clique, por uma resposta
> assinada do seu celular pareado, por uma regra *Always* exata que você criou ou por uma política que
> você escreveu e aceitou. Comandos destrutivos sempre perguntam. Se algo falhar, o agente pergunta
> no próprio terminal como se o Vults não existisse.

> [!NOTE]
> O Vults fala **inglês**, **português do Brasil**, **espanhol** e **chinês simplificado**. Ele segue
> o idioma do seu desktop; escolha outro em **Settings → Appearance → Language**.

<a id="the-bar-quick-and-the-nest"></a>

## A barra, o Quick e o Nest

O Vults tem três tamanhos, e você passa de um para o outro com um clique, uma tecla ou o menu de tamanho.

| | |
|---|---|
| <img src="docs/assets/island-mini.png" alt="Mini, a barra no topo da tela: quatro urubus no fio, um por sessão, um ponto verde no que terminou e os medidores dos planos do Claude Code e do Codex embaixo deles" width="420" /> | **A barra (Mini)**<br>Uma faixa fina no topo da tela com um pássaro por sessão. Ela mostra quem trabalha, quem terminou e quem falhou, e os medidores do plano embaixo enchem conforme as janelas do Claude Code e do Codex se esgotam. Ela nunca pega o mouse fora do próprio formato. |
| <img src="docs/assets/island-quick.png" alt="Quick: a barra aberta num painel com as abas Flock, Chat e Now, e quatro sessões no fio com os nomes dos projetos" width="420" /> | **Quick**<br>Clique na barra e ela abre logo abaixo: o bando no fio com o nome de cada projeto, um chat com o Zeca e **Now**, o que aconteceu enquanto você estava fora. Um card de permissão abre o Quick sozinho, e ele se recolhe quando o ponteiro sai. |
| <img src="docs/assets/nest-flock.png" alt="O Flock do Nest: cinco sessões como urubus no fio, a lista de sessões com seus filtros e o tempo rodando, o custo, o contexto e os passos recentes da sessão escolhida" width="420" /> | **O Nest**<br>A janela inteira, em **Room** ou **Full**: o Flock com os passos, as mudanças e o custo de cada sessão, o Chat com o Zeca e seus especialistas, Ditado, Conexões e Atividade. [Guia](docs/pt-br/guide/nest.md) |

<div align="center">
<img src="docs/assets/nest-tour.gif" alt="Um passeio pelo Nest: o Flock com as sessões e suas métricas, o Chat com o Zeca e os especialistas, a caixa de entrada do GitHub em Conexões e a semana em Atividade" width="900" />
</div>

<a id="features"></a>

## Recursos

| | |
|---|---|
| <img src="docs/assets/island-approval.png" alt="Um card de permissão: o Codex pede para dar push no branch do checkout para o GitHub, com o comando git push inteiro, a pasta de trabalho, o que ele faz, Deny, Allow, Always allow e o tempo restante" width="420" /> | **Cards de permissão**<br>Quando um agente pede para rodar uma ferramenta, a ilha abre num card com as palavras do próprio agente, o comando, arquivo ou URL inteiro, as linhas que uma edição adiciona e remove, a pasta em que ele trabalha e quanto falta para voltar ao terminal. **Deny**, **Allow** ou **Always allow** para essa chamada exata, com o mouse ou com uma tecla. Um card ignora cliques nos primeiros instantes, então um clique perdido nunca cai no Allow. [Guia](docs/pt-br/guide/approvals.md) |
| <img src="docs/assets/island-session.png" alt="Uma sessão aberta na ilha: api-server, adicionando limite de requisições ao endpoint de login, Claude Code, 14 passos, cerca de 1,84 dólar, editando limiter.rs, com Open terminal" width="420" /> | **Uma sessão de perto**<br>Escolha um pássaro para ver o projeto, o título que o Claude Code deu à sessão (ou o seu `/rename`), o agente, os passos e o custo, o que ela está fazendo agora, e **Open terminal** para trazer o terminal, painel ou editor dela para a frente. [Guia](docs/pt-br/guide/island.md#getting-to-a-session) |
| <img src="docs/assets/nest-chat.png" alt="O Chat do Nest: o Zeca resume o que o bando está fazendo e passa uma revisão ao Reviewer, com as conversas dele e os especialistas Developer, Reviewer e Researcher à esquerda" width="420" /> | **Chat com o Zeca**<br>Um chat pelo Claude Code ou Codex que você já usa, uma API ou um modelo local. Markdown, arquivos, conversas salvas, referências `@` às suas sessões e uma escolha de acesso para o que o Zeca pode fazer sozinho. Seus especialistas ficam ao lado dele no mesmo Chat: cada um dá ao Claude Code ou ao Codex um papel, uma aparência e skills fixas, e o Zeca pode passar trabalho para eles. [Guia](docs/pt-br/guide/chat.md) |
| <img src="docs/assets/nest-dictation.png" alt="Histórico de ditado: segure Ctrl+Alt+Space, fale e solte, e depois os ditados de hoje com o app para onde cada um foi" width="420" /> | **Ditado**<br>Segure a tecla, fale, solte: a transcrição local com whisper.cpp vai para o app em que você está ou para a área de transferência. Dicionário, trechos prontos, código falado, estilos por app, histórico pesquisável e estatísticas. Comandos de voz e notas de reunião também ficam aqui. [Guia](docs/pt-br/guide/dictation.md) |
| <img src="docs/assets/nest-connections.png" alt="Conexões: a caixa de entrada do GitHub com dois pull requests para revisar e dois seus, um com um check falhando, e os checks do item escolhido" width="420" /> | **Conexões**<br>Seus pull requests, revisões e checks do GitHub pelo `gh` em que você já está logado, além de GitLab e Gitea só para leitura. As novidades chegam à ilha; o Zeca e os especialistas podem lê-las quando você deixar, e qualquer escrita pergunta antes. [Guia](docs/pt-br/guide/connectors.md) |
| <img src="docs/assets/nest-activity.png" alt="Atividade: as palavras ditadas desta semana, o tempo com os agentes, turnos, linhas alteradas e respostas, um gráfico por dia, turnos por agente e um resumo para compartilhar" width="420" /> | **Atividade**<br>Sua semana com o bando: tempo, turnos, linhas alteradas e respostas, por dia e por agente, e um resumo que você salva como imagem, com os nomes dos projetos escondidos se quiser. **Cost** mostra o que Claude Code, Codex, OpenCode, Antigravity e Grok Build usaram, a preços de API, e **Plans** as janelas de cada plano e quando elas reiniciam. [Guia](docs/pt-br/guide/activity.md) |
| <img src="docs/assets/nest-activity-plans.png" alt="Atividade, Plans: Claude Code e Codex, o uso de cada janela, quando ela reinicia e como se compara a um ritmo uniforme" width="420" /> | **Planos e custo**<br>As janelas de cada plano como o CLI dele as informa, com o ritmo e os resets guardados, e o que os agentes custaram nas suas máquinas diante de um orçamento diário. [Guia](docs/pt-br/guide/activity.md#plans) |
| <img src="docs/assets/settings-general.png" alt="Configurações, General: Quick settings (Play sounds, Do not disturb, Presence, Fold the island), depois Startup" width="420" /> | **Configurações**<br>Primeiro os ajustes rápidos, depois páginas para a aparência (Dark, Light e as três vistas SP Night da cidade à noite), a ilha, sons e notificações, teclas, o Zeca e o bando, os agentes com diff e backup datado, o chat, as aprovações, as tarefas agendadas, projetos e repositórios, uso e orçamento. [Referência](docs/pt-br/reference/settings.md) |

<a id="and-also"></a>

### E também

- **Now:** o que aconteceu enquanto você estava fora, numa lista só: pedidos que voltaram ao terminal,
  sessões que falharam ou terminaram, com um clique para cada uma.
- **Perguntas dos agentes:** um agente pode te fazer uma pergunta em texto (`ask_user`) e esperar sua
  resposta digitada ou ditada, nunca tomada como permissão.
- **Diffs ao vivo:** uma edição terminada mostra suas linhas na sessão, e o Nest lista cada arquivo que
  uma sessão alterou, com suas contagens.
- **Políticas:** regras que você escreve para um projeto ou para tudo, mostradas como diff antes de você
  aceitar; um deny sempre vence um allow, e PowerShell e cmd também contam como shells.
- **Memória:** um diário local opcional dos seus dias, com fatos que o Zeca propõe e você aceita no Nest.
- **Celular (prévia):** responda cards de um celular pareado, assinados pela chave dele, por um relay.
- **Privado por padrão:** sem telemetria, segredos só no chaveiro do sistema, e toda requisição que o
  app faz por conta própria atrás do próprio botão, orçamento e registro local.

<a id="download-and-install"></a>

## Baixar e instalar


### Linux

Baixe o `.deb` ou o `.rpm` da [última versão](https://github.com/rogeriojunior31/Vults/releases/latest)
e confira com `sha256sum -c SHA256SUMS --ignore-missing`. KDE Plasma, Hyprland, Sway e outros
compositores com layer-shell mostram a ilha na borda da tela; o GNOME usa uma janela sempre por cima.
Os pacotes-fonte do Arch estão em `packaging/aur/`.

<a id="windows-preview"></a>

### Windows (prévia)

1. Baixe o **`Vults_<versão>_x64-setup.exe`** da [última versão](https://github.com/rogeriojunior31/Vults/releases/latest).
2. Escolha **Install just for me** (sem precisar de administrador) ou **Install for anyone using this
   computer**. Cada usuário mantém as próprias configurações e histórico nos dois casos.
3. O Vults abre na ilha e fica na bandeja. **Settings → General → Start with the desktop** abre ele
   quando você entra no Windows.

> [!WARNING]
> O instalador ainda não tem assinatura de código, então o SmartScreen do Windows pode dizer *"O
> Windows protegeu o computador"*. Clique em **Mais informações** e depois em **Executar assim mesmo**.

Reuniões e a conversa por voz com o Zeca ainda são só do Linux. Veja os
[Primeiros passos](docs/pt-br/getting-started.md) para dependências, verificação e instalação
silenciosa.

<a id="getting-started"></a>

## Primeiros passos


<img src="docs/assets/settings-agents.png" alt="Configurações, Agents: cada agente neste computador ou em uma distro WSL com o seu estado, e o Claude Code escolhido, com o arquivo que o Vults altera, Reinstall hooks, o status e o interruptor Claude usage" width="700" />

1. **Conecte um agente.** Abra **Settings → Agents** (ou **Set up agents…** na bandeja), escolha
   **Install hooks…**, leia o diff e grave. O Vults guarda um backup datado e não mexe nos hooks de
   outras ferramentas. O Codex também pede que você confie nos novos hooks uma vez, no próprio CLI.
2. **Trabalhe normalmente.** Inicie seu agente em qualquer terminal ou editor. O pássaro dele pousa no
   fio; clique nele para ver a sessão e responda os cards conforme chegam.
3. **Ligue só o que precisar.** Um modelo de voz em **Dictation**, um provedor de chat em
   **Settings → Agents**, um repositório em **Settings → Repositories and issues**. Tudo que usa a rede fica desligado
   até você ligar.

<a id="shortcuts"></a>

### Atalhos


| Ação | Linux | Windows |
|---|---|---|
| Abrir a ilha pelo teclado | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd> |
| Allow / Deny no card da frente | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Y</kbd> / <kbd>N</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F8</kbd> / <kbd>F9</kbd> |
| Segurar para ditar | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>V</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F4</kbd> |
| Segurar para um comando de voz | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Z</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F5</kbd> |
| Copiar o último ditado de novo | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>B</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F6</kbd> |
| Cancelar o ditado ou a voz do Chat | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>X</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F10</kbd> |
| Mini / Quick / Room | pela ilha | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F1</kbd> / <kbd>F2</kbd> / <kbd>F3</kbd> |
| Paleta de comandos, com o Vults em foco | <kbd>Ctrl</kbd>+<kbd>K</kbd> | <kbd>Ctrl</kbd>+<kbd>K</kbd> |

Na ilha, <kbd>↑</kbd> <kbd>↓</kbd> passam de uma sessão a outra, <kbd>Enter</kbd> abre o terminal da
sessão e <kbd>Esc</kbd> recolhe. Toda tecla pode ser trocada nas Configurações.

<a id="where-your-data-lives"></a>

## Onde ficam seus dados


| O quê | Linux | Windows |
|---|---|---|
| Configurações | `~/.config/vults/` | `%APPDATA%\Vults\` |
| Histórico, memória, modelos de voz, o relay dos hooks | `~/.local/share/vults/` | `%LOCALAPPDATA%\Vults\` |
| Chaves de API e tokens | Secret Service (o chaveiro) | Gerenciador de Credenciais, só neste computador |

Para tirar os hooks de um agente, use **Remove hooks…** em **Settings → Agents**: o mesmo diff, backup
e clique da instalação. Veja [Configurações e arquivos](docs/pt-br/reference/settings.md) para cada
arquivo.

<a id="faq"></a>

## Perguntas frequentes


<details>
<summary><b>O Vults manda meu código ou meus prompts para algum lugar?</b></summary>

Não. Os hooks falam só com o app no seu computador, por um socket ou named pipe que só a sua conta
abre. Nada sai a não ser que você ligue um recurso que precisa da rede (uma conexão, um chat por API,
busca na web, o relay do celular), e cada um tem o próprio botão, orçamento e registro local. Não há
telemetria.
</details>

<details>
<summary><b>O que acontece se o Vults travar ou for fechado?</b></summary>

Seus agentes continuam trabalhando. O hook sai na hora sem resposta, e cada agente pergunta no próprio
terminal, como sempre fez.
</details>

<details>
<summary><b>Quais agentes eu posso responder pela ilha?</b></summary>

Claude Code, Codex, OpenCode, Qwen Code e Copilot CLI aceitam respostas da ilha. Cursor, Factory
Droid, Hermes Agent, Kimi Code e Grok Build aparecem no fio mas perguntam no próprio prompt, e o Antigravity
também, a não ser que você ligue o **Approve commands from the island** dele: aí os comandos de shell
que nenhuma regra dele cobre também vêm para a ilha. Veja a
[tabela por agente](docs/pt-br/guide/other-agents.md#what-each-agent-can-do).
</details>

<details>
<summary><b>Eu preciso do Zeca?</b></summary>

Não. Desligue ele em **Settings → Zeca**: o bando, os cards, as notificações, as conexões e o
ditado continuam funcionando, e só o chat some.
</details>

<details>
<summary><b>O ditado precisa de internet?</b></summary>

Não. A fala vira texto no seu computador com o whisper.cpp, na GPU quando existe uma. A limpeza por
modelo e os estilos de tradução são opcionais e usam o provedor que você escolher.
</details>

<a id="documentation"></a>

## Documentação


- **Começo:** [Primeiros passos](docs/pt-br/getting-started.md) · [Agentes suportados](docs/pt-br/guide/other-agents.md)
- **Guias:** [Ilha](docs/pt-br/guide/island.md) · [Nest](docs/pt-br/guide/nest.md) · [Aprovações](docs/pt-br/guide/approvals.md) · [Chat](docs/pt-br/guide/chat.md) · [Memória](docs/pt-br/guide/memory.md) · [Ditado](docs/pt-br/guide/dictation.md) · [Voz](docs/pt-br/guide/voice.md) · [Reuniões](docs/pt-br/guide/meetings.md) · [Conexões](docs/pt-br/guide/connectors.md) · [Atividade](docs/pt-br/guide/activity.md) · [Celular](docs/pt-br/guide/phone.md) · [WSL](docs/pt-br/guide/wsl.md)
- **Referência:** [Configurações e arquivos](docs/pt-br/reference/settings.md) · [Segurança](docs/pt-br/safety.md)
- **Desenvolvimento:** [Arquitetura](docs/contributing/architecture.md) · [Roadmap](docs/dev/ROADMAP.md) · [Changelog](CHANGELOG.md)

[Leia a documentação publicada online](https://rogeriojunior31.github.io/en/docs/vults/) (em inglês). Ela segue
as versões publicadas; os guias deste repositório incluem mudanças ainda não lançadas.

<a id="building-from-source"></a>

## Compilar a partir do código


No Linux, instale `webkit2gtk-4.1`, `gtk3`, `gtk-layer-shell`, `libayatana-appindicator`, `openssl`,
`alsa-lib`, `gst-plugins-good` e `vulkan-icd-loader`, além de `cmake`, `vulkan-headers` e `shaderc`
para compilar. No Windows, veja [Desenvolvimento no Windows](docs/contributing/windows-development.md).

```sh
git clone https://github.com/rogeriojunior31/Vults
cd Vults
npm install
npm run tauri dev        # primeiro o hook de release, depois a UI e o app
cargo test --workspace
```

<a id="contributing"></a>

## Como contribuir


Relatos de bugs, integrações de agentes, conexões e documentação são bem-vindos. Comece pelo
[CONTRIBUTING.md](CONTRIBUTING.md), pelo [Código de Conduta](CODE_OF_CONDUCT.md) e pelo
[SECURITY.md](SECURITY.md) para relatar vulnerabilidades em particular.

<a id="license"></a>

## Licença


MIT. Veja a [LICENSE](LICENSE) e as atribuições de terceiros no [NOTICE](NOTICE).
