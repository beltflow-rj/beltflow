/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sabotagens do pgTAP: prova que os testes do banco pegam regras quebradas. Cada sabotagem quebra
// UMA regra e, na mesma transação, roda os arquivos de teste da sprint dela. Pelo menos um teste
// tem de falhar. Sprint 03 (arquivos 12 a 15): janela do professor, policy, falta de afastado,
// resumo de frequência, avulso, grant, FK composta, isolamento, papéis, fuso, percentual do
// financeiro. Sprint 04 (arquivos 16 a 19, seção 8 do plano): marca, passo para trás,
// imutabilidade, trigger do aprovador, RLS, elegibilidade, contagem de aulas, idade do ano,
// passagem aos 16, anulação e trava da faixa declarada.
//
// Nada fica gravado: cada rodada é uma transação só, desfeita no fim (rollback), e o script
// compara uma impressão digital do schema (funções, policies, restrições e grants) antes e
// depois. Exige o Supabase local da BeltFlow rodando (contêiner supabase_db_beltflow), nunca um
// projeto remoto. Uso: node scripts/pgtap-sabotage.mjs [03|04|ordem|05|privacidade|06a|06b|07a|07b|08a|08b|09a|10a|10c|revisao] (sem argumento, todas). Sprint 05
// (arquivos 21 a 24): papéis, saldo, imutabilidade, uma mensalidade por aluno e mês, troca de plano,
// sobreposição, encerramento, frequência do financeiro, idempotência, RLS e arredondamento.
// Sprint 06a (arquivos 18, 26 e 27): cascata da anulação, trava do contador, regra de certificável,
// papéis, RLS, idempotência, imutabilidade, modelo, Storage do logo e candidatos por aluno; e as
// correções da revisão do banco (S70 em diante): lote só com as travadas, grau já emitido com a
// marca desligada, reenvio do cancelado, número repetido, trava do modelo, TRUNCATE e autoemissão.
// Sprint 06b (arquivos 02 e 28, S82 a S106): leitura direta do audit_logs, quem vê, isolamento,
// plataforma, mapa com negação por padrão, cursor, período, filtros, textos e índice.
// Sprint 07b (arquivos 01, 31, 32 e 33, S165 a S246): site público, formulário, limites, quarentena,
// deduplicação, funil, conversão, anonimização, auditoria mascarada, Storage do logo e isolamento;
// S214 em diante, as correções da revisão (enchente, prefixo largo, consentimento, controle); S238
// em diante, a conversão da criança com o responsável (correções de UX).
// Sprint 08a (arquivos 01, 34, 35 e 37, S247 a S347): avisos e resultados; S301 em diante, as
// correções das revisões (20261228000400).
// Sprint 08b (arquivos 01, 29, 35, 36 e 38, S348 a S458): campeonatos e o aluno da lista de prova;
// S409 em diante, as correções das revisões (20261229000300).
// Sprint 09a (arquivos 39, 40 e 41, S459 a S540): cobrança da BeltFlow (situação, faturas, pagamentos,
// papéis, isolamento, registro) e o guarda de escrita da academia suspensa; S502 em diante, as
// correções das revisões (20261230000300).
// Sprint 10a (arquivos 40, 42, 43, 44 e 45, S541 a S593): importar alunos, exportar os dados, primeiros
// passos, Fale com a BeltFlow, o limite de tentativas e os convites com o limite; S594 em diante, as
// correções das revisões (20261231000200).
// Sprint 10c (arquivos 13, 46 e 47, S615 a S624): matrícula com data retroativa.
// Revisão geral antes do piloto (arquivo 48, S625 a S633): a chave de serviço só com o que usa.
// Antes da rodada inteira, que leva minutos: node scripts/pgtap-sabotage.mjs --apply só confere, em
// segundos, se todas ainda se aplicam. Migration que recria uma função pode deixar uma sabotagem velha.
// Saída 1 se alguma sabotagem não for pega, não se aplicar ou se o schema mudar. Arquivo de teste
// que ainda não existe é avisado; a sabotagem que escapa sem ele fica PENDENTE (também saída 1).
import { CONTAINER } from "./lib/local-db.mjs";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { replaceInFunction, replaceInView } from "./lib/sabotage.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TESTS = path.join(ROOT, "supabase", "tests", "database");
const APPLIED = "SABOTAGEM_APLICADA";
// PGTAP_DB aponta para um clone do banco local no mesmo contêiner: dá para rodar grupos em paralelo.
const DATABASE = process.env.PGTAP_DB ?? "postgres";
// Só um nome: com um endereço, o psql iria a outro servidor, e as sabotagens rodariam lá.
if (!/^(postgres|bf_[a-z0-9_]+)$/.test(DATABASE)) {
  console.error('PGTAP_DB é o nome de um clone local ("bf_...", ver scripts/db-clones.mjs).');
  process.exit(1);
}

const SPRINT_03 = [
  [
    "S1 chamada sem o prazo do professor",
    replaceInFunction(
      "S1",
      "public.record_attendance(uuid, jsonb)",
      "if v_role = 'instructor' and not private.session_window_open(v_session.starts_at, v_session.duration_minutes) then",
      "if false then",
    ),
  ],
  [
    "S2 financeiro lê o detalhe das presenças",
    "alter policy attendance_select on public.attendance using (private.is_academy_member(academy_id));",
  ],
  [
    "S3 aluno afastado leva falta ao fechar",
    replaceInFunction(
      "S3",
      "public.close_session(uuid)",
      "and s.status in ('experimental', 'active')",
      "and s.status in ('experimental', 'active', 'on_leave')",
    ),
  ],
  [
    "S4 resumo conta aula cancelada",
    replaceInFunction(
      "S4",
      "public.student_attendance_summary(uuid, date, date)",
      "and cs.status = 'closed'",
      "",
    ),
  ],
  [
    "S5 avulso com falta ou justificada",
    replaceInFunction(
      "S5",
      "public.record_attendance(uuid, jsonb)",
      "where x.drop_in and x.status is not null and x.status <> 'present'",
      "where false",
    ),
  ],
  [
    "S6 escrita direta em attendance",
    "grant insert, update, delete on public.attendance to authenticated;",
  ],
  [
    "S7 FK simples (sem academy_id) em attendance",
    `alter table public.attendance drop constraint attendance_academy_id_student_id_fkey;
alter table public.attendance add constraint attendance_student_id_fkey
  foreign key (student_id) references public.students (id) on delete restrict;`,
  ],
  [
    "S8 turmas sem filtro de academia",
    "alter policy classes_select on public.classes using (true);",
  ],
  [
    "S9 professor cria e edita turma",
    replaceInFunction(
      "S9",
      "public.save_class(uuid, uuid, text, public.class_audience, smallint, smallint, uuid, smallint, jsonb)",
      "private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[])",
      "private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[])",
    ),
  ],
  [
    "S10 aula extra sempre no fuso de São Paulo",
    replaceInFunction(
      "S10",
      "public.open_session(uuid, uuid, date, time, smallint)",
      "at time zone private.academy_timezone(v_class.academy_id)",
      "at time zone 'America/Sao_Paulo'",
    ),
  ],
  [
    "S11 financeiro recebe as contagens",
    replaceInFunction(
      "S11",
      "public.student_attendance_summary(uuid, date, date)",
      "if v_role = 'financial' then",
      "if false then",
    ),
  ],
  [
    "S12 percentual arredondado para baixo",
    replaceInFunction(
      "S12",
      "private.attendance_rate(integer, integer)",
      "round(p_present * 100.0 / (p_present + p_absent))",
      "floor(p_present * 100.0 / (p_present + p_absent))",
    ),
  ],
];

/** Sprint 04 (graduação). As assinaturas são as das definições em vigor (migrations 000100 a 000300). */
const STEP_CRITERIA =
  "private.step_criteria(public.students, public.student_ranks, public.belt_levels, smallint, date, text[], jsonb)";
const SPRINT_04 = [
  [
    "S13 professor aprova sem a marca",
    replaceInFunction(
      "S13",
      "private.require_approver(uuid)",
      "if v_role = 'instructor' and not private.has_permission(p_academy_id, 'graduation.approve') then",
      "if false then",
    ),
  ],
  [
    "S14 aprovação aceita passo para trás",
    replaceInFunction(
      "S14",
      "public.approve_graduation(uuid, uuid, smallint, date, text[], text, text)",
      "if not (v_l.position > v_cur.position or (v_l.id = v_cur.id and p_degree > v_rank.degree)) then",
      "if false then",
    ),
  ],
  [
    "S15 trigger de imutabilidade desligado",
    "alter table public.graduations disable trigger graduations_immutable;",
  ],
  [
    "S16 guard volta a ter a exceção de pg_trigger_depth",
    replaceInFunction(
      "S16",
      "private.graduations_guard()",
      "if tg_op = 'DELETE' then",
      "if pg_trigger_depth() > 1 then return coalesce(new, old); end if;\n  if tg_op = 'DELETE' then",
    ),
  ],
  [
    "S17 trigger do aprovador desligado",
    "alter table public.graduations disable trigger graduations_approver;",
  ],
  [
    "S18 financeiro lê o histórico",
    "alter policy graduations_select on public.graduations using (private.is_academy_member(academy_id));",
  ],
  [
    "S19 histórico sem filtro de academia",
    "alter policy graduations_select on public.graduations using (true);",
  ],
  [
    "S20 elegibilidade sem o filtro de academia",
    replaceInFunction(
      "S20",
      // Desde a 08a o cálculo mora em private.graduation_eligibility_rows (o público é o invólucro).
      "private.graduation_eligibility_rows(uuid, uuid, date)",
      "where s.academy_id = p_academy_id\n      and (case when p_student_id is null",
      "where true\n      and (case when p_student_id is null",
    ),
  ],
  [
    "S21 admin liga a marca",
    replaceInFunction(
      "S21",
      "public.set_graduation_approver(uuid, boolean)",
      "private.require_role(v_m.academy_id, array['owner']::public.academy_role[])",
      "private.require_role(v_m.academy_id, array['owner', 'admin']::public.academy_role[])",
    ),
  ],
  [
    "S22 financeiro vê a elegibilidade",
    replaceInFunction(
      "S22",
      "public.graduation_eligibility(uuid, uuid, date)",
      "private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[])",
      "private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[])",
    ),
  ],
  [
    "S23 falta justificada conta como presença",
    [
      replaceInFunction(
        "S23a",
        STEP_CRITERIA,
        "a.status = 'present'",
        "a.status in ('present', 'excused')",
      ),
      replaceInFunction(
        "S23b",
        "private.graduation_eligibility_rows(uuid, uuid, date)",
        "a.status = 'present'",
        "a.status in ('present', 'excused')",
      ),
      replaceInFunction(
        "S23c",
        "private.classes_attended(uuid, date, date)",
        "a.status = 'present'",
        "a.status in ('present', 'excused')",
      ),
    ].join("\n"),
  ],
  [
    "S24 idade exata no lugar da idade do ano",
    replaceInFunction(
      "S24",
      "private.graduation_age(date, date)",
      "extract(year from p_on)::integer - extract(year from p_birth_date)::integer",
      "extract(year from age(p_on, p_birth_date))::integer",
    ),
  ],
  [
    "S25 passagem aos 16 com tempo e graus",
    replaceInFunction("S25", STEP_CRITERIA, "if v_is_transition then", "if false then"),
  ],
  [
    "S26 anulação não recalcula a faixa atual",
    replaceInFunction(
      "S26",
      "public.void_graduation(uuid, text)",
      "perform private.refresh_student_rank(v_g.student_id);",
      "",
    ),
  ],
  [
    "S27 faixa declarada destrava ao anular o ponto de partida",
    replaceInFunction(
      "S27",
      "public.update_student(uuid, text, date, text, text, date, public.belt_color, smallint)",
      "and exists (select 1 from public.graduations g where g.student_id = v_s.id) then",
      "and exists (select 1 from public.graduations g where g.student_id = v_s.id and g.voided_at is null) then",
    ),
  ],
  [
    "S28 professor anula o passo de outro aprovador",
    replaceInFunction(
      "S28",
      "public.void_graduation(uuid, text)",
      "if private.actor_role(v_g.academy_id) <> 'owner' and v_g.approved_by <> (select auth.uid()) then",
      "if false then",
    ),
  ],
];

// Defesa no banco contra a inversão de marcações da chamada (20261222000100).
const ORDERING = [
  [
    "S29 reenvio com o mesmo seq passa a gravar",
    replaceInFunction(
      "S29",
      "public.record_attendance(uuid, jsonb)",
      "and c.tab_id = x.tab_id and c.seq >= x.seq",
      "and c.tab_id = x.tab_id and c.seq > x.seq",
    ),
  ],
  [
    "S30 marcação antiga da mesma aba volta a gravar",
    replaceInFunction(
      "S30",
      "public.record_attendance(uuid, jsonb)",
      "select array_agg(x.tab_id is null or not exists (",
      "select array_agg(true or not exists (",
    ),
  ],
  [
    "S31 outra conta na mesma aba grava",
    replaceInFunction(
      "S31",
      "public.record_attendance(uuid, jsonb)",
      "      and c.tab_id = any (v_tab_ids)\n  ) then raise exception 'session_changed'; end if;",
      "      and false\n  ) then raise exception 'session_changed'; end if;",
    ),
  ],
];

// Sprint 05: mensalidades (20261223000100 a 000400), arquivos 21 a 24.
const RP = "public.record_payment(uuid, integer, date, public.payment_method, text, uuid)";
const FINANCE = [
  [
    "S32 registrar pagamento sem conferir o papel",
    replaceInFunction(
      "S32",
      RP,
      "v_role := private.require_role(v_inv.academy_id, array['owner', 'financial', 'instructor']::public.academy_role[]);",
      "",
    ),
  ],
  [
    "S33 pagamento acima do saldo",
    replaceInFunction(
      "S33",
      RP,
      "if p_amount_cents > v_inv.amount_cents - v_inv.paid_cents then raise exception 'payment_exceeds_balance'; end if;",
      "",
    ),
  ],
  [
    "S34 pagamento pode ser apagado",
    replaceInFunction(
      "S34",
      "private.payments_guard()",
      "if private.erasing_academy(old.academy_id) then",
      "if true then",
    ),
  ],
  [
    "S35 sem o índice de uma mensalidade por aluno e mês",
    "drop index public.invoices_student_competence_unique;",
  ],
  [
    "S36 mês da troca com o plano novo",
    replaceInFunction(
      "S36",
      "public.generate_invoices(uuid, date, uuid[])",
      "order by sub.student_id, sub.starts_on",
      "order by sub.student_id, sub.starts_on desc",
    ),
  ],
  [
    "S37 assinatura sobreposta aceita",
    replaceInFunction(
      "S37",
      "public.subscribe_student(uuid, uuid, date, public.discount_kind, integer, smallint, text)",
      "and coalesce(s.ends_on, 'infinity'::date) >= p_starts_on",
      "and false",
    ),
  ],
  [
    "S38 encerrar antes de um mês cobrado",
    replaceInFunction(
      "S38",
      "public.end_subscription(uuid, date)",
      "and i.competence > p_ends_on",
      "and false",
    ),
  ],
  [
    "S39 financeiro recebe as contagens de presença",
    replaceInFunction(
      "S39",
      "public.academy_attendance_rate(uuid)",
      "if v_role = 'financial' then",
      "if false then",
    ),
  ],
  [
    "S40 reenvio do mesmo pagamento grava outro",
    replaceInFunction("S40", RP, "if found then return v_id; end if;", ""),
  ],
  [
    "S41 professor lê os planos",
    "alter policy membership_plans_select on public.membership_plans using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]));",
  ],
  [
    "S42 desconto percentual arredonda para baixo",
    replaceInFunction(
      "S42",
      "private.discount_cents(integer, public.discount_kind, integer)",
      "round(p_base * p_value / 100.0)",
      "floor(p_base * p_value / 100.0)",
    ),
  ],
];

// Foto de menor sem responsável legal (20261223000500, inventário de dados), arquivo 25.
const PRIVACY = [
  [
    "S43 último responsável sai de menor com foto",
    replaceInFunction(
      "S43",
      "public.unlink_guardian(uuid, uuid)",
      "if v_s.photo_path is not null and private.is_minor(v_s.birth_date, v_s.academy_id)",
      "if false and private.is_minor(v_s.birth_date, v_s.academy_id)",
    ),
  ],
  [
    "S44 data de nascimento torna menor um aluno com foto",
    replaceInFunction(
      "S44",
      "public.update_student(uuid, text, date, text, text, date, public.belt_color, smallint)",
      "if v_s.photo_path is not null and private.is_minor(p_birth_date, v_s.academy_id)",
      "if false and private.is_minor(p_birth_date, v_s.academy_id)",
    ),
  ],
];

// Sprint 06a: certificados (20261224000100, 20261224000200 e a revisão 20261224000300), arquivos
// 18, 26 e 27. As funções recriadas pela revisão são sabotadas na versão em vigor.
const CERT_ROW = "private.issue_certificate_row(public.graduations, uuid, integer)";
const ISSUE = "public.issue_certificate(uuid, uuid, integer)";
const BATCH = "public.issue_certificates_for_date(uuid, date, integer)";
const REVOKE = "public.revoke_certificate(uuid, text)";
const SAVE_SETTINGS =
  "public.save_certificate_settings(uuid, text, text, text, text, text, jsonb, text)";
const CANDIDATES = "public.certificate_candidates(uuid, date, date, uuid)";
const CERTIFICATES = [
  [
    "S45 anular a graduação não cancela o certificado",
    replaceInFunction(
      "S45",
      "public.void_graduation(uuid, text)",
      "where graduation_id = v_g.id and academy_id = v_g.academy_id and revoked_at is null;",
      "where false;",
    ),
  ],
  [
    "S46 contador sem a trava (FOR NO KEY UPDATE)",
    replaceInFunction("S46", CERT_ROW, "c.year = v_year for no key update;", "c.year = v_year;"),
  ],
  [
    "S47 financeiro lê os certificados",
    "alter policy certificates_select on public.certificates using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]));",
  ],
  [
    "S48 ponto de partida gera certificado",
    replaceInFunction(
      "S48",
      "private.graduation_certifiable(uuid)",
      " or v_g.kind = 'starting_point' then return false;",
      " then return false;",
    ),
  ],
  [
    "S49 grau gera certificado sem a marca da academia",
    replaceInFunction(
      "S49",
      "private.graduation_certifiable(uuid)",
      "select a.degree_certificates from",
      "select true from",
    ),
  ],
  [
    "S50 graduação anulada gera certificado",
    replaceInFunction(
      "S50",
      "private.graduation_certifiable(uuid)",
      " or v_g.voided_at is not null",
      "",
    ),
  ],
  [
    "S51 professor sem a marca emite",
    replaceInFunction(
      "S51",
      ISSUE,
      "if v_role = 'instructor' and not private.has_permission(v_g.academy_id, 'graduation.approve') then",
      "if false then",
    ),
  ],
  [
    "S52 professor cancela o certificado de outra pessoa",
    replaceInFunction(
      "S52",
      REVOKE,
      "if v_role <> 'owner' and v_c.issued_by",
      "if false and v_c.issued_by",
    ),
  ],
  [
    "S53 cancelamento muda depois (guard sem a regra do uma vez só)",
    replaceInFunction(
      "S53",
      "private.certificates_guard()",
      "if old.revoked_at is not null or new.revoked_at is null then",
      "if new.revoked_at is null then",
    ),
  ],
  [
    "S54 certificado pode ser apagado",
    replaceInFunction(
      "S54",
      "private.certificates_guard()",
      "if private.erasing_academy(old.academy_id) then",
      "if true then",
    ),
  ],
  [
    "S55 emissão sem idempotência pelo request_id",
    replaceInFunction(
      "S55",
      ISSUE,
      "c.request_id = p_request_id;",
      "c.request_id = p_request_id and false;",
    ),
  ],
  [
    "S56 modelo aceita o campo {apelido}",
    replaceInFunction(
      "S56",
      "private.certificate_body_unknown_fields(text)",
      "'cidade', 'academia')",
      "'cidade', 'academia', 'apelido')",
    ),
  ],
  [
    "S57 cor em minúsculas na RPC",
    replaceInFunction(
      "S57",
      SAVE_SETTINGS,
      "p_accent_color !~ '^#[0-9A-F]{6}$'",
      "p_accent_color !~* '^#[0-9A-F]{6}$'",
    ),
  ],
  [
    "S58 três assinaturas extras",
    replaceInFunction(
      "S58",
      "private.certificate_signatures_valid(jsonb)",
      "jsonb_array_length(p_value) > 2",
      "jsonb_array_length(p_value) > 3",
    ),
  ],
  [
    "S59 admin grava o modelo",
    replaceInFunction(
      "S59",
      SAVE_SETTINGS,
      "array['owner']::public.academy_role[]",
      "array['owner', 'admin']::public.academy_role[]",
    ),
  ],
  [
    "S60 dono liga o certificado nos graus",
    replaceInFunction(
      "S60",
      "public.set_degree_certificates(uuid, boolean)",
      "if not private.is_platform_admin() then",
      "if not private.is_platform_admin() and private.actor_role(p_academy_id) is distinct from 'owner' then",
    ),
  ],
  [
    "S61 professor lê o modelo",
    "alter policy certificate_settings_select on public.certificate_settings using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));",
  ],
  ["S62 contador aberto à API", "grant select on public.certificate_counters to authenticated;"],
  [
    "S63 financeiro lê o logo no Storage",
    "alter policy academy_assets_select on storage.objects using (bucket_id = 'academy-assets' and private.is_academy_member(private.photo_academy(name)));",
  ],
  [
    "S64 admin envia o logo",
    "alter policy academy_assets_insert on storage.objects with check (bucket_id = 'academy-assets' and private.has_academy_role(private.photo_academy(name), array['owner', 'admin']::public.academy_role[]));",
  ],
  [
    "S65 candidatos ignoram o aluno pedido",
    replaceInFunction(
      "S65",
      "public.certificate_candidates(uuid, date, date, uuid)",
      "where g.student_id = p_student_id and g.academy_id",
      "where g.academy_id",
    ),
  ],
  [
    "S66 snapshot sem a faixa infantil",
    replaceInFunction(
      "S66",
      CERT_ROW,
      "'is_kids_belt', v_track = 'kids',",
      "'is_kids_belt', false,",
    ),
  ],
  [
    "S67 lote emite de novo o que já tem certificado ativo",
    replaceInFunction(
      "S67",
      BATCH,
      "continue when exists (select 1 from public.certificates c where c.graduation_id = v_g.id and c.revoked_at is null);",
      "",
    ),
  ],
  [
    "S68 FK simples (sem academy_id) do certificado para a graduação",
    `alter table public.certificates drop constraint certificates_academy_id_graduation_id_fkey;
alter table public.certificates add constraint certificates_graduation_id_fkey
  foreign key (graduation_id) references public.graduations (id) on delete restrict;`,
  ],
  [
    "S69 candidatos de outra academia pelo aluno",
    replaceInFunction(
      "S69",
      "public.certificate_candidates(uuid, date, date, uuid)",
      "where s.id = p_student_id and s.academy_id = p_academy_id",
      "where s.id = p_student_id",
    ),
  ],
  // Revisão do banco da 06a (20261224000300), correções 1 a 8.
  [
    "S70 lote percorre a data sem a trava (ids travados)",
    replaceInFunction(
      "S70",
      BATCH,
      "where g.id = any (v_locked) and g.voided_at is null",
      "where g.academy_id = p_academy_id and g.graduated_on = p_date and g.voided_at is null",
    ),
  ],
  [
    "S71 candidatos escondem o grau já emitido (marca desligada)",
    replaceInFunction("S71", CANDIDATES, "and (k.ok or c.id is not null)", "and k.ok"),
  ],
  [
    "S72 candidatos dizem que tudo é certificável",
    replaceInFunction(
      "S72",
      CANDIDATES,
      "cross join lateral (select private.graduation_certifiable(g.id) as ok) k",
      "cross join lateral (select true as ok) k",
    ),
  ],
  [
    "S73 reenvio de um cancelado devolve o id",
    replaceInFunction(
      "S73",
      ISSUE,
      "if v_c.revoked_at is not null then raise exception 'certificate_already_revoked'; end if;",
      "",
    ),
  ],
  [
    "S74 número repetido vira certificate_already_issued",
    replaceInFunction(
      "S74",
      CERT_ROW,
      "if v_constraint = 'certificates_academy_id_number_key' then raise exception 'certificate_number_conflict'; end if;",
      "",
    ),
  ],
  [
    "S75 modelo sem a trava da academia",
    replaceInFunction(
      "S75",
      SAVE_SETTINGS,
      "perform 1 from public.academies a where a.id = p_academy_id for no key update;",
      "",
    ),
  ],
  [
    "S76 TRUNCATE em certificates liberado",
    "drop trigger certificates_no_truncate on public.certificates;",
  ],
  [
    "S77 TRUNCATE em certificate_settings liberado",
    "drop trigger certificate_settings_no_truncate on public.certificate_settings;",
  ],
  [
    "S78 professor emite o próprio certificado",
    replaceInFunction(
      "S78",
      ISSUE,
      "if exists (select 1 from public.students s where s.id = v_g.student_id and s.profile_id = (select auth.uid())) then",
      "if false then",
    ) +
      // Desde a 07a o trigger certificates_not_own_student também barra o próprio: sai junto.
      "\ndrop trigger certificates_not_own_student on public.certificates;",
  ],
  [
    "S79 lote não pula o certificado de quem chama",
    replaceInFunction(
      "S79",
      BATCH,
      "continue when exists (select 1 from public.students s where s.id = v_g.student_id and s.profile_id = (select auth.uid()));",
      "",
    ) +
      // Desde a 07a o lote também pula pelo acts_on_own_student (próprio ou filho): sai junto.
      "\n" +
      replaceInFunction(
        "S79",
        BATCH,
        "continue when private.acts_on_own_student(v_g.student_id);",
        "",
      ),
  ],
  [
    "S80 professor cancela o próprio certificado",
    replaceInFunction(
      "S80",
      REVOKE,
      "where g.id = v_c.graduation_id and s.profile_id = (select auth.uid())) then",
      "where false) then",
    ),
  ],
  [
    "S81 candidatos do aluno pela consulta da academia",
    replaceInFunction(
      "S81",
      CANDIDATES,
      "if p_student_id is not null then\n    -- Os passos de um aluno",
      "if false then\n    -- Os passos de um aluno",
    ),
  ],
];

