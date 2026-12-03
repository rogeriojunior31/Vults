# Tarefas agendadas
<!-- source: 3bd56ef2ebac -->

Uma tarefa agendada é um prompt que um dos seus especialistas roda num horário, sem janela aberta:
uma revisão diária às 18:00, uma verificação a cada seis horas. Enquanto ela trabalha, o pássaro do
especialista fica na ilha como qualquer sessão. É um Lab: ligue antes **Tarefas agendadas** em
**Configurações → Labs**.

<a id="making-one"></a>
## Criando uma

**Configurações → Chat e voz → Tarefas agendadas** lista as suas tarefas e tem um formulário curto:

- **Nome**: como a tarefa aparece na lista.
- **Especialista**: quem a roda, com o próprio motor, modelo, projeto e acesso.
- **Prompt**: o que o especialista recebe a cada vez, como se você o enviasse pela janela dele.
- **Pasta**: onde ela trabalha; vazia é o próprio projeto do especialista.
- **Quando**: **Todo dia** ou **Dias úteis** num horário, ou **A cada N horas** (1 a 24).

Os horários são o horário local do seu computador. Um horário que o relógio pula quando começa o
horário de verão roda logo depois do salto; um horário que ele passa duas vezes quando termina roda
uma vez só. A cada N horas conta as horas como elas passam, a partir de quando você criou a tarefa.

A linha de cada tarefa mostra o especialista, quando ela roda, a próxima execução, como a última
terminou, um botão para pausá-la, **Executar agora** e **Apagar** (pergunta antes; as conversas
ficam).

<a id="when-it-runs"></a>
## Quando ela roda

As tarefas só começam sozinhas com **Execuções agendadas** ligado, no mesmo lugar. Cada execução
chama o motor do especialista em seu nome, então passa pelo
[portão de rede](../safety.md#every-request-vults-makes) do app: no máximo 48 execuções por dia,
cada uma guardada no rastro local. Desligado, as tarefas só rodam com **Executar agora**, que é o
seu clique.

- Uma execução por vez por especialista: uma tarefa cujo especialista está ocupado espera por ele.
- Uma execução encontrada com mais de 10 minutos de atraso, porque o computador estava suspenso ou
  desligado, é **perdida**: fica no histórico, não roda atrasada. Por mais que o computador tenha
  dormido, é uma execução perdida, e a próxima é planejada a partir dali.
- Uma execução durante a qual o Vults foi fechado termina como falha na próxima vez que o Vults
  abrir.

<a id="what-a-run-may-do-without-you"></a>
## O que uma execução pode fazer sem você

Ninguém está na janela durante uma execução agendada, então ela responde menos do que você
responderia:

- Ela tem o acesso que o especialista tem, nunca mais. Um especialista com **Acesso total** roda
  com **Suas políticas**, a menos que aquela tarefa também tenha recebido acesso total (num diff
  que você clicou).
- O que as suas [políticas](approvals.md#policies) aceitas permitem roda; o que elas negam é
  recusado.
- Todo o resto espera por você como um card na conversa do especialista, e a execução pausa. Uma
  chamada destrutiva (`rm -rf`, um push forçado) e uma pergunta do agente sempre esperam, mesmo com
  acesso total.
- Um card que ninguém responde em 15 minutos é recusado, a execução para e o resultado dela diz
  isso. Nada nunca responde sim a um card por você.

Toda resposta fica no registro de auditoria; um card cujo tempo acabou fica registrado como do app.

<a id="what-is-not-here-yet"></a>
## O que ainda não está aqui

O urubu que você veste para uma tarefa, notificações quando uma execução precisa de você ou termina,
a marca **Agendada** na conversa dela, *continuar a última conversa*, a espera do card por tarefa e
dar acesso total a uma tarefa ainda vão chegar (S8 a S11 do roadmap).
