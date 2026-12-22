# O que o Security Advisor do Supabase deve mostrar

> **Arquivo gerado**, não edite à mão: `node scripts/security-advisor.mjs --write`, com o banco local em dia. Banco até a migration `20270101000100`.
> **Para que serve:** no dia da subida, o painel lista mais de cem avisos. Quase todos são o desenho do app. O que importa é um nome **fora** desta lista. Como comparar: `docs/CLOUD_RUNBOOK.md`, passo 2.6.

## Função aberta a quem não entrou: 1

Aviso `anon_security_definer_function_executable`. Só o site público da academia. Ela devolve o que o visitante já vê na página, e nada mais.

- `public.public_site`

## Funções abertas a quem entrou: 145

Aviso `authenticated_security_definer_function_executable`. São as portas do app. Cada uma confere por dentro quem chamou, a academia e o papel, e tem teste negativo no pgTAP.

- `public.academy_attendance_rate`
- `public.academy_billing_banner`
- `public.academy_onboarding`
- `public.academy_results`
- `public.academy_results_rows`
- `public.accept_invitation`
- `public.accept_portal_invitation`
- `public.act_on_alert`
- `public.add_lead_event`
- `public.add_student_note`
- `public.alert_counts`
- `public.alert_history`
- `public.approve_graduation`
- `public.archive_academy_championship`
- `public.attendance_tab_clock`
- `public.audit_actors`
- `public.audit_feed`
- `public.cancel_academy_subscription`
- `public.cancel_invoice`
- `public.cancel_platform_invoice`
- `public.cancel_session`
- `public.certificate_candidates`
- `public.change_member_role`
- `public.change_student_status`
- `public.clear_competition_result`
- `public.close_session`
- `public.confirm_starting_belt`
- `public.convert_lead_to_student`
- `public.create_academy`
- `public.create_and_link_guardian`
- `public.create_guardian`
- `public.create_invitation`
- `public.create_lead`
- `public.create_portal_invitation`
- `public.create_student`
- `public.delete_competition_entry`
- `public.delete_lead`
- `public.discard_spam_leads`
- `public.dismiss_alert`
- `public.dismiss_onboarding`
- `public.end_academy_pilot`
- `public.end_subscription`
- `public.enroll_student`
- `public.export_academy_data`
- `public.extend_trial`
- `public.finance_summary`
- `public.generate_invoices`
- `public.generate_platform_invoices`
- `public.get_alert`
- `public.get_championship`
- `public.get_invitation_preview`
- `public.get_platform_settings`
- `public.get_portal_invitation_preview`
- `public.graduation_eligibility`
- `public.import_students`
- `public.is_platform_admin`
- `public.issue_certificate`
- `public.issue_certificates_for_date`
- `public.link_guardian`
- `public.list_alerts`
- `public.list_championships`
- `public.list_competition_candidates`
- `public.list_competition_entries`
- `public.list_platform_plans`
- `public.medal_board`
- `public.my_platform_invoices`
- `public.my_platform_subscription`
- `public.my_support_messages`
- `public.open_session`
- `public.platform_academies_overview`
- `public.platform_academy_events`
- `public.platform_academy_invoices`
- `public.platform_academy_subscription`
- `public.platform_archive_championship`
- `public.platform_billing_summary`
- `public.platform_save_academy_site`
- `public.platform_save_championship`
- `public.platform_support_messages`
- `public.portal_attendance`
- `public.portal_certificate_snapshot`
- `public.portal_certificates`
- `public.portal_competitions`
- `public.portal_contexts`
- `public.portal_graduations`
- `public.portal_invoices`
- `public.portal_overview`
- `public.portal_schedule`
- `public.preview_platform_invoices`
- `public.reactivate_academy`
- `public.record_attendance`
- `public.record_competition_result`
- `public.record_payment`
- `public.record_platform_payment`
- `public.refresh_academy_alerts`
- `public.refresh_graduation_alerts`
- `public.release_spam_lead`
- `public.remove_member`
- `public.reverse_payment`
- `public.revoke_certificate`
- `public.revoke_invitation`
- `public.revoke_portal_access`
- `public.revoke_portal_invitation`
- `public.save_academy_championship`
- `public.save_alert_settings`
- `public.save_belt_system`
- `public.save_certificate_settings`
- `public.save_class`
- `public.save_competition_entry`
- `public.save_instructor`
- `public.save_membership_plan`
- `public.save_message_template`
- `public.save_platform_plan`
- `public.save_platform_settings`
- `public.send_support_message`
- `public.set_academy_plan`
- `public.set_class_archived`
- `public.set_class_show_on_site`
- `public.set_contact_opt_out`
- `public.set_degree_certificates`
- `public.set_graduation_approver`
- `public.set_plan_archived`
- `public.set_session_instructor`
- `public.set_site_published`
- `public.set_student_archived`
- `public.set_student_photo`
- `public.set_subscription_discount`
- `public.set_subscription_terms`
- `public.set_support_message_status`
- `public.snooze_alert`
- `public.student_attendance_summary`
- `public.student_belts`
- `public.student_competitions`
- `public.student_status_reasons`
- `public.subscribe_student`
- `public.suspend_academy`
- `public.unenroll_student`
- `public.unlink_guardian`
- `public.update_academy_settings`
- `public.update_finance_settings`
- `public.update_guardian`
- `public.update_lead_stage`
- `public.update_student`
- `public.verify_guardian_link`
- `public.void_graduation`
- `public.void_platform_payment`

## Tabelas com RLS e sem policy: 21

Aviso `rls_enabled_no_policy`. Fechadas de propósito: ninguém lê nem grava pela API, só as funções do banco.

- `private.action_rate_limits`
- `private.audit_entities`
- `private.audit_field_map`
- `private.audit_value_labels`
- `public.academy_counters`
- `public.alert_events`
- `public.alerts`
- `public.attendance_mark_clock`
- `public.audit_logs`
- `public.certificate_counters`
- `public.competition_entries`
- `public.competition_results`
- `public.platform_admins`
- `public.platform_invoices`
- `public.platform_payments`
- `public.platform_plans`
- `public.platform_settings`
- `public.platform_subscription_events`
- `public.platform_subscriptions`
- `public.public_rate_limits`
- `public.support_messages`

## Funções sem search_path fixo: 0

Aviso `function_search_path_mutable`. Tem de vir vazio: toda função do projeto fixa o search_path.

Nenhuma.

## Tabelas públicas sem RLS: 0

Aviso `rls_disabled_in_public`. Tem de vir vazio: é o aviso mais grave de todos.

Nenhuma.
