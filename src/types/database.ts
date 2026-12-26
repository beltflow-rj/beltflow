
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "academies": {
                  Row: {
                    "created_at": string,"created_by": string | null,"degree_certificates": boolean,"id": string,"name": string,"slug": string,"status": Database["public"]['Enums']["academy_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"degree_certificates"?: boolean,"id"?: string,"name": string,"slug": string,"status"?: Database["public"]['Enums']["academy_status"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"degree_certificates"?: boolean,"id"?: string,"name"?: string,"slug"?: string,"status"?: Database["public"]['Enums']["academy_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "academies_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"academy_app_looks": {
                  Row: {
                    "academy_id": string,"app_name": string,"approved_at": string | null,"approved_by": string | null,"color": string,"created_at": string,"icon_set": string | null,"id": string,"short_name": string,"status": string,"submitted_at": string | null,"submitted_by": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"app_name": string,"approved_at"?: string | null,"approved_by"?: string | null,"color": string,"created_at"?: string,"icon_set"?: string | null,"id"?: string,"short_name": string,"status"?: string,"submitted_at"?: string | null,"submitted_by"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"app_name"?: string,"approved_at"?: string | null,"approved_by"?: string | null,"color"?: string,"created_at"?: string,"icon_set"?: string | null,"id"?: string,"short_name"?: string,"status"?: string,"submitted_at"?: string | null,"submitted_by"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "academy_app_looks_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "academy_app_looks_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "academy_app_looks_submitted_by_fkey"
      columns: ["submitted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "academy_app_looks_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"academy_counters": {
                  Row: {
                    "academy_id": string,"next_registration": number
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"next_registration"?: number
                  }
                  Update: {
                    "academy_id"?: string,"next_registration"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "academy_counters_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: true
      referencedRelation: "academies"
      referencedColumns: ["id"]
    }
                  ]
                },"academy_invitations": {
                  Row: {
                    "academy_id": string,"accepted_at": string | null,"accepted_by": string | null,"created_at": string,"email": string,"expires_at": string,"id": string,"invited_by": string | null,"revoked_at": string | null,"role": Database["public"]['Enums']["academy_role"],"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email": string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"revoked_at"?: string | null,"role": Database["public"]['Enums']["academy_role"],"token_hash": string
                  }
                  Update: {
                    "academy_id"?: string,"accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["academy_role"],"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "academy_invitations_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "academy_invitations_accepted_by_fkey"
      columns: ["accepted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "academy_invitations_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"academy_memberships": {
                  Row: {
                    "academy_id": string,"created_at": string,"id": string,"invited_by": string | null,"permissions": (string)[],"role": Database["public"]['Enums']["academy_role"],"status": Database["public"]['Enums']["membership_status"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"created_at"?: string,"id"?: string,"invited_by"?: string | null,"permissions"?: (string)[],"role": Database["public"]['Enums']["academy_role"],"status"?: Database["public"]['Enums']["membership_status"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "academy_id"?: string,"created_at"?: string,"id"?: string,"invited_by"?: string | null,"permissions"?: (string)[],"role"?: Database["public"]['Enums']["academy_role"],"status"?: Database["public"]['Enums']["membership_status"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "academy_memberships_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "academy_memberships_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "academy_memberships_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"academy_notice_settings": {
                  Row: {
                    "academy_id": string,"announcement": boolean,"created_at": string,"graduation": boolean,"invoice_due_soon": boolean,"invoice_overdue": boolean,"no_class": boolean,"staff_overdue": boolean,"student_message": boolean,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"announcement"?: boolean,"created_at"?: string,"graduation"?: boolean,"invoice_due_soon"?: boolean,"invoice_overdue"?: boolean,"no_class"?: boolean,"staff_overdue"?: boolean,"student_message"?: boolean,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"announcement"?: boolean,"created_at"?: string,"graduation"?: boolean,"invoice_due_soon"?: boolean,"invoice_overdue"?: boolean,"no_class"?: boolean,"staff_overdue"?: boolean,"student_message"?: boolean,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "academy_notice_settings_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: true
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "academy_notice_settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"academy_settings": {
                  Row: {
                    "academy_id": string,"city": string | null,"default_due_day": number,"phone": string | null,"state": string | null,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"city"?: string | null,"default_due_day"?: number,"phone"?: string | null,"state"?: string | null,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"city"?: string | null,"default_due_day"?: number,"phone"?: string | null,"state"?: string | null,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "academy_settings_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: true
      referencedRelation: "academies"
      referencedColumns: ["id"]
    }
                  ]
                },"academy_sites": {
                  Row: {
                    "about": string | null,"academy_id": string,"address_line": string | null,"contact_email": string | null,"created_at": string,"headline": string,"instagram": string | null,"logo_path": string | null,"privacy_text_version": string,"published": boolean,"published_at": string | null,"published_by": string | null,"unpublished_at": string | null,"unpublished_by": string | null,"updated_at": string,"updated_by": string | null,"whatsapp": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "about"?: string | null,"academy_id": string,"address_line"?: string | null,"contact_email"?: string | null,"created_at"?: string,"headline": string,"instagram"?: string | null,"logo_path"?: string | null,"privacy_text_version": string,"published"?: boolean,"published_at"?: string | null,"published_by"?: string | null,"unpublished_at"?: string | null,"unpublished_by"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"whatsapp"?: string | null
                  }
                  Update: {
                    "about"?: string | null,"academy_id"?: string,"address_line"?: string | null,"contact_email"?: string | null,"created_at"?: string,"headline"?: string,"instagram"?: string | null,"logo_path"?: string | null,"privacy_text_version"?: string,"published"?: boolean,"published_at"?: string | null,"published_by"?: string | null,"unpublished_at"?: string | null,"unpublished_by"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"whatsapp"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "academy_sites_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: true
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "academy_sites_published_by_fkey"
      columns: ["published_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "academy_sites_unpublished_by_fkey"
      columns: ["unpublished_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "academy_sites_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"alert_events": {
                  Row: {
                    "academy_id": string,"actor_id": string | null,"alert_id": string,"channel": string | null,"created_at": string,"evidence": Json | null,"id": string,"kind": string,"note": string | null,"outcome": string | null,"reason": string | null,"snoozed_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"actor_id"?: string | null,"alert_id": string,"channel"?: string | null,"created_at"?: string,"evidence"?: Json | null,"id"?: string,"kind": string,"note"?: string | null,"outcome"?: string | null,"reason"?: string | null,"snoozed_until"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"actor_id"?: string | null,"alert_id"?: string,"channel"?: string | null,"created_at"?: string,"evidence"?: Json | null,"id"?: string,"kind"?: string,"note"?: string | null,"outcome"?: string | null,"reason"?: string | null,"snoozed_until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "alert_events_academy_id_alert_id_fkey"
      columns: ["academy_id","alert_id"]
isOneToOne: false
      referencedRelation: "alerts"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "alert_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"alert_settings": {
                  Row: {
                    "absence_long_days": number,"absence_short_days": number,"academy_id": string,"certificate_pending_days": number,"class_low_rate": number,"class_low_weeks": number,"enabled_kinds": (string)[],"graduation_refreshed_on": string | null,"invoice_overdue_days": number,"last_refresh_error_at": string | null,"last_refreshed_at": string | null,"lead_unattended_hours": number,"pilot_started_on": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "absence_long_days"?: number,"absence_short_days"?: number,"academy_id": string,"certificate_pending_days"?: number,"class_low_rate"?: number,"class_low_weeks"?: number,"enabled_kinds"?: (string)[],"graduation_refreshed_on"?: string | null,"invoice_overdue_days"?: number,"last_refresh_error_at"?: string | null,"last_refreshed_at"?: string | null,"lead_unattended_hours"?: number,"pilot_started_on"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "absence_long_days"?: number,"absence_short_days"?: number,"academy_id"?: string,"certificate_pending_days"?: number,"class_low_rate"?: number,"class_low_weeks"?: number,"enabled_kinds"?: (string)[],"graduation_refreshed_on"?: string | null,"invoice_overdue_days"?: number,"last_refresh_error_at"?: string | null,"last_refreshed_at"?: string | null,"lead_unattended_hours"?: number,"pilot_started_on"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "alert_settings_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: true
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "alert_settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"alerts": {
                  Row: {
                    "academy_id": string,"close_reason": string | null,"closed_at": string | null,"dedupe_key": string,"details": NonNullable<Json>,"evidence": Json | null,"id": string,"kind": string,"opened_at": string,"snoozed_until": string | null,"status": string,"student_id": string | null,"subject_id": string,"subject_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"close_reason"?: string | null,"closed_at"?: string | null,"dedupe_key": string,"details"?: NonNullable<Json>,"evidence"?: Json | null,"id"?: string,"kind": string,"opened_at"?: string,"snoozed_until"?: string | null,"status"?: string,"student_id"?: string | null,"subject_id": string,"subject_type": string
                  }
                  Update: {
                    "academy_id"?: string,"close_reason"?: string | null,"closed_at"?: string | null,"dedupe_key"?: string,"details"?: NonNullable<Json>,"evidence"?: Json | null,"id"?: string,"kind"?: string,"opened_at"?: string,"snoozed_until"?: string | null,"status"?: string,"student_id"?: string | null,"subject_id"?: string,"subject_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "alerts_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "alerts_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    }
                  ]
                },"announcement_classes": {
                  Row: {
                    "academy_id": string,"announcement_id": string,"class_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"announcement_id": string,"class_id": string
                  }
                  Update: {
                    "academy_id"?: string,"announcement_id"?: string,"class_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcement_classes_academy_id_announcement_id_fkey"
      columns: ["academy_id","announcement_id"]
isOneToOne: false
      referencedRelation: "announcements"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "announcement_classes_academy_id_class_id_fkey"
      columns: ["academy_id","class_id"]
isOneToOne: false
      referencedRelation: "classes"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "announcement_classes_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    }
                  ]
                },"announcements": {
                  Row: {
                    "academy_id": string,"audience": string,"body": string,"created_at": string,"created_by": string | null,"edited_at": string | null,"expires_on": string,"id": string,"published_at": string,"title": string,"updated_at": string,"updated_by": string | null,"withdrawn_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"audience": string,"body": string,"created_at"?: string,"created_by"?: string | null,"edited_at"?: string | null,"expires_on": string,"id"?: string,"published_at"?: string,"title": string,"updated_at"?: string,"updated_by"?: string | null,"withdrawn_at"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"audience"?: string,"body"?: string,"created_at"?: string,"created_by"?: string | null,"edited_at"?: string | null,"expires_on"?: string,"id"?: string,"published_at"?: string,"title"?: string,"updated_at"?: string,"updated_by"?: string | null,"withdrawn_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcements_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcements_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcements_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"attendance": {
                  Row: {
                    "academy_id": string,"drop_in": boolean,"id": string,"recorded_at": string,"recorded_by": string | null,"session_id": string,"status": Database["public"]['Enums']["attendance_status"],"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"drop_in"?: boolean,"id"?: string,"recorded_at"?: string,"recorded_by"?: string | null,"session_id": string,"status": Database["public"]['Enums']["attendance_status"],"student_id": string
                  }
                  Update: {
                    "academy_id"?: string,"drop_in"?: boolean,"id"?: string,"recorded_at"?: string,"recorded_by"?: string | null,"session_id"?: string,"status"?: Database["public"]['Enums']["attendance_status"],"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "attendance_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attendance_academy_id_session_id_fkey"
      columns: ["academy_id","session_id"]
isOneToOne: false
      referencedRelation: "class_sessions"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "attendance_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "attendance_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"attendance_mark_clock": {
                  Row: {
                    "academy_id": string,"applied_at": string,"applied_by": string | null,"seq": number,"session_id": string,"student_id": string,"tab_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"applied_at"?: string,"applied_by"?: string | null,"seq": number,"session_id": string,"student_id": string,"tab_id": string
                  }
                  Update: {
                    "academy_id"?: string,"applied_at"?: string,"applied_by"?: string | null,"seq"?: number,"session_id"?: string,"student_id"?: string,"tab_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "attendance_mark_clock_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attendance_mark_clock_academy_id_session_id_fkey"
      columns: ["academy_id","session_id"]
isOneToOne: false
      referencedRelation: "class_sessions"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "attendance_mark_clock_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "academy_id": string | null,"action": string,"actor_id": string | null,"created_at": string,"entity": string,"entity_id": string | null,"id": number,"new_data": Json | null,"old_data": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id"?: string | null,"action": string,"actor_id"?: string | null,"created_at"?: string,"entity": string,"entity_id"?: string | null,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null
                  }
                  Update: {
                    "academy_id"?: string | null,"action"?: string,"actor_id"?: string | null,"created_at"?: string,"entity"?: string,"entity_id"?: string | null,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_logs_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    }
                  ]
                },"belt_levels": {
                  Row: {
                    "academy_id": string,"active": boolean,"belt": Database["public"]['Enums']["belt_color"],"belt_min_classes": number | null,"created_at": string,"degree_min_classes": number | null,"degree_min_months": number | null,"id": string,"max_degrees": number,"min_months_in_belt": number | null,"position": number,"require_all_degrees": boolean,"system_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"active"?: boolean,"belt": Database["public"]['Enums']["belt_color"],"belt_min_classes"?: number | null,"created_at"?: string,"degree_min_classes"?: number | null,"degree_min_months"?: number | null,"id"?: string,"max_degrees"?: number,"min_months_in_belt"?: number | null,"position": number,"require_all_degrees"?: boolean,"system_id": string,"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"active"?: boolean,"belt"?: Database["public"]['Enums']["belt_color"],"belt_min_classes"?: number | null,"created_at"?: string,"degree_min_classes"?: number | null,"degree_min_months"?: number | null,"id"?: string,"max_degrees"?: number,"min_months_in_belt"?: number | null,"position"?: number,"require_all_degrees"?: boolean,"system_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "belt_levels_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "belt_levels_academy_id_system_id_fkey"
      columns: ["academy_id","system_id"]
isOneToOne: false
      referencedRelation: "belt_systems"
      referencedColumns: ["academy_id","id"]
    }
                  ]
                },"belt_systems": {
                  Row: {
                    "academy_id": string,"created_at": string,"id": string,"reviewed_at": string | null,"reviewed_by": string | null,"template_version": string,"track": Database["public"]['Enums']["belt_track"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"created_at"?: string,"id"?: string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"template_version"?: string,"track": Database["public"]['Enums']["belt_track"],"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"created_at"?: string,"id"?: string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"template_version"?: string,"track"?: Database["public"]['Enums']["belt_track"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "belt_systems_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "belt_systems_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"certificate_counters": {
                  Row: {
                    "academy_id": string,"last_number": number,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"last_number"?: number,"year": number
                  }
                  Update: {
                    "academy_id"?: string,"last_number"?: number,"year"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "certificate_counters_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    }
                  ]
                },"certificate_settings": {
                  Row: {
                    "academy_id": string,"accent_color": string,"body": string,"created_at": string,"created_by": string | null,"extra_signatures": NonNullable<Json>,"lineage_line": string | null,"logo_path": string | null,"template_key": string,"title": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"accent_color"?: string,"body"?: string,"created_at"?: string,"created_by"?: string | null,"extra_signatures"?: NonNullable<Json>,"lineage_line"?: string | null,"logo_path"?: string | null,"template_key"?: string,"title"?: string,"version"?: number
                  }
                  Update: {
                    "academy_id"?: string,"accent_color"?: string,"body"?: string,"created_at"?: string,"created_by"?: string | null,"extra_signatures"?: NonNullable<Json>,"lineage_line"?: string | null,"logo_path"?: string | null,"template_key"?: string,"title"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "certificate_settings_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    }
                  ]
                },"certificates": {
                  Row: {
                    "academy_id": string,"graduation_id": string,"id": string,"issued_at": string,"issued_by": string,"number": string,"render_version": number,"request_id": string,"revocation_reason": string | null,"revoked_at": string | null,"revoked_by": string | null,"settings_version": number,"snapshot": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"graduation_id": string,"id"?: string,"issued_at"?: string,"issued_by": string,"number": string,"render_version": number,"request_id": string,"revocation_reason"?: string | null,"revoked_at"?: string | null,"revoked_by"?: string | null,"settings_version": number,"snapshot": NonNullable<Json>
                  }
                  Update: {
                    "academy_id"?: string,"graduation_id"?: string,"id"?: string,"issued_at"?: string,"issued_by"?: string,"number"?: string,"render_version"?: number,"request_id"?: string,"revocation_reason"?: string | null,"revoked_at"?: string | null,"revoked_by"?: string | null,"settings_version"?: number,"snapshot"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "certificates_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "certificates_academy_id_graduation_id_fkey"
      columns: ["academy_id","graduation_id"]
isOneToOne: false
      referencedRelation: "graduations"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "certificates_academy_id_settings_version_fkey"
      columns: ["academy_id","settings_version"]
isOneToOne: false
      referencedRelation: "certificate_settings"
      referencedColumns: ["academy_id","version"]
    }
                  ]
                },"championships": {
                  Row: {
                    "academy_id": string | null,"archived_at": string | null,"checked_at": string,"city": string,"created_at": string,"created_by": string | null,"ends_on": string,"id": string,"name": string,"notes": string | null,"official_url": string,"organizer": string,"organizer_state": string | null,"registration_deadline": string | null,"starts_on": string,"state": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id"?: string | null,"archived_at"?: string | null,"checked_at"?: string,"city": string,"created_at"?: string,"created_by"?: string | null,"ends_on": string,"id"?: string,"name": string,"notes"?: string | null,"official_url": string,"organizer": string,"organizer_state"?: string | null,"registration_deadline"?: string | null,"starts_on": string,"state": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string | null,"archived_at"?: string | null,"checked_at"?: string,"city"?: string,"created_at"?: string,"created_by"?: string | null,"ends_on"?: string,"id"?: string,"name"?: string,"notes"?: string | null,"official_url"?: string,"organizer"?: string,"organizer_state"?: string | null,"registration_deadline"?: string | null,"starts_on"?: string,"state"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "championships_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "championships_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"class_enrollments": {
                  Row: {
                    "academy_id": string,"class_id": string,"created_at": string,"ended_by": string | null,"ends_on": string | null,"enrolled_by": string | null,"id": string,"starts_on": string,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"class_id": string,"created_at"?: string,"ended_by"?: string | null,"ends_on"?: string | null,"enrolled_by"?: string | null,"id"?: string,"starts_on": string,"student_id": string
                  }
                  Update: {
                    "academy_id"?: string,"class_id"?: string,"created_at"?: string,"ended_by"?: string | null,"ends_on"?: string | null,"enrolled_by"?: string | null,"id"?: string,"starts_on"?: string,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "class_enrollments_academy_id_class_id_fkey"
      columns: ["academy_id","class_id"]
isOneToOne: false
      referencedRelation: "classes"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "class_enrollments_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "class_enrollments_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "class_enrollments_ended_by_fkey"
      columns: ["ended_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "class_enrollments_enrolled_by_fkey"
      columns: ["enrolled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"class_schedules": {
                  Row: {
                    "academy_id": string,"active": boolean,"class_id": string,"created_at": string,"duration_minutes": number,"id": string,"starts_at": string,"updated_at": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"active"?: boolean,"class_id": string,"created_at"?: string,"duration_minutes": number,"id"?: string,"starts_at": string,"updated_at"?: string,"weekday": number
                  }
                  Update: {
                    "academy_id"?: string,"active"?: boolean,"class_id"?: string,"created_at"?: string,"duration_minutes"?: number,"id"?: string,"starts_at"?: string,"updated_at"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "class_schedules_academy_id_class_id_fkey"
      columns: ["academy_id","class_id"]
isOneToOne: false
      referencedRelation: "classes"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "class_schedules_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    }
                  ]
                },"class_sessions": {
                  Row: {
                    "academy_id": string,"cancel_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"class_id": string,"closed_at": string | null,"closed_by": string | null,"created_at": string,"duration_minutes": number,"id": string,"instructor_id": string | null,"opened_at": string,"opened_by": string | null,"schedule_id": string | null,"session_date": string,"starts_at": string,"status": Database["public"]['Enums']["session_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"class_id": string,"closed_at"?: string | null,"closed_by"?: string | null,"created_at"?: string,"duration_minutes": number,"id"?: string,"instructor_id"?: string | null,"opened_at"?: string,"opened_by"?: string | null,"schedule_id"?: string | null,"session_date": string,"starts_at": string,"status"?: Database["public"]['Enums']["session_status"],"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"class_id"?: string,"closed_at"?: string | null,"closed_by"?: string | null,"created_at"?: string,"duration_minutes"?: number,"id"?: string,"instructor_id"?: string | null,"opened_at"?: string,"opened_by"?: string | null,"schedule_id"?: string | null,"session_date"?: string,"starts_at"?: string,"status"?: Database["public"]['Enums']["session_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "class_sessions_academy_id_class_id_fkey"
      columns: ["academy_id","class_id"]
isOneToOne: false
      referencedRelation: "classes"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "class_sessions_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "class_sessions_academy_id_instructor_id_fkey"
      columns: ["academy_id","instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "class_sessions_academy_id_schedule_id_fkey"
      columns: ["academy_id","schedule_id"]
isOneToOne: false
      referencedRelation: "class_schedules"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "class_sessions_cancelled_by_fkey"
      columns: ["cancelled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "class_sessions_closed_by_fkey"
      columns: ["closed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "class_sessions_opened_by_fkey"
      columns: ["opened_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"classes": {
                  Row: {
                    "academy_id": string,"archived_at": string | null,"audience": Database["public"]['Enums']["class_audience"],"capacity": number | null,"created_at": string,"created_by": string | null,"default_instructor_id": string | null,"id": string,"max_age": number | null,"min_age": number | null,"name": string,"show_on_site": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"archived_at"?: string | null,"audience"?: Database["public"]['Enums']["class_audience"],"capacity"?: number | null,"created_at"?: string,"created_by"?: string | null,"default_instructor_id"?: string | null,"id"?: string,"max_age"?: number | null,"min_age"?: number | null,"name": string,"show_on_site"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"archived_at"?: string | null,"audience"?: Database["public"]['Enums']["class_audience"],"capacity"?: number | null,"created_at"?: string,"created_by"?: string | null,"default_instructor_id"?: string | null,"id"?: string,"max_age"?: number | null,"min_age"?: number | null,"name"?: string,"show_on_site"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "classes_academy_id_default_instructor_id_fkey"
      columns: ["academy_id","default_instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "classes_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "classes_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"competition_entries": {
                  Row: {
                    "academy_id": string,"age_division": string,"belt": Database["public"]['Enums']["belt_color"],"championship_id": string,"created_at": string,"created_by": string | null,"id": string,"is_open_class": boolean,"status": string,"student_id": string,"updated_at": string,"weight_division": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"age_division": string,"belt": Database["public"]['Enums']["belt_color"],"championship_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_open_class"?: boolean,"status"?: string,"student_id": string,"updated_at"?: string,"weight_division": string
                  }
                  Update: {
                    "academy_id"?: string,"age_division"?: string,"belt"?: Database["public"]['Enums']["belt_color"],"championship_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_open_class"?: boolean,"status"?: string,"student_id"?: string,"updated_at"?: string,"weight_division"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "competition_entries_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "competition_entries_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "competition_entries_championship_id_fkey"
      columns: ["championship_id"]
isOneToOne: false
      referencedRelation: "championships"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "competition_entries_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"competition_results": {
                  Row: {
                    "academy_id": string,"entry_id": string,"id": string,"notes": string | null,"placement": string,"recorded_at": string,"recorded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"entry_id": string,"id"?: string,"notes"?: string | null,"placement": string,"recorded_at"?: string,"recorded_by"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"entry_id"?: string,"id"?: string,"notes"?: string | null,"placement"?: string,"recorded_at"?: string,"recorded_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "competition_results_academy_id_entry_id_fkey"
      columns: ["academy_id","entry_id"]
isOneToOne: false
      referencedRelation: "competition_entries"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "competition_results_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"data_exports": {
                  Row: {
                    "academy_id": string,"exported_at": string,"exported_by": string | null,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"exported_at"?: string,"exported_by"?: string | null,"id"?: string
                  }
                  Update: {
                    "academy_id"?: string,"exported_at"?: string,"exported_by"?: string | null,"id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "data_exports_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "data_exports_exported_by_fkey"
      columns: ["exported_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"graduations": {
                  Row: {
                    "academy_id": string,"approved_at": string,"approved_by": string,"approver_belt": Database["public"]['Enums']["belt_color"],"approver_degree": number | null,"approver_name": string,"belt_since": string | null,"criteria_snapshot": NonNullable<Json>,"degree": number,"graduated_on": string,"id": string,"justification": string | null,"kind": Database["public"]['Enums']["graduation_kind"],"level_id": string,"notes": string | null,"official_exceptions": (string)[],"prior_kids_belt": Database["public"]['Enums']["belt_color"] | null,"student_id": string,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null,"voider_name": string | null,"within_academy": boolean,"within_official": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"approved_at"?: string,"approved_by": string,"approver_belt": Database["public"]['Enums']["belt_color"],"approver_degree"?: number | null,"approver_name": string,"belt_since"?: string | null,"criteria_snapshot": NonNullable<Json>,"degree": number,"graduated_on": string,"id"?: string,"justification"?: string | null,"kind": Database["public"]['Enums']["graduation_kind"],"level_id": string,"notes"?: string | null,"official_exceptions"?: (string)[],"prior_kids_belt"?: Database["public"]['Enums']["belt_color"] | null,"student_id": string,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null,"voider_name"?: string | null,"within_academy": boolean,"within_official": boolean
                  }
                  Update: {
                    "academy_id"?: string,"approved_at"?: string,"approved_by"?: string,"approver_belt"?: Database["public"]['Enums']["belt_color"],"approver_degree"?: number | null,"approver_name"?: string,"belt_since"?: string | null,"criteria_snapshot"?: NonNullable<Json>,"degree"?: number,"graduated_on"?: string,"id"?: string,"justification"?: string | null,"kind"?: Database["public"]['Enums']["graduation_kind"],"level_id"?: string,"notes"?: string | null,"official_exceptions"?: (string)[],"prior_kids_belt"?: Database["public"]['Enums']["belt_color"] | null,"student_id"?: string,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null,"voider_name"?: string | null,"within_academy"?: boolean,"within_official"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "graduations_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "graduations_academy_id_level_id_fkey"
      columns: ["academy_id","level_id"]
isOneToOne: false
      referencedRelation: "belt_levels"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "graduations_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    }
                  ]
                },"guardians": {
                  Row: {
                    "academy_id": string,"contact_opt_out": boolean,"created_at": string,"created_by": string | null,"email": string | null,"full_name": string,"id": string,"phone": string | null,"profile_id": string | null,"search_name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"contact_opt_out"?: boolean,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"full_name": string,"id"?: string,"phone"?: string | null,"profile_id"?: string | null,"search_name"?: string,"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"contact_opt_out"?: boolean,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"full_name"?: string,"id"?: string,"phone"?: string | null,"profile_id"?: string | null,"search_name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "guardians_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "guardians_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "guardians_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"instructors": {
                  Row: {
                    "academy_id": string,"active": boolean,"belt": Database["public"]['Enums']["belt_color"] | null,"created_at": string,"degree": number | null,"full_name": string,"id": string,"membership_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"active"?: boolean,"belt"?: Database["public"]['Enums']["belt_color"] | null,"created_at"?: string,"degree"?: number | null,"full_name": string,"id"?: string,"membership_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"active"?: boolean,"belt"?: Database["public"]['Enums']["belt_color"] | null,"created_at"?: string,"degree"?: number | null,"full_name"?: string,"id"?: string,"membership_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "instructors_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "instructors_academy_id_membership_id_fkey"
      columns: ["academy_id","membership_id"]
isOneToOne: false
      referencedRelation: "academy_memberships"
      referencedColumns: ["academy_id","id"]
    }
                  ]
                },"invoices": {
                  Row: {
                    "academy_id": string,"amount_cents": number,"base_amount_cents": number,"cancel_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"competence": string,"discount_cents": number,"due_on": string,"generated_at": string,"generated_by": string | null,"id": string,"paid_cents": number,"plan_id": string,"status": Database["public"]['Enums']["invoice_status"],"student_id": string,"subscription_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"amount_cents": number,"base_amount_cents": number,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"competence": string,"discount_cents"?: number,"due_on": string,"generated_at"?: string,"generated_by"?: string | null,"id"?: string,"paid_cents"?: number,"plan_id": string,"status"?: Database["public"]['Enums']["invoice_status"],"student_id": string,"subscription_id": string,"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"amount_cents"?: number,"base_amount_cents"?: number,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"competence"?: string,"discount_cents"?: number,"due_on"?: string,"generated_at"?: string,"generated_by"?: string | null,"id"?: string,"paid_cents"?: number,"plan_id"?: string,"status"?: Database["public"]['Enums']["invoice_status"],"student_id"?: string,"subscription_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoices_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_academy_id_plan_id_fkey"
      columns: ["academy_id","plan_id"]
isOneToOne: false
      referencedRelation: "membership_plans"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "invoices_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "invoices_academy_id_subscription_id_fkey"
      columns: ["academy_id","subscription_id"]
isOneToOne: false
      referencedRelation: "student_subscriptions"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "invoices_cancelled_by_fkey"
      columns: ["cancelled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_generated_by_fkey"
      columns: ["generated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"lead_events": {
                  Row: {
                    "academy_id": string,"actor_id": string | null,"channel": string | null,"class_id": string | null,"created_at": string,"for_minor": boolean | null,"from_stage": string | null,"id": string,"kind": string,"lead_id": string,"lost_reason": string | null,"note": string | null,"outcome": string | null,"participant_age": number | null,"preferred_period": string | null,"to_stage": string | null,"trial_class_id": string | null,"trial_on": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"actor_id"?: string | null,"channel"?: string | null,"class_id"?: string | null,"created_at"?: string,"for_minor"?: boolean | null,"from_stage"?: string | null,"id"?: string,"kind": string,"lead_id": string,"lost_reason"?: string | null,"note"?: string | null,"outcome"?: string | null,"participant_age"?: number | null,"preferred_period"?: string | null,"to_stage"?: string | null,"trial_class_id"?: string | null,"trial_on"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"actor_id"?: string | null,"channel"?: string | null,"class_id"?: string | null,"created_at"?: string,"for_minor"?: boolean | null,"from_stage"?: string | null,"id"?: string,"kind"?: string,"lead_id"?: string,"lost_reason"?: string | null,"note"?: string | null,"outcome"?: string | null,"participant_age"?: number | null,"preferred_period"?: string | null,"to_stage"?: string | null,"trial_class_id"?: string | null,"trial_on"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "lead_events_academy_id_lead_id_fkey"
      columns: ["academy_id","lead_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "lead_events_academy_id_trial_class_id_fkey"
      columns: ["academy_id","trial_class_id"]
isOneToOne: false
      referencedRelation: "classes"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "lead_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lead_events_class_fkey"
      columns: ["academy_id","class_id"]
isOneToOne: false
      referencedRelation: "classes"
      referencedColumns: ["academy_id","id"]
    }
                  ]
                },"leads": {
                  Row: {
                    "academy_id": string,"anonymized_at": string | null,"class_id": string | null,"consent_at": string | null,"consent_text_version": string | null,"converted_student_id": string | null,"created_at": string,"created_by": string | null,"email": string | null,"for_minor": boolean,"full_name": string | null,"id": string,"last_activity_at": string,"lost_reason": string | null,"message": string | null,"participant_age": number | null,"participant_first_name": string | null,"phone": string | null,"preferred_period": string | null,"source": string,"stage": string,"suspected_spam": boolean,"trial_class_id": string | null,"trial_on": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"anonymized_at"?: string | null,"class_id"?: string | null,"consent_at"?: string | null,"consent_text_version"?: string | null,"converted_student_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"for_minor"?: boolean,"full_name"?: string | null,"id"?: string,"last_activity_at"?: string,"lost_reason"?: string | null,"message"?: string | null,"participant_age"?: number | null,"participant_first_name"?: string | null,"phone"?: string | null,"preferred_period"?: string | null,"source": string,"stage"?: string,"suspected_spam"?: boolean,"trial_class_id"?: string | null,"trial_on"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"anonymized_at"?: string | null,"class_id"?: string | null,"consent_at"?: string | null,"consent_text_version"?: string | null,"converted_student_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"for_minor"?: boolean,"full_name"?: string | null,"id"?: string,"last_activity_at"?: string,"lost_reason"?: string | null,"message"?: string | null,"participant_age"?: number | null,"participant_first_name"?: string | null,"phone"?: string | null,"preferred_period"?: string | null,"source"?: string,"stage"?: string,"suspected_spam"?: boolean,"trial_class_id"?: string | null,"trial_on"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "leads_academy_id_class_id_fkey"
      columns: ["academy_id","class_id"]
isOneToOne: false
      referencedRelation: "classes"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "leads_academy_id_converted_student_id_fkey"
      columns: ["academy_id","converted_student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "leads_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leads_academy_id_trial_class_id_fkey"
      columns: ["academy_id","trial_class_id"]
isOneToOne: false
      referencedRelation: "classes"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "leads_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"membership_plans": {
                  Row: {
                    "academy_id": string,"amount_cents": number,"archived_at": string | null,"created_at": string,"created_by": string | null,"description": string | null,"id": string,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"amount_cents": number,"archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"amount_cents"?: number,"archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "membership_plans_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "membership_plans_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"message_templates": {
                  Row: {
                    "academy_id": string,"body": string,"kind": string,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"body": string,"kind": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "academy_id"?: string,"body"?: string,"kind"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_templates_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_templates_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"no_class_period_classes": {
                  Row: {
                    "academy_id": string,"class_id": string,"period_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"class_id": string,"period_id": string
                  }
                  Update: {
                    "academy_id"?: string,"class_id"?: string,"period_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "no_class_period_classes_academy_id_class_id_fkey"
      columns: ["academy_id","class_id"]
isOneToOne: false
      referencedRelation: "classes"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "no_class_period_classes_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "no_class_period_classes_academy_id_period_id_fkey"
      columns: ["academy_id","period_id"]
isOneToOne: false
      referencedRelation: "no_class_periods"
      referencedColumns: ["academy_id","id"]
    }
                  ]
                },"no_class_periods": {
                  Row: {
                    "academy_id": string,"audience": string,"created_at": string,"created_by": string | null,"ends_on": string,"id": string,"reason": string | null,"starts_on": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"audience": string,"created_at"?: string,"created_by"?: string | null,"ends_on": string,"id"?: string,"reason"?: string | null,"starts_on": string
                  }
                  Update: {
                    "academy_id"?: string,"audience"?: string,"created_at"?: string,"created_by"?: string | null,"ends_on"?: string,"id"?: string,"reason"?: string | null,"starts_on"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "no_class_periods_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "no_class_periods_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notice_preferences": {
                  Row: {
                    "academy_id": string,"muted": (string)[],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"muted"?: (string)[],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "academy_id"?: string,"muted"?: (string)[],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notice_preferences_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notice_preferences_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notice_turns": {
                  Row: {
                    "academy_id": string,"checked_at": string | null,"turn_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"checked_at"?: string | null,"turn_at": string
                  }
                  Update: {
                    "academy_id"?: string,"checked_at"?: string | null,"turn_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notice_turns_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: true
      referencedRelation: "academies"
      referencedColumns: ["id"]
    }
                  ]
                },"notices": {
                  Row: {
                    "academy_id": string,"attempts": number,"channel": string,"claimed_at": string,"delivery_id": string,"finished_at": string | null,"id": string,"kind": string,"next_try_at": string | null,"ref": string,"retry_since": string | null,"status": string,"student_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"attempts"?: number,"channel": string,"claimed_at": string,"delivery_id": string,"finished_at"?: string | null,"id"?: string,"kind": string,"next_try_at"?: string | null,"ref": string,"retry_since"?: string | null,"status": string,"student_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "academy_id"?: string,"attempts"?: number,"channel"?: string,"claimed_at"?: string,"delivery_id"?: string,"finished_at"?: string | null,"id"?: string,"kind"?: string,"next_try_at"?: string | null,"ref"?: string,"retry_since"?: string | null,"status"?: string,"student_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notices_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notices_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "notices_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"onboarding_dismissals": {
                  Row: {
                    "academy_id": string,"dismissed_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"dismissed_at"?: string,"user_id": string
                  }
                  Update: {
                    "academy_id"?: string,"dismissed_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "onboarding_dismissals_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "onboarding_dismissals_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "academy_id": string,"amount_cents": number,"id": string,"invoice_id": string,"method": Database["public"]['Enums']["payment_method"],"paid_on": string,"recorded_at": string,"recorded_by": string,"reference": string | null,"request_id": string | null,"reversal_reason": string | null,"reversed_at": string | null,"reversed_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"amount_cents": number,"id"?: string,"invoice_id": string,"method": Database["public"]['Enums']["payment_method"],"paid_on": string,"recorded_at"?: string,"recorded_by": string,"reference"?: string | null,"request_id"?: string | null,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"amount_cents"?: number,"id"?: string,"invoice_id"?: string,"method"?: Database["public"]['Enums']["payment_method"],"paid_on"?: string,"recorded_at"?: string,"recorded_by"?: string,"reference"?: string | null,"request_id"?: string | null,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_academy_id_invoice_id_fkey"
      columns: ["academy_id","invoice_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["academy_id","id"]
    }
                  ]
                },"platform_admins": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_admins_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_contract_acceptances": {
                  Row: {
                    "academy_id": string,"accepted_at": string,"accepted_by": string | null,"accepted_email": string | null,"accepted_name": string | null,"id": string,"sha256": string,"terms": NonNullable<Json>,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"accepted_at"?: string,"accepted_by"?: string | null,"accepted_email"?: string | null,"accepted_name"?: string | null,"id"?: string,"sha256": string,"terms": NonNullable<Json>,"version": number
                  }
                  Update: {
                    "academy_id"?: string,"accepted_at"?: string,"accepted_by"?: string | null,"accepted_email"?: string | null,"accepted_name"?: string | null,"id"?: string,"sha256"?: string,"terms"?: NonNullable<Json>,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_contract_acceptances_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "platform_contract_acceptances_accepted_by_fkey"
      columns: ["accepted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "platform_contract_acceptances_text"
      columns: ["version","sha256"]
isOneToOne: false
      referencedRelation: "platform_contract_versions"
      referencedColumns: ["version","sha256"]
    }
                  ]
                },"platform_contract_versions": {
                  Row: {
                    "body": string,"change_summary": string | null,"published_at": string,"published_by": string | null,"sha256": string,"title": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"change_summary"?: string | null,"published_at"?: string,"published_by"?: string | null,"sha256": string,"title": string,"version": number
                  }
                  Update: {
                    "body"?: string,"change_summary"?: string | null,"published_at"?: string,"published_by"?: string | null,"sha256"?: string,"title"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_contract_versions_published_by_fkey"
      columns: ["published_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_invoice_emails": {
                  Row: {
                    "academy_id": string,"attempts": number,"claimed_at": string,"delivery_id": string,"finished_at": string | null,"id": string,"invoice_id": string,"kind": string,"next_try_at": string | null,"retry_since": string | null,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"attempts"?: number,"claimed_at": string,"delivery_id": string,"finished_at"?: string | null,"id"?: string,"invoice_id": string,"kind": string,"next_try_at"?: string | null,"retry_since"?: string | null,"status"?: string,"user_id": string
                  }
                  Update: {
                    "academy_id"?: string,"attempts"?: number,"claimed_at"?: string,"delivery_id"?: string,"finished_at"?: string | null,"id"?: string,"invoice_id"?: string,"kind"?: string,"next_try_at"?: string | null,"retry_since"?: string | null,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_invoice_emails_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "platform_invoice_emails_invoice_fk"
      columns: ["academy_id","invoice_id"]
isOneToOne: false
      referencedRelation: "platform_invoices"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "platform_invoice_emails_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_invoice_extras": {
                  Row: {
                    "academy_id": string,"amount_cents": number,"created_at": string,"created_by": string | null,"description": string,"id": string,"invoice_id": string | null,"withdraw_reason": string | null,"withdrawn_at": string | null,"withdrawn_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"amount_cents": number,"created_at"?: string,"created_by"?: string | null,"description": string,"id"?: string,"invoice_id"?: string | null,"withdraw_reason"?: string | null,"withdrawn_at"?: string | null,"withdrawn_by"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"amount_cents"?: number,"created_at"?: string,"created_by"?: string | null,"description"?: string,"id"?: string,"invoice_id"?: string | null,"withdraw_reason"?: string | null,"withdrawn_at"?: string | null,"withdrawn_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_invoice_extras_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "platform_invoice_extras_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "platform_invoice_extras_invoice_fk"
      columns: ["academy_id","invoice_id"]
isOneToOne: false
      referencedRelation: "platform_invoices"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "platform_invoice_extras_withdrawn_by_fkey"
      columns: ["withdrawn_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_invoice_runs": {
                  Row: {
                    "created_count": number | null,"error_code": string | null,"id": number,"ran_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_count"?: number | null,"error_code"?: string | null,"id"?: never,"ran_at"?: string
                  }
                  Update: {
                    "created_count"?: number | null,"error_code"?: string | null,"id"?: never,"ran_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"platform_invoices": {
                  Row: {
                    "academy_id": string,"amount_cents": number,"cancel_reason": string | null,"created_at": string,"created_by": string | null,"due_on": string,"id": string,"period": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"amount_cents": number,"cancel_reason"?: string | null,"created_at"?: string,"created_by"?: string | null,"due_on": string,"id"?: string,"period": string,"status"?: string
                  }
                  Update: {
                    "academy_id"?: string,"amount_cents"?: number,"cancel_reason"?: string | null,"created_at"?: string,"created_by"?: string | null,"due_on"?: string,"id"?: string,"period"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_invoices_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "platform_invoices_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_payments": {
                  Row: {
                    "academy_id": string,"amount_cents": number,"id": string,"invoice_id": string,"method": string,"paid_on": string,"recorded_at": string,"recorded_by": string | null,"reference": string | null,"request_id": string | null,"void_reason": string | null,"voided_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"amount_cents": number,"id"?: string,"invoice_id": string,"method": string,"paid_on": string,"recorded_at"?: string,"recorded_by"?: string | null,"reference"?: string | null,"request_id"?: string | null,"void_reason"?: string | null,"voided_at"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"amount_cents"?: number,"id"?: string,"invoice_id"?: string,"method"?: string,"paid_on"?: string,"recorded_at"?: string,"recorded_by"?: string | null,"reference"?: string | null,"request_id"?: string | null,"void_reason"?: string | null,"voided_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_payments_invoice_fk"
      columns: ["academy_id","invoice_id"]
isOneToOne: false
      referencedRelation: "platform_invoices"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "platform_payments_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_plans": {
                  Row: {
                    "code": string,"created_at": string,"created_by": string | null,"features": (string)[],"id": string,"is_current": boolean,"name": string,"price_cents": number,"student_limit": number,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"created_by"?: string | null,"features"?: (string)[],"id"?: string,"is_current"?: boolean,"name": string,"price_cents": number,"student_limit": number,"version": number
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"created_by"?: string | null,"features"?: (string)[],"id"?: string,"is_current"?: boolean,"name"?: string,"price_cents"?: number,"student_limit"?: number,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_plans_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_settings": {
                  Row: {
                    "default_grace_days": number,"default_trial_days": number,"id": boolean,"payment_instructions": string | null,"support_contact": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "default_grace_days"?: number,"default_trial_days"?: number,"id"?: boolean,"payment_instructions"?: string | null,"support_contact"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "default_grace_days"?: number,"default_trial_days"?: number,"id"?: boolean,"payment_instructions"?: string | null,"support_contact"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_subscription_events": {
                  Row: {
                    "academy_id": string,"actor_id": string | null,"created_at": string,"from_value": string | null,"id": string,"kind": string,"reason": string | null,"seq": number,"to_value": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"actor_id"?: string | null,"created_at"?: string,"from_value"?: string | null,"id"?: string,"kind": string,"reason"?: string | null,"seq"?: never,"to_value"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"actor_id"?: string | null,"created_at"?: string,"from_value"?: string | null,"id"?: string,"kind"?: string,"reason"?: string | null,"seq"?: never,"to_value"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_subscription_events_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "platform_subscription_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_subscriptions": {
                  Row: {
                    "academy_id": string,"billing_starts_on": string | null,"discount_cents": number | null,"discount_percent": number | null,"discount_until": string | null,"due_day": number,"grace_days": number,"invoice_emails": boolean,"notes": string | null,"pilot_until": string | null,"plan_id": string,"price_cents": number,"started_on": string,"stored_status": string,"suspended_reason": string | null,"trial_ends_on": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"billing_starts_on"?: string | null,"discount_cents"?: number | null,"discount_percent"?: number | null,"discount_until"?: string | null,"due_day": number,"grace_days"?: number,"invoice_emails"?: boolean,"notes"?: string | null,"pilot_until"?: string | null,"plan_id": string,"price_cents": number,"started_on": string,"stored_status": string,"suspended_reason"?: string | null,"trial_ends_on"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"billing_starts_on"?: string | null,"discount_cents"?: number | null,"discount_percent"?: number | null,"discount_until"?: string | null,"due_day"?: number,"grace_days"?: number,"invoice_emails"?: boolean,"notes"?: string | null,"pilot_until"?: string | null,"plan_id"?: string,"price_cents"?: number,"started_on"?: string,"stored_status"?: string,"suspended_reason"?: string | null,"trial_ends_on"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_subscriptions_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: true
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "platform_subscriptions_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "platform_plans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "platform_subscriptions_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"portal_invitations": {
                  Row: {
                    "academy_id": string,"accepted_at": string | null,"accepted_by": string | null,"accepted_terms_version": string | null,"created_at": string,"created_by": string | null,"email": string,"expires_at": string,"guardian_id": string | null,"id": string,"kind": string,"revoked_at": string | null,"revoked_by": string | null,"student_id": string | null,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"accepted_at"?: string | null,"accepted_by"?: string | null,"accepted_terms_version"?: string | null,"created_at"?: string,"created_by"?: string | null,"email": string,"expires_at"?: string,"guardian_id"?: string | null,"id"?: string,"kind": string,"revoked_at"?: string | null,"revoked_by"?: string | null,"student_id"?: string | null,"token_hash": string
                  }
                  Update: {
                    "academy_id"?: string,"accepted_at"?: string | null,"accepted_by"?: string | null,"accepted_terms_version"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string,"expires_at"?: string,"guardian_id"?: string | null,"id"?: string,"kind"?: string,"revoked_at"?: string | null,"revoked_by"?: string | null,"student_id"?: string | null,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "portal_invitations_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "portal_invitations_academy_id_guardian_id_fkey"
      columns: ["academy_id","guardian_id"]
isOneToOne: false
      referencedRelation: "guardians"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "portal_invitations_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "portal_invitations_accepted_by_fkey"
      columns: ["accepted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "portal_invitations_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "portal_invitations_revoked_by_fkey"
      columns: ["revoked_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"full_name": string,"id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"full_name"?: string,"id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string,"id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"public_rate_limits": {
                  Row: {
                    "bucket": string,"count": number,"key_hash": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": string,"count"?: number,"key_hash": string,"window_start": string
                  }
                  Update: {
                    "bucket"?: string,"count"?: number,"key_hash"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_devices": {
                  Row: {
                    "academy_id": string,"auth_secret": string,"created_at": string,"device": string,"endpoint": string,"id": string,"p256dh": string,"seen_at": string,"session_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"auth_secret": string,"created_at"?: string,"device"?: string,"endpoint": string,"id"?: string,"p256dh": string,"seen_at"?: string,"session_id": string,"user_id": string
                  }
                  Update: {
                    "academy_id"?: string,"auth_secret"?: string,"created_at"?: string,"device"?: string,"endpoint"?: string,"id"?: string,"p256dh"?: string,"seen_at"?: string,"session_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_devices_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "push_devices_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reported_baselines": {
                  Row: {
                    "academy_id": string,"active_students": number | null,"admin_hours": number | null,"admin_hours_now": number | null,"admin_hours_now_on": string | null,"attendance_rate": number | null,"created_at": string,"delinquency_rate": number | null,"due_count": number | null,"left_students": number | null,"new_enrollments": number | null,"overdue_count": number | null,"period": string | null,"source": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"active_students"?: number | null,"admin_hours"?: number | null,"admin_hours_now"?: number | null,"admin_hours_now_on"?: string | null,"attendance_rate"?: number | null,"created_at"?: string,"delinquency_rate"?: number | null,"due_count"?: number | null,"left_students"?: number | null,"new_enrollments"?: number | null,"overdue_count"?: number | null,"period"?: string | null,"source"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"active_students"?: number | null,"admin_hours"?: number | null,"admin_hours_now"?: number | null,"admin_hours_now_on"?: string | null,"attendance_rate"?: number | null,"created_at"?: string,"delinquency_rate"?: number | null,"due_count"?: number | null,"left_students"?: number | null,"new_enrollments"?: number | null,"overdue_count"?: number | null,"period"?: string | null,"source"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "reported_baselines_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: true
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reported_baselines_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"student_declared_belt_dates": {
                  Row: {
                    "academy_id": string,"belt_since": string | null,"created_at": string,"created_by": string | null,"degree_since": string | null,"id": string,"student_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"belt_since"?: string | null,"created_at"?: string,"created_by"?: string | null,"degree_since"?: string | null,"id"?: string,"student_id": string,"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"belt_since"?: string | null,"created_at"?: string,"created_by"?: string | null,"degree_since"?: string | null,"id"?: string,"student_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_declared_belt_dates_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "student_declared_belt_dates_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"student_guardians": {
                  Row: {
                    "academy_id": string,"guardian_id": string,"is_legal_guardian": boolean,"linked_at": string,"linked_by": string | null,"relationship": Database["public"]['Enums']["guardian_relationship"],"student_id": string,"verified_at": string | null,"verified_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"guardian_id": string,"is_legal_guardian"?: boolean,"linked_at"?: string,"linked_by"?: string | null,"relationship": Database["public"]['Enums']["guardian_relationship"],"student_id": string,"verified_at"?: string | null,"verified_by"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"guardian_id"?: string,"is_legal_guardian"?: boolean,"linked_at"?: string,"linked_by"?: string | null,"relationship"?: Database["public"]['Enums']["guardian_relationship"],"student_id"?: string,"verified_at"?: string | null,"verified_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_guardians_academy_id_guardian_id_fkey"
      columns: ["academy_id","guardian_id"]
isOneToOne: false
      referencedRelation: "guardians"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "student_guardians_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "student_guardians_linked_by_fkey"
      columns: ["linked_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_guardians_verified_by_fkey"
      columns: ["verified_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"student_imports": {
                  Row: {
                    "academy_id": string,"class_count": number,"completed_count": number,"created_at": string,"created_by": string | null,"created_count": number,"error_count": number,"id": string,"inactive_minor_count": number,"notice_version": string,"plan_count": number,"skipped_count": number,"undone_at": string | null,"undone_by": string | null,"undone_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"class_count"?: number,"completed_count"?: number,"created_at"?: string,"created_by"?: string | null,"created_count": number,"error_count": number,"id"?: string,"inactive_minor_count": number,"notice_version": string,"plan_count"?: number,"skipped_count": number,"undone_at"?: string | null,"undone_by"?: string | null,"undone_count"?: number
                  }
                  Update: {
                    "academy_id"?: string,"class_count"?: number,"completed_count"?: number,"created_at"?: string,"created_by"?: string | null,"created_count"?: number,"error_count"?: number,"id"?: string,"inactive_minor_count"?: number,"notice_version"?: string,"plan_count"?: number,"skipped_count"?: number,"undone_at"?: string | null,"undone_by"?: string | null,"undone_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_imports_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_imports_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_imports_undone_by_fkey"
      columns: ["undone_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"student_message_recipients": {
                  Row: {
                    "academy_id": string,"message_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"message_id": string,"user_id": string
                  }
                  Update: {
                    "academy_id"?: string,"message_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_message_recipients_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_message_recipients_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "student_messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_message_recipients_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"student_messages": {
                  Row: {
                    "academy_id": string,"body": string,"created_at": string,"created_by": string | null,"id": string,"student_id": string,"withdrawn_at": string | null,"withdrawn_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"body": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"student_id": string,"withdrawn_at"?: string | null,"withdrawn_by"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"body"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"student_id"?: string,"withdrawn_at"?: string | null,"withdrawn_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_messages_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_messages_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "student_messages_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_messages_withdrawn_by_fkey"
      columns: ["withdrawn_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"student_notes": {
                  Row: {
                    "academy_id": string,"author_id": string | null,"body": string,"created_at": string,"id": string,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"author_id"?: string | null,"body": string,"created_at"?: string,"id"?: string,"student_id": string
                  }
                  Update: {
                    "academy_id"?: string,"author_id"?: string | null,"body"?: string,"created_at"?: string,"id"?: string,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_notes_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "student_notes_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"student_planned_absences": {
                  Row: {
                    "academy_id": string,"away_until": string,"created_at": string,"created_by": string | null,"id": string,"student_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"away_until": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"student_id": string,"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"away_until"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"student_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_planned_absences_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_planned_absences_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: true
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "student_planned_absences_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"student_ranks": {
                  Row: {
                    "academy_id": string,"belt": Database["public"]['Enums']["belt_color"],"belt_since": string,"degree": number,"graduation_id": string,"id": string,"last_graduated_on": string,"level_id": string,"student_id": string,"track": Database["public"]['Enums']["belt_track"]
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"belt": Database["public"]['Enums']["belt_color"],"belt_since": string,"degree": number,"graduation_id": string,"id"?: string,"last_graduated_on": string,"level_id": string,"student_id": string,"track": Database["public"]['Enums']["belt_track"]
                  }
                  Update: {
                    "academy_id"?: string,"belt"?: Database["public"]['Enums']["belt_color"],"belt_since"?: string,"degree"?: number,"graduation_id"?: string,"id"?: string,"last_graduated_on"?: string,"level_id"?: string,"student_id"?: string,"track"?: Database["public"]['Enums']["belt_track"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_ranks_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_ranks_academy_id_graduation_id_fkey"
      columns: ["academy_id","graduation_id"]
isOneToOne: false
      referencedRelation: "graduations"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "student_ranks_academy_id_level_id_fkey"
      columns: ["academy_id","level_id"]
isOneToOne: false
      referencedRelation: "belt_levels"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "student_ranks_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    }
                  ]
                },"student_status_events": {
                  Row: {
                    "academy_id": string,"changed_at": string,"changed_by": string | null,"from_status": Database["public"]['Enums']["student_status"] | null,"id": number,"reason": string | null,"student_id": string,"to_status": Database["public"]['Enums']["student_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"changed_at"?: string,"changed_by"?: string | null,"from_status"?: Database["public"]['Enums']["student_status"] | null,"id"?: never,"reason"?: string | null,"student_id": string,"to_status": Database["public"]['Enums']["student_status"]
                  }
                  Update: {
                    "academy_id"?: string,"changed_at"?: string,"changed_by"?: string | null,"from_status"?: Database["public"]['Enums']["student_status"] | null,"id"?: never,"reason"?: string | null,"student_id"?: string,"to_status"?: Database["public"]['Enums']["student_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_status_events_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "student_status_events_changed_by_fkey"
      columns: ["changed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"student_subscriptions": {
                  Row: {
                    "academy_id": string,"created_at": string,"created_by": string | null,"discount_kind": Database["public"]['Enums']["discount_kind"],"discount_value": number | null,"due_day": number | null,"ended_by": string | null,"ends_on": string | null,"id": string,"notes": string | null,"plan_id": string,"starts_on": string,"student_id": string,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"created_at"?: string,"created_by"?: string | null,"discount_kind"?: Database["public"]['Enums']["discount_kind"],"discount_value"?: number | null,"due_day"?: number | null,"ended_by"?: string | null,"ends_on"?: string | null,"id"?: string,"notes"?: string | null,"plan_id": string,"starts_on": string,"student_id": string,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"created_at"?: string,"created_by"?: string | null,"discount_kind"?: Database["public"]['Enums']["discount_kind"],"discount_value"?: number | null,"due_day"?: number | null,"ended_by"?: string | null,"ends_on"?: string | null,"id"?: string,"notes"?: string | null,"plan_id"?: string,"starts_on"?: string,"student_id"?: string,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_subscriptions_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_subscriptions_academy_id_plan_id_fkey"
      columns: ["academy_id","plan_id"]
isOneToOne: false
      referencedRelation: "membership_plans"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "student_subscriptions_academy_id_student_id_fkey"
      columns: ["academy_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["academy_id","id"]
    },{
      foreignKeyName: "student_subscriptions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_subscriptions_ended_by_fkey"
      columns: ["ended_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_subscriptions_voided_by_fkey"
      columns: ["voided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"students": {
                  Row: {
                    "academy_id": string,"archived_at": string | null,"birth_date": string,"contact_opt_out": boolean,"created_at": string,"created_by": string | null,"data_notice_confirmed_at": string,"data_notice_confirmed_by": string | null,"data_notice_version": string,"declared_belt": Database["public"]['Enums']["belt_color"] | null,"declared_degree": number | null,"email": string | null,"enrolled_on": string,"full_name": string,"id": string,"phone": string | null,"photo_path": string | null,"profile_id": string | null,"registration_number": number,"search_name": string,"status": Database["public"]['Enums']["student_status"],"unarchived_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"archived_at"?: string | null,"birth_date": string,"contact_opt_out"?: boolean,"created_at"?: string,"created_by"?: string | null,"data_notice_confirmed_at"?: string,"data_notice_confirmed_by"?: string | null,"data_notice_version": string,"declared_belt"?: Database["public"]['Enums']["belt_color"] | null,"declared_degree"?: number | null,"email"?: string | null,"enrolled_on"?: string,"full_name": string,"id"?: string,"phone"?: string | null,"photo_path"?: string | null,"profile_id"?: string | null,"registration_number": number,"search_name"?: string,"status"?: Database["public"]['Enums']["student_status"],"unarchived_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"archived_at"?: string | null,"birth_date"?: string,"contact_opt_out"?: boolean,"created_at"?: string,"created_by"?: string | null,"data_notice_confirmed_at"?: string,"data_notice_confirmed_by"?: string | null,"data_notice_version"?: string,"declared_belt"?: Database["public"]['Enums']["belt_color"] | null,"declared_degree"?: number | null,"email"?: string | null,"enrolled_on"?: string,"full_name"?: string,"id"?: string,"phone"?: string | null,"photo_path"?: string | null,"profile_id"?: string | null,"registration_number"?: number,"search_name"?: string,"status"?: Database["public"]['Enums']["student_status"],"unarchived_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "students_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "students_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "students_data_notice_confirmed_by_fkey"
      columns: ["data_notice_confirmed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "students_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"support_messages": {
                  Row: {
                    "academy_id": string,"author_id": string | null,"body": string,"created_at": string,"id": string,"kind": string,"page_path": string | null,"status": string,"status_changed_at": string | null,"status_changed_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"author_id"?: string | null,"body": string,"created_at"?: string,"id"?: string,"kind": string,"page_path"?: string | null,"status"?: string,"status_changed_at"?: string | null,"status_changed_by"?: string | null
                  }
                  Update: {
                    "academy_id"?: string,"author_id"?: string | null,"body"?: string,"created_at"?: string,"id"?: string,"kind"?: string,"page_path"?: string | null,"status"?: string,"status_changed_at"?: string | null,"status_changed_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "support_messages_academy_id_fkey"
      columns: ["academy_id"]
isOneToOne: false
      referencedRelation: "academies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "support_messages_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "support_messages_status_changed_by_fkey"
      columns: ["status_changed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "absent_all_sessions":
{ Args: { "p_academy_id": string,"p_from": string,"p_to": string }; Returns: {
              "absences": number,"away_until": string,"class_names": (string)[],"full_name": string,"student_id": string
            }[]
                           },
"academy_attendance_rate":
{ Args: { "p_academy_id": string }; Returns: {
              "absent": number,"from_date": string,"present": number,"rate": number,"to_date": string
            }[]
                           },
"academy_billing_banner":
{ Args: { "p_academy_id": string }; Returns: {
              "days_left": number,"kind": string,"support_contact": string
            }[]
                           },
"academy_onboarding":
{ Args: { "p_academy_id": string }; Returns: {
              "dismissed": boolean,"done": boolean,"step": string
            }[]
                           },
"academy_results":
{ Args: { "p_academy_id": string,"p_month": string }; Returns: {
              "data_purged": boolean,"denominator": number,"metric": string,"numerator": number,"value": number,"window_end": string,"window_start": string
            }[]
                           },
"academy_results_rows":
{ Args: { "p_academy_id": string,"p_metric": string,"p_month": string }; Returns: {
              "den_weight": number,"in_numerator": boolean,"label": string,"num_weight": number,"observing": boolean,"occurred_on": string,"related_on": string,"row_id": string,"row_type": string,"student_id": string
            }[]
                           },
"accept_invitation":
{ Args: { "p_token": string }; Returns: string
                           },
"accept_platform_contract":
{ Args: { "p_academy_id": string,"p_sha256": string,"p_terms_sha256": string,"p_version": number }; Returns: string
                           },
"accept_portal_invitation":
{ Args: { "p_terms_version": string,"p_token": string }; Returns: string
                           },
"act_on_alert":
{ Args: { "p_academy_id": string,"p_alert_id": string,"p_channel": string,"p_note"?: string,"p_outcome": string }; Returns: string
                           },
"add_lead_event":
{ Args: { "p_channel": string,"p_kind": string,"p_lead_id": string,"p_note": string,"p_outcome": string }; Returns: string
                           },
"add_no_class_days":
{ Args: { "p_academy_id": string,"p_class_ids"?: (string)[],"p_ends_on": string,"p_reason"?: string,"p_starts_on": string }; Returns: string
                           },
"add_platform_customization":
{ Args: { "p_academy_id": string }; Returns: string
                           },
"add_student_note":
{ Args: { "p_body": string,"p_student_id": string }; Returns: string
                           },
"alert_counts":
{ Args: { "p_academy_id": string }; Returns: {
              "kind": string,"open_count": number
            }[]
                           },
"alert_history":
{ Args: { "p_academy_id": string,"p_alert_id": string }; Returns: {
              "actor_name": string,"channel": string,"created_at": string,"evidence": Json,"id": string,"kind": string,"note": string,"outcome": string,"reason": string,"snoozed_until": string
            }[]
                           },
"anonymize_stale_leads":
{ Args: { "p_now"?: string }; Returns: number
                           },
"approve_academy_app_look":
{ Args: { "p_academy_id": string,"p_look_id": string,"p_seen_at": string }; Returns: undefined
                           },
"approve_graduation":
{ Args: { "p_degree": number,"p_graduated_on": string,"p_justification": string,"p_level_id": string,"p_notes": string,"p_official_exceptions": (string)[],"p_student_id": string }; Returns: string
                           },
"archive_academy_championship":
{ Args: { "p_academy_id": string,"p_championship_id": string }; Returns: undefined
                           },
"attendance_tab_clock":
{ Args: { "p_session_id": string,"p_tab_id": string }; Returns: {
              "seq": number,"student_id": string
            }[]
                           },
"audit_actors":
{ Args: { "p_academy_id": string }; Returns: {
              "actor_id": string,"actor_name": string
            }[]
                           },
"audit_feed":
{ Args: { "p_academy_id": string,"p_actor_id"?: string,"p_cursor"?: string,"p_from"?: string,"p_kind"?: string,"p_to"?: string }; Returns: {
              "action": string,"actor_id": string,"actor_name": string,"changes": Json,"created_at": string,"cursor": string,"day": string,"entity": string,"has_more": boolean,"id": number,"kind": string,"subject": string,"time_label": string,"title": string
            }[]
                           },
"cancel_academy_subscription":
{ Args: { "p_academy_id": string,"p_cancel_unpaid"?: boolean,"p_reason": string }; Returns: Json
                           },
"cancel_invoice":
{ Args: { "p_invoice_id": string,"p_reason": string }; Returns: undefined
                           },
"cancel_platform_invoice":
{ Args: { "p_invoice_id": string,"p_reason": string }; Returns: undefined
                           },
"cancel_session":
{ Args: { "p_reason": string,"p_session_id": string }; Returns: undefined
                           },
"certificate_approver_names":
{ Args: { "p_academy_id": string,"p_certificate_ids": (string)[] }; Returns: {
              "approver_name": string,"certificate_id": string
            }[]
                           },
"certificate_candidates":
{ Args: { "p_academy_id": string,"p_from": string,"p_student_id"?: string,"p_to": string }; Returns: {
              "approver_name": string,"belt_color": Database["public"]['Enums']["belt_color"],"certifiable": boolean,"certificate_id": string,"certificate_number": string,"degree": number,"graduated_on": string,"graduation_id": string,"issued_by_name": string,"revoked": boolean,"revoked_by_name": string,"student_id": string,"student_name": string
            }[]
                           },
"change_member_role":
{ Args: { "p_membership_id": string,"p_role": Database["public"]['Enums']["academy_role"] }; Returns: undefined
                           },
"change_student_status":
{ Args: { "p_reason": string,"p_student_id": string,"p_to": Database["public"]['Enums']["student_status"] }; Returns: undefined
                           },
"claim_notices":
{ Args: { "p_email_limit"?: number,"p_limit"?: number,"p_push": boolean,"p_since": string }; Returns: Json
                           },
"claim_platform_invoice_email":
{ Args: { "p_daily_limit": number }; Returns: Json
                           },
"class_day_trials":
{ Args: { "p_class_id": string,"p_on": string }; Returns: {
              "age": number,"visitor_name": string
            }[]
                           },
"clear_competition_result":
{ Args: { "p_academy_id": string,"p_entry_id": string }; Returns: undefined
                           },
"clear_planned_absence":
{ Args: { "p_student_id": string }; Returns: undefined
                           },
"clear_reported_baseline":
{ Args: { "p_academy_id": string }; Returns: undefined
                           },
"close_session":
{ Args: { "p_session_id": string }; Returns: number
                           },
"confirm_starting_belt":
{ Args: { "p_belt_since": string,"p_degree": number,"p_degree_since": string,"p_justification": string,"p_level_id": string,"p_notes": string,"p_prior_kids_belt": Database["public"]['Enums']["belt_color"],"p_student_id": string }; Returns: string
                           },
"confirm_starting_belts":
{ Args: { "p_academy_id": string,"p_rows": Json }; Returns: {
              "error_key": string,"student_id": string
            }[]
                           },
"convert_lead_to_student":
{ Args: { "p_birth_date": string,"p_declared_belt": Database["public"]['Enums']["belt_color"],"p_declared_degree": number,"p_email": string,"p_enrolled_on": string,"p_full_name": string,"p_guardian_email"?: string,"p_guardian_full_name"?: string,"p_guardian_is_legal"?: boolean,"p_guardian_phone"?: string,"p_guardian_relationship"?: Database["public"]['Enums']["guardian_relationship"],"p_lead_id": string,"p_notice_version": string,"p_phone": string,"p_status": Database["public"]['Enums']["student_status"] }; Returns: string
                           },
"create_academy":
{ Args: { "p_name": string,"p_owner_email": string,"p_slug": string }; Returns: {
              "academy_id": string,"invitation_token": string
            }[]
                           },
"create_and_link_guardian":
{ Args: { "p_email": string,"p_full_name": string,"p_is_legal": boolean,"p_phone": string,"p_relationship": Database["public"]['Enums']["guardian_relationship"],"p_student_id": string }; Returns: string
                           },
"create_guardian":
{ Args: { "p_academy_id": string,"p_email": string,"p_full_name": string,"p_phone": string }; Returns: string
                           },
"create_invitation":
{ Args: { "p_academy_id": string,"p_email": string,"p_role": Database["public"]['Enums']["academy_role"] }; Returns: string
                           },
"create_lead":
{ Args: { "p_academy_id": string,"p_class_id": string,"p_email": string,"p_for_minor": boolean,"p_full_name": string,"p_message": string,"p_participant_age": number,"p_participant_first_name": string,"p_phone": string,"p_preferred_period": string,"p_source": string }; Returns: string
                           },
"create_portal_invitation":
{ Args: { "p_academy_id": string,"p_kind": string,"p_target_id": string }; Returns: {
              "expires_at": string,"invitation_id": string,"token": string
            }[]
                           },
"create_student":
{ Args: { "p_academy_id": string,"p_birth_date": string,"p_declared_belt": Database["public"]['Enums']["belt_color"],"p_declared_degree": number,"p_email": string,"p_enrolled_on": string,"p_full_name": string,"p_notice_version": string,"p_phone": string,"p_status": Database["public"]['Enums']["student_status"] }; Returns: string
                           },
"delete_competition_entry":
{ Args: { "p_academy_id": string,"p_entry_id": string }; Returns: undefined
                           },
"delete_lead":
{ Args: { "p_lead_id": string }; Returns: undefined
                           },
"discard_spam_leads":
{ Args: { "p_academy_id": string }; Returns: number
                           },
"dismiss_alert":
{ Args: { "p_academy_id": string,"p_alert_id": string,"p_note"?: string,"p_reason": string }; Returns: undefined
                           },
"dismiss_onboarding":
{ Args: { "p_academy_id": string }; Returns: undefined
                           },
"end_academy_pilot":
{ Args: { "p_academy_id": string,"p_reason": string,"p_to": string }; Returns: undefined
                           },
"end_subscription":
{ Args: { "p_ends_on": string,"p_subscription_id": string }; Returns: undefined
                           },
"enroll_student":
{ Args: { "p_class_id": string,"p_starts_on"?: string,"p_student_id": string }; Returns: string
                           },
"export_academy_data":
{ Args: { "p_academy_id": string }; Returns: Json
                           },
"extend_trial":
{ Args: { "p_academy_id": string,"p_days": number,"p_reason": string }; Returns: undefined
                           },
"finance_summary":
{ Args: { "p_academy_id": string,"p_competence": string }; Returns: {
              "cancelled_count": number,"delinquency_rate": number,"expected_cents": number,"invoices_count": number,"open_cents": number,"open_count": number,"overdue_cents": number,"overdue_count": number,"paid_count": number,"partial_count": number,"received_cents": number
            }[]
                           },
"find_open_invoices":
{ Args: { "p_academy_id": string,"p_search"?: string,"p_student_id"?: string,"p_ticket": string }; Returns: Json
                           },
"generate_invoices":
{ Args: { "p_academy_id": string,"p_cancelled_invoice_ids"?: (string)[],"p_competence": string }; Returns: number
                           },
"generate_platform_invoices":
{ Args: { "p_academy_id"?: string,"p_period": string }; Returns: number
                           },
"get_alert":
{ Args: { "p_academy_id": string,"p_alert_id": string }; Returns: {
              "close_reason": string,"closed_at": string,"contact": Json,"details": Json,"evidence": Json,"fact_on": string,"id": string,"kind": string,"last_action": Json,"opened_at": string,"snoozed_until": string,"status": string,"student_id": string,"subject_id": string,"subject_name": string,"subject_type": string
            }[]
                           },
"get_championship":
{ Args: { "p_academy_id": string,"p_championship_id": string }; Returns: {
              "academy_id": string,"archived_at": string,"athletes_count": number,"checked_at": string,"city": string,"created_at": string,"ends_on": string,"id": string,"is_academy_event": boolean,"name": string,"notes": string,"official_url": string,"organizer": string,"organizer_state": string,"registration_deadline": string,"stale": boolean,"starts_on": string,"state": string,"status": string,"updated_at": string
            }[]
                           },
"get_invitation_preview":
{ Args: { "p_token": string }; Returns: {
              "academy_name": string,"email_hint": string,"role": Database["public"]['Enums']["academy_role"],"status": string,"wrong_account": boolean
            }[]
                           },
"get_platform_settings":
{ Args: Record<PropertyKey, never>; Returns: {
              "default_grace_days": number,"default_trial_days": number,"payment_instructions": string,"support_contact": string,"updated_at": string
            }[]
                           },
"get_portal_invitation_preview":
{ Args: { "p_token": string }; Returns: {
              "academy_name": string,"email_hint": string,"kind": string,"status": string,"wrong_account": boolean
            }[]
                           },
"graduation_eligibility":
{ Args: { "p_academy_id": string,"p_on": string,"p_student_id": string }; Returns: {
              "belt": Database["public"]['Enums']["belt_color"],"belt_since": string,"birth_date": string,"criteria": Json,"declared_belt": Database["public"]['Enums']["belt_color"],"declared_degree": number,"degree": number,"full_name": string,"last_graduated_on": string,"reductions": Json,"situation": string,"status": Database["public"]['Enums']["student_status"],"step_kind": string,"student_id": string,"target_belt": Database["public"]['Enums']["belt_color"],"target_degree": number,"target_level_id": string,"track": Database["public"]['Enums']["belt_track"],"warnings": Json,"within_academy": boolean,"within_official": boolean,"year_age": number
            }[]
                           },
"import_students":
{ Args: { "p_academy_id": string,"p_commit": boolean,"p_notice_version": string,"p_plans_from"?: string,"p_rows": Json }; Returns: {
              "belt_filled": boolean,"classes_added": number,"error_key": string,"outcome": string,"plan_linked": boolean,"row_number": number,"student_id": string
            }[]
                           },
"is_platform_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"issue_certificate":
{ Args: { "p_graduation_id": string,"p_render_version": number,"p_request_id": string }; Returns: string
                           },
"issue_certificates_for_date":
{ Args: { "p_academy_id": string,"p_date": string,"p_render_version": number }; Returns: number
                           },
"link_guardian":
{ Args: { "p_guardian_id": string,"p_is_legal": boolean,"p_relationship": Database["public"]['Enums']["guardian_relationship"],"p_student_id": string }; Returns: undefined
                           },
"list_alerts":
{ Args: { "p_academy_id": string,"p_include_snoozed"?: boolean,"p_kind"?: string,"p_limit"?: number,"p_offset"?: number,"p_subject_id"?: string }; Returns: {
              "contact": Json,"details": Json,"fact_on": string,"id": string,"kind": string,"last_action": Json,"opened_at": string,"snoozed_until": string,"status": string,"student_id": string,"subject_id": string,"subject_name": string,"subject_type": string
            }[]
                           },
"list_championships":
{ Args: { "p_academy_id": string,"p_from"?: string,"p_include_past"?: boolean,"p_organizer"?: string,"p_state"?: string }; Returns: {
              "academy_id": string,"archived_at": string,"athletes_count": number,"checked_at": string,"city": string,"created_at": string,"ends_on": string,"id": string,"is_academy_event": boolean,"name": string,"notes": string,"official_url": string,"organizer": string,"organizer_state": string,"registration_deadline": string,"stale": boolean,"starts_on": string,"state": string,"status": string,"updated_at": string
            }[]
                           },
"list_competition_candidates":
{ Args: { "p_academy_id": string,"p_championship_id": string }; Returns: {
              "belt": Database["public"]['Enums']["belt_color"],"degree": number,"full_name": string,"is_minor": boolean,"registration_number": number,"student_id": string
            }[]
                           },
"list_competition_entries":
{ Args: { "p_academy_id": string,"p_championship_id": string }; Returns: {
              "age_division": string,"belt": Database["public"]['Enums']["belt_color"],"can_manage": boolean,"championship_id": string,"created_at": string,"entry_id": string,"is_open_class": boolean,"placement": string,"recorded_at": string,"result_notes": string,"status": string,"student_id": string,"student_name": string,"updated_at": string,"weight_division": string
            }[]
                           },
"list_platform_contract_versions":
{ Args: Record<PropertyKey, never>; Returns: {
              "accepted_count": number,"body": string,"change_summary": string,"published_at": string,"published_by_name": string,"sha256": string,"title": string,"version": number
            }[]
                           },
"list_platform_plans":
{ Args: Record<PropertyKey, never>; Returns: {
              "code": string,"created_at": string,"features": (string)[],"id": string,"is_current": boolean,"name": string,"price_cents": number,"student_limit": number,"version": number
            }[]
                           },
"medal_board":
{ Args: { "p_academy_id": string,"p_year": number }; Returns: {
              "bronze": number,"championship_id": string,"gold": number,"name": string,"participated": number,"silver": number,"starts_on": string
            }[]
                           },
"my_contract":
{ Args: { "p_academy_id": string,"p_version"?: number }; Returns: {
              "accepted_at": string,"accepted_email": string,"accepted_name": string,"body": string,"change_summary": string,"published_at": string,"sha256": string,"terms": Json,"terms_sha256": string,"title": string,"version": number
            }[]
                           },
"my_contract_acceptances":
{ Args: { "p_academy_id": string }; Returns: {
              "accepted_at": string,"accepted_email": string,"accepted_name": string,"sha256": string,"terms": Json,"title": string,"version": number
            }[]
                           },
"my_contract_status":
{ Args: { "p_academy_id": string }; Returns: {
              "accepted_version": number,"changes": Json,"state": string,"version": number
            }[]
                           },
"my_notice_preferences":
{ Args: { "p_academy_slug": string }; Returns: {
              "academy_on": boolean,"kind": string,"wanted": boolean
            }[]
                           },
"my_payment_balance":
{ Args: { "p_payment_id": string }; Returns: number
                           },
"my_payment_receipt":
{ Args: { "p_payment_id": string }; Returns: {
              "academy_name": string,"amount_cents": number,"competence": string,"method": Database["public"]['Enums']["payment_method"],"paid_on": string,"student_name": string
            }[]
                           },
"my_platform_invoices":
{ Args: { "p_academy_id": string }; Returns: {
              "amount_cents": number,"due_on": string,"extras": Json,"id": string,"monthly_cents": number,"paid_cents": number,"payments": Json,"period": string,"status": string
            }[]
                           },
"my_platform_subscription":
{ Args: { "p_academy_id": string }; Returns: {
              "active_students": number,"current_price_cents": number,"discount_cents": number,"discount_percent": number,"discount_until": string,"due_day": number,"effective_status": string,"features": (string)[],"open_cents": number,"payment_instructions": string,"pending_extra": Json,"pilot_until": string,"plan_code": string,"plan_name": string,"price_cents": number,"student_limit": number,"support_contact": string,"suspended_reason": string,"trial_days_left": number,"trial_ends_on": string
            }[]
                           },
"my_push_devices":
{ Args: { "p_academy_slug": string,"p_endpoint"?: string }; Returns: {
              "created_at": string,"device": string,"id": string,"is_current": boolean
            }[]
                           },
"my_received_payments":
{ Args: { "p_academy_id": string,"p_on": string }; Returns: {
              "amount_cents": number,"competence": string,"method": Database["public"]['Enums']["payment_method"],"payment_id": string,"received_total_cents": number,"recorded_at": string,"reversed": boolean,"reversed_total_cents": number,"student_name": string
            }[]
                           },
"my_support_messages":
{ Args: { "p_academy_id": string }; Returns: {
              "body": string,"created_at": string,"id": string,"kind": string,"page_path": string,"status": string
            }[]
                           },
"never_came_students":
{ Args: { "p_academy_id": string }; Returns: {
              "class_names": (string)[],"counted_days": number,"first_absence_on": string,"full_name": string,"student_id": string
            }[]
                           },
"notice_reach":
{ Args: { "p_academy_id": string }; Returns: {
              "reader_name": string,"relation": string,"state": string,"student_id": string,"student_name": string
            }[]
                           },
"notice_settings":
{ Args: { "p_academy_id": string }; Returns: {
              "enabled": boolean,"kind": string
            }[]
                           },
"open_session":
{ Args: { "p_class_id": string,"p_duration_minutes": number,"p_schedule_id": string,"p_session_date": string,"p_start_time": string }; Returns: string
                           },
"overdue_students":
{ Args: { "p_academy_id": string }; Returns: {
              "balance_cents": number,"competence": string,"contact_blocked": string,"contact_name": string,"contact_phone": string,"contact_target": string,"due_on": string,"has_more": boolean,"invoice_id": string,"student_id": string,"student_name": string
            }[]
                           },
"payment_people":
{ Args: { "p_academy_id": string }; Returns: {
              "email": string,"full_name": string,"removed": boolean,"role": Database["public"]['Enums']["academy_role"],"user_id": string
            }[]
                           },
"planned_absences_on":
{ Args: { "p_academy_id": string,"p_on": string,"p_student_id"?: string }; Returns: {
              "away_until": string,"returned_on": string,"student_id": string
            }[]
                           },
"platform_academies_overview":
{ Args: { "p_plan_code"?: string,"p_status"?: string }; Returns: {
              "academy_id": string,"active_students": number,"effective_status": string,"name": string,"next_due_on": string,"open_cents": number,"pilot_until": string,"plan_code": string,"plan_name": string,"slug": string,"student_limit": number,"trial_ends_on": string
            }[]
                           },
"platform_academy_events":
{ Args: { "p_academy_id": string }; Returns: {
              "actor_id": string,"actor_name": string,"created_at": string,"from_value": string,"id": string,"kind": string,"reason": string,"to_value": string
            }[]
                           },
"platform_academy_invoices":
{ Args: { "p_academy_id": string }; Returns: {
              "amount_cents": number,"cancel_reason": string,"created_at": string,"due_on": string,"extras": Json,"id": string,"monthly_cents": number,"paid_cents": number,"payments": Json,"period": string,"status": string
            }[]
                           },
"platform_academy_subscription":
{ Args: { "p_academy_id": string }; Returns: {
              "academy_id": string,"academy_name": string,"active_students": number,"current_price_cents": number,"customization": Json,"discount_cents": number,"discount_percent": number,"discount_until": string,"due_day": number,"effective_status": string,"grace_days": number,"invoice_emails": boolean,"notes": string,"pilot_until": string,"plan_code": string,"plan_id": string,"plan_name": string,"plan_version": number,"price_cents": number,"slug": string,"started_on": string,"stored_status": string,"student_limit": number,"suspended_reason": string,"trial_ends_on": string,"updated_at": string
            }[]
                           },
"platform_archive_championship":
{ Args: { "p_championship_id": string }; Returns: undefined
                           },
"platform_billing_summary":
{ Args: { "p_today"?: string }; Returns: {
              "active_count": number,"cancelled_count": number,"mrr_cents": number,"open_cents": number,"past_due_count": number,"pilot_count": number,"received_this_month_cents": number,"suspended_count": number,"trial_count": number,"trials_ending_7d": number
            }[]
                           },
"platform_contract_overview":
{ Args: Record<PropertyKey, never>; Returns: {
              "academy_id": string,"acceptances": Json,"contract_state": string,"effective_status": string,"name": string,"slug": string
            }[]
                           },
"platform_due_day_outlook":
{ Args: { "p_academy_id": string }; Returns: {
              "due_day": number,"kept_due_on": string,"missing_period": string,"next_due_on": string,"next_period": string
            }[]
                           },
"platform_invoice_alarm":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"platform_invoice_run_status":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_count": number,"error_code": string,"last_ok_at": string,"ran_at": string,"scheduled": boolean,"state": string
            }[]
                           },
"platform_missing_invoices":
{ Args: Record<PropertyKey, never>; Returns: {
              "academy_id": string,"due_on": string,"name": string,"period": string,"reason": string,"slug": string
            }[]
                           },
"platform_next_invoice_run":
{ Args: { "p_day"?: string }; Returns: {
              "academia": string,"endereco": string,"mes": string,"motivo": string,"resultado": string,"valor": string,"vencimento": string
            }[]
                           },
"platform_owner_invitations":
{ Args: Record<PropertyKey, never>; Returns: {
              "academy_id": string,"email": string,"expires_at": string,"state": string
            }[]
                           },
"platform_save_academy_app_look":
{ Args: { "p_app_name": string,"p_color": string,"p_icon_set": string,"p_short_name": string,"p_slug": string }; Returns: string
                           },
"platform_save_academy_site":
{ Args: { "p_about": string,"p_address_line": string,"p_contact_email": string,"p_headline": string,"p_instagram": string,"p_logo_path": string,"p_privacy_text_version": string,"p_slug": string,"p_whatsapp": string }; Returns: string
                           },
"platform_save_championship":
{ Args: { "p_championship_id": string,"p_payload": Json }; Returns: string
                           },
"platform_submit_academy_app_look":
{ Args: { "p_slug": string }; Returns: undefined
                           },
"platform_support_messages":
{ Args: { "p_status"?: string }; Returns: {
              "academy_id": string,"academy_name": string,"academy_slug": string,"author_email": string,"author_name": string,"body": string,"created_at": string,"id": string,"kind": string,"page_path": string,"status": string,"status_changed_at": string
            }[]
                           },
"platform_withdraw_academy_app_look":
{ Args: { "p_slug": string }; Returns: undefined
                           },
"portal_announcements":
{ Args: { "p_academy_slug": string,"p_student_id": string }; Returns: {
              "body": string,"class_names": (string)[],"edited_at": string,"expires_on": string,"id": string,"published_at": string,"title": string
            }[]
                           },
"portal_attendance":
{ Args: { "p_academy_slug": string,"p_from": string,"p_student_id": string,"p_to": string }; Returns: {
              "class_name": string,"session_date": string,"starts_at": string,"status": Database["public"]['Enums']["attendance_status"]
            }[]
                           },
"portal_certificate_snapshot":
{ Args: { "p_academy_slug": string,"p_certificate_id": string }; Returns: {
              "certificate_id": string,"number": string,"render_version": number,"snapshot": Json
            }[]
                           },
"portal_certificates":
{ Args: { "p_academy_slug": string,"p_student_id": string }; Returns: {
              "belt": Database["public"]['Enums']["belt_color"],"certificate_id": string,"degree": number,"graduated_on": string,"is_kids_belt": boolean,"issued_on": string,"number": string
            }[]
                           },
"portal_competitions":
{ Args: { "p_slug": string,"p_student_id": string }; Returns: {
              "age_division": string,"belt": Database["public"]['Enums']["belt_color"],"championship_id": string,"city": string,"ends_on": string,"is_open_class": boolean,"name": string,"official_url": string,"organizer": string,"placement": string,"starts_on": string,"state": string,"weight_division": string
            }[]
                           },
"portal_contexts":
{ Args: Record<PropertyKey, never>; Returns: {
              "academy_name": string,"academy_slug": string,"relation": string,"student_id": string,"student_name": string
            }[]
                           },
"portal_graduations":
{ Args: { "p_academy_slug": string,"p_student_id": string }; Returns: {
              "approver_belt": Database["public"]['Enums']["belt_color"],"approver_degree": number,"approver_name": string,"belt": Database["public"]['Enums']["belt_color"],"degree": number,"graduated_on": string,"graduation_id": string,"kind": Database["public"]['Enums']["graduation_kind"],"track": Database["public"]['Enums']["belt_track"]
            }[]
                           },
"portal_invoices":
{ Args: { "p_academy_slug": string,"p_student_id": string }; Returns: {
              "amount_cents": number,"competence": string,"due_on": string,"invoice_id": string,"overdue": boolean,"paid_cents": number,"payments": Json,"status": Database["public"]['Enums']["invoice_status"]
            }[]
                           },
"portal_overview":
{ Args: { "p_academy_slug": string,"p_student_id": string }; Returns: {
              "absent_30d": number,"absent_90d": number,"academy_phone": string,"attendance_rate_30d": number,"attendance_rate_90d": number,"belt": Database["public"]['Enums']["belt_color"],"belt_since": string,"degree": number,"full_name": string,"last_graduated_on": string,"next_class_duration_minutes": number,"next_class_name": string,"next_class_on": string,"next_class_starts_at": string,"next_invoice_amount_cents": number,"next_invoice_competence": string,"next_invoice_due_on": string,"next_invoice_id": string,"next_invoice_overdue": boolean,"next_invoice_paid_cents": number,"next_invoice_status": Database["public"]['Enums']["invoice_status"],"no_class_from": string,"no_class_until": string,"present_30d": number,"present_90d": number,"relation": string,"student_id": string,"today": string,"track": Database["public"]['Enums']["belt_track"],"weeks_streak": number
            }[]
                           },
"portal_schedule":
{ Args: { "p_academy_slug": string,"p_student_id": string }; Returns: {
              "class_name": string,"duration_minutes": number,"starts_at": string,"today": string,"weekday": number
            }[]
                           },
"portal_student_messages":
{ Args: { "p_academy_slug": string,"p_student_id": string }; Returns: {
              "author_name": string,"body": string,"created_at": string,"id": string
            }[]
                           },
"preview_platform_invoices":
{ Args: { "p_academy_id"?: string,"p_period": string }; Returns: {
              "academy_id": string,"amount_cents": number,"due_on": string,"name": string,"slug": string
            }[]
                           },
"public_app":
{ Args: { "p_slug": string }; Returns: Json
                           },
"public_site":
{ Args: { "p_slug": string }; Returns: Json
                           },
"publish_platform_contract":
{ Args: { "p_body": string,"p_change_summary": string,"p_title": string,"p_version": number }; Returns: number
                           },
"purge_old_alerts":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"push_device_status":
{ Args: { "p_academy_slug": string,"p_endpoint": string }; Returns: boolean
                           },
"reactivate_academy":
{ Args: { "p_academy_id": string,"p_reason": string }; Returns: undefined
                           },
"record_attendance":
{ Args: { "p_entries": Json,"p_session_id": string }; Returns: number
                           },
"record_competition_result":
{ Args: { "p_academy_id": string,"p_entry_id": string,"p_notes"?: string,"p_placement": string }; Returns: undefined
                           },
"record_payment":
{ Args: { "p_amount_cents": number,"p_invoice_id": string,"p_method": Database["public"]['Enums']["payment_method"],"p_paid_on": string,"p_reference": string,"p_request_id"?: string }; Returns: string
                           },
"record_platform_payment":
{ Args: { "p_amount_cents": number,"p_invoice_id": string,"p_method": string,"p_paid_on": string,"p_reference"?: string,"p_request_id"?: string }; Returns: string
                           },
"refresh_academy_alerts":
{ Args: { "p_academy_id": string,"p_force"?: boolean }; Returns: number
                           },
"refresh_alerts_nightly":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"refresh_graduation_alerts":
{ Args: { "p_academy_id": string }; Returns: number
                           },
"register_push_device":
{ Args: { "p_academy_slug": string,"p_auth": string,"p_device"?: string,"p_endpoint": string,"p_p256dh": string }; Returns: undefined
                           },
"reissue_owner_invitation":
{ Args: { "p_academy_id": string,"p_email": string }; Returns: {
              "academy_id": string,"invitation_token": string
            }[]
                           },
"release_spam_lead":
{ Args: { "p_lead_id": string }; Returns: undefined
                           },
"remove_member":
{ Args: { "p_membership_id": string }; Returns: undefined
                           },
"remove_my_push_device":
{ Args: { "p_id": string }; Returns: undefined
                           },
"remove_no_class_days":
{ Args: { "p_academy_id": string,"p_id": string }; Returns: undefined
                           },
"remove_platform_customization":
{ Args: { "p_academy_id": string,"p_reason": string }; Returns: undefined
                           },
"remove_push_device":
{ Args: { "p_academy_slug"?: string,"p_endpoint": string }; Returns: undefined
                           },
"reopen_session":
{ Args: { "p_session_id": string }; Returns: undefined
                           },
"report_notice":
{ Args: { "p_delivery_id": string,"p_gone"?: (string)[],"p_outcome": string,"p_retry_after"?: number }; Returns: undefined
                           },
"report_platform_invoice_email":
{ Args: { "p_id": string,"p_outcome": string,"p_retry_after"?: number }; Returns: undefined
                           },
"reverse_payment":
{ Args: { "p_payment_id": string,"p_reason": string }; Returns: undefined
                           },
"revoke_certificate":
{ Args: { "p_certificate_id": string,"p_reason": string }; Returns: undefined
                           },
"revoke_invitation":
{ Args: { "p_invitation_id": string }; Returns: undefined
                           },
"revoke_portal_access":
{ Args: { "p_academy_id": string,"p_kind": string,"p_target_id": string }; Returns: undefined
                           },
"revoke_portal_invitation":
{ Args: { "p_invitation_id": string }; Returns: undefined
                           },
"save_academy_championship":
{ Args: { "p_academy_id": string,"p_championship_id": string,"p_payload": Json }; Returns: string
                           },
"save_alert_settings":
{ Args: { "p_academy_id": string,"p_settings": Json }; Returns: undefined
                           },
"save_announcement":
{ Args: { "p_academy_id": string,"p_body"?: string,"p_class_ids"?: (string)[],"p_expires_on"?: string,"p_id"?: string,"p_seen_at"?: string,"p_title"?: string }; Returns: string
                           },
"save_belt_system":
{ Args: { "p_levels": Json,"p_system_id": string }; Returns: undefined
                           },
"save_certificate_settings":
{ Args: { "p_academy_id": string,"p_accent_color": string,"p_body": string,"p_extra_signatures": Json,"p_lineage_line": string,"p_logo_path": string,"p_template_key": string,"p_title": string }; Returns: number
                           },
"save_class":
{ Args: { "p_academy_id": string,"p_audience": Database["public"]['Enums']["class_audience"],"p_capacity": number,"p_class_id": string,"p_default_instructor_id": string,"p_max_age": number,"p_min_age": number,"p_name": string,"p_schedules": Json }; Returns: string
                           },
"save_competition_entry":
{ Args: { "p_academy_id": string,"p_entry_id": string,"p_payload": Json }; Returns: string
                           },
"save_instructor":
{ Args: { "p_academy_id": string,"p_active": boolean,"p_belt": Database["public"]['Enums']["belt_color"],"p_degree": number,"p_full_name": string,"p_instructor_id": string,"p_membership_id": string }; Returns: string
                           },
"save_membership_plan":
{ Args: { "p_academy_id": string,"p_amount_cents": number,"p_description": string,"p_name": string,"p_plan_id": string }; Returns: string
                           },
"save_message_template":
{ Args: { "p_academy_id": string,"p_body": string,"p_kind": string }; Returns: undefined
                           },
"save_platform_plan":
{ Args: { "p_code": string,"p_payload": Json }; Returns: string
                           },
"save_platform_settings":
{ Args: { "p_payload": Json }; Returns: undefined
                           },
"save_reported_baseline":
{ Args: { "p_academy_id": string,"p_active_students"?: number,"p_admin_hours"?: number,"p_admin_hours_now"?: number,"p_attendance_rate"?: number,"p_delinquency_rate"?: number,"p_due_count"?: number,"p_left_students"?: number,"p_new_enrollments"?: number,"p_overdue_count"?: number,"p_period"?: string,"p_seen_at"?: string,"p_source"?: string }; Returns: undefined
                           },
"send_student_message":
{ Args: { "p_body": string,"p_student_id": string }; Returns: string
                           },
"send_support_message":
{ Args: { "p_academy_id": string,"p_body": string,"p_kind": string,"p_page_path": string }; Returns: string
                           },
"set_academy_plan":
{ Args: { "p_academy_id": string,"p_plan_id": string,"p_reason": string }; Returns: undefined
                           },
"set_class_archived":
{ Args: { "p_archived": boolean,"p_class_id": string }; Returns: undefined
                           },
"set_class_show_on_site":
{ Args: { "p_class_id": string,"p_show": boolean }; Returns: undefined
                           },
"set_contact_opt_out":
{ Args: { "p_subject_id": string,"p_subject_type": string,"p_value": boolean }; Returns: undefined
                           },
"set_degree_certificates":
{ Args: { "p_academy_id": string,"p_enabled": boolean }; Returns: undefined
                           },
"set_graduation_approver":
{ Args: { "p_allowed": boolean,"p_membership_id": string }; Returns: undefined
                           },
"set_notice_preference":
{ Args: { "p_academy_slug": string,"p_kind": string,"p_wanted": boolean }; Returns: undefined
                           },
"set_notice_setting":
{ Args: { "p_academy_id": string,"p_enabled": boolean,"p_kind": string }; Returns: undefined
                           },
"set_payment_recorder":
{ Args: { "p_allowed": boolean,"p_membership_id": string }; Returns: undefined
                           },
"set_plan_archived":
{ Args: { "p_archived": boolean,"p_plan_id": string }; Returns: undefined
                           },
"set_planned_absence":
{ Args: { "p_away_until": string,"p_student_id": string }; Returns: undefined
                           },
"set_platform_invoice_emails":
{ Args: { "p_academy_id": string,"p_enabled": boolean }; Returns: undefined
                           },
"set_session_instructor":
{ Args: { "p_instructor_id": string,"p_session_id": string }; Returns: undefined
                           },
"set_site_published":
{ Args: { "p_academy_id": string,"p_published": boolean }; Returns: undefined
                           },
"set_student_archived":
{ Args: { "p_archived": boolean,"p_student_id": string }; Returns: undefined
                           },
"set_student_photo":
{ Args: { "p_path": string,"p_student_id": string }; Returns: string
                           },
"set_subscription_discount":
{ Args: { "p_academy_id": string,"p_discount_cents": number,"p_discount_percent": number,"p_reason": string,"p_until": string }; Returns: undefined
                           },
"set_subscription_terms":
{ Args: { "p_academy_id": string,"p_due_day": number,"p_grace_days": number,"p_keep_month"?: boolean,"p_notes": string }; Returns: number
                           },
"set_support_message_status":
{ Args: { "p_id": string,"p_status": string }; Returns: undefined
                           },
"settle_push_device":
{ Args: { "p_endpoint": string }; Returns: undefined
                           },
"snooze_alert":
{ Args: { "p_academy_id": string,"p_alert_id": string,"p_until": string }; Returns: undefined
                           },
"start_academy_pilot":
{ Args: { "p_academy_id": string,"p_reason": string,"p_until": string }; Returns: undefined
                           },
"start_invoice_search":
{ Args: { "p_academy_id": string,"p_search"?: string,"p_student_id"?: string }; Returns: string
                           },
"starting_belt_queue":
{ Args: { "p_academy_id": string }; Returns: {
              "belt": Database["public"]['Enums']["belt_color"],"belt_since": string,"birth_date": string,"blocked_by": string,"declared_belt": Database["public"]['Enums']["belt_color"],"declared_degree": number,"degree": number,"degree_since": string,"full_name": string,"level_id": string,"max_degrees": number,"reasons": (string)[],"registration_number": number,"status": Database["public"]['Enums']["student_status"],"student_id": string,"track": Database["public"]['Enums']["belt_track"],"year_age": number
            }[]
                           },
"stop_notice_emails":
{ Args: { "p_academy_id": string,"p_user_id": string }; Returns: undefined
                           },
"student_attendance_summary":
{ Args: { "p_from": string,"p_student_id": string,"p_to": string }; Returns: {
              "absent": number,"excused": number,"present": number,"rate": number
            }[]
                           },
"student_belts":
{ Args: { "p_academy_id": string }; Returns: {
              "belt": Database["public"]['Enums']["belt_color"],"degree": number,"student_id": string,"track": Database["public"]['Enums']["belt_track"]
            }[]
                           },
"student_competitions":
{ Args: { "p_academy_id": string,"p_student_id": string }; Returns: {
              "age_division": string,"belt": Database["public"]['Enums']["belt_color"],"can_manage": boolean,"championship_id": string,"championship_name": string,"championship_status": string,"city": string,"ends_on": string,"entry_id": string,"is_academy_event": boolean,"is_open_class": boolean,"official_url": string,"organizer": string,"placement": string,"recorded_at": string,"result_notes": string,"starts_on": string,"state": string,"status": string,"weight_division": string
            }[]
                           },
"student_message_readers":
{ Args: { "p_student_id": string }; Returns: {
              "has_app": boolean,"reader_name": string,"relation": string
            }[]
                           },
"student_status_reasons":
{ Args: { "p_student_id": string }; Returns: {
              "event_id": number,"reason": string
            }[]
                           },
"submit_public_lead":
{ Args: { "p_ip_hash": string,"p_ip_wide_hash"?: string,"p_payload": Json,"p_slug": string }; Returns: undefined
                           },
"subscribe_student":
{ Args: { "p_discount_kind": Database["public"]['Enums']["discount_kind"],"p_discount_value": number,"p_due_day": number,"p_notes": string,"p_plan_id": string,"p_starts_on": string,"p_student_id": string }; Returns: string
                           },
"suspend_academy":
{ Args: { "p_academy_id": string,"p_note"?: string,"p_reason_code": string }; Returns: undefined
                           },
"undo_student_import":
{ Args: { "p_academy_id": string,"p_commit"?: boolean,"p_confirmed"?: (string)[],"p_import_id": string }; Returns: {
              "full_name": string,"outcome": string,"reason": string,"registration_number": number,"student_id": string
            }[]
                           },
"unenroll_student":
{ Args: { "p_class_id": string,"p_student_id": string }; Returns: undefined
                           },
"unlink_guardian":
{ Args: { "p_guardian_id": string,"p_student_id": string }; Returns: undefined
                           },
"update_academy_settings":
{ Args: { "p_academy_id": string,"p_city": string,"p_name": string,"p_phone": string,"p_state": string,"p_timezone": string }; Returns: undefined
                           },
"update_finance_settings":
{ Args: { "p_academy_id": string,"p_default_due_day": number }; Returns: undefined
                           },
"update_guardian":
{ Args: { "p_email": string,"p_full_name": string,"p_guardian_id": string,"p_phone": string }; Returns: undefined
                           },
"update_guardian_link":
{ Args: { "p_guardian_id": string,"p_is_legal": boolean,"p_relationship": Database["public"]['Enums']["guardian_relationship"],"p_student_id": string }; Returns: undefined
                           },
"update_lead_stage":
{ Args: { "p_lead_id": string,"p_lost_reason": string,"p_stage": string,"p_trial_class_id": string,"p_trial_on": string }; Returns: undefined
                           },
"update_student":
{ Args: { "p_birth_date": string,"p_declared_belt": Database["public"]['Enums']["belt_color"],"p_declared_degree": number,"p_email": string,"p_enrolled_on": string,"p_full_name": string,"p_phone": string,"p_student_id": string }; Returns: undefined
                           },
"verify_guardian_link":
{ Args: { "p_guardian_id": string,"p_student_id": string }; Returns: undefined
                           },
"void_graduation":
{ Args: { "p_graduation_id": string,"p_reason": string }; Returns: undefined
                           },
"void_platform_payment":
{ Args: { "p_payment_id": string,"p_reason": string }; Returns: undefined
                           },
"void_subscription":
{ Args: { "p_reason": string,"p_subscription_id": string }; Returns: undefined
                           },
"withdraw_announcement":
{ Args: { "p_academy_id": string,"p_id": string,"p_seen_at"?: string }; Returns: undefined
                           },
"withdraw_student_message":
{ Args: { "p_id": string }; Returns: undefined
                           }
          }
          Enums: {
            "academy_role": "owner"|"admin"|"instructor"|"financial","academy_status": "active"|"suspended","attendance_status": "present"|"absent"|"excused","belt_color": "white"|"grey_white"|"grey"|"grey_black"|"yellow_white"|"yellow"|"yellow_black"|"orange_white"|"orange"|"orange_black"|"green_white"|"green"|"green_black"|"blue"|"purple"|"brown"|"black"|"red_black"|"red_white"|"red","belt_track": "kids"|"adults","class_audience": "kids"|"adults"|"all","discount_kind": "none"|"percent"|"fixed"|"scholarship","graduation_kind": "starting_point"|"promotion"|"track_change","guardian_relationship": "mother"|"father"|"legal_guardian"|"grandparent"|"other","invoice_status": "open"|"partial"|"paid"|"cancelled","membership_status": "active"|"suspended"|"removed","payment_method": "pix"|"cash"|"card"|"transfer"|"other","session_status": "open"|"closed"|"cancelled","student_status": "experimental"|"active"|"on_leave"|"inactive"|"cancelled"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "academy_role": ["owner", "admin", "instructor", "financial"],"academy_status": ["active", "suspended"],"attendance_status": ["present", "absent", "excused"],"belt_color": ["white", "grey_white", "grey", "grey_black", "yellow_white", "yellow", "yellow_black", "orange_white", "orange", "orange_black", "green_white", "green", "green_black", "blue", "purple", "brown", "black", "red_black", "red_white", "red"],"belt_track": ["kids", "adults"],"class_audience": ["kids", "adults", "all"],"discount_kind": ["none", "percent", "fixed", "scholarship"],"graduation_kind": ["starting_point", "promotion", "track_change"],"guardian_relationship": ["mother", "father", "legal_guardian", "grandparent", "other"],"invoice_status": ["open", "partial", "paid", "cancelled"],"membership_status": ["active", "suspended", "removed"],"payment_method": ["pix", "cash", "card", "transfer", "other"],"session_status": ["open", "closed", "cancelled"],"student_status": ["experimental", "active", "on_leave", "inactive", "cancelled"]
          }
        }
} as const