// Sprint 06b (arquivos 02 e 28): leitura direta do audit_logs, quem vê, isolamento, plataforma,
// mapa com negação por padrão, cursor estável, período, filtros, textos e índice.
const FEED = "public.audit_feed(uuid, date, date, uuid, text, text)";
const ACTORS = "public.audit_actors(uuid)";
const CHANGES = "private.audit_changes(text, text, jsonb, jsonb, text)";
const ACTOR_NAME = "private.audit_actor_name(uuid, uuid)";
const AUDIT = [
  [
    "S82 policy de volta: dono e admin leem o audit_logs",
    `create policy audit_logs_select on public.audit_logs for select to authenticated using (true);
grant select on public.audit_logs to authenticated;`,
  ],
  [
    "S83 SELECT direto de volta (só o grant)",
    "grant select on public.audit_logs to authenticated;",
  ],
  [
    "S84 audit_feed aceita o admin",
    replaceInFunction(
      "S84",
      FEED,
      "array['owner']::public.academy_role[]",
      "array['owner', 'admin']::public.academy_role[]",
    ),
  ],
  [
    "S85 audit_actors aceita o admin",
    replaceInFunction(
      "S85",
      ACTORS,
      "array['owner']::public.academy_role[]",
      "array['owner', 'admin']::public.academy_role[]",
    ),
  ],
  [
    "S86 audit_feed sem o filtro da academia",
    replaceInFunction("S86", FEED, "or a.academy_id = $1)", "or true)"),
  ],
  [
    "S87 linhas da plataforma no histórico da academia",
    replaceInFunction(
      "S87",
      FEED,
      "(($1::uuid is null and a.academy_id is null) or a.academy_id = $1)",
      "(a.academy_id is null or a.academy_id = $1)",
    ),
  ],
  [
    "S88 histórico da plataforma sem conferir a Super Admin",
    replaceInFunction(
      "S88",
      FEED,
      "if not private.is_platform_admin() then raise exception 'forbidden'; end if;\n    v_tz",
      "v_tz",
    ),
  ],
  [
    "S89 observação liberada no mapa",
    "update private.audit_field_map set show_value = true where column_name = 'notes';",
  ],
  [
    "S90 telefone liberado no mapa",
    "update private.audit_field_map set show_value = true where column_name = 'phone';",
  ],
  [
    "S91 coluna fora do mapa mostra o conteúdo",
    replaceInFunction(
      "S91",
      CHANGES,
      "coalesce(m.show_value, false)",
      "coalesce(m.show_value, true)",
    ),
  ],
  [
    "S92 cursor ignorado",
    replaceInFunction(
      "S92",
      FEED,
      "and ($6::timestamptz is null or (a.created_at, a.id) < ($6, $7))",
      "",
    ),
  ],
  [
    "S93 cursor sem o desempate pelo id",
    replaceInFunction("S93", FEED, "(a.created_at, a.id) < ($6, $7)", "a.created_at < $6"),
  ],
  [
    "S94 período sem o limite de 366 dias",
    replaceInFunction("S94", FEED, " or v_to - v_from > 365", ""),
  ],
  [
    "S95 filtro por tipo ignorado",
    replaceInFunction("S95", FEED, "and ($5::text[] is null or a.entity = any ($5))", ""),
  ],
  [
    "S96 filtro por pessoa ignorado",
    replaceInFunction("S96", FEED, "and ($4::uuid is null or a.actor_id = $4)", ""),
  ],
  [
    "S97 tipo desconhecido aceito",
    replaceInFunction("S97", FEED, "raise exception 'invalid_kind';", "null;"),
  ],
  [
    "S98 conta removida vira Sistema",
    replaceInFunction("S98", ACTOR_NAME, "then 'Conta removida'", "then 'Sistema'"),
  ],
  [
    "S99 a pessoa da plataforma aparece com o nome",
    replaceInFunction(
      "S99",
      ACTOR_NAME,
      "then 'Equipe BeltFlow'",
      "then (select p.full_name from public.profiles p where p.id = p_actor_id)",
    ),
  ],
  [
    "S100 sem o índice (academy_id, actor_id, created_at)",
    "drop index public.audit_logs_academy_actor_idx;",
  ],
  [
    "S101 pessoas do filtro de outra academia",
    replaceInFunction(
      "S101",
      ACTORS,
      "where a.academy_id = p_academy_id and a.actor_id > t.actor_id",
      "where a.actor_id > t.actor_id",
    ),
  ],
  ["S102 anônimo executa audit_feed", `grant execute on function ${FEED} to anon;`],
  ["S103 mapa legível pela API", "grant select on private.audit_field_map to authenticated;"],
  [
    "S104 nome de quem é de fora da academia aparece",
    replaceInFunction(
      "S104",
      ACTOR_NAME,
      "where m.academy_id = p_academy_id and m.user_id = p_actor_id)",
      "where m.user_id = p_actor_id)",
    ),
  ],
  [
    "S105 enum desconhecido aparece cru",
    replaceInFunction(
      "S105",
      "private.audit_format(jsonb, text, text, text)",
      "'valor não reconhecido');",
      "v_text);",
    ),
  ],
  [
    "S106 fim do período sem teto",
    replaceInFunction("S106", FEED, "\n     or v_to > v_today + 1 then", " then"),
  ],
];

// Sprint 07a (arquivo 29 e os da graduação e dos certificados, S107 em diante): idade no convite e
// no aceite, e-mail livre e não confirmado, ninguém confere o próprio vínculo, conferência, marca
// de responsável legal, 18 anos, cancelado, arquivado, slug, grants e RLS dos convites, papéis,
// triggers da conferência e dos convites, responsável que decide sobre o filho, token em hash,
// validade, uso único, período da frequência, certificado cancelado, linha pendente e histórico;
// e as correções das revisões (arquivo 30, S145 em diante).
const CREATE_INV = "public.create_portal_invitation(uuid, text, uuid)";
const ACCEPT_INV = "public.accept_portal_invitation(text, text)";
const VERIFY = "public.verify_guardian_link(uuid, uuid)";
const REVOKE_ACCESS = "public.revoke_portal_access(uuid, text, uuid)";
const CAN_SEE = "private.portal_can_see_student(uuid, uuid)";
const RESOLVE = "private.portal_resolve(text, uuid)";
const OWN_STUDENT = "private.acts_on_own_student(uuid)";
const CONTEXTS = "public.portal_contexts()";
const P_ATTENDANCE = "public.portal_attendance(text, uuid, date, date)";
const P_SNAPSHOT = "public.portal_certificate_snapshot(text, uuid)";
const P_CERTS = "public.portal_certificates(text, uuid)";
const REVOKE_INV = "public.revoke_portal_invitation(uuid)";
const GUARDIAN_EMAIL = "private.guardians_email_changed()";
const STUDENT_EMAIL = "private.students_email_changed()";
const LOGO = "private.portal_can_read_certificate_logo(text)";

const PORTAL = [
  [
    "S107 convite sem a checagem de idade",
    replaceInFunction(
      "S107",
      CREATE_INV,
      "if private.is_minor_on(v_student.birth_date, private.today_in(p_academy_id)) then",
      "if false then",
    ),
  ],
  [
    "S108 aceite sem a checagem de idade",
    replaceInFunction(
      "S108",
      ACCEPT_INV,
      "if private.is_minor_on(v_student.birth_date, private.today_in(v_student.academy_id)) then",
      "if false then",
    ),
  ],
  [
    "S109 aceite com e-mail livre",
    replaceInFunction(
      "S109",
      ACCEPT_INV,
      "if v_inv.email <> v_email then raise exception 'portal_invitation_email_mismatch'; end if;",
      "",
    ),
  ],
  [
    "S110 aceite sem e-mail confirmado",
    replaceInFunction(
      "S110",
      ACCEPT_INV,
      "if v_email is null then raise exception 'email_not_confirmed'; end if;",
      "",
    ),
  ],
  [
    "S111 quem confere o próprio vínculo",
    replaceInFunction("S111", VERIFY, "raise exception 'cannot_verify_own_link';", "null;"),
  ],
  [
    "S112 responsável vê sem a conferência",
    replaceInFunction("S112", CAN_SEE, "and sg.verified_at is not null", ""),
  ],
  [
    "S113 vínculo comum (sem a marca legal) vê",
    replaceInFunction("S113", CAN_SEE, "and sg.is_legal_guardian\n", "\n"),
  ],
  [
    "S114 responsável vê depois dos 18",
    replaceInFunction(
      "S114",
      CAN_SEE,
      "or (private.is_minor_on(s.birth_date, private.today_in(s.academy_id))",
      "or (true",
    ),
  ],
  [
    "S115 menor vê a si mesmo com conta",
    replaceInFunction(
      "S115",
      CAN_SEE,
      "and not private.is_minor_on(s.birth_date, private.today_in(s.academy_id)))",
      ")",
    ),
  ],
  [
    "S116 aluno cancelado visível",
    replaceInFunction("S116", CAN_SEE, "and s.status <> 'cancelled'", ""),
  ],
  [
    "S117 aluno arquivado visível",
    replaceInFunction("S117", CAN_SEE, "and s.archived_at is null", ""),
  ],
  [
    "S118 portal sem o filtro da academia do slug",
    replaceInFunction("S118", CAN_SEE, "and s.academy_id = p_academy_id", ""),
  ],
  [
    "S119 portal_resolve sem conferir o aluno",
    replaceInFunction(
      "S119",
      RESOLVE,
      " or not private.portal_can_see_student(v_academy, p_student_id)",
      "",
    ),
  ],
  [
    "S120 token_hash legível pela API",
    "grant select (token_hash) on public.portal_invitations to authenticated;",
  ],
  [
    "S121 convites de todas as academias",
    "alter policy portal_invitations_select on public.portal_invitations using (true);",
  ],
  [
    "S122 financeiro lê os convites",
    "alter policy portal_invitations_select on public.portal_invitations using (private.is_academy_member(academy_id));",
  ],
  [
    "S123 professor convida",
    replaceInFunction(
      "S123",
      CREATE_INV,
      "array['owner', 'admin']",
      "array['owner', 'admin', 'instructor']",
    ),
  ],
  [
    "S124 professor confere vínculo",
    replaceInFunction(
      "S124",
      VERIFY,
      "array['owner', 'admin']",
      "array['owner', 'admin', 'instructor']",
    ),
  ],
  [
    "S125 professor revoga acesso",
    replaceInFunction(
      "S125",
      REVOKE_ACCESS,
      "array['owner', 'admin']",
      "array['owner', 'admin', 'instructor']",
    ),
  ],
  [
    "S126 mudar relação ou marca não apaga a conferência",
    "drop trigger student_guardians_reset_verification on public.student_guardians;",
  ],
  [
    "S127 e-mail do responsável não apaga a conferência",
    "drop trigger guardians_email_changed on public.guardians;",
  ],
  [
    "S128 e-mail do aluno não revoga o convite",
    "drop trigger students_email_changed on public.students;",
  ],
  [
    "S129 desvincular não revoga o convite",
    "drop trigger student_guardians_revoke_invitations on public.student_guardians;",
  ],
  [
    "S130 responsável aprova e anula a graduação do filho",
    "drop trigger graduations_not_own_student on public.graduations;",
  ],
  [
    "S131 responsável emite e cancela o certificado do filho",
    "drop trigger certificates_not_own_student on public.certificates;",
  ],
  [
    "S132 lote não pula o filho de quem chama",
    replaceInFunction(
      "S132",
      BATCH,
      "continue when private.acts_on_own_student(v_g.student_id);",
      "",
    ),
  ],
  [
    "S133 conflito de interesse sem o responsável",
    replaceInFunction(
      "S133",
      OWN_STUDENT,
      "or exists (select 1 from public.student_guardians sg",
      "or false and exists (select 1 from public.student_guardians sg",
    ),
  ],
  [
    "S134 token gravado em claro",
    replaceInFunction("S134", CREATE_INV, "private.hash_token(v_token)", "v_token"),
  ],
  [
    "S135 convite com 7 dias, como antes",
    "alter table public.portal_invitations alter column expires_at set default now() + interval '7 days';",
  ],
  [
    "S136 convite reutilizável",
    replaceInFunction("S136", ACCEPT_INV, " or v_inv.accepted_at is not null", ""),
  ],
  [
    "S137 convite vencido aceito",
    replaceInFunction("S137", ACCEPT_INV, " or v_inv.expires_at <= now()", ""),
  ],
  [
    "S138 anônimo executa portal_overview",
    "grant execute on function public.portal_overview(text, uuid) to anon;",
  ],
  [
    "S139 convite do portal sem auditoria",
    "drop trigger portal_invitations_audit on public.portal_invitations;",
  ],
  [
    "S140 linha pendente com os dados do aluno",
    replaceInFunction(
      "S140",
      CONTEXTS,
      "null::uuid as sid, null::text as full_name, 'pending_guardian'::text as rel",
      "s.id as sid, s.full_name, 'pending_guardian'::text as rel",
    ),
  ],
  ["S141 conta em duas fichas de responsável", "drop index public.guardians_academy_profile_idx;"],
  [
    "S142 frequência sem o limite de 91 dias",
    replaceInFunction("S142", P_ATTENDANCE, " or p_to - p_from > 90\n", "\n"),
  ],
  [
    "S143 PDF do certificado cancelado pelo portal",
    replaceInFunction(
      "S143",
      P_SNAPSHOT,
      "and c.academy_id = v_academy and c.revoked_at is null and g.voided_at is null;",
      "and c.academy_id = v_academy and g.voided_at is null;",
    ),
  ],
  [
    "S144 pessoa do portal vira Equipe BeltFlow",
    replaceInFunction(
      "S144",
      ACTOR_NAME,
      "and exists (select 1 from public.portal_invitations pi\n                     where pi.academy_id = p_academy_id and pi.accepted_by = p_actor_id)\n      then case",
      "and false\n      then case",
    ),
  ],
  // Correções das revisões (migration 20261226000300, arquivo 30): uma sabotagem por correção.
  [
    "S145 confere o próprio vínculo antes de ligar a conta (e-mail do cadastro)",
    replaceInFunction(
      "S145",
      VERIFY,
      "or (g.email is not null and g.email = private.current_user_email())",
      "or false",
    ),
  ],
  [
    "S146 aceite mantém a conferência feita pela própria conta",
    replaceInFunction("S146", ACCEPT_INV, "and sg.verified_by = v_uid;", "and false;"),
  ],
  [
    "S147 conferência feita pela própria conta dá visibilidade",
    replaceInFunction("S147", CAN_SEE, "and sg.verified_by is distinct from g.profile_id", ""),
  ],
  [
    "S148 quem criou o convite o aceita",
    replaceInFunction(
      "S148",
      ACCEPT_INV,
      "if v_inv.created_by = v_uid then raise exception 'portal_invitation_own'; end if;",
      "",
    ),
  ],
  [
    "S149 e-mail do responsável trocado mantém a conta ligada",
    replaceInFunction(
      "S149",
      GUARDIAN_EMAIL,
      "update public.guardians g set profile_id = null where g.id = new.id and g.profile_id is not null;",
      "",
    ),
  ],
  [
    "S150 e-mail do aluno trocado mantém a conta ligada",
    replaceInFunction(
      "S150",
      STUDENT_EMAIL,
      "update public.students s set profile_id = null where s.id = new.id and s.profile_id is not null;",
      "",
    ),
  ],
  [
    "S151 revogar o acesso mantém a conferência",
    replaceInFunction(
      "S151",
      REVOKE_ACCESS,
      "where sg.guardian_id = p_target_id and sg.academy_id = p_academy_id and sg.verified_at is not null;",
      "where false;",
    ),
  ],
  [
    "S152 revogar convite revela o id de outra academia",
    replaceInFunction(
      "S152",
      REVOKE_INV,
      "if not found or not private.is_academy_member(v_inv.academy_id) then",
      "if not found then",
    ),
  ],
  [
    "S153 conferir vínculo revela o aluno de outra academia",
    replaceInFunction(
      "S153",
      VERIFY,
      "if not found or not private.is_academy_member(v_academy) then",
      "if not found then",
    ),
  ],
  [
    "S154 frequência aceita período antigo",
    replaceInFunction("S154", P_ATTENDANCE, " or p_from < v_today - 91", ""),
  ],
  [
    "S155 frequência aceita fim no futuro",
    replaceInFunction("S155", P_ATTENDANCE, " or p_to > v_today + 1", ""),
  ],
  [
    "S156 lista de certificados com graduação anulada",
    replaceInFunction("S156", P_CERTS, "\n      and g.voided_at is null", ""),
  ],
  [
    "S157 PDF do certificado de graduação anulada",
    replaceInFunction("S157", P_SNAPSHOT, " and g.voided_at is null;", ";"),
  ],
  [
    "S158 logo do certificado de graduação anulada",
    replaceInFunction("S158", LOGO, "\n      and g.voided_at is null", ""),
  ],
  [
    "S159 aluno sem conta ligada (só o e-mail) decide sobre si",
    replaceInFunction(
      "S159",
      OWN_STUDENT,
      "or (s.email is not null and s.email = private.current_user_email())",
      "or false",
    ),
  ],
  [
    "S160 professor pai sem conta ligada decide sobre o filho",
    replaceInFunction(
      "S160",
      OWN_STUDENT,
      "or (g.email is not null and g.email = private.current_user_email())",
      "or false",
    ),
  ],
  [
    "S161 convite sem a validade na resposta",
    replaceInFunction(
      "S161",
      CREATE_INV,
      "return query select v_id, v_token, v_expires;",
      "return query select v_id, v_token, null::timestamptz;",
    ),
  ],
  ["S162 sem o índice da policy do logo", "drop index public.certificates_logo_path_idx;"],
  [
    "S163 e-mail e conta do aluno trocados juntos desligam a conta nova",
    replaceInFunction(
      "S163",
      STUDENT_EMAIL,
      "if new.profile_id is not distinct from old.profile_id then",
      "if true then",
    ),
  ],
  [
    "S164 e-mail e conta do responsável trocados juntos desligam a conta nova",
    replaceInFunction(
      "S164",
      GUARDIAN_EMAIL,
      "if new.profile_id is not distinct from old.profile_id then",
      "if true then",
    ),
  ],
];

