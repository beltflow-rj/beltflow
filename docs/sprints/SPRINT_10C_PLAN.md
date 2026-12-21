# Sprint 10c — Ajustes antes do piloto (plano para aprovação)

> **Status:** **aprovado pelo fundador em 21/12/2026 com todas as recomendações** ("Aprovo com todas": D-10c-1 a D-10c-4).
>
> **Origem:** em 21/12/2026 você aceitou quatro recomendações da lista `docs/PENDING_DECISIONS.md` (A1, A5, A6 e A7). As quatro mudam o app, e por isso viraram esta rodada.
>
> **Nome:** 10c, porque a 10b (nuvem) continua reservada para uma semana antes do piloto.

## 1. Escopo

| # | Item | O que muda para quem usa |
|---|---|---|
| A1 | **Matrícula com data retroativa** | Dono e admin escolhem a data de início da matrícula na turma, até 30 dias para trás. O professor continua matriculando a partir de hoje. |
| A5 | **Um Beltinho só no Início do portal** | Fica só o Beltinho da Faixa, no cartão de destaque. O cartão da mensalidade perde o Beltinho em Guarda. |
| A6 | **Atalho "Mensalidades" no destaque do financeiro** | Quando há um aviso urgente, o cartão de destaque do financeiro mostra "Ver o aviso" e, ao lado, o link "Mensalidades". Registrar um pagamento volta a 4 toques. |
| A7 | **Botões de 44 px** | Todo controle tocável do app, do portal e do site passa a ter pelo menos 44 px de altura, no celular e no computador. |

**Fora do escopo:** nada da 10b. Nenhuma mudança em permissões além da A1, nenhuma tela nova e nenhuma regra de cobrança.

## 2. Como fica cada item

### A1 — Matrícula com data retroativa (banco e telas)

**O que encontrei no código:**
- `public.enroll_student(p_class_id, p_student_id)` grava `starts_on = private.today_in(academia)`.
- A chamada, as faltas do fechamento e o avulso decidem quem está matriculado por `starts_on <= data da aula`.
- Com isso, a data retroativa já faz o aluno aparecer nas chamadas desses dias, sem mexer na chamada.

**Mudanças:**
- **Migration nova**, sem editar a antiga:
  - `enroll_student` ganha `p_starts_on date default null`. Sem a data, vale hoje, como antes.
  - Com a data, o banco confere quatro coisas:
    - o papel é dono ou admin (professor com data recebe `enrollment_backdate_forbidden`);
    - a data fica entre hoje − 30 dias e hoje, no fuso da academia (`enrollment_start_out_of_range`);
    - a data não é anterior à matrícula do aluno na academia, `students.enrolled_on` (`enrollment_before_student`);
    - a data é depois do fim da matrícula anterior do mesmo aluno na mesma turma, para não sobrepor (`enrollment_overlaps_previous`).
  - Todas as chaves novas são traduzidas em `src/lib/errors.ts`.
- **Tela "Matricular na turma":** para dono e admin, um campo "A partir de" que começa em hoje e aceita até 30 dias para trás, com a frase "Use para lançar aulas que já aconteceram." O professor não vê o campo.
- **Aulas já fechadas no período:** o aluno aparece como "Sem marcação". **Não** grava falta automática (D-10c-2). Quem pode corrigir a chamada fechada marca, como hoje.
- **Histórico de alterações:** a matrícula já é auditada, e a data de início aparece na linha.

**Testes:**
- pgTAP: professor com data é recusado; 31 dias é recusado; antes da matrícula na academia é recusado; sobreposição é recusada; outra academia é tratada como não encontrada; sem data continua hoje.
- Sabotagens e mutações novas para cada trava.
- E2E: o dono matricula com data de 7 dias atrás, abre a chamada daquele dia e vê o aluno; o professor não vê o campo.

### A5 — Um Beltinho só no portal

- `src/components/portal/home.tsx`: sai o `<Beltinho pose="guarda">` do cartão da mensalidade. O texto e o lembrete continuam.
- O estado vazio do portal (`portal-empty.tsx`) continua com o Beltinho em Dúvida, porque substitui o Início em vez de se somar a ele.
- E2E: o Início do portal tem exatamente uma imagem do Beltinho.

### A6 — Atalho "Mensalidades" no destaque do financeiro

