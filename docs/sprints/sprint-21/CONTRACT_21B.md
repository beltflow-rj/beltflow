# Sprint 21b — Contrato aceito no app: contrato do banco, decisões e limites

Plano: `docs/sprints/SPRINT_21_PLAN.md` (itens 4 a 6; VP1 a VP8). Rascunho do texto: `docs/legal/SUBSCRIPTION_CONTRACT_DRAFT.md`. Migration: `20270101003000_subscription_contract.sql`, que só acrescenta.

**Nada muda no app enquanto ninguém publicar uma versão.** Nem a migration nem o seed publicam.

## Banco

| Tabela | O que guarda |
|---|---|
| `platform_contract_versions` | `version` (chave, crescente), `title`, `body`, `change_summary` (nulo só na 1), `sha256`, `published_by/at` |
| `platform_contract_acceptances` | `academy_id`, `version`, `sha256`, `accepted_by`, `accepted_name`, `accepted_email`, `accepted_at`. Única por academia e versão; chave estrangeira por (`version`, `sha256`) |

RLS ligada, sem policy e sem nenhum grant, nem para a chave de serviço. Tudo por função `SECURITY DEFINER` com `search_path` vazio, só para `authenticated`:

| Função | Quem | O quê |
|---|---|---|
| `publish_platform_contract(versão, título, texto, o que mudou)` | equipe BeltFlow | Publica a próxima. Repetir o mesmo envio devolve a mesma versão |
| `list_platform_contract_versions()` | equipe BeltFlow | Todas, com o texto e quantas academias aceitaram |
| `platform_contract_overview()` | equipe BeltFlow | Cada academia, a situação e os aceites |
| `my_contract_status(academia)` | dono | Situação, versão em vigor e o que mudou desde o último aceite. Sem o texto |
| `my_contract(academia, versão?)` | dono | O texto em vigor, ou o de uma versão que a academia aceitou |
| `my_contract_acceptances(academia)` | dono | O que aceitou. Vale também na suspensa e na encerrada |
| `accept_platform_contract(academia, versão, sha256)` | dono | Aceita a versão em vigor. Repetir devolve a hora do primeiro aceite |

**Situação** (`private.platform_contract_state`): `none` (sem versão publicada, piloto, suspensa, encerrada ou sem assinatura), `required` (nunca aceitou), `outdated` (aceitou uma anterior), `accepted`.

**Erros:** `contract_title`, `contract_body`, `contract_change_summary`, `contract_version_taken`, `contract_unchanged`, `contract_changed`, `contract_not_applicable`, `contract_name_required`.

## O que o banco garante e o que é só tela

| Banco | Só tela |
|---|---|
| Só a equipe BeltFlow publica; só o dono da própria academia aceita | **Travar o painel até o aceite.** O layout troca a página pelo contrato |
| Versão e aceite não mudam nem saem, nem com `TRUNCATE` | A caixa "Li o contrato inteiro": o banco recebe só o aceite |
| O aceite é da versão em vigor e do texto que o dono viu | A faixa da versão nova |
| O sha256 é sempre o do texto, mesmo gravando direto | A confirmação antes de publicar |

**A trava não é segurança.** Sem aceitar, o dono ainda grava pela API ou por uma ação chamada fora da tela, e a página pedida por baixo chega ao navegador sem aparecer. O administrador, o professor e o financeiro trabalham normalmente. Fechar isso no banco mudaria a porta de todas as funções que gravam e poderia parar a chamada de uma academia inteira.

## Decisões, com o motivo

1. **Nome e e-mail saem quando a academia é apagada; o resto do aceite fica.** É o que a base faz com quem gravou faturas: a fatura fica e a identificação da pessoa sai. O termo do piloto promete que só ficam o nome e o endereço da academia e o registro da assinatura. **Custo:** a prova perde quem aceitou. É a pergunta 6 ao advogado; se ele pedir um prazo, muda a `erase_academy`.
2. **Conta apagada com a academia funcionando não leva o nome:** só `accepted_by` vira nulo. O contrato continua valendo.
3. **O Histórico não guarda nome, e-mail nem texto** (`audit_row_masked`), porque as linhas `platform_*` dele ficam depois da exclusão.
4. **O piloto não aceita, nem pelo banco** (VP4). Quando o piloto acaba, o dono vê o contrato no acesso seguinte.
5. **A primeira publicação para o dono de toda academia em teste, em dia ou atrasada que nunca aceitou.** A tela de publicar diz quantas são antes de confirmar.
6. **Uma academia, um aceite.** Mudou o dono, o aceite continua valendo.
7. **Falha ao ler a situação ou o texto não tranca ninguém:** o app abre, e o erro fica no log do servidor.
8. **O sha256 é só do corpo do texto,** com quebras `\n`. A cópia baixada traz o texto entre duas marcas, para conferir.
9. **O texto aparece como foi colado,** sem negrito nem tabela. O que o dono lê é o que o código identifica.

## Limites

- A trava aparece quando a página é carregada. O dono que já estava com o app aberto na hora da publicação só a vê ao recarregar.
- Não são guardados o IP nem o aparelho, e ninguém confere se a pessoa pode assinar pela academia (pergunta 2 ao advogado).
- Não há despublicar. Um erro no texto só se corrige com outra versão.
- O texto não chega por e-mail: o dono baixa a cópia.
- O banco `beltflow-dev` e o de produção precisam da migration antes de publicar. Sem ela, o app funciona como hoje.

## Testes

- pgTAP `79_subscription_contract.sql` (124) e as linhas novas em `40`, `59` e `64`. Sabotagens S1600 a S1636 (grupo `21b-contrato`).
- Unitários `contract-domain.test.ts` e `contract-actions.test.ts`.
- Navegador `contract.spec.ts`, no computador e no celular (360 px). Ele publica no banco local, o que vale para toda academia fora do piloto, e tira as versões dele no fim: não rode ao mesmo tempo que outro spec no mesmo banco.