// Sprint 07b (arquivos 01 e 31, S165 em diante): site público, formulário, CRM, quarentena,
// anonimização, auditoria mascarada, Storage do logo e isolamento.
const SITE = "public.public_site(text)";
const SUBMIT = "public.submit_public_lead(text, jsonb, text, text)";
const LEAD_FIELDS =
  "private.lead_check_fields(text, text, text, boolean, text, integer, text, text, boolean)";
const LEAD_FOR_UPDATE = "private.lead_for_update(uuid)";
const LEAD_WORKABLE = "private.lead_require_workable(public.leads)";
const LEAD_STAGE = "public.update_lead_stage(uuid, text, date, uuid, text)";
const LEAD_EVENT = "public.add_lead_event(uuid, text, text, text, text)";
// Desde a 000500 (correções de UX), com os 5 parâmetros do responsável.
const LEAD_CONVERT =
  "public.convert_lead_to_student(uuid, text, date, text, text, public.student_status, date, public.belt_color, smallint, text, text, text, text, public.guardian_relationship, boolean)";
const LEAD_DELETE = "public.delete_lead(uuid)";
const ANONYMIZE = "public.anonymize_stale_leads(timestamptz)";
const PUBLISH = "public.set_site_published(uuid, boolean)";
const SHOW_ON_SITE = "public.set_class_show_on_site(uuid, boolean)";
const PLATFORM_SITE =
  "public.platform_save_academy_site(text, text, text, text, text, text, text, text, text)";
const MASKED = "private.audit_row_masked()";
const UNSAFE = "private.has_unsafe_text(text, boolean)";

const CRM_SITE = [
  ["S165 anon executa submit_public_lead", `grant execute on function ${SUBMIT} to anon;`],
  [
    "S166 anon perde o public_site (revoke em massa sem o grant)",
    `revoke execute on function ${SITE} from anon;`,
  ],
  [
    "S167 authenticated lê public_rate_limits",
    "grant select on public.public_rate_limits to authenticated;",
  ],
  [
    "S168 professor lê os leads",
    "alter policy leads_select on public.leads using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));",
  ],
  [
    "S169 site mostra o professor da turma",
    replaceInFunction(
      "S169",
      SITE,
      "'max_age', c.max_age,",
      "'max_age', c.max_age, 'teacher', (select i.full_name from public.instructors i where i.id = c.default_instructor_id),",
    ),
  ],
  [
    "S170 site mostra turma não marcada",
    replaceInFunction(
      "S170",
      SITE,
      "where c.academy_id = a.id and c.show_on_site and c.archived_at is null",
      "where c.academy_id = a.id and c.archived_at is null",
    ),
  ],
  [
    "S171 site mostra turma arquivada",
    replaceInFunction(
      "S171",
      SITE,
      "where c.academy_id = a.id and c.show_on_site and c.archived_at is null",
      "where c.academy_id = a.id and c.show_on_site",
    ),
  ],
  [
    "S172 site despublicado continua no ar",
    replaceInFunction(
      "S172",
      SITE,
      "and a.slug = p_slug and a.status = 'active' and s.published;",
      "and a.slug = p_slug and a.status = 'active';",
    ),
  ],
  [
    "S173 site de academia suspensa no ar",
    replaceInFunction(
      "S173",
      SITE,
      "and a.slug = p_slug and a.status = 'active' and s.published;",
      "and a.slug = p_slug and s.published;",
    ),
  ],
  ["S174 site mostra horário desativado", replaceInFunction("S174", SITE, " and cs.active", "")],
  [
    "S175 site devolve o telefone da academia (lista aberta)",
    replaceInFunction("S175", SITE, "'state', st.state,", "'state', st.state, 'phone', st.phone,"),
  ],
  [
    "S176 limite por IP de 6 em 10 minutos",
    replaceInFunction(
      "S176",
      SUBMIT,
      "if v_recent >= 5 or v_daily >= 20 then",
      "if v_recent >= 6 or v_daily >= 20 then",
    ),
  ],
  [
    "S177 sem o limite de 20 por dia",
    replaceInFunction(
      "S177",
      SUBMIT,
      "if v_recent >= 5 or v_daily >= 20 then",
      "if v_recent >= 5 then",
    ),
  ],
  [
    "S178 janelas vencidas não são apagadas",
    replaceInFunction(
      "S178",
      SUBMIT,
      "delete from public.public_rate_limits r where r.window_start < v_now - interval '25 hours';",
      "",
    ),
  ],
  [
    "S179 repetição sobrescreve o nome do lead",
    replaceInFunction(
      "S179",
      SUBMIT,
      "values (v_academy, v_dup, 'site_request', v_message, v_for_minor, v_age, v_class, v_period);",
      "values (v_academy, v_dup, 'site_request', v_message, v_for_minor, v_age, v_class, v_period);\n        update public.leads set full_name = v_name where id = v_dup;",
    ),
  ],
  [
    "S180 sem deduplicação (repetição vira lead novo)",
    replaceInFunction("S180", SUBMIT, "if v_dup is not null then", "if false then"),
  ],
  [
    "S181 sem quarentena acima de 200 por dia",
    replaceInFunction(
      "S181",
      SUBMIT,
      "'site', 'new', v_consent, v_now, v_flood, v_now, null);",
      "'site', 'new', v_consent, v_now, false, v_now, null);",
    ),
  ],
  [
    "S182 quarentena sem o teto de 500",
    replaceInFunction("S182", SUBMIT, "offset 499);", "offset 4999);"),
  ],
  [
    "S183 quarentena velha não é apagada",
    replaceInFunction(
      "S183",
      SUBMIT,
      "delete from public.leads l where l.academy_id = v_academy and l.suspected_spam and l.created_at < v_now - interval '7 days';",
      "",
    ),
  ],
  [
    "S184 site aceita o IP em claro",
    replaceInFunction(
      "S184",
      SUBMIT,
      "if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then",
      "if p_ip_hash is null then",
    ),
  ],
  [
    "S185 site grava sem o aceite",
    replaceInFunction(
      "S185",
      SUBMIT,
      "if v_consent is null or not (v_consent = any (private.site_consent_versions())) then",
      "if false then",
    ),
  ],
  [
    "S186 site aceita turma fora do site",
    replaceInFunction(
      "S186",
      SUBMIT,
      "c.academy_id = v_academy and c.show_on_site and c.archived_at is null",
      "c.academy_id = v_academy and c.archived_at is null",
    ),
  ],
  [
    "S187 site de academia despublicada recebe pedido",
    replaceInFunction(
      "S187",
      SUBMIT,
      "a.slug = p_slug and a.status = 'active' and s.published;",
      "a.slug = p_slug and a.status = 'active';",
    ),
  ],
  [
    'S188 "para mim" com menos de 18 passa na função',
    replaceInFunction(
      "S188",
      LEAD_FIELDS,
      "if not p_for_minor and p_age is not null and p_age < 18 then raise exception 'lead_minor_self'; end if;",
      "",
    ),
  ],
  ["S189 sem o CHECK do menor", "alter table public.leads drop constraint leads_minor;"],
  [
    "S190 leads e histórico auditados sem máscara",
    "drop trigger leads_audit on public.leads;\ncreate trigger leads_audit after insert or update or delete on public.leads for each row execute function private.audit_row();",
  ],
  [
    "S191 máscara só no antes",
    replaceInFunction(
      "S191",
      MASKED,
      "v_new := jsonb_set(v_new, array[v_col], to_jsonb(case when v_changed then 'alterado' else 'oculto' end));",
      "null;",
    ),
  ],
  ["S192 histórico do lead mutável", "drop trigger lead_events_guard on public.lead_events;"],
  [
    "S193 perdido converte",
    replaceInFunction(
      "S193",
      LEAD_CONVERT,
      "if v_lead.stage = 'lost' then raise exception 'lead_not_open'; end if;",
      "",
    ),
  ],
  [
    "S194 funil volta de etapa",
    replaceInFunction(
      "S194",
      LEAD_STAGE,
      "private.lead_stage_rank(p_stage) < private.lead_stage_rank(v_from)",
      "false",
    ),
  ],
  [
    "S195 perdido sem motivo na função",
    replaceInFunction(
      "S195",
      LEAD_STAGE,
      "if p_stage = 'lost' and (p_lost_reason is null\n     or p_lost_reason not in ('price', 'schedule', 'distance', 'no_response', 'other')) then",
      "if false then",
    ),
  ],
  [
    "S196 aula experimental no passado",
    replaceInFunction(
      "S196",
      LEAD_STAGE,
      "if p_trial_on < private.today_in(v_lead.academy_id) then raise exception 'lead_trial_date_past'; end if;",
      "",
    ),
  ],
  [
    "S197 professor move lead",
    replaceInFunction(
      "S197",
      LEAD_STAGE,
      "private.require_role(v_lead.academy_id, array['owner', 'admin']::public.academy_role[])",
      "private.require_role(v_lead.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[])",
    ),
  ],
  [
    "S198 admin exclui lead",
    replaceInFunction(
      "S198",
      LEAD_DELETE,
      "array['owner']::public.academy_role[]",
      "array['owner', 'admin']::public.academy_role[]",
    ),
  ],
  [
    "S199 admin publica o site",
    replaceInFunction(
      "S199",
      PUBLISH,
      "array['owner']::public.academy_role[]",
      "array['owner', 'admin']::public.academy_role[]",
    ),
  ],
  [
    "S200 despublicar sem quem",
    replaceInFunction(
      "S200",
      PUBLISH,
      "unpublished_at = now(), unpublished_by = (select auth.uid())",
      "unpublished_at = now()",
    ),
  ],
  [
    "S201 lead de outra academia responde forbidden (revela o UUID)",
    replaceInFunction(
      "S201",
      LEAD_FOR_UPDATE,
      "if not found or not private.is_academy_member(v_lead.academy_id) then",
      "if not found then",
    ),
  ],
  [
    "S202 lead em quarentena é trabalhado",
    replaceInFunction(
      "S202",
      LEAD_WORKABLE,
      "if p_lead.suspected_spam then raise exception 'lead_in_quarantine'; end if;",
      "",
    ),
  ],
  [
    "S203 contato não leva o lead novo a contatado",
    replaceInFunction(
      "S203",
      LEAD_EVENT,
      "if p_kind = 'contact_attempt' and v_lead.stage = 'new' then",
      "if false then",
    ),
  ],
  [
    "S204 anonimização no fuso UTC",
    replaceInFunction("S204", ANONYMIZE, "private.academy_timezone(l.academy_id)", "'UTC'"),
  ],
  [
    "S205 anonimização mantém as notas",
    replaceInFunction(
      "S205",
      ANONYMIZE,
      "where e.lead_id = any (v_ids) and (e.note is not null or e.outcome is not null);",
      "where false;",
    ),
  ],
  [
    "S206 anonimização executável pela equipe",
    `grant execute on function ${ANONYMIZE} to authenticated;`,
  ],
  ["S207 authenticated executa public_site", `grant execute on function ${SITE} to authenticated;`],
  [
    "S208 dono edita o conteúdo do site",
    replaceInFunction(
      "S208",
      PLATFORM_SITE,
      "if not private.is_platform_admin() then raise exception 'forbidden'; end if;",
      "",
    ),
  ],
  [
    "S209 turma arquivada vai para o site",
    replaceInFunction(
      "S209",
      SHOW_ON_SITE,
      "if p_show and v_class.archived_at is not null then raise exception 'class_archived'; end if;",
      "",
    ),
  ],
  [
    "S210 anon lista o site-assets",
    "create policy site_assets_anon_list on storage.objects for select to anon using (bucket_id = 'site-assets');",
  ],
  [
    "S211 qualquer conta envia logo",
    "alter policy site_assets_platform_insert on storage.objects with check (bucket_id = 'site-assets');",
  ],
  [
    "S212 conteúdo do site legível por qualquer conta",
    "alter policy academy_sites_select on public.academy_sites using (true);",
  ],
  [
    "S213 FK simples (sem academy_id) no aluno convertido",
    `alter table public.leads drop constraint leads_academy_id_converted_student_id_fkey;
alter table public.leads add constraint leads_converted_student_id_fkey foreign key (converted_student_id) references public.students (id);`,
  ],
  // Correções da revisão (migration 20261227000400, arquivo 32): enchente, prefixo largo,
  // deduplicação, versões do consentimento, caracteres de controle, conversão e funil.
  [
    "S214 enchente apaga o pedido em quarentena mais novo",
    replaceInFunction(
      "S214",
      SUBMIT,
      "order by q.created_at desc, q.id desc",
      "order by q.created_at asc, q.id asc",
    ),
  ],
  [
    "S215 quarentena cheia descarta o pedido novo",
    replaceInFunction(
      "S215",
      SUBMIT,
      "    delete from public.leads l\n    where l.id in (select q.id",
      "    if (select count(*) from public.leads q2 where q2.academy_id = v_academy and q2.suspected_spam) >= 500 then return; end if;\n    delete from public.leads l\n    where false and l.id in (select q.id",
    ),
  ],
  [
    "S216 limpeza de 7 dias apaga a quarentena de todas as academias",
    replaceInFunction(
      "S216",
      SUBMIT,
      "where l.academy_id = v_academy and l.suspected_spam and l.created_at < v_now - interval '7 days'",
      "where l.suspected_spam and l.created_at < v_now - interval '7 days'",
    ),
  ],
  [
    "S217 INSERT de lead em quarentena auditado",
    replaceInFunction(
      "S217",
      MASKED,
      "if (tg_op = 'INSERT' and coalesce((v_new ->> 'suspected_spam')::boolean, false))",
      "if (false)",
    ),
  ],
  [
    "S218 DELETE de lead em quarentena auditado",
    replaceInFunction(
      "S218",
      MASKED,
      "or (tg_op = 'DELETE' and coalesce((v_old ->> 'suspected_spam')::boolean, false)) then",
      "or false then",
    ),
  ],
  [
    "S219 prefixo largo sem o teto de 60",
    replaceInFunction("S219", SUBMIT, "if v_wide_daily >= 60 then", "if v_wide_daily >= 600 then"),
  ],
  [
    "S220 prefixo largo em claro aceito",
    replaceInFunction(
      "S220",
      SUBMIT,
      "if p_ip_wide_hash is not null and p_ip_wide_hash !~ '^[0-9a-f]{64}$' then",
      "if false then",
    ),
  ],
  [
    "S221 deduplicação considera a quarentena",
    replaceInFunction(
      "S221",
      SUBMIT,
      "l.anonymized_at is null and not l.suspected_spam",
      "l.anonymized_at is null",
    ),
  ],
  [
    "S222 deduplicação durante a enchente",
    replaceInFunction("S222", SUBMIT, "if not v_flood then", "if true then"),
  ],
  [
    "S223 deduplicação ignora o filho",
    replaceInFunction(
      "S223",
      SUBMIT,
      "and lower(l.participant_first_name) is not distinct from lower(v_first_name)",
      "",
    ),
  ],
  [
    "S224 evento do novo pedido sem os campos não pessoais",
    replaceInFunction(
      "S224",
      SUBMIT,
      "values (v_academy, v_dup, 'site_request', v_message, v_for_minor, v_age, v_class, v_period);",
      "values (v_academy, v_dup, 'site_request', v_message, null, null, null, null);",
    ),
  ],
  [
    "S225 sem o teto de 3 eventos por lead",
    replaceInFunction("S225", SUBMIT, "if v_dup_requests < 3 then", "if true then"),
  ],
  [
    "S226 consentimento de qualquer versão",
    replaceInFunction(
      "S226",
      SUBMIT,
      "not (v_consent = any (private.site_consent_versions()))",
      "char_length(v_consent) > 40",
    ),
  ],
  [
    "S227 versão antiga do consentimento na lista",
    replaceInFunction(
      "S227",
      "private.site_consent_versions()",
      "array['2026-12-site-provisorio', '2026-12-site-provisorio-2']",
      "array['2026-12-site-provisorio', '2026-12-site-provisorio-2', 'v-site']",
    ),
  ],
  [
    "S228 nome do lead aceita caractere de direção",
    replaceInFunction(
      "S228",
      LEAD_FIELDS,
      "or private.has_unsafe_text(p_full_name, false) then",
      "then",
    ),
  ],
  [
    "S229 filtro sem os caracteres de direção",
    replaceInFunction("S229", UNSAFE, "[[:cntrl:]\\u202A-\\u202E\\u2066-\\u2069]", "[[:cntrl:]]"),
  ],
  [
    "S230 campo de várias linhas recusa a quebra de linha",
    replaceInFunction("S230", UNSAFE, "when p_multiline then", "when false then"),
  ],
  [
    "S231 nota aceita caractere de controle",
    replaceInFunction(
      "S231",
      LEAD_EVENT,
      "if private.has_unsafe_text(v_note, true) then raise exception 'lead_invalid_payload'; end if;",
      "",
    ),
  ],
  [
    "S232 chamada do site aceita caractere de direção",
    replaceInFunction(
      "S232",
      PLATFORM_SITE,
      "or private.has_unsafe_text(v_headline, false) then",
      "then",
    ),
  ],
  [
    "S233 conversão sem conferir o nome",
    replaceInFunction(
      "S233",
      LEAD_CONVERT,
      "raise exception 'lead_conversion_invalid_name';",
      "null;",
    ),
  ],
  [
    "S234 conversão sem conferir o e-mail",
    replaceInFunction(
      "S234",
      LEAD_CONVERT,
      "raise exception 'lead_conversion_invalid_email';",
      "null;",
    ),
  ],
  [
    "S235 lost para contacted mantém a aula experimental",
    replaceInFunction(
      "S235",
      LEAD_STAGE,
      "when v_from = 'lost' then null else trial_on end",
      "else trial_on end",
    ),
  ],
  [
    "S236 reagendar igual grava evento repetido",
    replaceInFunction(
      "S236",
      LEAD_STAGE,
      "and v_lead.trial_on is not distinct from p_trial_on",
      "and false",
    ),
  ],
  [
    "S237 authenticated executa submit_public_lead",
    `grant execute on function ${SUBMIT} to authenticated;`,
  ],
  // Correções de UX (migration 000500, pgTAP 33): "Virou aluno" de criança com o responsável.
  [
    "S238 criança converte sem responsável",
    replaceInFunction(
      "S238",
      LEAD_CONVERT,
      "raise exception 'lead_conversion_guardian_required';",
      "null;",
    ),
  ],
  [
    "S239 conversão da criança não cria o responsável",
    replaceInFunction(
      "S239",
      LEAD_CONVERT,
      "perform public.create_and_link_guardian(v_student, v_g_name, v_g_email, v_g_phone,\n                                            p_guardian_relationship, coalesce(p_guardian_is_legal, true));",
      "null;",
    ),
  ],
  [
    "S240 responsável não é legal por padrão",
    replaceInFunction(
      "S240",
      LEAD_CONVERT,
      "coalesce(p_guardian_is_legal, true)",
      "coalesce(p_guardian_is_legal, false)",
    ),
  ],
  [
    "S241 criança ativa sem o caminho Experimental",
    replaceInFunction("S241", LEAD_CONVERT, "v_initial := 'experimental';", "null;"),
  ],
  [
    "S242 conversão aceita o professor",
    replaceInFunction(
      "S242",
      LEAD_CONVERT,
      "array['owner', 'admin']::public.academy_role[]",
      "array['owner', 'admin', 'instructor']::public.academy_role[]",
    ),
  ],
  ["S243 anon executa a conversão", `grant execute on function ${LEAD_CONVERT} to anon;`],
  [
    "S244 telefone do responsável sem conferir",
    replaceInFunction(
      "S244",
      LEAD_CONVERT,
      "if v_g_phone is not null and v_g_phone !~ '^[0-9]{10,13}$' then",
      "if false then",
    ),
  ],
  [
    "S245 adulto ganha responsável",
    replaceInFunction(
      "S245",
      LEAD_CONVERT,
      "  if v_lead.for_minor then\n    perform public.create_and_link_guardian(",
      "  if true then\n    perform public.create_and_link_guardian(",
    ),
  ],
  [
    "S246 vínculo sem responsável legal ativa a criança",
    replaceInFunction(
      "S246",
      LEAD_CONVERT,
      "perform public.change_student_status(v_student, p_status, 'Cadastro');",
      "update public.students set status = p_status where id = v_student;",
    ),
  ],
];

