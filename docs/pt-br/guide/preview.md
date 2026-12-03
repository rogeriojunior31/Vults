# A janela de pré-visualização
<!-- source: 1e61d1acec5a -->

Uma janela de navegador do Vults para as páginas que você abre por ele: o servidor local de uma
sessão, uma linha do GitHub, o link de um alerta. Ela tem barra de endereço, voltar e avançar,
recarregar, **Abrir no navegador** e **Captura de tela para o chat**, que coloca o que a página
mostra no rascunho do chat do Zeca. É um Lab: ligue antes **Janela de pré-visualização** em
**Configurações → Labs**.

<a id="opening-links-in-it"></a>

## Abrir links nela

**Configurações → Geral → Links → Abrir links em** escolhe onde os links abrem:

- **Navegador do sistema** (o padrão): o seu próprio navegador, como sem o Lab.
- **Janela de pré-visualização**: oferecida só enquanto o Lab está ligado. Os links dos cards e
  alertas da ilha, das Conexões (o **Abrir no GitHub** de uma issue) e dos servidores locais de uma
  sessão no card dela (**Abrir**, no Ninho) abrem na janela de pré-visualização.

Um **Ctrl+clique** (Cmd+clique no macOS) sempre abre o navegador do sistema, seja qual for a sua
escolha. Desligar o Lab fecha a janela de pré-visualização e manda os links de volta para o
navegador do sistema; a sua escolha fica guardada para quando você ligá-lo de novo.

No Linux a ilha não toma o teclado enquanto você só aponta para ela, e no Wayland uma janela sem o
teclado não fica sabendo que o Ctrl está apertado. Um Ctrl+clique nos cards da ilha pode então
valer como um clique simples e abrir onde você escolheu. No Ninho, ou depois que a página está na
pré-visualização, **Abrir no navegador** a leva ao navegador do sistema.

<a id="the-bar"></a>

## A barra

- **Voltar**, **Avançar** e **Recarregar** agem na página. Voltar e Avançar ficam esmaecidos
  enquanto a página não tem histórico naquele sentido, e acompanham cada passo dela, inclusive os
  de dentro da própria página.
- O **endereço**: digite um e aperte Enter. Um endereço local sem esquema (`localhost:5173`,
  `127.0.0.1:8080`) abre em `http`, qualquer outro sem esquema em `https`. Esc devolve o endereço
  da própria página.
- **Abrir no navegador** abre o endereço da página no navegador do sistema.
- **Captura de tela para o chat** tira o que a página mostra como PNG e anexa ao rascunho do chat
  do Zeca, o do Ninho quando o Ninho está aberto, senão o da ilha, como uma imagem colada seria.
  Nada é enviado: você escreve a mensagem e envia. O Zeca precisa estar ligado.

<a id="what-it-shows-and-what-it-never-does"></a>

## O que ela mostra, e o que ela nunca faz

- Só páginas `http` e `https`, no seu computador ou em qualquer outro lugar. Um endereço `file:`,
  `data:`, `javascript:` ou qualquer outro é recusado, e as páginas do próprio Vults também: a
  barra diz por quê. A mesma regra vale para cada link que a página segue, seus redirecionamentos e
  as janelas que ela pede para abrir (essas abrem na própria pré-visualização).
- A página não recebe nada do Vults: ela não pode chamar o app, ler as suas sessões nem responder
  um card.
- Ela não guarda cookies, armazenamento nem cache depois que a janela fecha, e não baixa nada: use
  **Abrir no navegador** para um download.
- Nenhum agente a controla. Um agente abrir páginas, clicar ou digitar na pré-visualização está
  planejado como um Lab separado, nunca ligado por padrão.

Veja [Segurança](../safety.md) para como isso é garantido.