**O que encontrei no código:** em `home-highlight.ts`, com aviso urgente o destaque só leva a "Ver o aviso". Sem aviso, leva a "Ver mensalidades".

**Mudanças:**
- Para o financeiro com aviso urgente, o destaque ganha uma ação secundária "Mensalidades", em link discreto, não laranja, com 44 px de altura.
- A ação principal continua "Ver o aviso", e a tela segue com no máximo uma ação laranja.
- Dono e admin não mudam.

**Testes:**
- Unitário do `homeHighlight`.
- E2E no celular: Visão geral → Mensalidades → mensalidade → Registrar pagamento → Salvar dá 4 toques.

### A7 — Controles de 44 px

**O que encontrei no código:** o `Button` do shadcn tem tamanhos de 24 a 36 px (`xs`, `sm`, `default`, `lg`, `icon`). Muitas telas já põem `min-h-11` por cima, mas não todas. Os testes atuais conferem 44 px só nos controles das telas de celular que cada spec escolheu.

**Mudanças:**
1. **Medir primeiro.** Um spec novo, `tests/e2e/tap-targets.spec.ts`, passa pelas páginas principais de cada papel (app, portal, plataforma e site público) em 375 px e em 1280 px. Ele lista todo `button`, `a`, `input`, `select`, `[role=button]` e `[role=tab]` visível com menos de 44 px de altura.
2. **Corrigir na base:** os tamanhos do `Button` (`default`, `sm`, `lg`, `icon`) passam a ter área de toque de 44 px. O visual compacto continua onde o design pede, com o desenho menor e a área de toque completa.
3. **Corrigir o que sobrar** tela a tela, como os 40 px da Sprint 02 no início e na ficha do aluno.

**Exceções:** só a da WCAG 2.5.8 (link dentro de um parágrafo de texto). Cada exceção fica listada no próprio spec, com o motivo.

**Aceite:** o spec passa com zero controles abaixo de 44 px fora das exceções. Capturas antes e depois vão para `docs/sprints/sprint-10/captures-10c/`.

## 3. Decisões para você

| # | Decisão | Recomendação | Alternativa |
|---|---|---|---|
| D-10c-1 | Limites da data retroativa | **Até 30 dias, só dono e admin, nunca antes da matrícula na academia nem sobrepondo a matrícula anterior** | Prazo maior, ou o professor também pode |
| D-10c-2 | Aulas já fechadas dentro do período | **Aluno aparece "Sem marcação", sem falta automática** | Gravar falta automática nessas aulas, o que mudaria a frequência sem ninguém marcar |
| D-10c-3 | Alcance dos 44 px | **Tudo: app, portal, plataforma e site, no celular e no computador** | Só no celular |
| D-10c-4 | Forma de trabalho | **Uma branch `feature/sprint-10c-pre-pilot`, a A7 numa frente de agente em paralelo com A1, A5 e A6** (arquivos separados), com revisões de segurança (A1) e UX (A6 e A7) | Tudo em sequência |

## 4. Critérios de aceite da rodada

- [ ] A1: os casos da seção 2 passam no pgTAP, nas sabotagens, nas mutações e no E2E. Sem data, `enroll_student` continua igual.
- [ ] A5: o Início do portal tem um Beltinho só.
- [ ] A6: 4 toques até salvar um pagamento a partir da Visão geral do financeiro com aviso urgente, e no máximo uma ação laranja por tela.
- [ ] A7: o `tap-targets.spec.ts` não acha nenhum controle abaixo de 44 px fora das exceções listadas.
- [ ] Verificação completa: `npm run check`, `test:db`, sabotagens, mutações, `db lint` e E2E completo em desktop e celular.
- [ ] Relatório `docs/sprints/SPRINT_10C.md`, mais `DECISIONS`, `CHANGELOG`, `DATABASE.md` (assinatura nova de `enroll_student`) e a memória.
- [ ] Commits locais e PR só com a sua autorização.

## 5. Riscos

- **A1 e a frequência:** a data retroativa faz o aluno contar no denominador das aulas abertas depois daquela data, mas não nas já fechadas (D-10c-2). Os números da frequência só mudam quando alguém marca.
- **A7 e o visual:** botões maiores podem quebrar linhas em 375 px. O spec de rolagem lateral (`responsive.spec.ts`) e as capturas pegam isso.
- **Tamanho:** estimativa de 1 rodada de trabalho, com as revisões incluídas.