// Sprint 08a (arquivos 01, 34, 35 e 37, S247 a S347): avisos e resultados; S301 em diante, as
// correções das revisões (20261228000400). Acessos, os sinais e as bordas
// dos prazos, deduplicação e episódio, fechamento com evidência, silêncio, dispensa, papéis (tabela 6)
// e o filtro do professor, contato (menor, "não quer mensagens"), trava de 10 minutos, configurações,
// guarda de 13 meses e os 8 indicadores com a lista de prova.
// A versão em vigor do núcleo é a de 20261228000400 (lista em memória; p_light; revisões).
const CORE = "private.refresh_alerts_core(uuid, date, timestamptz, boolean, boolean)";
const ACTIONS = [
  ["S247 alerts com SELECT direto", "grant select on public.alerts to authenticated;"],
  [
    "S248 escrita direta no histórico do aviso",
    "grant insert on public.alert_events to authenticated;",
  ],
  [
    "S249 anon lista avisos",
    "grant execute on function public.list_alerts(uuid, text, uuid, boolean, integer, integer) to anon;",
  ],
  [
    "S250 experimental gera aviso de ausência",
    replaceInFunction(
      "S250",
      CORE,
      "where s.academy_id = p_academy_id and s.status = 'active' and s.archived_at is null",
      "where s.academy_id = p_academy_id and s.status in ('active', 'experimental') and s.archived_at is null",
    ),
  ],
  [
    "S251 ausência conta aula cancelada",
    replaceInFunction(
      "S251",
      CORE,
      "and cs.status <> 'cancelled' and cs.session_date <= p_today",
      "and cs.session_date <= p_today",
    ),
  ],
  [
    "S252 falta conta como presença",
    replaceInFunction(
      "S252",
      CORE,
      "where a.academy_id = p_academy_id and cs.academy_id = p_academy_id and a.status = 'present'",
      "where a.academy_id = p_academy_id and cs.academy_id = p_academy_id and a.status in ('present', 'absent')",
    ),
  ],
  [
    "S253 aviso leve só depois do prazo (> no lugar de >=)",
    replaceInFunction(
      "S253",
      CORE,
      "where d.days >= v_s.absence_short_days",
      "where d.days > v_s.absence_short_days",
    ),
  ],
  [
    "S254 possível abandono só depois do prazo",
    replaceInFunction(
      "S254",
      CORE,
      "select case when d.days >= v_s.absence_long_days",
      "select case when d.days > v_s.absence_long_days",
    ),
  ],
  [
    "S255 o leve não vira possível abandono",
    replaceInFunction(
      "S255",
      CORE,
      "then 'absence_long'\n                when a2.kind",
      "then 'absence_short'\n                when a2.kind",
    ),
  ],
  [
    "S256 chave da ausência sem o episódio",
    replaceInFunction(
      "S256",
      CORE,
      "'absence:' || s.id || ':' || to_char(s.ref_on, 'YYYY-MM-DD'),",
      "'absence:' || s.id,",
    ),
  ],
  [
    "S257 abertura sem on conflict",
    replaceInFunction("S257", CORE, "on conflict (academy_id, dedupe_key) do nothing", ""),
  ],
  [
    "S258 fatura cancelada abre aviso",
    replaceInFunction(
      "S258",
      CORE,
      "where i.academy_id = p_academy_id and i.status in ('open', 'partial')",
      "where i.academy_id = p_academy_id and i.status in ('open', 'partial', 'cancelled')",
    ),
  ],
  [
    "S259 lead em quarentena abre aviso",
    replaceInFunction(
      "S259",
      CORE,
      "where l.academy_id = p_academy_id and l.stage = 'new' and not l.suspected_spam",
      "where l.academy_id = p_academy_id and l.stage = 'new'",
    ),
  ],
  [
    "S260 turma com menos de 4 aulas",
    replaceInFunction("S260", CORE, "st.sessions >= 4", "st.sessions >= 3"),
  ],
  [
    "S261 certificado pendente sem o prazo",
    replaceInFunction(
      "S261",
      CORE,
      "and g.graduated_on <= p_today - v_s.certificate_pending_days",
      "and true",
    ),
  ],
  [
    "S262 certificado emitido não fecha o aviso",
    replaceInFunction(
      "S262",
      CORE,
      "and not exists (select 1 from public.certificates c where c.graduation_id = g.id and c.revoked_at is null)",
      "and true",
    ),
  ],
  [
    "S263 fechamento com ação não vira done",
    replaceInFunction(
      "S263",
      "private.close_alert(uuid, text, jsonb, boolean, timestamptz)",
      "when v_acted then 'done'",
      "when false then 'done'",
    ),
  ],
  [
    "S264 dispensado reabre",
    replaceInFunction(
      "S264",
      CORE,
      "and a.status in ('done', 'resolved', 'expired')",
      "and a.status in ('done', 'resolved', 'expired', 'dismissed')",
    ),
  ],
  [
    "S265 silêncio não volta na data",
    replaceInFunction(
      "S265",
      CORE,
      "a.status = 'snoozed' and a.snoozed_until <= p_today",
      "a.status = 'snoozed' and a.snoozed_until < p_today",
    ),
  ],
  [
    "S266 professor vê a ausência de todos",
    replaceInFunction(
      "S266",
      "private.alert_in_scope(text, uuid, public.academy_role, text[], uuid, date)",
      "(p_role <> 'instructor' or",
      "(true or",
    ),
  ],
  [
    "S267 matrícula encerrada conta para o professor",
    replaceInFunction(
      "S267",
      "private.alert_in_scope(text, uuid, public.academy_role, text[], uuid, date)",
      "(e.ends_on is null or e.ends_on >= p_today)",
      "true",
    ),
  ],
  [
    "S268 admin vê pronto para avaliação",
    replaceInFunction(
      "S268",
      "private.alert_kinds_for(public.academy_role, boolean)",
      "when p_role = 'admin' then array['absence_short',",
      "when p_role = 'admin' then array['graduation_ready', 'absence_short',",
    ),
  ],
  [
    "S269 financeiro vê ausência",
    replaceInFunction(
      "S269",
      "private.alert_kinds_for(public.academy_role, boolean)",
      "when p_role = 'financial' then array['invoice_overdue']",
      "when p_role = 'financial' then array['invoice_overdue', 'absence_short']",
    ),
  ],
  [
    "S270 professor sem a marca vê pronto para avaliação",
    replaceInFunction(
      "S270",
      "private.alert_kinds_for(public.academy_role, boolean)",
      "when p_role = 'instructor' then array['absence_short', 'absence_long', 'certificate_pending']",
      "when p_role = 'instructor' then array['absence_short', 'absence_long', 'certificate_pending', 'graduation_ready']",
    ),
  ],
  [
    "S271 ação em aviso fechado",
    replaceInFunction(
      "S271",
      "public.act_on_alert(uuid, uuid, text, text, text)",
      "if v_alert.status not in ('open', 'snoozed') then raise exception 'alert_closed'; end if;",
      "",
    ),
  ],
  [
    "S272 ação sem conferir o escopo do papel",
    replaceInFunction(
      "S272",
      "public.act_on_alert(uuid, uuid, text, text, text)",
      "if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;",
      "",
    ),
  ],
  [
    'S273 dispensa "outro" sem nota',
    replaceInFunction(
      "S273",
      "public.dismiss_alert(uuid, uuid, text, text)",
      "or (p_reason = 'other' and v_note is null)",
      "",
    ),
  ],
  [
    "S274 silêncio de 31 dias",
    replaceInFunction(
      "S274",
      "public.snooze_alert(uuid, uuid, date)",
      "p_until > v_today + 30",
      "p_until > v_today + 31",
    ),
  ],
  [
    "S275 aviso de outra academia não se esconde (leitura e escrita)",
    // Desde a revisão (SEG-B1, BD-B9): a academia da URL antes da trava. Sem ela nas duas buscas.
    [
      replaceInFunction(
        "S275a",
        "private.alert_row(uuid, uuid, boolean)",
        "select * into v_alert from public.alerts a where a.id = p_alert_id and a.academy_id = p_academy_id;",
        "select * into v_alert from public.alerts a where a.id = p_alert_id;",
      ),
      replaceInFunction(
        "S275b",
        "private.alert_row(uuid, uuid, boolean)",
        "select * into v_alert from public.alerts a where a.id = p_alert_id and a.academy_id = p_academy_id for update;",
        "select * into v_alert from public.alerts a where a.id = p_alert_id for update;",
      ),
    ].join("\n"),
  ],
  [
    "S276 prazo leve maior que o de abandono passa",
    replaceInFunction(
      "S276",
      "public.save_alert_settings(uuid, jsonb)",
      "     >= coalesce((v_new ->> 'absence_long_days')::integer, v_cur.absence_long_days) then",
      "     >= 1000 then",
    ),
  ],
  [
    "S277 admin configura os avisos",
    replaceInFunction(
      "S277",
      "public.save_alert_settings(uuid, jsonb)",
      "array['owner']::public.academy_role[]",
      "array['owner', 'admin']::public.academy_role[]",
    ),
  ],
  [
    "S278 modelo não sobe a versão",
    replaceInFunction(
      "S278",
      "public.save_message_template(uuid, text, text)",
      "version = public.message_templates.version + 1",
      "version = public.message_templates.version",
    ),
  ],
  [
    'S279 financeiro marca "não quer mensagens"',
    replaceInFunction(
      "S279",
      "public.set_contact_opt_out(text, uuid, boolean)",
      "array['owner', 'admin']::public.academy_role[]",
      "array['owner', 'admin', 'financial']::public.academy_role[]",
    ),
  ],
  [
    "S280 mensagem do menor vai a ele",
    // Desde a revisão (BD-M2) o contato sai da visão private.alert_list (o texto do pg_get_viewdef).
    replaceInView(
      "S280",
      "private.alert_list",
      "WHEN (NOT private.is_minor_on(s.birth_date, t.today)) THEN",
      "WHEN true THEN",
    ),
  ],
  [
    'S281 "não quer mensagens" ignorado',
    // Sem quebra de linha nos trechos: a migration pode estar com CRLF na cópia de trabalho.
    replaceInView(
      "S281",
      "private.alert_list",
      "'whatsapp_allowed', ((NOT s.contact_opt_out) AND (s.phone IS NOT NULL))",
      "'whatsapp_allowed', (s.phone IS NOT NULL)",
    ),
  ],
  [
    "S282 responsável não legal recebe",
    replaceInView(
      "S282",
      "private.alert_list",
      "AND (sg.student_id = s.id) AND sg.is_legal_guardian)",
      "AND (sg.student_id = s.id))",
    ),
  ],
  [
    "S283 limpeza sem os 13 meses",
    replaceInFunction(
      "S283",
      "public.purge_old_alerts()",
      "a.closed_at < now() - interval '13 months'",
      "a.closed_at < now()",
    ),
  ],
  ["S284 histórico do aviso mutável", "drop trigger alert_events_guard on public.alert_events;"],
  [
    "S285 sem a trava de 10 minutos",
    replaceInFunction(
      "S285",
      "public.refresh_academy_alerts(uuid, boolean)",
      "interval '10 minutes'",
      "interval '0 minutes'",
    ),
  ],
  [
    "S286 qualquer papel força a atualização",
    replaceInFunction(
      "S286",
      "public.refresh_academy_alerts(uuid, boolean)",
      "if v_force and v_role <> 'owner' then raise exception 'forbidden'; end if;",
      "",
    ),
  ],
  [
    "S287 configuração sem filtro de academia",
    "alter policy alert_settings_select on public.alert_settings using (true);",
  ],
  [
    "S288 frequência dos resultados conta a justificada",
    replaceInFunction(
      "S288",
      "private.results_rows(uuid, date, date, timestamptz)",
      "and cs.session_date between p_month and v_end and a.status in ('present', 'absent');",
      "and cs.session_date between p_month and v_end;",
    ),
  ],
  [
    "S289 inadimplência conta a fatura cancelada",
    replaceInFunction(
      "S289",
      "private.results_rows(uuid, date, date, timestamptz)",
      "i.competence = p_month and i.status <> 'cancelled'",
      "i.competence = p_month",
    ),
  ],
  [
    "S290 conversão conta quem só virou experimental",
    replaceInFunction(
      "S290",
      "private.results_rows(uuid, date, date, timestamptz)",
      "where e.student_id = l.converted_student_id and e.to_status = 'active'",
      "where e.student_id = l.converted_student_id",
    ),
  ],
  [
    "S291 situação num instante inclui a mudança daquele instante",
    replaceInFunction(
      "S291",
      "private.student_status_at(public.students, timestamptz)",
      "e.changed_at < p_at",
      "e.changed_at <= p_at",
    ),
  ],
  [
    "S292 reengajamento em 3 dias",
    replaceInFunction(
      "S292",
      "private.results_rows(uuid, date, date, timestamptz)",
      "cs.session_date between f.acted_on and least(f.acted_on + 14, p_today)) as returned",
      "cs.session_date between f.acted_on and least(f.acted_on + 3, p_today)) as returned",
    ),
  ],
  [
    "S293 recebido após lembrete conta o estorno",
    replaceInFunction(
      "S293",
      "private.results_rows(uuid, date, date, timestamptz)",
      "and p.reversed_at is null\n      and p.paid_on between f.acted_on",
      "\n      and p.paid_on between f.acted_on",
    ),
  ],
  [
    "S294 avaliações contam a anulada",
    replaceInFunction(
      "S294",
      "private.results_rows(uuid, date, date, timestamptz)",
      "where g.academy_id = p_academy_id and g.voided_at is null and g.kind <> 'starting_point'",
      "where g.academy_id = p_academy_id and g.kind <> 'starting_point'",
    ),
  ],
  [
    "S295 professor vê os resultados",
    replaceInFunction(
      "S295",
      "public.academy_results(uuid, date)",
      "array['owner', 'admin']::public.academy_role[]",
      "array['owner', 'admin', 'instructor']::public.academy_role[]",
    ),
  ],
  [
    "S296 frequência dos resultados sem filtro de academia",
    replaceInFunction(
      "S296",
      "private.results_rows(uuid, date, date, timestamptz)",
      "where cs.academy_id = p_academy_id and a.academy_id = p_academy_id and cs.status = 'closed'",
      "where cs.status = 'closed'",
    ),
  ],
  [
    "S297 resultados de mês futuro",
    replaceInFunction(
      "S297",
      "private.results_check_month(uuid, date)",
      "     or p_month > date_trunc('month', private.today_in(p_academy_id))::date then",
      " then",
    ),
  ],
  [
    "S298 pronto para avaliação sem o cálculo da Sprint 04",
    replaceInFunction("S298", CORE, "where e.situation = 'ready'", "where e.situation is not null"),
  ],
  [
    "S299 get_alert sem conferir o escopo",
    replaceInFunction(
      "S299",
      "public.get_alert(uuid, uuid)",
      "if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;",
      "",
    ),
  ],
  [
    "S300 alert_history sem conferir o escopo",
    replaceInFunction(
      "S300",
      "public.alert_history(uuid, uuid)",
      "if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;",
      "",
    ),
  ],
  // Correções das revisões (migration 20261228000400; arquivo 37_actions_review e os anteriores).
  [
    "S301 leve dispensado não volta na escalada",
    replaceInFunction(
      "S301",
      CORE,
      "or (a2.status = 'dismissed' and a2.kind = 'absence_short' and c.kind = 'absence_long' and c.can_open)",
      "or false",
    ),
  ],
  [
    "S302 silenciado que sobe de nível não acorda",
    [
      replaceInFunction(
        "S302a",
        CORE,
        "status = case when v.escalated then 'open' else a.status end,",
        "status = case when v.escalated and a.status = 'dismissed' then 'open' else a.status end,",
      ),
      replaceInFunction(
        "S302b",
        CORE,
        "snoozed_until = case when v.escalated then null else a.snoozed_until end,",
        "snoozed_until = case when v.escalated and a.status = 'dismissed' then null else a.snoozed_until end,",
      ),
    ].join("\n"),
  ],
  [
    "S303 reabertura da escalada sem evento",
    replaceInFunction(
      "S303",
      CORE,
      "from changed ch where ch.escalated and ch.old_status = 'dismissed'",
      "from changed ch where false",
    ),
  ],
  [
    "S304 chave da turma sem o episódio",
    replaceInFunction(
      "S304",
      CORE,
      "coalesce(cur.dedupe_key, 'class_low_attendance:' || c.id || ':' || to_char(p_today, 'YYYY-MM-DD')),",
      "'class_low_attendance:' || c.id,",
    ),
  ],
  [
    "S305 turma dispensada nunca acaba o episódio",
    replaceInFunction(
      "S305",
      CORE,
      "and (c.archived_at is not null or (st.sessions >= 4 and st.rate >= v_s.class_low_rate));",
      "and false;",
    ),
  ],
  [
    "S306 ausência ignora a volta à ativa",
    replaceInFunction(
      "S306",
      CORE,
      "where e.student_id = s.id and e.to_status = 'active'",
      "where false and e.student_id = s.id and e.to_status = 'active'",
    ),
  ],
  [
    "S307 episódio anterior não fecha com a volta à ativa",
    replaceInFunction(
      "S307",
      CORE,
      "v_evidence := jsonb_build_object('type', 'student_status', 'id', v_text, 'status', 'active');",
      "v_reason := null;",
    ),
  ],
  [
    "S308 turma recupera com poucas aulas",
    replaceInFunction(
      "S308",
      CORE,
      "if v_sessions >= 4 and v_rate >= v_s.class_low_rate then",
      "if true then",
    ),
  ],
  [
    "S309 apagar o interessado deixa as notas do aviso",
    replaceInFunction(
      "S309",
      "public.delete_lead(uuid)",
      "perform private.purge_lead_alert_notes(array[v_lead.id]);",
      "",
    ),
  ],
  [
    "S310 anonimizar o interessado deixa as notas do aviso",
    replaceInFunction(
      "S310",
      "public.anonymize_stale_leads(timestamp with time zone)",
      "perform private.purge_lead_alert_notes(v_ids);",
      "",
    ),
  ],
  [
    "S311 exceção da guarda muda mais que a nota",
    replaceInFunction(
      "S311",
      "private.alert_events_guard()",
      "and (to_jsonb(new) - 'note') = (to_jsonb(old) - 'note') then",
      "then",
    ),
  ],
  [
    "S312 lista sem a ordem de urgência",
    replaceInFunction(
      "S312",
      "public.list_alerts(uuid, text, uuid, boolean, integer, integer)",
      "row_number() over (order by array_position(v_order, a.kind),",
      "row_number() over (order by",
    ),
  ],
  [
    "S313 lista ignora o limite",
    replaceInFunction(
      "S313",
      "public.list_alerts(uuid, text, uuid, boolean, integer, integer)",
      "limit v_limit offset v_offset",
      "",
    ),
  ],
  [
    "S314 lista sem o último contato",
    replaceInView("S314", "private.alert_list", "la.last_action", "NULL::jsonb AS last_action"),
  ],
  [
    "S315 matrícula futura conta para o professor",
    replaceInFunction(
      "S315",
      "private.alert_in_scope(text, uuid, public.academy_role, text[], uuid, date)",
      "and e.starts_on <= p_today",
      "",
    ),
  ],
  [
    "S316 força sem o limite de 1 minuto",
    replaceInFunction(
      "S316",
      "public.refresh_academy_alerts(uuid, boolean)",
      "(v_force and v_set.last_refreshed_at > now() - interval '1 minute')",
      "false",
    ),
  ],
  [
    "S317 falha da rodada não é registrada",
    replaceInFunction(
      "S317",
      "public.refresh_academy_alerts(uuid, boolean)",
      "update public.alert_settings s set last_refresh_error_at = clock_timestamp() where s.academy_id = p_academy_id;",
      "null;",
    ),
  ],
  [
    "S318 falha não segura a rodada por 1 minuto",
    replaceInFunction(
      "S318",
      "public.refresh_academy_alerts(uuid, boolean)",
      "or v_set.last_refresh_error_at > now() - interval '1 minute' then",
      "then",
    ),
  ],
  [
    "S319 rodada regrava depois da configuração concorrente",
    replaceInFunction(
      "S319",
      "public.refresh_academy_alerts(uuid, boolean)",
      "where s.academy_id = p_academy_id and s.xmin = v_version;",
      "where s.academy_id = p_academy_id;",
    ),
  ],
  [
    "S320 rodada da página calcula a elegibilidade",
    replaceInFunction(
      "S320",
      "public.refresh_academy_alerts(uuid, boolean)",
      "private.refresh_alerts_core(p_academy_id, private.today_in(p_academy_id), now(), false)",
      "private.refresh_alerts_core(p_academy_id, private.today_in(p_academy_id), now(), true)",
    ),
  ],
  [
    "S321 conferência de pronto para qualquer papel",
    replaceInFunction(
      "S321",
      "public.refresh_graduation_alerts(uuid)",
      "if not coalesce('graduation_ready' = any (v_viewer.kinds), false) then return 0; end if;",
      "",
    ),
  ],
  [
    "S322 conferência de pronto mais de uma vez por dia",
    replaceInFunction(
      "S322",
      "public.refresh_graduation_alerts(uuid)",
      "if v_set.graduation_refreshed_on >= v_today or",
      "if false or",
    ),
  ],
  [
    "S323 configuração nova não refaz a conferência de pronto",
    replaceInFunction(
      "S323",
      "public.save_alert_settings(uuid, jsonb)",
      "last_refreshed_at = null, graduation_refreshed_on = null,",
      "last_refreshed_at = null,",
    ),
  ],
  [
    "S324 rodada da madrugada pela API",
    "grant execute on function public.refresh_alerts_nightly() to authenticated;",
  ],
  [
    "S325 tab aceito na nota",
    replaceInFunction(
      "S325",
      "private.alert_text_unsafe(text)",
      "[\\u0001-\\u0009\\u000b-",
      "[\\u0001-\\u0008\\u000b-",
    ),
  ],
  [
    "S326 separador de linha (U+2028) aceito",
    replaceInFunction("S326", "private.alert_text_unsafe(text)", "\\u2028-\\u2029", "\\u2029"),
  ],
  [
    "S327 chave da ausência depende do DateStyle",
    replaceInFunction("S327", CORE, "to_char(s.ref_on, 'YYYY-MM-DD')", "s.ref_on::text"),
  ],
  [
    "S328 arquivado sem a evidência do arquivamento",
    replaceInFunction(
      "S328",
      CORE,
      "v_evidence := jsonb_build_object('type', 'archived', 'id', v_student.id, 'archived_at', v_student.archived_at);",
      "v_evidence := jsonb_build_object('type', 'student', 'id', v_student.id);",
    ),
  ],
  [
    "S329 situação aponta o evento mais recente de qualquer tipo",
    replaceInFunction(
      "S329",
      CORE,
      "where e.student_id = v_student.id and e.to_status = v_student.status",
      "where e.student_id = v_student.id",
    ),
  ],
  [
    "S330 not_eligible finge ser um registro",
    replaceInFunction(
      "S330",
      CORE,
      "v_evidence := jsonb_build_object('type', 'eligibility_check', 'id', null, 'on', p_today);",
      "v_evidence := jsonb_build_object('type', 'eligibility', 'id', v_alert.student_id, 'on', p_today);",
    ),
  ],
  [
    "S331 graduação anulada fecha como graduated",
    replaceInFunction(
      "S331",
      CORE,
      "where g.id::text = v_alert.details ->> 'rank_graduation_id';",
      "where false;",
    ),
  ],
  [
    "S332 TRUNCATE no histórico do aviso",
    "drop trigger alert_events_no_truncate on public.alert_events;",
  ],
  [
    'S333 "mensagem enviada" recusada',
    replaceInFunction(
      "S333",
      "public.act_on_alert(uuid, uuid, text, text, text)",
      "p_outcome not in ('reached', 'no_answer', 'left_message', 'message_sent')",
      "p_outcome not in ('reached', 'no_answer', 'left_message')",
    ),
  ],
  [
    "S334 pagamento antes do lembrete conta",
    replaceInFunction(
      "S334",
      "private.results_rows(uuid, date, date, timestamp with time zone)",
      "and p.paid_on between f.acted_on and least(f.acted_on + 14, p_today)",
      "and p.paid_on <= least(f.acted_on + 14, p_today)",
    ),
  ],
  [
    "S335 sem a observação de 14 dias",
    replaceInFunction(
      "S335",
      "private.results_rows(uuid, date, date, timestamp with time zone)",
      "cross join lateral (select f.acted_on + 14 > p_today as observing) o",
      "cross join lateral (select false as observing) o",
    ),
  ],
  [
    "S336 inadimplência conta o que vence hoje",
    replaceInFunction(
      "S336",
      "private.results_rows(uuid, date, date, timestamp with time zone)",
      "i.status <> 'cancelled' and i.due_on < p_today;",
      "i.status <> 'cancelled' and i.due_on <= p_today;",
    ),
  ],
  [
    "S337 retenção mantém o arquivado",
    replaceInFunction(
      "S337",
      "private.results_rows(uuid, date, date, timestamp with time zone)",
      "and (s.archived_at is null or s.archived_at >= v_end_at) as active_end",
      "as active_end",
    ),
  ],
  [
    "S338 volta de afastamento é matrícula nova",
    replaceInFunction(
      "S338",
      "private.results_rows(uuid, date, date, timestamp with time zone)",
      "and e.from_status is distinct from 'on_leave'",
      "",
    ),
  ],
  [
    "S339 meses além da guarda sem o aviso",
    replaceInFunction(
      "S339",
      "public.academy_results(uuid, date)",
      "m.from_alerts and p_month < (v_today - interval '13 months')::date",
      "false",
    ),
  ],
  [
    "S340 inadimplência sem os centavos no denominador",
    replaceInFunction(
      "S340",
      "private.results_rows(uuid, date, date, timestamp with time zone)",
      "i.amount_cents::numeric, i.due_on, false",
      "1::numeric, i.due_on, false",
    ),
  ],
  [
    "S341 turma no limite exato abre aviso",
    replaceInFunction(
      "S341",
      CORE,
      "st.sessions >= 4 and st.rate < v_s.class_low_rate);",
      "st.sessions >= 4 and st.rate <= v_s.class_low_rate);",
    ),
  ],
  [
    "S342 interessado só depois das 24 h (< no lugar de <=)",
    replaceInFunction(
      "S342",
      CORE,
      "and l.created_at <= p_now - make_interval(hours => v_s.lead_unattended_hours));",
      "and l.created_at < p_now - make_interval(hours => v_s.lead_unattended_hours));",
    ),
  ],
  [
    "S343 mensalidade só depois do prazo (< no lugar de <=)",
    replaceInFunction(
      "S343",
      CORE,
      "and i.due_on <= p_today - v_s.invoice_overdue_days);",
      "and i.due_on < p_today - v_s.invoice_overdue_days);",
    ),
  ],
  [
    "S344 certificado só depois do prazo (< no lugar de <=)",
    replaceInFunction(
      "S344",
      CORE,
      "and g.graduated_on <= p_today - v_s.certificate_pending_days",
      "and g.graduated_on < p_today - v_s.certificate_pending_days",
    ),
  ],
  [
    "S345 janela de 90 dias do certificado com >=",
    replaceInFunction(
      "S345",
      CORE,
      "g.graduated_on > p_today - 90",
      "g.graduated_on >= p_today - 90",
    ),
  ],
  [
    "S346 rodada sem a elegibilidade fecha pronto para avaliação",
    replaceInFunction(
      "S346",
      CORE,
      "and (a.kind <> 'graduation_ready' or v_grad or not exists (",
      "and (true or not exists (",
    ),
  ],
  [
    "S347 contato do aviso sem filtrar por papel na lista (visão lida direto)",
    "grant select on private.alert_list to authenticated;",
  ],
];

