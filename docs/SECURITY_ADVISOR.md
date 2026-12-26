# O que o Security Advisor do Supabase deve mostrar

> **Arquivo gerado**, não edite à mão: `node scripts/security-advisor.mjs --write`, com o banco local em dia. Banco até a migration `20270101003300`.
> **Para que serve:** no dia da subida, o painel lista mais de cem avisos. Quase todos são o desenho do app. O que importa é um nome **fora** desta lista. Como comparar: `docs/CLOUD_RUNBOOK.md`, passo 2.6.

## Função aberta a quem não entrou: 2

Aviso `anon_security_definer_function_executable`. Só o site público da academia. Ela devolve o que o visitante já vê na página, e nada mais.

- `public.public_app(p_slug text)`
- `public.public_site(p_slug text)`

## Funções abertas a quem entrou: 209

Aviso `authenticated_security_definer_function_executable`. São as portas do app. Cada uma confere por dentro quem chamou, a academia e o papel, e tem teste negativo no pgTAP.

- `public.absent_all_sessions(p_academy_id uuid, p_from date, p_to date)`
- `public.academy_attendance_rate(p_academy_id uuid)`
- `public.academy_billing_banner(p_academy_id uuid)`
- `public.academy_onboarding(p_academy_id uuid)`
- `public.academy_results(p_academy_id uuid, p_month date)`
- `public.academy_results_rows(p_academy_id uuid, p_month date, p_metric text)`
- `public.accept_invitation(p_token text)`
- `public.accept_platform_contract(p_academy_id uuid, p_version integer, p_sha256 text, p_terms_sha256 text)`
- `public.accept_portal_invitation(p_token text, p_terms_version text)`
- `public.act_on_alert(p_academy_id uuid, p_alert_id uuid, p_channel text, p_outcome text, p_note text)`
- `public.add_lead_event(p_lead_id uuid, p_kind text, p_channel text, p_outcome text, p_note text)`
- `public.add_no_class_days(p_academy_id uuid, p_starts_on date, p_ends_on date, p_class_ids uuid[], p_reason text)`
- `public.add_platform_customization(p_academy_id uuid)`
- `public.add_student_note(p_student_id uuid, p_body text)`
- `public.alert_counts(p_academy_id uuid)`
- `public.alert_history(p_academy_id uuid, p_alert_id uuid)`
- `public.approve_academy_app_look(p_academy_id uuid, p_look_id uuid, p_seen_at timestamp with time zone)`
- `public.approve_graduation(p_student_id uuid, p_level_id uuid, p_degree smallint, p_graduated_on date, p_official_exceptions text[], p_notes text, p_justification text)`
- `public.archive_academy_championship(p_academy_id uuid, p_championship_id uuid)`
- `public.attendance_tab_clock(p_session_id uuid, p_tab_id uuid)`
- `public.audit_actors(p_academy_id uuid)`
- `public.audit_feed(p_academy_id uuid, p_from date, p_to date, p_actor_id uuid, p_kind text, p_cursor text)`
- `public.cancel_academy_subscription(p_academy_id uuid, p_reason text, p_cancel_unpaid boolean)`
- `public.cancel_invoice(p_invoice_id uuid, p_reason text)`
- `public.cancel_platform_invoice(p_invoice_id uuid, p_reason text)`
- `public.cancel_session(p_session_id uuid, p_reason text)`
- `public.certificate_approver_names(p_academy_id uuid, p_certificate_ids uuid[])`
- `public.certificate_candidates(p_academy_id uuid, p_from date, p_to date, p_student_id uuid)`
- `public.change_member_role(p_membership_id uuid, p_role public.academy_role)`
- `public.change_student_status(p_student_id uuid, p_to public.student_status, p_reason text)`
- `public.class_day_trials(p_class_id uuid, p_on date)`
- `public.clear_competition_result(p_academy_id uuid, p_entry_id uuid)`
- `public.clear_planned_absence(p_student_id uuid)`
- `public.clear_reported_baseline(p_academy_id uuid)`
- `public.close_session(p_session_id uuid)`
- `public.confirm_starting_belt(p_student_id uuid, p_level_id uuid, p_degree smallint, p_belt_since date, p_degree_since date, p_prior_kids_belt public.belt_color, p_notes text, p_justification text)`
- `public.confirm_starting_belts(p_academy_id uuid, p_rows jsonb)`
- `public.convert_lead_to_student(p_lead_id uuid, p_full_name text, p_birth_date date, p_email text, p_phone text, p_status public.student_status, p_enrolled_on date, p_declared_belt public.belt_color, p_declared_degree smallint, p_notice_version text, p_guardian_full_name text, p_guardian_email text, p_guardian_phone text, p_guardian_relationship public.guardian_relationship, p_guardian_is_legal boolean)`
- `public.create_academy(p_name text, p_slug text, p_owner_email text)`
- `public.create_and_link_guardian(p_student_id uuid, p_full_name text, p_email text, p_phone text, p_relationship public.guardian_relationship, p_is_legal boolean)`
- `public.create_guardian(p_academy_id uuid, p_full_name text, p_email text, p_phone text)`
- `public.create_invitation(p_academy_id uuid, p_email text, p_role public.academy_role)`
- `public.create_lead(p_academy_id uuid, p_source text, p_full_name text, p_phone text, p_email text, p_for_minor boolean, p_participant_first_name text, p_participant_age integer, p_class_id uuid, p_preferred_period text, p_message text)`
- `public.create_portal_invitation(p_academy_id uuid, p_kind text, p_target_id uuid)`
- `public.create_student(p_academy_id uuid, p_full_name text, p_birth_date date, p_email text, p_phone text, p_status public.student_status, p_enrolled_on date, p_declared_belt public.belt_color, p_declared_degree smallint, p_notice_version text)`
- `public.delete_competition_entry(p_academy_id uuid, p_entry_id uuid)`
- `public.delete_lead(p_lead_id uuid)`
- `public.discard_spam_leads(p_academy_id uuid)`
- `public.dismiss_alert(p_academy_id uuid, p_alert_id uuid, p_reason text, p_note text)`
- `public.dismiss_onboarding(p_academy_id uuid)`
- `public.end_academy_pilot(p_academy_id uuid, p_to text, p_reason text)`
- `public.end_subscription(p_subscription_id uuid, p_ends_on date)`
- `public.enroll_student(p_class_id uuid, p_student_id uuid, p_starts_on date)`
- `public.export_academy_data(p_academy_id uuid)`
- `public.extend_trial(p_academy_id uuid, p_days integer, p_reason text)`
- `public.finance_summary(p_academy_id uuid, p_competence date)`
- `public.find_open_invoices(p_ticket uuid, p_academy_id uuid, p_search text, p_student_id uuid)`
- `public.generate_invoices(p_academy_id uuid, p_competence date, p_cancelled_invoice_ids uuid[])`
- `public.generate_platform_invoices(p_period date, p_academy_id uuid)`
- `public.get_alert(p_academy_id uuid, p_alert_id uuid)`
- `public.get_championship(p_academy_id uuid, p_championship_id uuid)`
- `public.get_invitation_preview(p_token text)`
- `public.get_platform_settings()`
- `public.get_portal_invitation_preview(p_token text)`
- `public.graduation_eligibility(p_academy_id uuid, p_student_id uuid, p_on date)`
- `public.import_students(p_academy_id uuid, p_rows jsonb, p_notice_version text, p_commit boolean, p_plans_from date)`
- `public.is_platform_admin()`
- `public.issue_certificate(p_graduation_id uuid, p_request_id uuid, p_render_version integer)`
- `public.issue_certificates_for_date(p_academy_id uuid, p_date date, p_render_version integer)`
- `public.link_guardian(p_student_id uuid, p_guardian_id uuid, p_relationship public.guardian_relationship, p_is_legal boolean)`
- `public.list_alerts(p_academy_id uuid, p_kind text, p_subject_id uuid, p_include_snoozed boolean, p_limit integer, p_offset integer)`
- `public.list_championships(p_academy_id uuid, p_from date, p_state text, p_organizer text, p_include_past boolean)`
- `public.list_competition_candidates(p_academy_id uuid, p_championship_id uuid)`
- `public.list_competition_entries(p_academy_id uuid, p_championship_id uuid)`
- `public.list_platform_contract_versions()`
- `public.list_platform_plans()`
- `public.medal_board(p_academy_id uuid, p_year integer)`
- `public.my_contract(p_academy_id uuid, p_version integer)`
- `public.my_contract_acceptances(p_academy_id uuid)`
- `public.my_contract_status(p_academy_id uuid)`
- `public.my_notice_preferences(p_academy_slug text)`
- `public.my_payment_balance(p_payment_id uuid)`
- `public.my_payment_receipt(p_payment_id uuid)`
- `public.my_platform_invoices(p_academy_id uuid)`
- `public.my_platform_subscription(p_academy_id uuid)`
- `public.my_push_devices(p_academy_slug text, p_endpoint text)`
- `public.my_received_payments(p_academy_id uuid, p_on date)`
- `public.my_support_messages(p_academy_id uuid)`
- `public.never_came_students(p_academy_id uuid)`
- `public.notice_reach(p_academy_id uuid)`
- `public.notice_settings(p_academy_id uuid)`
- `public.open_session(p_class_id uuid, p_schedule_id uuid, p_session_date date, p_start_time time without time zone, p_duration_minutes smallint)`
- `public.overdue_students(p_academy_id uuid)`
- `public.payment_people(p_academy_id uuid)`
- `public.planned_absences_on(p_academy_id uuid, p_on date, p_student_id uuid)`
- `public.platform_academies_overview(p_status text, p_plan_code text)`
- `public.platform_academy_events(p_academy_id uuid)`
- `public.platform_academy_invoices(p_academy_id uuid)`
- `public.platform_academy_subscription(p_academy_id uuid)`
- `public.platform_archive_championship(p_championship_id uuid)`
- `public.platform_billing_summary(p_today date)`
- `public.platform_contract_overview()`
- `public.platform_due_day_outlook(p_academy_id uuid)`
- `public.platform_invoice_run_status()`
- `public.platform_missing_invoices()`
- `public.platform_next_invoice_run(p_day date)`
- `public.platform_owner_invitations()`
- `public.platform_save_academy_app_look(p_slug text, p_short_name text, p_app_name text, p_color text, p_icon_set uuid)`
- `public.platform_save_academy_site(p_slug text, p_headline text, p_about text, p_address_line text, p_whatsapp text, p_instagram text, p_contact_email text, p_logo_path text, p_privacy_text_version text)`
- `public.platform_save_championship(p_championship_id uuid, p_payload jsonb)`
- `public.platform_submit_academy_app_look(p_slug text)`
- `public.platform_support_messages(p_status text)`
- `public.platform_withdraw_academy_app_look(p_slug text)`
- `public.portal_announcements(p_academy_slug text, p_student_id uuid)`
- `public.portal_attendance(p_academy_slug text, p_student_id uuid, p_from date, p_to date)`
- `public.portal_certificate_snapshot(p_academy_slug text, p_certificate_id uuid)`
- `public.portal_certificates(p_academy_slug text, p_student_id uuid)`
- `public.portal_competitions(p_slug text, p_student_id uuid)`
- `public.portal_contexts()`
- `public.portal_graduations(p_academy_slug text, p_student_id uuid)`
- `public.portal_invoices(p_academy_slug text, p_student_id uuid)`
- `public.portal_overview(p_academy_slug text, p_student_id uuid)`
- `public.portal_schedule(p_academy_slug text, p_student_id uuid)`
- `public.portal_student_messages(p_academy_slug text, p_student_id uuid)`
- `public.preview_platform_invoices(p_period date, p_academy_id uuid)`
- `public.publish_platform_contract(p_version integer, p_title text, p_body text, p_change_summary text)`
- `public.push_device_status(p_academy_slug text, p_endpoint text)`
- `public.reactivate_academy(p_academy_id uuid, p_reason text)`
- `public.record_attendance(p_session_id uuid, p_entries jsonb)`
- `public.record_competition_result(p_academy_id uuid, p_entry_id uuid, p_placement text, p_notes text)`
- `public.record_payment(p_invoice_id uuid, p_amount_cents integer, p_paid_on date, p_method public.payment_method, p_reference text, p_request_id uuid)`
- `public.record_platform_payment(p_invoice_id uuid, p_amount_cents integer, p_paid_on date, p_method text, p_reference text, p_request_id uuid)`
- `public.refresh_academy_alerts(p_academy_id uuid, p_force boolean)`
- `public.refresh_graduation_alerts(p_academy_id uuid)`
- `public.register_push_device(p_academy_slug text, p_endpoint text, p_p256dh text, p_auth text, p_device text)`
- `public.reissue_owner_invitation(p_academy_id uuid, p_email text)`
- `public.release_spam_lead(p_lead_id uuid)`
- `public.remove_member(p_membership_id uuid)`
- `public.remove_my_push_device(p_id uuid)`
- `public.remove_no_class_days(p_academy_id uuid, p_id uuid)`
- `public.remove_platform_customization(p_academy_id uuid, p_reason text)`
- `public.remove_push_device(p_endpoint text, p_academy_slug text)`
- `public.reopen_session(p_session_id uuid)`
- `public.reverse_payment(p_payment_id uuid, p_reason text)`
- `public.revoke_certificate(p_certificate_id uuid, p_reason text)`
- `public.revoke_invitation(p_invitation_id uuid)`
- `public.revoke_portal_access(p_academy_id uuid, p_kind text, p_target_id uuid)`
- `public.revoke_portal_invitation(p_invitation_id uuid)`
- `public.save_academy_championship(p_academy_id uuid, p_championship_id uuid, p_payload jsonb)`
- `public.save_alert_settings(p_academy_id uuid, p_settings jsonb)`
- `public.save_announcement(p_academy_id uuid, p_id uuid, p_title text, p_body text, p_class_ids uuid[], p_expires_on date, p_seen_at timestamp with time zone)`
- `public.save_belt_system(p_system_id uuid, p_levels jsonb)`
- `public.save_certificate_settings(p_academy_id uuid, p_template_key text, p_accent_color text, p_title text, p_body text, p_lineage_line text, p_extra_signatures jsonb, p_logo_path text)`
- `public.save_class(p_academy_id uuid, p_class_id uuid, p_name text, p_audience public.class_audience, p_min_age smallint, p_max_age smallint, p_default_instructor_id uuid, p_capacity smallint, p_schedules jsonb)`
- `public.save_competition_entry(p_academy_id uuid, p_entry_id uuid, p_payload jsonb)`
- `public.save_instructor(p_academy_id uuid, p_instructor_id uuid, p_full_name text, p_belt public.belt_color, p_degree smallint, p_membership_id uuid, p_active boolean)`
- `public.save_membership_plan(p_academy_id uuid, p_plan_id uuid, p_name text, p_amount_cents integer, p_description text)`
- `public.save_message_template(p_academy_id uuid, p_kind text, p_body text)`
- `public.save_platform_plan(p_code text, p_payload jsonb)`
- `public.save_platform_settings(p_payload jsonb)`
- `public.save_reported_baseline(p_academy_id uuid, p_period text, p_source text, p_attendance_rate numeric, p_delinquency_rate numeric, p_overdue_count integer, p_due_count integer, p_new_enrollments integer, p_active_students integer, p_left_students integer, p_admin_hours numeric, p_admin_hours_now numeric, p_seen_at timestamp with time zone)`
- `public.send_student_message(p_student_id uuid, p_body text)`
- `public.send_support_message(p_academy_id uuid, p_kind text, p_body text, p_page_path text)`
- `public.set_academy_plan(p_academy_id uuid, p_plan_id uuid, p_reason text)`
- `public.set_class_archived(p_class_id uuid, p_archived boolean)`
- `public.set_class_show_on_site(p_class_id uuid, p_show boolean)`
- `public.set_contact_opt_out(p_subject_type text, p_subject_id uuid, p_value boolean)`
- `public.set_degree_certificates(p_academy_id uuid, p_enabled boolean)`
- `public.set_graduation_approver(p_membership_id uuid, p_allowed boolean)`
- `public.set_notice_preference(p_academy_slug text, p_kind text, p_wanted boolean)`
- `public.set_notice_setting(p_academy_id uuid, p_kind text, p_enabled boolean)`
- `public.set_payment_recorder(p_membership_id uuid, p_allowed boolean)`
- `public.set_plan_archived(p_plan_id uuid, p_archived boolean)`
- `public.set_planned_absence(p_student_id uuid, p_away_until date)`
- `public.set_platform_invoice_emails(p_academy_id uuid, p_enabled boolean)`
- `public.set_session_instructor(p_session_id uuid, p_instructor_id uuid)`
- `public.set_site_published(p_academy_id uuid, p_published boolean)`
- `public.set_student_archived(p_student_id uuid, p_archived boolean)`
- `public.set_student_photo(p_student_id uuid, p_path text)`
- `public.set_subscription_discount(p_academy_id uuid, p_discount_cents integer, p_discount_percent integer, p_until date, p_reason text)`
- `public.set_subscription_terms(p_academy_id uuid, p_due_day integer, p_grace_days integer, p_notes text, p_keep_month boolean)`
- `public.set_support_message_status(p_id uuid, p_status text)`
- `public.settle_push_device(p_endpoint text)`
- `public.snooze_alert(p_academy_id uuid, p_alert_id uuid, p_until date)`
- `public.start_academy_pilot(p_academy_id uuid, p_until date, p_reason text)`
- `public.start_invoice_search(p_academy_id uuid, p_search text, p_student_id uuid)`
- `public.starting_belt_queue(p_academy_id uuid)`
- `public.student_attendance_summary(p_student_id uuid, p_from date, p_to date)`
- `public.student_belts(p_academy_id uuid)`
- `public.student_competitions(p_academy_id uuid, p_student_id uuid)`
- `public.student_message_readers(p_student_id uuid)`
- `public.student_status_reasons(p_student_id uuid)`
- `public.subscribe_student(p_student_id uuid, p_plan_id uuid, p_starts_on date, p_discount_kind public.discount_kind, p_discount_value integer, p_due_day smallint, p_notes text)`
- `public.suspend_academy(p_academy_id uuid, p_reason_code text, p_note text)`
- `public.undo_student_import(p_academy_id uuid, p_import_id uuid, p_commit boolean, p_confirmed uuid[])`
- `public.unenroll_student(p_class_id uuid, p_student_id uuid)`
- `public.unlink_guardian(p_student_id uuid, p_guardian_id uuid)`
- `public.update_academy_settings(p_academy_id uuid, p_name text, p_timezone text, p_phone text, p_city text, p_state text)`
- `public.update_finance_settings(p_academy_id uuid, p_default_due_day smallint)`
- `public.update_guardian(p_guardian_id uuid, p_full_name text, p_email text, p_phone text)`
- `public.update_guardian_link(p_student_id uuid, p_guardian_id uuid, p_relationship public.guardian_relationship, p_is_legal boolean)`
- `public.update_lead_stage(p_lead_id uuid, p_stage text, p_trial_on date, p_trial_class_id uuid, p_lost_reason text)`
- `public.update_student(p_student_id uuid, p_full_name text, p_birth_date date, p_email text, p_phone text, p_enrolled_on date, p_declared_belt public.belt_color, p_declared_degree smallint)`
- `public.verify_guardian_link(p_student_id uuid, p_guardian_id uuid)`
- `public.void_graduation(p_graduation_id uuid, p_reason text)`
- `public.void_platform_payment(p_payment_id uuid, p_reason text)`
- `public.void_subscription(p_subscription_id uuid, p_reason text)`
- `public.withdraw_announcement(p_academy_id uuid, p_id uuid, p_seen_at timestamp with time zone)`
- `public.withdraw_student_message(p_id uuid)`

