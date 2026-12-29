# Sprint 21b — Contrato aceito no app: contrato do banco, decisões e limites

Plano: `docs/sprints/SPRINT_21_PLAN.md` (itens 4 a 6; VP1 a VP8). Rascunho do texto: `docs/legal/SUBSCRIPTION_CONTRACT_DRAFT.md`. Migration: `20270101003000_subscription_contract.sql`, que só acrescenta.

**Nada muda no app enquanto ninguém publicar uma versão.** Nem a migration nem o seed publicam.

## Banco

| Tabela | O que guarda |
|---|---|
| `platform_contract_versions` | `version` (chave, crescente), `title`, `body`, `change_summary` (nulo só na 1), `sha256`, `published_by/at` |
| `platform_contract_acceptances` | `academy_id`, `version`, `sha256`, `terms` (as condições), `accepted_by`, `accepted_name`, `accepted_email`, `accepted_at`. Única por academia e versão; chave estrangeira por (`version`, `sha256`) |

RLS ligada, sem policy e sem nenhum grant, nem para a chave de serviço. Tudo por função `SECURITY DEFINER` com `search_path` vazio, só para `authenticated`:

| Função | Quem | O quê |
|---|---|---|
| `publish_platform_contract(versão, título, texto, o que mudou)` | equipe BeltFlow | Publica a próxima. Repetir o mesmo envio devolve a mesma versão |
| `list_platform_contract_versions()` | equipe BeltFlow | Todas, com o texto e quantas academias aceitaram |
| `platform_contract_overview()` | equipe BeltFlow | Cada academia, a situação e os aceites |
| `my_contract_status(academia)` | dono | Situação, versão em vigor e o que mudou desde o último aceite. Sem o texto |
| `my_contract(academia, versão?)` | dono | O texto em vigor, ou o de uma versão que a academia aceitou, com as condições e o código delas |
| `my_contract_acceptances(academia)` | dono | O que aceitou. Vale também na suspensa e na encerrada |
| `accept_platform_contract(academia, versão, sha256, sha256 das condições)` | dono | Aceita a versão em vigor, com as condições de agora. Repetir devolve a hora do primeiro aceite |

**Situação** (`private.platform_contract_state`): `none` (sem versão publicada, piloto, suspensa, encerrada ou sem assinatura), `required` (nunca aceitou), `outdated` (aceitou uma anterior), `accepted`.

**Condições** (`private.platform_contract_terms`, um jsonb): `plan_code`, `plan_name`, `plan_version`, `student_limit`, `price_cents`, `discount_cents`, `discount_percent`, `discount_until` (só o desconto que ainda vale), `trial_ends_on` (só em teste), `due_day` e `first_due_on` (a mesma conta da geração de faturas; nulo quando já houve fatura ou a data passou). O dono manda só o código do que viu. O banco trava a assinatura, lê as condições de novo, compara e grava as que leu.

**Recusas do texto:** `private.has_draft_mark` (colchete e "(planejado)") e `private.has_invisible_text` (23 caracteres invisíveis), na função e em `CHECK`. A lista dos invisíveis é a de `INVISIBLE_CHARS`, no app; um teste compara as duas.

**Erros:** `contract_terms_changed`, `contract_draft_marks`, `contract_invisible_chars`, `contract_title`, `contract_body`, `contract_change_summary`, `contract_version_taken`, `contract_unchanged`, `contract_changed`, `contract_not_applicable`, `contract_name_required`.

## O que o banco garante e o que é só tela

| Banco | Só tela |
|---|---|
| Só a equipe BeltFlow publica; só o dono da própria academia aceita | **Travar o painel até o aceite.** O layout troca a página pelo contrato |
| Versão e aceite não mudam nem saem, nem com `TRUNCATE` | A caixa "Li o contrato inteiro": o banco recebe só o aceite |
| O aceite é da versão em vigor, do texto e das condições que o dono viu | A faixa da versão nova |
| Colchete, "(planejado)" e caractere invisível não são publicados | A pergunta sobre `**`, `##` e `\|---` |
| O sha256 é sempre o do texto, mesmo gravando direto | A confirmação antes de publicar |