// Sprint 08b (arquivos 01, 29, 35, 36 e 38, S348 a S458): campeonatos. Grants e RLS (o catálogo fora da
// conta do portal, invariante da 07a), papéis, catálogo × academia, a plataforma, o link oficial,
// peso medido, inscrição única, o filtro do professor (a regra da 08a), resultados (início, desistente,
// FK composta, um por inscrição), leitura com o relógio fixo, quadro de medalhas, portal, histórico e o
// aluno da lista de prova dos Resultados (20261229000200).
const CHAMP_SCOPE = "private.competition_can_manage(uuid, uuid)";
const CHAMP_ROWS = "private.championship_rows(uuid, date, timestamptz)";
const CHAMP_ATHLETES = "private.championship_athletes(uuid, uuid)";
const CHAMP_TEXT = "private.championship_text_unsafe(text, boolean)";
const MEASURED = "private.has_measured_weight(text)";
const CHAMP_SAVE = "private.championship_save(uuid, uuid, jsonb)";
const COMP_CANDIDATES = "public.list_competition_candidates(uuid, uuid)";
const AUDIT_SUBJECT = "private.audit_subject(uuid, text, jsonb)";
const SAVE_ENTRY = "public.save_competition_entry(uuid, uuid, jsonb)";
const RECORD_RESULT = "public.record_competition_result(uuid, uuid, text, text)";
const CHAMP_POLICY = (using) =>
  `alter policy championships_select on public.championships using (${using});`;
const STAFF_ROLES = "array['owner', 'admin', 'instructor']::public.academy_role[]";
const CHAMPIONSHIPS = [
  [
    "S348 inscrições com SELECT direto",
    "grant select on public.competition_entries to authenticated;",
  ],
  [
    "S349 resultado com INSERT direto",
    "grant insert on public.competition_results to authenticated;",
  ],
  [
    "S350 anon lista campeonatos",
    "grant execute on function public.list_championships(uuid, date, text, text, boolean) to anon;",
  ],
  ["S351 evento da academia para qualquer autenticado", CHAMP_POLICY("true")],
  [
    "S352 catálogo lido pela conta do portal",
    CHAMP_POLICY(`academy_id is null or private.has_academy_role(academy_id, ${STAFF_ROLES})`),
  ],
  [
    "S353 financeiro lê o evento da academia",
    CHAMP_POLICY(
      "(academy_id is null and (private.is_team_member() or private.is_platform_admin())) or private.has_academy_role(academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[])",
    ),
  ],
  [
    "S354 list_championships aceita o financeiro",
    replaceInFunction(
      "S354",
      "public.list_championships(uuid, date, text, text, boolean)",
      STAFF_ROLES,
      "array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]",
    ),
  ],
  [
    "S355 medal_board aceita o financeiro",
    replaceInFunction(
      "S355",
      "public.medal_board(uuid, integer)",
      STAFF_ROLES,
      "array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]",
    ),
  ],
  [
    "S356 professor cadastra evento da academia",
    replaceInFunction(
      "S356",
      "public.save_academy_championship(uuid, uuid, jsonb)",
      "array['owner', 'admin']::public.academy_role[]",
      STAFF_ROLES,
    ),
  ],
  [
    "S357 professor arquiva evento da academia",
    replaceInFunction(
      "S357",
      "public.archive_academy_championship(uuid, uuid)",
      "array['owner', 'admin']::public.academy_role[]",
      STAFF_ROLES,
    ),
  ],
  [
    "S358 academia edita o catálogo",
    replaceInFunction(
      "S358",
      "public.save_academy_championship(uuid, uuid, jsonb)",
      "if v_owner is null then raise exception 'championship_not_editable'; end if;",
      "",
    ),
  ],
  [
    "S359 academia arquiva o catálogo",
    replaceInFunction(
      "S359",
      "public.archive_academy_championship(uuid, uuid)",
      "if v_owner is null then raise exception 'championship_not_editable'; end if;",
      "",
    ),
  ],
  [
    "S360 catálogo escrito sem conferir a plataforma",
    replaceInFunction(
      "S360",
      "public.platform_save_championship(uuid, jsonb)",
      "if not private.is_platform_admin() then raise exception 'forbidden'; end if;",
      "",
    ),
  ],
  [
    "S361 catálogo arquivado sem conferir a plataforma",
    replaceInFunction(
      "S361",
      "public.platform_archive_championship(uuid)",
      "if not private.is_platform_admin() then raise exception 'forbidden'; end if;",
      "",
    ),
  ],
  [
    "S362 plataforma edita evento de academia",
    replaceInFunction(
      "S362",
      "public.platform_save_championship(uuid, jsonb)",
      "where c.id = p_championship_id and c.academy_id is null for update;",
      "where c.id = p_championship_id for update;",
    ),
  ],
  [
    "S363 link oficial com http://",
    replaceInFunction("S363", "private.is_safe_official_url(text)", "'^https://", "'^https?://"),
  ],
  [
    "S364 link oficial com espaço",
    replaceInFunction(
      "S364",
      "private.is_safe_official_url(text)",
      "[^[:space:][:cntrl:]",
      "[^[:cntrl:]",
    ),
  ],
  [
    "S365 link oficial sem limite de tamanho",
    replaceInFunction(
      "S365",
      "private.is_safe_official_url(text)",
      "between 12 and 300",
      "between 12 and 1000",
    ),
  ],
  [
    "S366 link oficial com direção invisível",
    replaceInFunction("S366", "private.is_safe_official_url(text)", "\\u202A-\\u202E", ""),
  ],
  [
    "S367 JSON do evento aceita chave fora da lista",
    replaceInFunction(
      "S367",
      "private.championship_from_payload(jsonb)",
      "where e.key <> all ('{name,organizer,organizer_state,city,state,starts_on,ends_on,registration_deadline,official_url,status,notes}'::text[])\n                   or",
      "where",
    ),
  ],
  [
    "S368 peso medido aceito no nome da divisão",
    `alter table public.competition_entries drop constraint competition_entries_weight_division;
alter table public.competition_entries add constraint competition_entries_weight_division
  check (char_length(btrim(weight_division)) between 1 and 40);`,
  ],
  ["S369 inscrição repetida", "drop index public.competition_entries_unique_division;"],
  [
    "S370 gatilho aceita evento de outra academia",
    replaceInFunction(
      "S370",
      "private.competition_entries_guard()",
      "and (c.academy_id is null or c.academy_id = new.academy_id)) then",
      ") then",
    ),
  ],
  [
    "S371 evento cancelado recebe inscrição",
    replaceInFunction(
      "S371",
      SAVE_ENTRY,
      "if v_championship.status = 'cancelled' and not v_withdrawing then raise exception 'competition_entry_invalid'; end if;",
      "",
    ),
  ],
  [
    "S372 aluno arquivado é inscrito",
    replaceInFunction(
      "S372",
      SAVE_ENTRY,
      "if v_student.archived_at is not null and not v_withdrawing then raise exception 'competition_entry_invalid'; end if;",
      "",
    ),
  ],
  [
    "S373 professor mexe em qualquer aluno",
    replaceInFunction(
      "S373",
      CHAMP_SCOPE,
      "when 'instructor' then exists (",
      "when 'instructor' then true or exists (",
    ),
  ],
  [
    "S374 matrícula futura conta para o professor",
    replaceInFunction("S374", CHAMP_SCOPE, "and e.starts_on <= private.today_in(p_academy_id)", ""),
  ],
  [
    "S375 matrícula encerrada conta para o professor",
    replaceInFunction(
      "S375",
      CHAMP_SCOPE,
      "and (e.ends_on is null or e.ends_on >= private.today_in(p_academy_id))",
      "",
    ),
  ],
  [
    "S376 turma arquivada conta para o professor",
    replaceInFunction(
      "S376",
      CHAMP_SCOPE,
      "and c.archived_at is null and i.active",
      "and i.active",
    ),
  ],
  [
    "S377 financeiro lê as inscrições do evento",
    replaceInFunction(
      "S377",
      "public.list_competition_entries(uuid, uuid)",
      STAFF_ROLES,
      "array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]",
    ),
  ],
  [
    "S408 financeiro lê os campeonatos do aluno",
    replaceInFunction(
      "S408",
      "public.student_competitions(uuid, uuid)",
      STAFF_ROLES,
      "array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]",
    ),
  ],
  [
    "S378 apagar inscrição sem o filtro do professor",
    replaceInFunction(
      "S378",
      "public.delete_competition_entry(uuid, uuid)",
      "if not private.competition_can_manage(p_academy_id, v_entry.student_id) then raise exception 'forbidden'; end if;",
      "",
    ),
  ],
  [
    "S379 registrar resultado sem o filtro do professor",
    replaceInFunction(
      "S379",
      RECORD_RESULT,
      "if not private.competition_can_manage(p_academy_id, v_entry.student_id) then raise exception 'forbidden'; end if;",
      "",
    ),
  ],
  [
    "S380 apagar resultado sem o filtro do professor",
    replaceInFunction(
      "S380",
      "public.clear_competition_result(uuid, uuid)",
      "if not private.competition_can_manage(p_academy_id, v_entry.student_id) then raise exception 'forbidden'; end if;",
      "",
    ),
  ],
  [
    "S381 resultado antes do início do evento",
    replaceInFunction(
      "S381",
      RECORD_RESULT,
      "if v_championship.starts_on > private.today_in(p_academy_id) then raise exception 'competition_result_too_early'; end if;",
      "",
    ),
  ],
  [
    "S382 resultado no dia do início recusado (>= no lugar de >)",
    replaceInFunction(
      "S382",
      RECORD_RESULT,
      "v_championship.starts_on > private.today_in(p_academy_id)",
      "v_championship.starts_on >= private.today_in(p_academy_id)",
    ),
  ],
  [
    "S383 desistente recebe resultado",
    replaceInFunction(
      "S383",
      RECORD_RESULT,
      "'{registered,confirmed}'::text[]",
      "'{registered,confirmed,withdrew}'::text[]",
    ),
  ],
  [
    "S384 apaga inscrição com resultado",
    replaceInFunction(
      "S384",
      "public.delete_competition_entry(uuid, uuid)",
      "if exists (select 1 from public.competition_results r where r.entry_id = p_entry_id) then",
      "if false then",
    ),
  ],
  [
    "S385 inscrição com resultado passa a desistiu",
    replaceInFunction(
      "S385",
      SAVE_ENTRY,
      "if v_status = 'withdrew' and exists (select 1 from public.competition_results r where r.entry_id = p_entry_id) then",
      "if false then",
    ),
  ],
  [
    "S386 resultado com FK simples (sem academy_id)",
    `alter table public.competition_results drop constraint competition_results_academy_id_entry_id_fkey;
alter table public.competition_results add constraint competition_results_entry_id_fkey
  foreign key (entry_id) references public.competition_entries (id) on delete restrict;`,
  ],
  [
    "S387 dois resultados na mesma inscrição",
    `alter table public.competition_results drop constraint competition_results_entry_unique;
create unique index competition_results_entry_sabotage on public.competition_results (entry_id, placement);`,
  ],
  [
    "S388 quadro de medalhas conta outra academia",
    replaceInFunction(
      "S388",
      "public.medal_board(uuid, integer)",
      "where r.academy_id = p_academy_id",
      "where true",
    ),
  ],
  [
    "S389 quadro de medalhas conta ouro como prata",
    replaceInFunction(
      "S389",
      "public.medal_board(uuid, integer)",
      "(where r.placement = 'silver')",
      "(where r.placement in ('silver', 'gold'))",
    ),
  ],
  [
    "S390 inscrições do evento sem o filtro da academia",
    replaceInFunction(
      "S390",
      "public.list_competition_entries(uuid, uuid)",
      "where e.academy_id = p_academy_id and e.championship_id = p_championship_id",
      "where e.championship_id = p_championship_id",
    ),
  ],
  [
    "S391 ficha de campeonatos de aluno de outra academia",
    replaceInFunction(
      "S391",
      "public.student_competitions(uuid, uuid)",
      "if not exists (select 1 from public.students s where s.id = p_student_id and s.academy_id = p_academy_id) then",
      "if false then",
    ),
  ],
  [
    "S392 lista de campeonatos mostra o arquivado",
    replaceInFunction(
      "S392",
      "public.list_championships(uuid, date, text, text, boolean)",
      "where x.archived_at is null",
      "where true",
    ),
  ],
  [
    "S393 conferido há 30 dias exatos já é desatualizado (<= no lugar de <)",
    replaceInFunction(
      "S393",
      CHAMP_ROWS,
      "c.checked_at < p_now - interval '30 days'",
      "c.checked_at <= p_now + interval '1 second' - interval '30 days'",
    ),
  ],
  [
    "S394 evento que termina hoje já é passado",
    replaceInFunction("S394", CHAMP_ROWS, "c.ends_on < p_today", "c.ends_on <= p_today"),
  ],
  [
    "S395 núcleo da lista traz evento de outra academia",
    replaceInFunction(
      "S395",
      CHAMP_ROWS,
      "where c.academy_id is null or c.academy_id = p_academy_id;",
      "where true;",
    ),
  ],
  [
    "S396 atletas do evento contam quem desistiu",
    replaceInFunction("S396", CHAMP_ATHLETES, "and e.status <> 'withdrew'", ""),
  ],
  [
    "S397 portal sem conferir a conta (só o slug)",
    replaceInFunction(
      "S397",
      "public.portal_competitions(text, uuid)",
      "v_academy uuid := private.portal_resolve(p_slug, p_student_id);",
      "v_academy uuid := (select a.id from public.academies a where a.slug = p_slug);",
    ),
  ],
  [
    "S398 portal mostra inscrição não confirmada",
    replaceInFunction(
      "S398",
      "public.portal_competitions(text, uuid)",
      "(e.status = 'confirmed' and",
      "(e.status in ('confirmed', 'registered') and",
    ),
  ],
  [
    "S399 portal mostra evento arquivado sem resultado",
    replaceInFunction(
      "S399",
      "public.portal_competitions(text, uuid)",
      "(e.status = 'confirmed' and c.archived_at is null))",
      "(e.status = 'confirmed'))",
    ),
  ],
  [
    "S400 created_by do campeonato legível",
    "grant select (created_by) on public.championships to authenticated;",
  ],
  [
    "S401 evento da academia vira catálogo",
    "drop trigger championships_guard on public.championships;",
  ],
  [
    "S402 inscrição troca de aluno",
    replaceInFunction(
      "S402",
      "private.competition_entries_guard()",
      "if tg_op = 'UPDATE' and (",
      "if false and (",
    ),
  ],
  ["S403 catálogo sem histórico", "drop trigger championships_audit on public.championships;"],
  [
    "S404 inscrição lida pelo id sem a academia",
    replaceInFunction(
      "S404",
      "private.competition_entry_row(uuid, uuid, boolean)",
      " and e.academy_id = p_academy_id",
      "",
    ),
  ],
  [
    "S405 lista de prova sem o aluno da retenção",
    replaceInFunction(
      "S405",
      "public.academy_results_rows(uuid, date, text)",
      "when 'student' then x.row_id",
      "when 'student' then null",
    ),
  ],
  [
    "S406 lista de prova sem o aluno do interessado convertido",
    replaceInFunction(
      "S406",
      "public.academy_results_rows(uuid, date, text)",
      "when 'lead' then (select l.converted_student_id",
      "when 'lead' then (select null::uuid",
    ),
  ],
  [
    "S407 lista de prova com o aluno da fatura errado",
    replaceInFunction(
      "S407",
      "public.academy_results_rows(uuid, date, text)",
      "when 'invoice' then (select i.student_id",
      "when 'invoice' then (select i.subscription_id",
    ),
  ],
  [
    "S409 inscrição sem not_found depois da trava (SEG-B1)",
    replaceInFunction(
      "S409",
      "private.competition_entry_row(uuid, uuid, boolean)",
      "for update;\n    if not found then raise exception 'not_found'; end if;",
      "for update;",
    ),
  ],
  [
    "S410 financeiro conta como equipe do catálogo (SEG-B3)",
    replaceInFunction(
      "S410",
      "private.is_team_member()",
      "\n                   and m.role in ('owner', 'admin', 'instructor')",
      "",
    ),
  ],
  [
    "S411 caracteres sem U+200B a U+200F (Cf)",
    replaceInFunction("S411", CHAMP_TEXT, "\\u200b-\\u200f", ""),
  ],
  [
    "S412 caracteres sem os dígitos de largura total",
    replaceInFunction("S412", CHAMP_TEXT, "\\uff10-\\uff19", ""),
  ],
  [
    "S413 quebra de linha no texto de uma linha",
    replaceInFunction("S413", CHAMP_TEXT, "not coalesce(p_multiline, false) and", "false and"),
  ],
  [
    "S414 caracteres sem a categoria Cf fora do BMP",
    replaceInFunction("S414", CHAMP_TEXT, "\\U000e0001-\\U000e0001\\U000e0020-\\U000e007f", ""),
  ],
  [
    "S415 peso medido sem a normalização NFKC",
    replaceInFunction("S415", MEASURED, "normalize(p_text, NFKC)", "p_text"),
  ],
  ["S416 peso medido sem libra e pound", replaceInFunction("S416", MEASURED, "|libra|pound", "")],
  [
    "S417 CHECK do peso sem as funções novas",
    `alter table public.competition_entries drop constraint competition_entries_weight_division;
alter table public.competition_entries add constraint competition_entries_weight_division
  check (char_length(btrim(weight_division)) between 1 and 40
         and weight_division !~* '[0-9][[:space:].,]*(kg|quilo|kilo|lb)');`,
  ],
  [
    "S418 nome do evento com a lista antiga (has_unsafe_text)",
    replaceInFunction(
      "S418",
      "private.championship_from_payload(jsonb)",
      "private.championship_text_unsafe(r.name, false)",
      "private.has_unsafe_text(r.name, false)",
    ),
  ],
  [
    "S419 cidade do evento com a lista antiga",
    replaceInFunction(
      "S419",
      "private.championship_from_payload(jsonb)",
      "private.championship_text_unsafe(r.city, false)",
      "private.has_unsafe_text(r.city, false)",
    ),
  ],
  [
    "S420 notas do evento sem conferir os caracteres",
    replaceInFunction(
      "S420",
      "private.championship_from_payload(jsonb)",
      "\n     or private.championship_text_unsafe(r.notes, true)",
      "",
    ),
  ],
  [
    "S421 nota do resultado com a lista antiga",
    replaceInFunction(
      "S421",
      RECORD_RESULT,
      "private.championship_text_unsafe(v_notes, true)",
      "private.has_unsafe_text(v_notes, true)",
    ),
  ],
  [
    "S422 candidatos sem o filtro do professor",
    replaceInFunction(
      "S422",
      COMP_CANDIDATES,
      "\n    and private.competition_can_manage(p_academy_id, s.id)",
      "",
    ),
  ],
  [
    "S423 candidatos inativos e cancelados",
    replaceInFunction(
      "S423",
      COMP_CANDIDATES,
      "'{experimental,active,on_leave}'::text[]",
      "'{experimental,active,on_leave,inactive,cancelled}'::text[]",
    ),
  ],
  [
    "S424 candidatos arquivados",
    replaceInFunction("S424", COMP_CANDIDATES, " and s.archived_at is null", ""),
  ],
  [
    "S425 candidatos para o financeiro",
    replaceInFunction(
      "S425",
      COMP_CANDIDATES,
      "array['owner', 'admin', 'instructor']::public.academy_role[]",
      "array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]",
    ),
  ],
  [
    "S426 candidatos em evento de outra academia",
    replaceInFunction(
      "S426",
      COMP_CANDIDATES,
      " and (c.academy_id is null or c.academy_id = p_academy_id)",
      "",
    ),
  ],
  [
    "S427 candidatos em evento cancelado",
    replaceInFunction(
      "S427",
      COMP_CANDIDATES,
      " or v_championship.status = 'cancelled' then return;",
      " then return;",
    ),
  ],
  [
    "S428 candidatos sem a faixa declarada",
    replaceInFunction("S428", COMP_CANDIDATES, "coalesce(k.belt, s.declared_belt)", "k.belt"),
  ],
  [
    "S429 inscrição nova de aluno inativo (BD-B1)",
    replaceInFunction(
      "S429",
      SAVE_ENTRY,
      "if p_entry_id is null and v_student.status::text <> all ('{experimental,active,on_leave}'::text[]) then",
      "if false then",
    ),
  ],
  [
    "S430 aluno arquivado não desiste (BD-B2)",
    replaceInFunction(
      "S430",
      SAVE_ENTRY,
      "if v_student.archived_at is not null and not v_withdrawing then",
      "if v_student.archived_at is not null then",
    ),
  ],
  [
    "S431 evento cancelado não deixa desistir (BD-B2)",
    replaceInFunction(
      "S431",
      SAVE_ENTRY,
      "if v_championship.status = 'cancelled' and not v_withdrawing then",
      "if v_championship.status = 'cancelled' then",
    ),
  ],
  [
    "S432 categoria gravada sem colapsar os espaços",
    replaceInFunction(
      "S432",
      SAVE_ENTRY,
      "regexp_replace(nullif(btrim(p_payload ->> 'weight_division'), ''), '[[:space:]]+', ' ', 'g')",
      "nullif(btrim(p_payload ->> 'weight_division'), '')",
    ),
  ],
  [
    "S433 inscrição única sem minúsculas (BD-M1)",
    `drop index public.competition_entries_unique_division;
create unique index competition_entries_unique_division on public.competition_entries
  (championship_id, student_id, age_division, regexp_replace(weight_division, '[[:space:]]+', ' ', 'g')) where not is_open_class;`,
  ],
  [
    "S434 inscrição única sem colapsar os espaços (BD-M1)",
    `drop index public.competition_entries_unique_division;
create unique index competition_entries_unique_division on public.competition_entries
  (championship_id, student_id, age_division, lower(weight_division)) where not is_open_class;`,
  ],
  [
    "S435 dois absolutos na mesma divisão (BD-M1)",
    "drop index public.competition_entries_unique_open_class;",
  ],
  [
    "S436 save_competition_entry sem travar o evento (BD-M2)",
    replaceInFunction("S436", SAVE_ENTRY, "\n  for share;", ";"),
  ],
  [
    "S437 record_competition_result sem travar o evento (BD-M2)",
    replaceInFunction(
      "S437",
      RECORD_RESULT,
      "where c.id = v_entry.championship_id for share;",
      "where c.id = v_entry.championship_id;",
    ),
  ],
  [
    'S438 resultado em inscrição "interessado" (BD-B3)',
    replaceInFunction(
      "S438",
      RECORD_RESULT,
      "'{registered,confirmed}'::text[]",
      "'{registered,confirmed,interested}'::text[]",
    ),
  ],
  [
    "S439 resultado em evento cancelado (BD-T2)",
    replaceInFunction(
      "S439",
      RECORD_RESULT,
      " or v_championship.status = 'cancelled' then",
      " then",
    ),
  ],
  [
    "S440 cancela evento com resultado (BD-M2)",
    replaceInFunction(
      "S440",
      CHAMP_SAVE,
      "(r.status = 'cancelled'\n                      or",
      "(false\n                      or",
    ),
  ],
  [
    "S441 adia o início com resultado (SEG-B6, BD-M2b)",
    replaceInFunction(
      "S441",
      CHAMP_SAVE,
      "\n                      or (r.starts_on <> v_old_starts and r.starts_on > private.today_in(res.academy_id))",
      "",
    ),
  ],
  [
    "S442 início com resultado não vai até hoje (> vira >=)",
    replaceInFunction(
      "S442",
      CHAMP_SAVE,
      "r.starts_on > private.today_in(res.academy_id)",
      "r.starts_on >= private.today_in(res.academy_id)",
    ),
  ],
  [
    "S443 excluir inscrição de evento arquivado (SEG-B5)",
    replaceInFunction(
      "S443",
      "public.delete_competition_entry(uuid, uuid)",
      "if exists (select 1 from public.championships c where c.id = v_entry.championship_id and c.archived_at is not null) then\n    raise exception 'championship_not_found';\n  end if;",
      "",
    ),
  ],
  [
    "S444 apagar resultado de evento arquivado (BD-T5)",
    replaceInFunction(
      "S444",
      "public.clear_competition_result(uuid, uuid)",
      "if exists (select 1 from public.championships c where c.id = v_entry.championship_id and c.archived_at is not null) then\n    raise exception 'championship_not_found';\n  end if;",
      "",
    ),
  ],
  [
    "S445 quadro de medalhas conta evento cancelado (BD-M2)",
    replaceInFunction(
      "S445",
      "public.medal_board(uuid, integer)",
      "\n    and c.status <> 'cancelled'",
      "",
    ),
  ],
  [
    "S446 quadro de medalhas pega 31/12 do ano anterior (BD-T1)",
    replaceInFunction(
      "S446",
      "public.medal_board(uuid, integer)",
      "c.starts_on >= make_date(p_year, 1, 1)",
      "c.starts_on >= make_date(p_year - 1, 12, 31)",
    ),
  ],
  [
    "S447 quadro de medalhas pega 1º/1 do ano seguinte (BD-T1)",
    replaceInFunction(
      "S447",
      "public.medal_board(uuid, integer)",
      "c.starts_on < make_date(p_year + 1, 1, 1)",
      "c.starts_on <= make_date(p_year + 1, 1, 1)",
    ),
  ],
  [
    "S448 portal mostra evento cancelado (BD-T3)",
    replaceInFunction(
      "S448",
      "public.portal_competitions(text, uuid)",
      "\n    and c.status <> 'cancelled'",
      "",
    ),
  ],
  [
    "S449 portal mostra o link do arquivado (SEG-M1)",
    replaceInFunction(
      "S449",
      "public.portal_competitions(text, uuid)",
      "case when c.archived_at is null then c.official_url end",
      "c.official_url",
    ),
  ],
  [
    "S450 ficha do evento mostra o link do arquivado (SEG-M1)",
    replaceInFunction(
      "S450",
      CHAMP_ROWS,
      "case when c.archived_at is null then c.official_url end",
      "c.official_url",
    ),
  ],
  [
    "S451 ficha do aluno mostra o link do arquivado (SEG-M1)",
    replaceInFunction(
      "S451",
      "public.student_competitions(uuid, uuid)",
      "case when c.archived_at is null then c.official_url end",
      "c.official_url",
    ),
  ],
  [
    "S452 atletas contados por inscrição (BD-T4)",
    replaceInFunction(
      "S452",
      CHAMP_ATHLETES,
      "count(distinct e.student_id)",
      "count(e.student_id)",
    ),
  ],
  [
    "S453 histórico sem o aluno da inscrição (BD-M3)",
    replaceInFunction(
      "S453",
      AUDIT_SUBJECT,
      "'graduations', 'competition_entries') then",
      "'graduations') then",
    ),
  ],
  [
    "S454 histórico sem o aluno do resultado (BD-M3)",
    replaceInFunction(
      "S454",
      AUDIT_SUBJECT,
      "    when p_entity = 'competition_results' then\n      select e.student_id into v_student from public.competition_entries e\n      where e.id = (p_data ->> 'entry_id')::uuid and e.academy_id = p_academy_id;\n",
      "",
    ),
  ],
  [
    "S455 histórico com o nome do evento de outra academia",
    replaceInFunction(
      "S455",
      AUDIT_SUBJECT,
      "return (select c.name from public.championships c\n              where c.id = (p_data ->> 'id')::uuid and c.academy_id = p_academy_id);",
      "return (select c.name from public.championships c\n              where c.id = (p_data ->> 'id')::uuid);",
    ),
  ],
  [
    "S456 sem o índice dos resultados por academia (BD-B7)",
    "drop index public.competition_results_academy_entry_idx;",
  ],
  [
    "S457 lista de caracteres executável pela API",
    "grant execute on function private.championship_text_unsafe(text, boolean) to authenticated;",
  ],
  [
    "S458 candidatos para o anon",
    "grant execute on function public.list_competition_candidates(uuid, uuid) to anon;",
  ],
];

