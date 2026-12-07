# Tarefas agendadas
<!-- source: e81033223438 -->

Uma tarefa agendada é um prompt que o Zeca ou um dos seus especialistas roda num horário, sem
janela aberta: uma revisão diária às 18:00, uma verificação a cada seis horas ou uma execução
única. Enquanto a tarefa de um especialista trabalha, o pássaro dele voa para a ilha com o visual
que você escolheu para a tarefa, trabalha como qualquer sessão e vai embora quando termina. As
tarefas agendadas têm a própria página, **Configurações → Tarefas agendadas**.

![Settings, Scheduled tasks: o interruptor Scheduled runs, New scheduled task e, sem nenhuma tarefa ainda, três modelos: Morning PR brief, Midday test check e End-of-day wrap-up](../../assets/settings-tasks.png)

<a id="making-one"></a>
## Criando uma

Abra **Configurações → Tarefas agendadas**, ou **Especialistas → Tarefas agendadas** na Sala (o botão
com relógio ao lado de **Criar especialista**, no topo da lista, mostrando a contagem de tarefas), e
escolha **New scheduled task**. Sem nenhuma tarefa ainda, três modelos começam uma num clique
(**Morning PR brief**, **Midday test check**, **End-of-day wrap-up**). O editor pergunta:

1. **O quê**: o título da tarefa, o prompt e uma pasta opcional (vazia usa o projeto de quem roda).
2. **Quando**: **Uma vez**, **Todo dia**, **Dias úteis**, **Toda semana em…** ou **A cada N horas** (1 a 24).
3. **Quem faz**: o Zeca, ou qualquer perfil de especialista, mostrando o motor e o nível de acesso.
4. **O urubu**: **Vults** (uma espécie e um acessório) ou **Vults Warriors** (um dos oito
   Warriors), com uma prévia animada ao vivo. Começa como o pássaro do
   próprio especialista; mudar aqui altera apenas esta tarefa. O Zeca mantém a própria ave.
5. **Cada execução**: **Uma nova conversa** (padrão) ou **Continuar a última**.
6. **Se precisar de você**: quanto tempo um card espera antes de parar a execução (1 a 1440 minutos,
   15 por padrão) e — apenas quando o especialista já tem **Acesso total** — uma opção com diff
   para permitir acesso total para esta tarefa.

Os horários são o horário local do seu computador. Um horário que o relógio pula quando começa o
horário de verão roda logo depois do salto; um horário que ele passa duas vezes quando termina roda
uma vez só. A cada N horas conta as horas como elas passam, a partir de quando você criou ou editou
a tarefa pela última vez.

A linha de cada tarefa mostra o urubu, o especialista, a agenda, a próxima execução em palavras
(*Hoje às 18:00*, *Toda segunda às 09:00*), o último resultado, um botão para pausar, **Executar
agora**, **Editar**, histórico expansível de **Últimas execuções** (com **Abrir conversa**) e
**Apagar** (pergunta antes; as conversas ficam).

<a id="scheduled-conversations"></a>
## Conversas agendadas

Cada conversa criada ou continuada por uma tarefa traz um selo **Agendada** com relógio na lista de
conversas do especialista e um aviso na primeira mensagem (*Enviada por "{name}", {schedule}*) com
um botão **Editar tarefa** que leva direto para aquela tarefa no editor. Você pode responder a uma
conversa agendada como a qualquer outra.

<a id="when-it-runs"></a>
## Quando ela roda

As tarefas só começam sozinhas com **Execuções agendadas** ligado em **Configurações → Tarefas
agendadas**. Cada execução chama o motor do Zeca ou do especialista em seu nome, então passa pelo
[portão de rede](../../safety.md#every-request-vults-makes) do app: no máximo 48 execuções por dia,
cada uma guardada no rastro local. Desligado, as tarefas só rodam com **Executar agora**, que é o
seu clique.

- Uma execução por vez por especialista: uma tarefa cujo especialista está ocupado espera por ele.
  O Zeca roda cada tarefa numa conversa própria, ao lado da que você tem aberta, que ele nunca toca.
- Uma execução que passa de 3 horas é parada e registrada como tempo esgotado.
- Uma execução encontrada com mais de 10 minutos de atraso, porque o computador estava suspenso ou
  desligado, é **perdida**: fica no histórico, não roda atrasada. Por mais que o computador tenha
  dormido, é uma execução perdida, e a próxima é planejada a partir dali.
- Uma execução durante a qual o Vults foi fechado termina como falha na próxima vez que o Vults
  abrir.

<a id="what-a-run-may-do-without-you"></a>
## O que uma execução pode fazer sem você

Ninguém está na janela durante uma execução agendada, então ela responde menos do que você
responderia:

- Ela tem o acesso de quem roda, nunca mais: o do Zeca é o do chat (**Configurações → Aprovações →
  Cards do Zeca**), o de um especialista é o dele. Quem tem **Acesso total** roda
  com **Suas políticas**, a menos que você permita explicitamente acesso total para aquela tarefa
  revisando o diff e clicando em **Confirmar acesso total**. Dar acesso total a uma tarefa nunca
  aumenta quem roda com menos.
- O que as suas [políticas](approvals.md#policies) aceitas permitem roda; o que elas negam é
  recusado.
- Todo o resto espera por você como um card na conversa do especialista, e a execução pausa. Uma
  chamada destrutiva (`rm -rf`, um push forçado) e uma pergunta do agente sempre esperam, mesmo com
  acesso total.
- Um card que ninguém responde dentro do limite (15 minutos por padrão) é recusado, a execução
  para e o resultado dela diz isso. Nada nunca responde sim a um card por você.

Toda resposta e toda alteração no acesso total de uma tarefa ficam no registro de auditoria; um card
cujo tempo acabou fica registrado como do app.
