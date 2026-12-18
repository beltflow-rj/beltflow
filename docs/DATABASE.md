# Modelo de dados inicial (proposta, não migration executável)
UUIDs, created_at/updated_at quando aplicável, chaves estrangeiras, índices por academy_id e consultas, restrições de unicidade. Entidades privadas de academia possuem academy_id; referências entre entidades devem impedir associação cruzada por FK composta ou mecanismo equivalente. Histórico financeiro e graduação não deve ser sobrescrito silenciosamente.

| Tabela | Campos/relações essenciais |
|---|---|
| profiles | id vinculado a auth.users, nome |
| academies | id, nome, slug único, status |
| academy_memberships | academy_id, user_id, role, status; vínculo único conforme modelo de papéis |
| academy_settings | academy_id, timezone, branding, regras |
| branches | academy_id, nome, endereço |
| students | academy_id, profile_id opcional, nome, nascimento, status, matrícula |
| guardians | academy_id, profile_id opcional, contatos |
| student_guardians | academy_id, student_id, guardian_id, vínculo verificado |
| instructors | academy_id, membership_id |
| classes | academy_id, branch_id, instructor_id, nome |
| class_schedules | academy_id, class_id, dia, horário |
| class_sessions | academy_id, class_id, início, status |
| enrollments | academy_id, student_id, class_id, vigência |
| attendance | academy_id, session_id, student_id, status, registrado_por; único sessão/aluno |
| belt_systems | academy_id, nome, categoria |
| belt_levels | academy_id, system_id, faixa, grau, ordem |
| graduation_rules | academy_id, belt_level_id, critérios versionados |
| graduations | academy_id, student_id, belt_level_id, data, approved_by, motivo |
| evaluation_criteria | academy_id, nome, escala |
| technical_evaluations | academy_id, student_id, criterion_id, nota, professor, data |
| membership_plans | academy_id, nome, valor_centavos |
| student_subscriptions | academy_id, student_id, plan_id, vigência |
| invoices | academy_id, subscription_id, competência, vencimento, valor, status |
| payments | academy_id, invoice_id, valor, data, referência, registrado_por |
| certificate_templates | academy_id, versão, configuração |
| certificates | academy_id, graduation_id, template_version, snapshot, arquivo, token público opcional |
| championships | evento, organizador, data, local, URL oficial, status |
| competition_entries | academy_id, championship_id, student_id, categoria |
| competition_results | academy_id, entry_id, resultado |
| academy_websites | academy_id, conteúdo, slug, publicado |
| leads | academy_id, contato, status, origem |
| lead_activities | academy_id, lead_id, ação, data |
| notifications | academy_id, destinatário, tipo, status |
| automation_rules | academy_id, tipo, configuração, ativo |
| automation_runs | academy_id, rule_id, dedupe_key, resultado |
| platform_plans | nome, preço, limites |
| platform_subscriptions | academy_id, plan_id, status, provedor |
| audit_logs | academy_id quando aplicável, ator, ação, entidade, data |
| consents | academy_id, titular/responsável, finalidade, versão, data, revogação |

Implementar somente tabelas necessárias por sprint. Definir transações para graduação e emissão, reconciliação de pagamentos, cancelamento/estorno, regras de competência e índices após análise. Não guardar informações médicas sem necessidade. Seed exclusivamente sintético.