// Sprint 09a (arquivos 39 e 40, S459 em diante): cobrança da BeltFlow e guarda de escrita da
// academia suspensa (20261230000100_platform_billing.sql e 000200_academy_write_guard.sql).
const SUB_STATUS = "private.platform_subscription_status(uuid, date)";
// A regra da geração mora numa função só, da equipe e da rotina automática (20270101003100).
const GENERATE = "private.create_platform_invoices(date, uuid, date, boolean)";
const RECORD = "public.record_platform_payment(uuid, integer, date, text, text, uuid)";
// Correções das revisões (20261230000300): as regras da geração moram em platform_invoice_candidates.
const EFFECTIVE = "private.platform_effective_status(text, date, integer, date, date)";
const BILLING_CANDIDATES = "private.platform_invoice_candidates(date, uuid, date)";
const BILLING = [
  [
    "S459 require_role sem o guarda da academia suspensa",
    replaceInFunction(
      "S459",
      "private.require_role(uuid, public.academy_role[])",
      "perform private.require_writable_academy(p_academy_id);",
      "",
    ),
  ],
  [
    "S460 guarda que não olha a situação",
    replaceInFunction(
      "S460",
      "private.require_writable_academy(uuid)",
      "a.status = 'suspended'",
      "false",
    ),
  ],
  [
    "S461 aceitar convite de equipe na suspensa",
    replaceInFunction(
      "S461",
      "public.accept_invitation(text)",
      "perform private.require_writable_academy(v_inv.academy_id);",
      "",
    ),
  ],
  [
    "S462 convidar na suspensa",
    replaceInFunction(
      "S462",
      "public.create_invitation(uuid, text, public.academy_role)",
      "perform private.require_writable_academy(p_academy_id);",
      "",
    ),
  ],
  [
    "S463 remover da equipe na suspensa",
    replaceInFunction(
      "S463",
      "public.remove_member(uuid)",
      "perform private.require_writable_academy(v_target.academy_id);",
      "",
    ),
  ],
  [
    "S464 nome da academia sem o guarda (policy)",
    `drop policy academies_update on public.academies;
create policy academies_update on public.academies for update to authenticated
  using (private.has_academy_role(id, array['owner', 'admin']::public.academy_role[]))
  with check (private.has_academy_role(id, array['owner', 'admin']::public.academy_role[]));`,
  ],
  [
    "S465 logo do certificado no Storage sem o guarda",
    `drop policy academy_assets_insert on storage.objects;
create policy academy_assets_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'academy-assets'
              and name ~ '^[0-9a-f-]{36}/certificate-logo-[0-9a-f-]{36}\\.(png|jpg)$'
              and private.has_academy_role(private.photo_academy(name), array['owner']::public.academy_role[]));`,
  ],
  [
    "S466 foto do aluno no Storage sem o guarda",
    `drop policy student_photos_insert on storage.objects;
create policy student_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'student-photos'
              and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\\.jpg$'
              and private.has_academy_role(private.photo_academy(name), array['owner', 'admin', 'instructor']::public.academy_role[])
              and private.photo_student_exists(name));`,
  ],
  [
    "S467 leitura pela porta de escrita (bloqueia a leitura)",
    replaceInFunction(
      "S467",
      "public.finance_summary(uuid, date)",
      "private.require_read_role(",
      "private.require_role(",
    ),
  ],
  [
    "S468 escrita pela porta de leitura (escapa do guarda)",
    replaceInFunction(
      "S468",
      "public.save_membership_plan(uuid, uuid, text, integer, text)",
      "private.require_role(",
      "private.require_read_role(",
    ),
  ],
  [
    "S469 atrasada sem a carência",
    replaceInFunction(
      "S469",
      EFFECTIVE,
      "p_oldest_open_due + coalesce(p_grace_days, 0) < p_today",
      "p_oldest_open_due < p_today",
    ),
  ],
  [
    "S470 piloto também fica atrasado",
    replaceInFunction(
      "S470",
      EFFECTIVE,
      "p_stored = any ('{trial,active}'::text[])",
      "p_stored = any ('{trial,active,pilot}'::text[])",
    ),
  ],
  [
    "S471 situação efetiva ignora a fatura paga em parte",
    replaceInFunction(
      "S471",
      SUB_STATUS,
      "i.status = any ('{open,partial}'::text[])",
      "i.status = 'open'",
    ),
  ],
  [
    "S472 suspender sem mexer em academies.status",
    replaceInFunction(
      "S472",
      "private.platform_set_status(uuid, text, text, text)",
      "update public.academies a set status = v_academy_status",
      "update public.academies a set status = a.status",
    ),
  ],
  [
    "S473 gerar fatura para o piloto",
    replaceInFunction(
      "S473",
      BILLING_CANDIDATES,
      "and (s.stored_status = 'active'",
      "and (s.stored_status = any ('{active,pilot}'::text[])",
    ) +
      replaceInFunction(
        "S473",
        "private.platform_subscriptions_defaults()",
        "new.stored_status <> 'pilot'",
        "true",
      ),
  ],
  [
    "S474 gerar fatura sem o desconto",
    replaceInFunction(
      "S474",
      BILLING_CANDIDATES,
      "p_period) as amount,",
      "p_period) * 0 + s.price_cents as amount,",
    ),
  ],
  [
    "S475 gerar de novo duplica (sem on conflict)",
    replaceInFunction(
      "S475",
      GENERATE,
      "on conflict (academy_id, period) where status <> 'cancelled' do nothing",
      "",
    ) +
      replaceInFunction(
        "S475",
        BILLING_CANDIDATES,
        "where i.academy_id = s.academy_id and i.period = p_period and i.status <> 'cancelled')",
        "where false)",
      ),
  ],
  [
    "S476 primeira fatura depois do teste no dia de sempre",
    replaceInFunction(
      "S476",
      "private.platform_due_on(date, date, integer)",
      "then p_trial_ends_on + 1",
      "then make_date(extract(year from p_period)::integer, extract(month from p_period)::integer, p_due_day)",
    ),
  ],
  [
    "S477 teste que cobre o mês inteiro também é cobrado",
    replaceInFunction(
      "S477",
      BILLING_CANDIDATES,
      "s.trial_ends_on < (p_period + interval '1 month' - interval '1 day')::date",
      "true",
    ) +
      replaceInFunction(
        "S477",
        BILLING_CANDIDATES,
        "and p_period >= date_trunc('month', s.billing_starts_on)::date",
        "",
      ),
  ],
  [
    "S478 pagamento acima do saldo",
    replaceInFunction(
      "S478",
      RECORD,
      "if v_paid + p_amount_cents > private.platform_invoice_total(p_invoice_id) then raise exception 'platform_payment_exceeds_balance'; end if;",
      "",
    ),
  ],
  [
    "S479 parcial já vira paga",
    replaceInFunction(
      "S479",
      "private.platform_refresh_invoice(uuid)",
      "when v_paid >= private.platform_invoice_total(p_invoice_id) then 'paid'",
      "when v_paid > 0 then 'paid'",
    ),
  ],
  [
    "S480 cancelar pagamento sem recalcular a fatura",
    replaceInFunction(
      "S480",
      "public.void_platform_payment(uuid, text)",
      "perform private.platform_refresh_invoice(v_payment.invoice_id);",
      "",
    ),
  ],
  [
    "S481 cancelar fatura com pagamento válido",
    replaceInFunction(
      "S481",
      "public.cancel_platform_invoice(uuid, text)",
      "raise exception 'platform_invoice_has_payments';",
      "null;",
    ),
  ],
  [
    "S482 pagamento em fatura cancelada",
    replaceInFunction(
      "S482",
      RECORD,
      "if v_invoice.status = 'cancelled' then raise exception 'platform_invoice_invalid'; end if;",
      "",
    ),
  ],
  [
    "S483 teste estendido em até 60 dias",
    replaceInFunction(
      "S483",
      "public.extend_trial(uuid, integer, text)",
      "p_days not between 1 and 30",
      "p_days not between 1 and 60",
    ),
  ],
  [
    'S484 suspender com "Outro" sem nota',
    replaceInFunction(
      "S484",
      "public.suspend_academy(uuid, text, text)",
      "or (p_reason_code = 'other' and v_note is null)",
      "",
    ),
  ],
  [
    "S485 motivo opcional",
    replaceInFunction(
      "S485",
      "private.platform_reason(text)",
      "if v_reason is null or char_length(v_reason) not between 3 and 300",
      "if char_length(v_reason) > 300",
    ),
  ],
  [
    "S486 evento da assinatura pode ser apagado",
    "drop trigger platform_subscription_events_no_delete on public.platform_subscription_events;",
  ],
  [
    "S487 pagamento pode ser apagado",
    "drop trigger platform_payments_no_delete on public.platform_payments;",
  ],
  [
    "S488 assinatura lida pelo admin",
    replaceInFunction(
      "S488",
      "public.my_platform_subscription(uuid)",
      "array['owner']::public.academy_role[]",
      "array['owner', 'admin']::public.academy_role[]",
    ),
  ],
  [
    "S489 faturas sem checar o papel (isolamento)",
    replaceInFunction(
      "S489",
      "public.my_platform_invoices(uuid)",
      "perform private.require_read_role(p_academy_id, array['owner']::public.academy_role[]);",
      "",
    ),
  ],
  [
    "S490 dono vê o motivo interno do pagamento cancelado",
    replaceInFunction(
      "S490",
      "public.my_platform_invoices(uuid)",
      "'voided_at', p.voided_at)",
      "'voided_at', p.voided_at, 'void_reason', p.void_reason)",
    ),
  ],
  [
    "S491 aviso do teste para toda a equipe",
    replaceInFunction(
      "S491",
      "public.academy_billing_banner(uuid)",
      "if v_role <> 'owner' then return; end if;",
      "",
    ),
  ],
  [
    "S492 lista da plataforma sem checar a plataforma",
    replaceInFunction(
      "S492",
      "public.platform_academies_overview(text, text)",
      "perform private.require_platform_admin();",
      "",
    ),
  ],
  [
    "S493 dono registra pagamento",
    replaceInFunction("S493", RECORD, "perform private.require_platform_admin();", ""),
  ],
  [
    "S494 em aberto sem descontar o pago em parte",
    replaceInFunction(
      "S494",
      "public.platform_academies_overview(text, text)",
      "sum(private.platform_invoice_total(i.id) - coalesce(pp.paid, 0))::bigint",
      "sum(private.platform_invoice_total(i.id))::bigint",
    ),
  ],
  ["S495 SELECT direto nas faturas", "grant select on public.platform_invoices to authenticated;"],
  [
    "S496 nova versão sem copiar o preço na troca de plano",
    replaceInFunction(
      "S496",
      "public.set_academy_plan(uuid, uuid, text)",
      "set plan_id = v_new.id, price_cents = v_new.price_cents,",
      "set plan_id = v_new.id,",
    ),
  ],
  [
    "S497 academia nova sem assinatura",
    replaceInFunction(
      "S497",
      "public.create_academy(text, text, text)",
      "perform private.platform_event(v_academy, 'status_change', null, 'trial', 'Academia criada');",
      "delete from public.platform_subscriptions where academy_id = v_academy;",
    ),
  ],
  [
    "S498 assinatura fora do histórico (sem o gatilho de auditoria)",
    "drop trigger platform_subscriptions_audit on public.platform_subscriptions;",
  ],
  [
    "S499 teste pago não vira em dia",
    replaceInFunction(
      "S499",
      "private.platform_confirm_trial(uuid)",
      "perform private.platform_set_status(p_academy_id, 'active', 'Fatura paga depois do fim do teste');",
      "null;",
    ),
  ],
  [
    "S500 valor da fatura pode mudar",
    "drop trigger platform_invoices_guard on public.platform_invoices;",
  ],
  [
    "S501 reativar sem devolver academies.status",
    replaceInFunction(
      "S501",
      "private.platform_set_status(uuid, text, text, text)",
      "case when p_to = any ('{suspended,cancelled}'::text[]) then 'suspended' else 'active' end",
      "'suspended'",
    ),
  ],
  // Correções das revisões (20261230000300_billing_review_fixes.sql; S502 em diante, arquivo 41).
  [
    "S502 gerar competência anterior ao início da cobrança (SEG-M1)",
    replaceInFunction(
      "S502",
      BILLING_CANDIDATES,
      "and p_period >= date_trunc('month', s.billing_starts_on)::date",
      "",
    ),
  ],
  [
    "S503 evento da assinatura pode mudar",
    "drop trigger platform_subscription_events_immutable on public.platform_subscription_events;",
  ],
  [
    "S504 qualquer competência aceita (SEG-M1)",
    replaceInFunction(
      "S504",
      "private.platform_check_period(date)",
      "v_period < (v_month - interval '1 month')::date or v_period > (v_month + interval '1 month')::date",
      "false",
    ),
  ],
  [
    "S505 fatura nasce vencida (UX-A1)",
    replaceInFunction(
      "S505",
      BILLING_CANDIDATES,
      "case when b.due < p_today then p_today + 7 else b.due end",
      "b.due",
    ),
  ],
  [
    "S506 prévia com regra diferente da geração (UX-M4)",
    replaceInFunction(
      "S506",
      "public.preview_platform_invoices(date, uuid)",
      "join public.academies a on a.id = c.academy_id",
      "join public.academies a on a.id = c.academy_id and c.amount_cents > 0",
    ),
  ],
  [
    "S507 conta da plataforma não pode ser apagada (fatura, BD-M1)",
    replaceInFunction(
      "S507",
      "private.platform_invoices_guard()",
      "if new.created_by is null and old.created_by is not null",
      "if false",
    ),
  ],
  [
    "S508 conta da equipe não pode ser apagada (lead_events, BD-M1)",
    replaceInFunction(
      "S508",
      "private.lead_events_guard()",
      "if new.actor_id is null and old.actor_id is not null",
      "if false",
    ),
  ],
  [
    "S509 conta da equipe não pode ser apagada (situação do aluno, BD-M1)",
    replaceInFunction(
      "S509",
      "private.student_status_events_guard()",
      "if new.changed_by is null and old.changed_by is not null",
      "if false",
    ),
  ],
  [
    "S510 evento muda à vontade (autor, BD-M1)",
    replaceInFunction(
      "S510",
      "private.platform_events_guard()",
      "if new.actor_id is null and old.actor_id is not null",
      "if true",
    ),
  ],
  [
    "S511 teste terminado continua em teste (BD-M2)",
    replaceInFunction(
      "S511",
      EFFECTIVE,
      "when p_stored = 'trial' and p_trial_ends_on < p_today then 'active'",
      "when false then 'active'",
    ),
  ],
  [
    "S512 estender teste já terminado (BD-M2)",
    replaceInFunction(
      "S512",
      "public.extend_trial(uuid, integer, text)",
      "if v_sub.stored_status <> 'trial' or v_sub.trial_ends_on < private.platform_today() then",
      "if v_sub.stored_status <> 'trial' then",
    ),
  ],
  [
    "S513 faixa do teste depois do fim (BD-M2)",
    replaceInFunction(
      "S513",
      "public.academy_billing_banner(uuid)",
      "v_sub.trial_ends_on >= v_today and v_sub.trial_ends_on - v_today <= 7",
      "v_sub.trial_ends_on - v_today <= 7",
    ),
  ],
  [
    "S514 estender o teste sem mover o vencimento (BD-M3)",
    replaceInFunction(
      "S514",
      "public.extend_trial(uuid, integer, text)",
      "update public.platform_invoices i set due_on = v_new_end + 1",
      "update public.platform_invoices i set due_on = i.due_on",
    ),
  ],
  [
    "S515 vencimento muda fora de extend_trial (BD-M3)",
    replaceInFunction(
      "S515",
      "private.platform_invoices_guard()",
      "if current_setting('beltflow.platform_due_move', true) = 'on' and old.status = 'open'",
      "if old.status = 'open'",
    ),
  ],
  [
    "S516 fatura cancelada trava a competência (BD-M4)",
    replaceInFunction(
      "S516",
      BILLING_CANDIDATES,
      "and i.period = p_period and i.status <> 'cancelled')",
      "and i.period = p_period)",
    ),
  ],
  [
    "S517 percentual estoura o integer (BD-B1)",
    replaceInFunction(
      "S517",
      "private.platform_discounted_cents(integer, integer, integer, date, date)",
      "p_price::numeric * p_discount_percent / 100",
      "(p_price * p_discount_percent)::numeric / 100",
    ),
  ],
  [
    "S518 pagamento sem teto (BD-B2)",
    replaceInFunction("S518", RECORD, "or p_amount_cents > 100000000", ""),
  ],
  [
    "S519 fatura regravada sem mudança (BD-B3)",
    replaceInFunction(
      "S519",
      "private.platform_refresh_invoice(uuid)",
      "if v_status is distinct from v_invoice.status then",
      "if true then",
    ) +
      replaceInFunction(
        "S519",
        "private.audit_ignored_update(text, jsonb, jsonb)",
        " or p_table like 'platform\\_%')",
        ")",
      ),
  ],
  [
    "S520 suspensão vira linha dupla no Histórico (UX-M1)",
    replaceInFunction(
      "S520",
      "private.audit_ignored_update(text, jsonb, jsonb)",
      "or (p_table = 'academies' and d.key = 'status')",
      "",
    ),
  ],
  [
    "S521 código cru do motivo no evento (UX-M1)",
    replaceInFunction(
      "S521",
      "public.suspend_academy(uuid, text, text)",
      "private.platform_suspension_label(p_reason_code)",
      "p_reason_code",
    ),
  ],
  [
    "S522 motivo da suspensão escondido no Histórico (UX-M1)",
    "update private.audit_field_map set show_value = false where entity = 'platform_subscriptions' and column_name = 'suspended_reason';",
  ],
  [
    "S523 dono não vê o pagamento cancelado (BD-B4)",
    replaceInFunction(
      "S523",
      "public.my_platform_invoices(uuid)",
      "from public.platform_payments p where p.invoice_id = i.id), '[]'::jsonb)",
      "from public.platform_payments p where p.invoice_id = i.id and p.voided_at is null), '[]'::jsonb)",
    ),
  ],
  [
    "S524 vencimento padrão no dia da criação (BD-B5)",
    replaceInFunction(
      "S524",
      "public.create_academy(text, text, text)",
      "least(extract(day from v_trial_end + 1)::integer, 28)",
      "least(extract(day from v_today)::integer, 28)",
    ),
  ],
  [
    "S525 versão antiga do plano aceita (BD-B6)",
    replaceInFunction(
      "S525",
      "public.set_academy_plan(uuid, uuid, text)",
      "where p.id = p_plan_id and p.is_current",
      "where p.id = p_plan_id",
    ),
  ],
  [
    "S526 pedido de titular bloqueado na suspensa (BD-B7)",
    replaceInFunction(
      "S526",
      "private.require_privacy_role(uuid, public.academy_role[])",
      "  return v_role;",
      "  perform private.require_writable_academy(p_academy_id);\n  return v_role;",
    ),
  ],
  [
    "S527 porta de titular sem checar o papel (BD-B7)",
    replaceInFunction(
      "S527",
      "private.require_privacy_role(uuid, public.academy_role[])",
      "then raise exception 'forbidden'; end if;",
      "then null; end if;",
    ),
  ],
  [
    "S528 suspensa antiga volta cobrável (SEG-B3)",
    replaceInFunction(
      "S528",
      "public.reactivate_academy(uuid, text)",
      "when v_before is null or v_before = 'pilot' then 'pilot'",
      "when v_before = 'pilot' then 'pilot'",
    ),
  ],
  [
    "S529 TRUNCATE nas assinaturas (SEG-B6)",
    "drop trigger platform_subscriptions_no_truncate on public.platform_subscriptions;",
  ],
  [
    "S530 TRUNCATE de volta ao service_role (SEG-B6)",
    "grant truncate on public.platform_settings to service_role;",
  ],
  [
    "S531 motivo de 1 caractere",
    replaceInFunction(
      "S531",
      "private.platform_reason(text)",
      "not between 3 and 300",
      "not between 1 and 300",
    ),
  ],
  [
    "S532 faixa sem o contato de suporte (UX-A3)",
    replaceInFunction(
      "S532",
      "public.academy_billing_banner(uuid)",
      "select st.support_contact into v_contact",
      "select null into v_contact",
    ),
  ],
  [
    "S533 em aberto do dono conta a cancelada (UX-M3)",
    replaceInFunction(
      "S533",
      "public.my_platform_subscription(uuid)",
      "where i.academy_id = p_academy_id and i.status = any ('{open,partial}'::text[]))",
      "where i.academy_id = p_academy_id and i.status <> 'paid')",
    ),
  ],
  [
    "S534 faturas só por competência (UX-M3)",
    replaceInFunction(
      "S534",
      "public.platform_academy_invoices(uuid)",
      "order by (i.status = any ('{open,partial}'::text[])) desc,",
      "order by i.period desc,",
    ),
  ],
  [
    "S535 conta apagada vira linha vazia no Histórico (BD-M1)",
    replaceInFunction(
      "S535",
      "private.audit_ignored_update(text, jsonb, jsonb)",
      "or ((d.key ~ '_by$' or d.key in ('actor_id', 'author_id')) and d.value = 'null'::jsonb)",
      "",
    ),
  ],
  [
    "S536 catálogo B5: guarda só no comentário (BD-T1)",
    `create function public.zz_sabotagem_comentario(p_academy_id uuid) returns void
language plpgsql security definer set search_path = '' as $f$
begin
  -- perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);
  update public.students set full_name = full_name where academy_id = p_academy_id;
end $f$;`,
  ],
  [
    "S537 catálogo B5: sobrecarga com o nome de uma exceção (BD-T1)",
    `create function public.create_academy(p_academy_id uuid) returns void
language plpgsql security definer set search_path = '' as $f$
begin
  delete from public.student_notes where academy_id = p_academy_id;
end $f$;`,
  ],
  [
    "S538 catálogo B5: grava antes do guarda (SEG-B4)",
    `create function public.zz_sabotagem_ordem(p_academy_id uuid) returns void
language plpgsql security definer set search_path = '' as $f$
begin
  update public.students set full_name = full_name where academy_id = p_academy_id;
  perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);
end $f$;`,
  ],
  [
    "S539 catálogo B5: grava no schema private (BD-T1)",
    `create function public.zz_sabotagem_private(p_academy_id uuid) returns void
language plpgsql security definer set search_path = '' as $f$
begin
  delete from private.audit_value_labels where domain = p_academy_id::text;
end $f$;`,
  ],
  [
    "S540 catálogo B5: EXECUTE dinâmico (SEG-B4)",
    `create function public.zz_sabotagem_execute(p_academy_id uuid) returns void
language plpgsql security definer set search_path = '' as $f$
begin
  execute format('update %I.students set full_name = full_name where academy_id = $1', 'public') using p_academy_id;
end $f$;`,
  ],
];