**A trava não é segurança.** Sem aceitar, o dono ainda grava pela API ou por uma ação chamada fora da tela, e a página pedida por baixo chega ao navegador sem aparecer. O administrador, o professor e o financeiro trabalham normalmente. Fechar isso no banco mudaria a porta de todas as funções que gravam e poderia parar a chamada de uma academia inteira.

## Decisões, com o motivo

1. **Quem aceitou sai quando a academia é apagada; o resto do aceite fica.** Saem o nome, o e-mail e o código da conta, também das linhas do Histórico do aceite, mesmo quando a pessoa é dona de outra academia. A fatura também fica sem a pessoa. O termo do piloto promete que só ficam o nome e o endereço da academia e o registro da assinatura. **Custo:** a prova perde quem aceitou. É a pergunta 7 ao advogado; se ele pedir um prazo, muda a `erase_academy`.
2. **Conta apagada com a academia funcionando não leva o nome:** só `accepted_by` vira nulo. O contrato continua valendo.
3. **O Histórico não guarda nome, e-mail nem texto** (`audit_row_masked`), porque as linhas `platform_*` dele ficam depois da exclusão.
4. **O piloto não aceita, nem pelo banco** (VP4). Quando o piloto acaba, o dono vê o contrato no acesso seguinte.
5. **A primeira publicação para o dono de toda academia em teste, em dia ou atrasada que nunca aceitou.** A tela de publicar diz quantas são antes de confirmar.
6. **Uma academia, um aceite.** Mudou o dono, o aceite continua valendo.
7. **Falha ao ler a situação ou o texto não tranca ninguém:** o app abre, e o erro fica no log do servidor.
8. **O sha256 é só do corpo do texto,** com quebras `\n`. A cópia baixada traz o texto entre duas marcas, para conferir.
9. **Trocar de plano, de preço ou de desconto depois não pede aceite novo.** A tela e o contrato dizem isso. As condições do aceite continuam as do dia.
10. **Mudou no meio, a tela se refaz sozinha** com o texto ou as condições novas, e a mensagem diz o que olhar.
11. **Na trava, a Assinatura e Exportar dados continuam abertas,** e a faixa de cobrança aparece: quem deve precisa ver a fatura.
12. **O texto aparece como foi colado,** sem negrito nem tabela. O que o dono lê é o que o código identifica.

## Limites

- A trava aparece quando a página é carregada. O dono que já estava com o app aberto na hora da publicação só a vê ao recarregar.
- Não são guardados o IP nem o aparelho, e ninguém confere se a pessoa pode assinar pela academia (pergunta 2 ao advogado).
- Não há despublicar. Um erro no texto só se corrige com outra versão.
- A virada da meia-noite pode mudar as condições (um desconto que venceu): o aceite é recusado e a tela mostra as novas.
- O texto não chega por e-mail: o dono baixa a cópia.
- O banco `beltflow-dev` e o de produção precisam da migration antes de publicar. Sem ela, o app funciona como hoje.

## Testes

- pgTAP `79_subscription_contract.sql` (159) e as linhas novas em `40`, `59` e `64`. Sabotagens S1600 a S1652 (grupo `21b-contrato`).
- Unitários `contract-domain.test.ts`, `contract-actions.test.ts` e `e2e-groups.test.ts`.
- Navegador `contract.spec.ts`, no computador e no celular (360 px). Ele publica no banco local, o que vale para toda academia fora do piloto, e tira as versões dele no fim: não rode ao mesmo tempo que outro spec no mesmo banco. O `scripts/e2e-groups.mjs` o roda sozinho, depois dos dois grupos; no GitHub, cada parte tem o próprio banco e roda um spec por vez.

## Prova de concorrência (26/12/2026)
Com duas conexões no banco local: o preço da academia muda enquanto o dono aceita. O aceite espera a outra conexão. Se a mudança é confirmada, ele é recusado (`contract_terms_changed`); se é desfeita, ele vale.