## Tabelas com RLS e sem policy: 33

Aviso `rls_enabled_no_policy`. Fechadas de propósito: ninguém lê nem grava pela API, só as funções do banco.

- `private.action_rate_limits`
- `private.audit_entities`
- `private.audit_field_map`
- `private.audit_value_labels`
- `private.invoice_search_tickets`
- `public.academy_counters`
- `public.academy_notice_settings`
- `public.alert_events`
- `public.alerts`
- `public.attendance_mark_clock`
- `public.audit_logs`
- `public.certificate_counters`
- `public.competition_entries`
- `public.competition_results`
- `public.notice_preferences`
- `public.notice_turns`
- `public.notices`
- `public.platform_admins`
- `public.platform_contract_acceptances`
- `public.platform_contract_versions`
- `public.platform_invoice_emails`
- `public.platform_invoice_extras`
- `public.platform_invoice_runs`
- `public.platform_invoices`
- `public.platform_payments`
- `public.platform_plans`
- `public.platform_settings`
- `public.platform_subscription_events`
- `public.platform_subscriptions`
- `public.public_rate_limits`
- `public.push_devices`
- `public.student_message_recipients`
- `public.support_messages`

## Funções sem search_path fixo: 0

Aviso `function_search_path_mutable`. Tem de vir vazio: toda função do projeto fixa o search_path.

Nenhuma.

## Tabelas públicas sem RLS: 0

Aviso `rls_disabled_in_public`. Tem de vir vazio: é o aviso mais grave de todos.

Nenhuma.