// Sprint 10a (arquivos 40, 42, 43 e 44, S541 em diante): importar alunos, exportar os dados,
// primeiros passos, Fale com a BeltFlow, o limite de tentativas e os convites com o limite.
const IMPORT_FN = "public.import_students(uuid, jsonb, text, boolean, date)";
const EXPORT_FN = "public.export_academy_data(uuid)";
const ONBOARDING_FN = "public.academy_onboarding(uuid)";
const DISMISS_FN = "public.dismiss_onboarding(uuid)";
const SEND_FN = "public.send_support_message(uuid, text, text, text)";
const MINE_FN = "public.my_support_messages(uuid)";
const PLATFORM_MSGS_FN = "public.platform_support_messages(text)";
const STATUS_FN = "public.set_support_message_status(uuid, text)";
const CONSUME_FN = "private.consume_rate_limit(text, uuid, integer, interval)";
const SQUISH_FN = "private.squish_text(text)";
// O bloco que lê quem já existe (S598 o leva para antes da trava).
const SEEN_BLOCK =
  "  -- Quem já existe na academia (inclusive arquivado): mesmo nome normalizado e mesma data de nascimento.\n" +
  "  -- O valor diz de onde veio: 0 = já cadastrado; n > 0 = a linha n do próprio arquivo.\n" +
  "  select coalesce(jsonb_object_agg(k.key, 0), '{}'::jsonb) into v_seen\n" +
  "  from (select distinct private.squish_text(s.search_name) || '|' || s.birth_date::text as key\n" +
  "        from public.students s where s.academy_id = p_academy_id) k;\n";
const SEND_GATE =
  "  perform private.require_unguarded_role(p_academy_id,\n    array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);";

const PILOT = [
  [
    "S541 importar sem conferir o papel",
    replaceInFunction(
      "S541",
      IMPORT_FN,
      "  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  -- A ciência",
      "  -- A ciência",
    ),
  ],
  [
    "S542 o professor importa",
    replaceInFunction(
      "S542",
      IMPORT_FN,
      "private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  -- A ciência",
      "private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);\n  -- A ciência",
    ),
  ],
  [
    "S543 a prévia grava",
    replaceInFunction(
      "S543",
      IMPORT_FN,
      "v_commit boolean := coalesce(p_commit, false);",
      "v_commit boolean := true;",
    ),
  ],
  [
    "S544 importar sem achar duplicado",
    replaceInFunction("S544", IMPORT_FN, "if v_seen ? v_key then", "if false then"),
  ],
  [
    "S545 duplicado sem normalizar o nome",
    replaceInFunction(
      "S545",
      IMPORT_FN,
      "v_key := private.import_name_key(v_name) || '|'",
      "v_key := v_name || '|'",
    ),
  ],
  [
    "S546 duplicado contra outra academia",
    replaceInFunction(
      "S546",
      IMPORT_FN,
      "from public.students s where s.academy_id = p_academy_id) k;",
      "from public.students s) k;",
    ),
  ],
  [
    "S547 menor sem responsável entra ativo",
    replaceInFunction("S547", IMPORT_FN, "v_status := 'inactive';", "v_status := v_status;"),
  ],
  [
    "S548 importar sem o teto de 1.000 linhas",
    replaceInFunction(
      "S548",
      IMPORT_FN,
      "jsonb_array_length(p_rows) > 1000 then",
      "jsonb_array_length(p_rows) > 5000 then",
    ),
  ],
  [
    "S549 gravar a importação sem o limite",
    replaceInFunction(
      "S549",
      IMPORT_FN,
      "perform private.consume_rate_limit('student_import', p_academy_id, 20, interval '1 hour');",
      "null;",
    ),
  ],
  [
    "S550 student_imports sem os pulados",
    replaceInFunction(
      "S550",
      IMPORT_FN,
      "v_skipped, v_errors, v_notice);",
      "0, v_errors, v_notice);",
    ),
  ],
  [
    "S551 importar sem avançar o contador da matrícula",
    replaceInFunction(
      "S551",
      IMPORT_FN,
      "set next_registration = v_number where",
      "set next_registration = next_registration where",
    ),
  ],
  [
    "S552 responsável importado sem ser o legal",
    replaceInFunction(
      "S552",
      IMPORT_FN,
      "v_g_rel::public.guardian_relationship, v_g_legal, v_actor);",
      "v_g_rel::public.guardian_relationship, false, v_actor);",
    ),
  ],
  [
    "S553 responsável pela metade aceito",
    replaceInFunction(
      "S553",
      IMPORT_FN,
      "or (v_g_email is null and v_g_phone_raw is null)",
      "or false",
    ),
  ],
  [
    "S554 importar sem a ciência dos dados",
    replaceInFunction(
      "S554",
      IMPORT_FN,
      "if v_notice !~ '^[a-z0-9][a-z0-9.-]{0,39}$' then raise exception 'data_notice_required'; end if;",
      "if v_notice = '' then v_notice := 'v1'; end if;",
    ),
  ],
  [
    "S555 student_imports para toda a equipe (RLS)",
    `drop policy student_imports_select on public.student_imports;
create policy student_imports_select on public.student_imports for select to authenticated
  using (private.is_academy_member(academy_id));`,
  ],
  [
    "S556 INSERT direto em student_imports",
    "grant insert on public.student_imports to authenticated;",
  ],
  [
    "S557 student_imports alterável",
    "drop trigger student_imports_immutable on public.student_imports;",
  ],
  [
    "S558 exportar sem ser o dono",
    replaceInFunction(
      "S558",
      EXPORT_FN,
      "require_unguarded_role(p_academy_id, array['owner']::public.academy_role[]);",
      "require_unguarded_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);",
    ),
  ],
  [
    "S559 exportar alunos de todas as academias",
    replaceInFunction(
      "S559",
      EXPORT_FN,
      "      where s.academy_id = p_academy_id),\n    'guardians'",
      "      where true),\n    'guardians'",
    ),
  ],
  [
    "S560 exportar interessados de todas as academias",
    replaceInFunction("S560", EXPORT_FN, "where ld.academy_id = p_academy_id)", "where true)"),
  ],
  [
    "S561 exportar presenças de todas as academias",
    [
      // Os quatro filtros da academia nas presenças (o where e as três junções): tirar um só não
      // vaza nada, por isso a sabotagem tira todos.
      [
        "      where a.academy_id = p_academy_id),\n    'graduations'",
        "      where true),\n    'graduations'",
      ],
      ["se.id = a.session_id and se.academy_id = p_academy_id", "se.id = a.session_id"],
      ["c.id = se.class_id and c.academy_id = p_academy_id", "c.id = se.class_id"],
      ["s.id = a.student_id and s.academy_id = p_academy_id", "s.id = a.student_id"],
    ]
      .map(([from, to]) => replaceInFunction("S561", EXPORT_FN, from, to))
      .join("\n"),
  ],
  [
    "S562 exportar o caminho da foto",
    replaceInFunction(
      "S562",
      EXPORT_FN,
      "'archived_at', s.archived_at, 'created_at', s.created_at)",
      "'archived_at', s.archived_at, 'photo_path', s.photo_path, 'created_at', s.created_at)",
    ),
  ],
  [
    "S563 exportar com o guarda (a suspensa não exporta)",
    replaceInFunction(
      "S563",
      EXPORT_FN,
      "perform private.require_unguarded_role(p_academy_id, array['owner']::public.academy_role[]);",
      "perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);",
    ),
  ],
  [
    "S564 exportar sem o limite",
    replaceInFunction(
      "S564",
      EXPORT_FN,
      "perform private.consume_rate_limit('data_export', p_academy_id, 3, interval '1 hour');",
      "null;",
    ),
  ],
  [
    "S565 exportar sem registrar",
    replaceInFunction(
      "S565",
      EXPORT_FN,
      "insert into public.data_exports (academy_id, exported_by) values (p_academy_id, (select auth.uid()));",
      "null;",
    ),
  ],
  [
    "S566 data_exports para o admin (RLS)",
    `drop policy data_exports_select on public.data_exports;
create policy data_exports_select on public.data_exports for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]));`,
  ],
  [
    "S567 dados da academia só com o telefone",
    replaceInFunction(
      "S567",
      ONBOARDING_FN,
      "and st.phone is not null and st.city is not null and st.state is not null",
      "and st.phone is not null",
    ),
  ],
  [
    "S568 horário inativo conta na grade",
    replaceInFunction(
      "S568",
      ONBOARDING_FN,
      "and c.archived_at is null and cs.active",
      "and c.archived_at is null",
    ),
  ],
  [
    "S569 pessoa removida conta na equipe",
    replaceInFunction(
      "S569",
      ONBOARDING_FN,
      "where m.academy_id = p_academy_id and m.status = 'active') >= 2",
      "where m.academy_id = p_academy_id) >= 2",
    ),
  ],
  [
    "S570 critérios de graduação sempre revisados",
    replaceInFunction("S570", ONBOARDING_FN, "bs.reviewed_at is not null", "true"),
  ],
  [
    "S571 chamada de outra academia marca o passo",
    replaceInFunction(
      "S571",
      ONBOARDING_FN,
      "from public.attendance a where a.academy_id = p_academy_id",
      "from public.attendance a where true",
    ),
  ],
  [
    "S572 o professor vê os primeiros passos",
    replaceInFunction(
      "S572",
      ONBOARDING_FN,
      "require_read_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);",
      "require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);",
    ),
  ],
  [
    "S573 dispensa vale para a equipe toda",
    replaceInFunction(
      "S573",
      ONBOARDING_FN,
      "where d.academy_id = p_academy_id and d.user_id = (select auth.uid()));",
      "where d.academy_id = p_academy_id);",
    ),
  ],
  [
    "S574 dispensar com o guarda (a suspensa não dispensa)",
    replaceInFunction(
      "S574",
      DISMISS_FN,
      "perform private.require_unguarded_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);",
      "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);",
    ),
  ],
  [
    "S575 mensagem de quem não é da academia",
    replaceInFunction("S575", SEND_FN, SEND_GATE, "  perform 1;"),
  ],
  [
    "S576 mensagem com o guarda (a suspensa não pede ajuda)",
    replaceInFunction(
      "S576",
      SEND_FN,
      SEND_GATE,
      "  perform private.require_role(p_academy_id,\n    array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);",
    ),
  ],
  [
    "S577 mensagem sem o teto de 2.000",
    replaceInFunction("S577", SEND_FN, "char_length(v_body) > 2000", "char_length(v_body) > 5000"),
  ],
  [
    "S578 mensagem sem o limite por pessoa",
    replaceInFunction(
      "S578",
      SEND_FN,
      "perform private.consume_rate_limit('support_message', (select auth.uid()), 10, interval '1 hour');",
      "null;",
    ),
  ],
  [
    "S579 limite da mensagem por academia, não por pessoa",
    replaceInFunction(
      "S579",
      SEND_FN,
      "consume_rate_limit('support_message', (select auth.uid()), 10,",
      "consume_rate_limit('support_message', p_academy_id, 10,",
    ),
  ],
  [
    "S580 cada um lê as mensagens da academia toda",
    replaceInFunction(
      "S580",
      MINE_FN,
      "where m.academy_id = p_academy_id and m.author_id = (select auth.uid())",
      "where m.academy_id = p_academy_id",
    ),
  ],
  [
    "S581 lista da plataforma aberta",
    replaceInFunction(
      "S581",
      PLATFORM_MSGS_FN,
      "  perform private.require_platform_admin();\n  if p_status is not null",
      "  if p_status is not null",
    ),
  ],
  [
    "S582 a academia muda a situação da mensagem",
    replaceInFunction(
      "S582",
      STATUS_FN,
      "  perform private.require_platform_admin();\n  if p_status is null",
      "  if p_status is null",
    ),
  ],
  [
    "S583 situação sem quem mudou",
    replaceInFunction(
      "S583",
      STATUS_FN,
      "status_changed_by = (select auth.uid())",
      "status_changed_by = null",
    ),
  ],
  [
    "S584 leitura direta das mensagens",
    "grant select on public.support_messages to authenticated;",
  ],
  [
    "S585 limite que nunca recusa",
    replaceInFunction(
      "S585",
      CONSUME_FN,
      "if v_count > p_max then raise exception 'rate_limited'; end if;",
      "null;",
    ),
  ],
  [
    "S586 limite com uma tentativa a mais",
    replaceInFunction("S586", CONSUME_FN, "if v_count > p_max then", "if v_count > p_max + 1 then"),
  ],
  [
    "S587 limite sem limpar as janelas velhas",
    replaceInFunction(
      "S587",
      CONSUME_FN,
      "  delete from private.action_rate_limits r\n  where r.bucket = p_bucket and r.key = p_key and r.window_start < v_window;",
      "  perform 1;",
    ),
  ],
  [
    "S588 limpeza apaga a janela de outras chaves",
    replaceInFunction(
      "S588",
      CONSUME_FN,
      "where r.bucket = p_bucket and r.key = p_key and r.window_start < v_window;",
      "where r.window_start < v_window;",
    ),
  ],
  [
    "S589 a API chama o contador direto",
    `grant usage on schema private to authenticated;
grant execute on function ${CONSUME_FN} to authenticated;`,
  ],
  [
    "S590 convite da equipe sem o limite",
    replaceInFunction(
      "S590",
      "public.create_invitation(uuid, text, public.academy_role)",
      "perform private.consume_rate_limit('invitation', p_academy_id, 30, interval '1 hour');\n  if exists",
      "null;\n  if exists",
    ),
  ],
  [
    "S591 convite do portal sem o limite",
    replaceInFunction(
      "S591",
      "public.create_portal_invitation(uuid, text, uuid)",
      "perform private.consume_rate_limit('invitation', p_academy_id, 30, interval '1 hour');",
      "null;",
    ),
  ],
  [
    "S592 convite: limite antes do guarda da suspensa",
    replaceInFunction(
      "S592",
      "public.create_invitation(uuid, text, public.academy_role)",
      "  perform private.require_writable_academy(p_academy_id);\n  -- Sprint 10a: limite de convites por academia.\n  perform private.consume_rate_limit('invitation', p_academy_id, 30, interval '1 hour');",
      "  perform private.consume_rate_limit('invitation', p_academy_id, 30, interval '1 hour');\n  perform private.require_writable_academy(p_academy_id);",
    ),
  ],
  [
    "S593 porta sem o guarda usada por outra função",
    replaceInFunction(
      "S593",
      "public.save_membership_plan(uuid, uuid, text, integer, text)",
      "private.require_role(",
      "private.require_unguarded_role(",
    ),
  ],
  // Correções das revisões da 10a (20261231000200_pilot_review_fixes.sql, arquivo 45).
  [
    "S594 normalizar sem os caracteres de controle (BD-M1)",
    replaceInFunction(
      "S594",
      SQUISH_FN,
      "'[\\s\\u0001-\\u001f\\u007f-\\u009f",
      "'[\\s\\u007f-\\u009f",
    ),
  ],
  [
    "S595 aparar antes de normalizar o nome (BD-M1)",
    replaceInFunction(
      "S595",
      IMPORT_FN,
      "v_name := private.squish_text(v_row ->> 'full_name');",
      "v_name := regexp_replace(btrim(coalesce(v_row ->> 'full_name', '')), '\\s+', ' ', 'g');",
    ),
  ],
  [
    "S596 chave de duplicado sem normalizar o espaço",
    replaceInFunction(
      "S596",
      "private.import_name_key(text)",
      "select private.squish_text(private.normalize_search(p_name));",
      "select private.normalize_search(p_name);",
    ),
  ],
  [
    "S597 gravação sem a trava da academia (SEG-B1)",
    replaceInFunction(
      "S597",
      IMPORT_FN,
      "perform pg_advisory_xact_lock(hashtext('beltflow.import_students'), hashtext(p_academy_id::text));",
      "null;",
    ),
  ],
  [
    "S598 ler quem já existe antes da trava (SEG-B1)",
    [
      replaceInFunction("S598", IMPORT_FN, SEEN_BLOCK, ""),
      replaceInFunction(
        "S598",
        IMPORT_FN,
        "  v_today := private.today_in(p_academy_id);\n",
        `  v_today := private.today_in(p_academy_id);\n${SEEN_BLOCK}`,
      ),
    ].join("\n"),
  ],
  [
    "S599 importar sem o teto do corpo (BD-B3)",
    replaceInFunction(
      "S599",
      IMPORT_FN,
      "if octet_length(p_rows::text) > 2097152 then",
      "if false then",
    ),
  ],
  [
    "S600 campos do aluno sem o teto bruto (BD-B3)",
    replaceInFunction(
      "S600",
      IMPORT_FN,
      "         or char_length(v_row ->> f.k) > f.max_len\n      order by f.pos limit 1;",
      "      order by f.pos limit 1;",
    ),
  ],
  [
    "S601 campos do responsável sem o teto bruto (BD-B3)",
    replaceInFunction(
      "S601",
      IMPORT_FN,
      "where jsonb_typeof(v_row -> f.k) not in ('string', 'null') or char_length(v_row ->> f.k) > f.max_len) then",
      "where jsonb_typeof(v_row -> f.k) not in ('string', 'null')) then",
    ),
  ],
  [
    "S602 linha que não é objeto vira nome inválido (BD-B4)",
    replaceInFunction(
      "S602",
      IMPORT_FN,
      "v_err := 'import_row_invalid';",
      "v_err := 'import_name_invalid';",
    ),
  ],
  [
    "S603 campo que não é texto aceito (BD-B4)",
    replaceInFunction(
      "S603",
      IMPORT_FN,
      "      where (jsonb_typeof(v_row -> f.k) not in ('string', 'null')\n             and not (f.k = 'degree' and jsonb_typeof(v_row -> f.k) = 'number'))\n         or char_length",
      "      where char_length",
    ),
  ],
  [
    "S604 telefone com letra aceito (BD-B4)",
    replaceInFunction(
      "S604",
      IMPORT_FN,
      "(v_phone_raw ~ '[^0-9 ()+./-]' or v_phone !~",
      "(v_phone !~",
    ),
  ],
  [
    "S605 qualquer parentesco vira responsável legal (SEG-B2)",
    replaceInFunction(
      "S605",
      IMPORT_FN,
      "v_g_legal := v_has_guardian and v_g_rel in ('mother', 'father', 'legal_guardian');",
      "v_g_legal := v_has_guardian;",
    ),
  ],
  [
    "S606 responsável existente duplicado (BD-B6)",
    replaceInFunction(
      "S606",
      IMPORT_FN,
      "if v_g_found is null and v_g_email is not null then",
      "if false then",
    ),
  ],
  [
    "S607 responsável de outra academia reaproveitado (BD-B6)",
    replaceInFunction(
      "S607",
      IMPORT_FN,
      "where g.academy_id = p_academy_id and g.email = v_g_email",
      "where g.email = v_g_email",
    ),
  ],
  [
    "S608 duplicado sem dizer de onde veio (UX-M1)",
    replaceInFunction(
      "S608",
      IMPORT_FN,
      "when (v_seen ->> v_key)::integer = 0 then 'import_duplicate_existing'",
      "when true then 'import_duplicate_existing'",
    ),
  ],
  [
    "S609 repetido no arquivo marcado como já cadastrado (UX-M1)",
    replaceInFunction(
      "S609",
      IMPORT_FN,
      "v_seen := v_seen || jsonb_build_object(v_key, v_i);",
      "v_seen := v_seen || jsonb_build_object(v_key, 0);",
    ),
  ],
  [
    "S610 mensagem aceita caminho protocol-relative (BD-B7)",
    replaceInFunction(
      "S610",
      SEND_FN,
      "v_path !~ '^/([^/\\\\?#[:space:]][^\\\\?#[:space:]]*)?$'",
      "v_path !~ '^/[^?#[:space:]]*$'",
    ),
  ],
  [
    "S611 CHECK do caminho como era (BD-B7)",
    `alter table public.support_messages drop constraint support_messages_page_path;
alter table public.support_messages add constraint support_messages_page_path check (page_path is null
  or (char_length(page_path) between 1 and 200 and page_path ~ '^/[^?#[:space:]]*$'));`,
  ],
  [
    "S612 mensagem sem caractere visível aceita (BD-B7)",
    replaceInFunction("S612", SEND_FN, " or private.squish_text(v_body) = ''", ""),
  ],
  [
    "S613 plataforma sem o e-mail de quem mandou (UX-M7)",
    replaceInFunction(
      "S613",
      PLATFORM_MSGS_FN,
      "m.status_changed_at, u.email::text",
      "m.status_changed_at, null::text",
    ),
  ],
  [
    "S614 a API chama a normalização direto",
    `grant usage on schema private to authenticated;
grant execute on function ${SQUISH_FN} to authenticated;`,
  ],
];

