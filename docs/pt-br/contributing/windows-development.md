# Desenvolvimento no Windows
<!-- source: 1f599a73cb29 -->

Compile e rode o Vults a partir de um checkout no Windows. O Linux tem a configuração própria em
[Primeiros passos](../getting-started.md#install).

Instale estes pré-requisitos juntos: Node.js 22 ou uma LTS compatível mais nova, Rust para
`x86_64-pc-windows-msvc`, Visual Studio com **Desenvolvimento para desktop com C++** (MSVC x64/x86,
SDK do Windows e ferramentas CMake/Ninja), LLVM com `libclang.dll` e Microsoft Edge WebView2 Runtime.
Defina `LIBCLANG_PATH` para a pasta `bin` do LLVM se ele estiver instalado em outro lugar. O
inicializador aceita Visual Studio Insiders; o Ninja evita seus problemas de descoberta de
instância no CMake.

Na raiz do repositório:

```bat
scripts\dev-windows.cmd --check
npm ci
scripts\dev-windows.cmd
```

A checagem informa as ferramentas ausentes antes de compilar. O inicializador muda apenas seu
próprio ambiente. Se uma compilação anterior guardou outro gerador CMake no cache, execute
`cargo clean -p whisper-rs-sys` uma vez.

O inicializador ativa o recurso de compilação `voice-vulkan` quando os cabeçalhos do Vulkan SDK,
`glslc` e `vulkan-1.lib` estão disponíveis por `VULKAN_SDK`, `C:\VulkanSDK` ou
`target/local-tools/vulkan`. Quando nenhum deles tem o SDK, o inicializador antes prepara em
`target/windows-vulkan` as ferramentas do SDK com versão fixa e SHA-256 verificado que o instalador
usa (um download único de cerca de 300 MB), para o ditado rodar na GPU como no Linux: na CPU, o
Large v3 Turbo leva cerca de duas vezes a duração da gravação.
Use `scripts\dev-windows.cmd --gpu` para exigir essa compilação,
ou `--cpu` como alternativa pela CPU. O SDK é uma dependência de compilação; a execução usa o
driver Vulkan do fabricante da GPU. O inicializador informa a compilação escolhida antes de abrir.
Compilações com GPU mapeiam temporariamente uma unidade livre de V a Z para seu cache local no
checkout, evitando o limite de caminhos do gerador de shaders do MSVC, e removem esse mapeamento
ao encerrar normalmente o inicializador. Um `CARGO_TARGET_DIR` explícito mantém seu dono e caminho existentes.
A primeira compilação com GPU pode levar vários minutos; isso é separado da latência de transcrição.

Compile o instalador do Windows com `npm run bundle:windows -- --bundles nsis`. Esse comando sempre
ativa Vulkan; a ausência do SDK nunca produz silenciosamente um instalador exclusivo de CPU. Ele
prepara ferramentas do SDK e um loader Vulkan x64 com versões fixas e SHA-256 verificado, sem executar
seus instaladores nem alterar drivers do sistema. O loader e sua licença acompanham o Vults, portanto
os usuários finais não precisam do SDK. O app usa transcrição pela CPU quando não há dispositivo
Vulkan compatível.

O instalador também leva os dois programas de Linux que uma distro WSL recebe (a ponte e o hook,
para x86_64 e para ARM), então o empacotamento para quando falta um. Eles são compilados no Linux:
aponte `VULTS_LINUX_BINARIES` para uma pasta com `linux-bridge-x86_64-unknown-linux-musl/` e
`linux-bridge-aarch64-unknown-linux-musl/` (os artefatos do job `linux-bridge` do CI), cada uma com
`vults-wsl` e `vults-hook`. O workflow de release compila os seus a partir do mesmo commit.

O empacotamento extrai o conteúdo do NSIS, confere app/hook/loader/licença com a
compilação e verifica o executável empacotado normalmente e com a descoberta de drivers desativada.
A verificação (`vults.exe --voice-backend-check`) termina antes de abrir perfis, janelas ou microfones.
O instalador verificado é copiado para `target/release/bundle/nsis`, inclusive quando o cache está
em outra unidade. O CI de releases usa o mesmo comando e registra o relatório de verificação.

As páginas do instalador são do próprio Vults. Depois que o Tauri escreve o script NSIS,
`scripts/brand-installer.mjs` troca as páginas padrão de boas-vindas, pasta, conclusão e desinstalação
pelas de `app/installer/`: uma janela sem moldura cuja arte `scripts/installer-art.mjs` desenha a partir
do sprite do Zeca, com texto ao vivo em inglês, português do Brasil, espanhol ou chinês simplificado.
Em seguida compila o script de novo com o NSIS do Tauri. Uma atualização do Tauri que mova uma página
trocada faz o build falhar. O Vults instala para o usuário atual, sem pedir direitos de administrador;
`/S` e `/P` continuam instalando em modo silencioso e passivo.