// Sprint 10c (A1, D-10c-1 e D-10c-2): matrícula com data retroativa.
const ENROLL_FN = "public.enroll_student(uuid, uuid, date)";
const BACKDATE = [
  [
    "S615 professor matricula com data retroativa",
    replaceInFunction(
      "S615",
      ENROLL_FN,
      "if v_role not in ('owner', 'admin') then raise",
      "if false then raise",
    ),
  ],
  [
    "S616 data retroativa sem o limite de 30 dias",
    replaceInFunction("S616", ENROLL_FN, " or v_start < v_today - 30", ""),
  ],
  [
    "S617 data de início no futuro aceita",
    replaceInFunction("S617", ENROLL_FN, "if v_start > v_today or", "if false or"),
  ],
  [
    "S618 limite de 31 dias em vez de 30",
    replaceInFunction("S618", ENROLL_FN, "v_today - 30", "v_today - 31"),
  ],
  [
    "S619 início antes da matrícula do aluno na academia",
    replaceInFunction(
      "S619",
      ENROLL_FN,
      "if v_start < v_student.enrolled_on then",
      "if false then",
    ),
  ],
  [
    "S620 início sobrepondo a matrícula anterior na turma",
    replaceInFunction("S620", ENROLL_FN, "and e.ends_on >= v_start", "and false"),
  ],
  [
    "S621 a data escolhida é ignorada (sempre hoje)",
    replaceInFunction(
      "S621",
      ENROLL_FN,
      "v_student.id, v_start, (select auth.uid())",
      "v_student.id, v_today, (select auth.uid())",
    ),
  ],
  ["S622 anon executa enroll_student", `grant execute on function ${ENROLL_FN} to anon;`],
  [
    "S623 professor perde a matrícula de hoje",
    replaceInFunction("S623", ENROLL_FN, "if v_start <> v_today then", "if true then"),
  ],
  [
    "S624 sem a trava das matrículas no caminho retroativo",
    replaceInFunction(
      "S624",
      ENROLL_FN,
      "and e.student_id = v_student.id\n      for update;",
      "and e.student_id = v_student.id;",
    ),
  ],
];

// Revisão geral antes do piloto (arquivo 48, 20270101000100): a chave de serviço com o mínimo. S630 a
// S632 mexem no padrão dos objetos novos, como faz a opção "Automatically expose new tables" ligada.
const SERVICE_KEY = [
  ["S625 a chave de serviço lê alunos", "grant select on public.students to service_role;"],
  [
    "S626 a chave de serviço lê uma coluna só",
    "grant select (full_name) on public.students to service_role;",
  ],
  ["S627 TRUNCATE de volta às presenças", "grant truncate on public.attendance to service_role;"],
  [
    "S628 a chave de serviço exporta uma academia",
    "grant execute on function public.export_academy_data(uuid) to service_role;",
  ],
  [
    "S629 o formulário do site perde o execute",
    "revoke execute on function public.submit_public_lead(text, jsonb, text, text) from service_role;",
  ],
  [
    "S630 tabela nova nasce aberta para a chave de serviço",
    "alter default privileges in schema public grant select, insert, update, delete on tables to service_role;",
  ],
  [
    "S631 sequência nova nasce aberta para a chave de serviço",
    "alter default privileges in schema public grant usage, select on sequences to service_role;",
  ],
  [
    "S632 função nova nasce executável por quem está logado",
    "alter default privileges in schema public grant execute on functions to authenticated;",
  ],
  [
    "S633 a chave de serviço alcança uma sequência",
    "grant usage on sequence public.student_status_events_id_seq to service_role;",
  ],
];

const GROUPS = [
  {
    sprint: "03",
    files: [
      "12_classes_isolation",
      "13_classes_roles",
      "14_attendance_rules",
      "15_classes_constraints",
    ],
    sabotages: SPRINT_03,
  },
  {
    sprint: "04",
    files: [
      "16_graduation_isolation",
      "17_graduation_roles",
      "18_graduation_rules",
      "19_graduation_constraints",
    ],
    sabotages: SPRINT_04,
  },
  {
    sprint: "ordem",
    files: ["14_attendance_rules", "20_attendance_ordering"],
    sabotages: ORDERING,
  },
  {
    sprint: "05",
    files: [
      "21_finance",
      "22_finance_review",
      "23_academy_attendance_rate",
      "24_payment_request_id",
    ],
    sabotages: FINANCE,
  },
  {
    sprint: "privacidade",
    files: ["10_guardian_create_and_link", "25_minor_photo_guardian"],
    sabotages: PRIVACY,
  },
  {
    sprint: "06a",
    files: ["18_graduation_rules", "26_certificates", "27_certificates_review"],
    sabotages: CERTIFICATES,
  },
  {
    sprint: "06b",
    files: ["02_tenant_isolation", "28_audit_feed"],
    sabotages: AUDIT,
  },
  {
    sprint: "07a",
    files: [
      "18_graduation_rules",
      "26_certificates",
      "27_certificates_review",
      "29_portal",
      "30_portal_review",
    ],
    sabotages: PORTAL,
  },
  {
    sprint: "07b",
    files: ["01_rls_baseline", "31_crm_site", "32_crm_site_review", "33_crm_conversion_guardian"],
    sabotages: CRM_SITE,
  },
  {
    sprint: "08a",
    files: ["01_rls_baseline", "34_actions", "35_results", "37_actions_review"],
    sabotages: ACTIONS,
  },
  {
    sprint: "08b",
    files: [
      "01_rls_baseline",
      "29_portal",
      "35_results",
      "36_championships",
      "38_championships_review",
    ],
    sabotages: CHAMPIONSHIPS,
  },
  {
    sprint: "09a",
    files: ["39_platform_billing", "40_academy_write_guard", "41_billing_review"],
    sabotages: BILLING,
  },
  {
    sprint: "10a",
    files: [
      "40_academy_write_guard",
      "42_student_import",
      "43_data_export",
      "44_pilot_support",
      "45_pilot_review_fixes",
    ],
    sabotages: PILOT,
  },
  {
    sprint: "10c",
    files: ["13_classes_roles", "46_enrollment_backdate", "47_enrollment_backdate_review"],
    sabotages: BACKDATE,
  },
  {
    sprint: "revisao",
    files: ["48_service_key_least_privilege"],
    sabotages: SERVICE_KEY,
  },
];

// As mais novas moram em scripts/sabotages/, um arquivo por migration, com { sprint, files, sabotages }.
const MODULES = path.join(ROOT, "scripts", "sabotages");
for (const file of readdirSync(MODULES)
  .filter((name) => name.endsWith(".mjs"))
  .sort()) {
  const { sprint, files, sabotages } = await import(pathToFileURL(path.join(MODULES, file)).href);
  // db-clones roda cada grupo numa cópia com o nome dele: dois iguais se atropelam.
  if (GROUPS.some((group) => group.sprint === sprint))
    throw new Error(`Dois grupos de sabotagem com o nome "${sprint}": ${file}.`);
  GROUPS.push({ sprint, files, sabotages });
}

const FINGERPRINT = `select 'FP:' || md5(string_agg(x, '|' order by x)) from (
  select pg_get_functiondef(p.oid) as x from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind in ('f', 'p')
  union all
  select tablename || policyname || coalesce(qual, '') || coalesce(with_check, '') from pg_policies where schemaname = 'public'
  union all
  select conrelid::regclass::text || conname || pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace
  union all
  select table_name || grantee || privilege_type from information_schema.role_table_grants where table_schema = 'public'
) s;`;

function psql(sql) {
  const run = spawnSync(
    "docker",
    [
      "exec",
      "-i",
      CONTAINER,
      "psql",
      "-U",
      "postgres",
      "-d",
      DATABASE,
      "-X",
      "-q",
      "-t",
      "-A",
      "-v",
      "ON_ERROR_STOP=0",
    ],
    { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  if (run.error) throw run.error;
  return `${run.stdout}\n${run.stderr}`;
}

/** Os helpers de 00_helpers.sql sem a transação, o plano e o finish do próprio arquivo. */
function helpers() {
  const skip = [
    /^begin;$/,
    /^commit;$/,
    /^select plan\(\d+\);$/,
    /^select has_schema\('tests'\);$/,
    /^select \* from finish\(\);$/,
    /^create extension/,
  ];
  return readFileSync(path.join(TESTS, "00_helpers.sql"), "utf8")
    .split(/\r?\n/)
    .filter((line) => !skip.some((pattern) => pattern.test(line.trim())))
    .join("\n");
}

/** O corpo do arquivo de teste sem o begin inicial e o rollback final. */
function body(file) {
  const lines = readFileSync(path.join(TESTS, `${file}.sql`), "utf8").split(/\r?\n/);
  const first = lines.findIndex((line) => line.trim() === "begin;");
  let last = -1;
  lines.forEach((line, index) => {
    if (line.trim() === "rollback;") last = index;
  });
  if (first < 0 || last < 0) throw new Error(`${file}: esperava begin; e rollback;`);
  return lines.filter((_, index) => index !== first && index !== last).join("\n");
}

function run(file, sabotage) {
  const out = psql(
    [
      "begin;",
      "create extension if not exists pgtap with schema extensions;",
      "set local search_path = public, extensions;",
      helpers(),
      sabotage ?? "",
      `select '${APPLIED}';`,
      body(file),
      "rollback;",
    ].join("\n"),
  );
  const lines = out.split(/\r?\n/);
  const plan = Number(lines.find((line) => /^1\.\.\d+$/.test(line))?.slice(3) ?? NaN);
  return {
    applied: lines.includes(APPLIED),
    ok: lines.filter((line) => line.startsWith("ok ")).length,
    notOk: lines.filter((line) => line.startsWith("not ok")).length,
    errors: lines.filter((line) => line.includes("ERROR:")).length,
    plan,
    firstError: lines.find((line) => line.includes("ERROR:")) ?? "",
  };
}

const fingerprint = () =>
  psql(FINGERPRINT)
    .split(/\r?\n/)
    .find((line) => line.startsWith("FP:"));

// --list só mostra os nomes dos grupos, um por linha (scripts/db-clones.mjs usa).
if (process.argv[2] === "--list") {
  console.log(GROUPS.map((g) => g.sprint).join("\n"));
  process.exit(0);
}

let problems = 0;
let pending = 0;
let total = 0;
const before = fingerprint();
if (!before) {
  console.error(`Sem resposta do banco: o contêiner ${CONTAINER} está rodando?`);
  process.exit(1);
}

// --apply: cada sabotagem na transação dela, desfeita, numa conexão só e sem rodar teste nenhum.
if (process.argv[2] === "--apply") {
  const all = GROUPS.flatMap(({ sprint, sabotages }) => sabotages.map((s) => [sprint, ...s]));
  const attempt = ([, , sql], mark) =>
    ["begin;", sql, `select '${APPLIED} ${mark}';`, "rollback;"].join("\n");
  const lines = new Set(psql(all.map(attempt).join("\n")).split(/\r?\n/));
  const stale = all.filter((_, mark) => !lines.has(`${APPLIED} ${mark}`));
  for (const item of stale) {
    const error = psql(attempt(item, 0))
      .split(/\r?\n/)
      .find((line) => line.includes("ERROR:"));
    console.log(`NÃO SE APLICA [${item[0]}] ${item[1]}: ${error ?? "sem resposta"}`);
  }
  const intact = fingerprint() === before;
  console.log(
    `${all.length} sabotagens; ${stale.length} não se aplica(m). Schema intacto: ${intact}.`,
  );
  process.exit(stale.length > 0 || !intact ? 1 : 0);
}

// "revisao" roda também "revisao-chamada", "revisao-convites"...; com --exact, só o grupo desse nome.
const only = process.argv[2];
const exact = process.argv[3] === "--exact";
const chosen = GROUPS.filter(
  ({ sprint }) => !only || sprint === only || (!exact && sprint.startsWith(`${only}-`)),
);
if (chosen.length === 0) {
  console.error(`Grupo desconhecido: ${only}. Existem: ${GROUPS.map((g) => g.sprint).join(", ")}.`);
  process.exit(1);
}
for (const { sprint, files, sabotages } of chosen) {
  console.log(`\n--- Sprint ${sprint} ---`);
  const present = files.filter((file) => existsSync(path.join(TESTS, `${file}.sql`)));
  const missing = files.filter((file) => !present.includes(file));
  if (missing.length > 0) console.log(`AVISO: arquivos ainda ausentes: ${missing.join(", ")}`);

  for (const file of present) {
    const result = run(file);
    const clean =
      result.applied && result.notOk === 0 && result.errors === 0 && result.ok === result.plan;
    if (!clean) problems += 1;
    console.log(
      `sem sabotagem ${file.padEnd(26)} ${clean ? "verde" : "FALHOU"} (${result.ok}/${result.plan}) ${result.firstError}`,
    );
  }

  for (const [name, sql] of sabotages) {
    total += 1;
    const caughtBy = [];
    let applied = true;
    for (const file of present) {
      const result = run(file, sql);
      if (!result.applied) {
        applied = false;
        console.log(`${name.padEnd(56)} NÃO APLICOU: ${result.firstError}`);
        break;
      }
      if (result.notOk > 0 || result.errors > 0 || result.ok !== result.plan) {
        caughtBy.push(`${file} (${result.notOk} falha(s)${result.errors ? ", erro" : ""})`);
      }
    }
    if (!applied) {
      problems += 1;
      continue;
    }
    if (caughtBy.length > 0) {
      console.log(`${name.padEnd(56)} PEGA: ${caughtBy.join("; ")}`);
    } else if (missing.length > 0) {
      pending += 1;
      console.log(
        `${name.padEnd(56)} PENDENTE (escapou dos presentes; faltam ${missing.join(", ")})`,
      );
    } else {
      problems += 1;
      console.log(`${name.padEnd(56)} ESCAPOU`);
    }
  }
}

const after = fingerprint();
if (after !== before) {
  problems += 1;
  console.error("O schema mudou depois das rodadas: alguma transação não foi desfeita.");
}
console.log(
  `\n${total} sabotagens; ${problems} problema(s); ${pending} pendente(s). Schema intacto: ${after === before}.`,
);
if (problems > 0 || pending > 0) process.exitCode = 1;
