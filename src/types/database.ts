
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "academies": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"name": string,"slug": string,"status": Database["public"]['Enums']["academy_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"name": string,"slug": string,"status"?: Database["public"]['Enums']["academy_status"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"name"?: string,"slug"?: string,"status"?: Database["public"]['Enums']["academy_status"],"updated_at"?: string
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
                },"academy_settings": {
                  Row: {
                    "academy_id": string,"city": string | null,"phone": string | null,"state": string | null,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"city"?: string | null,"phone"?: string | null,"state"?: string | null,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"city"?: string | null,"phone"?: string | null,"state"?: string | null,"timezone"?: string,"updated_at"?: string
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
                },"guardians": {
                  Row: {
                    "academy_id": string,"created_at": string,"created_by": string | null,"email": string | null,"full_name": string,"id": string,"phone": string | null,"profile_id": string | null,"search_name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"full_name": string,"id"?: string,"phone"?: string | null,"profile_id"?: string | null,"search_name"?: string,"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"full_name"?: string,"id"?: string,"phone"?: string | null,"profile_id"?: string | null,"search_name"?: string,"updated_at"?: string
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
                },"student_guardians": {
                  Row: {
                    "academy_id": string,"guardian_id": string,"is_legal_guardian": boolean,"linked_at": string,"linked_by": string | null,"relationship": Database["public"]['Enums']["guardian_relationship"],"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"guardian_id": string,"is_legal_guardian"?: boolean,"linked_at"?: string,"linked_by"?: string | null,"relationship": Database["public"]['Enums']["guardian_relationship"],"student_id": string
                  }
                  Update: {
                    "academy_id"?: string,"guardian_id"?: string,"is_legal_guardian"?: boolean,"linked_at"?: string,"linked_by"?: string | null,"relationship"?: Database["public"]['Enums']["guardian_relationship"],"student_id"?: string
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
                },"students": {
                  Row: {
                    "academy_id": string,"archived_at": string | null,"birth_date": string,"created_at": string,"created_by": string | null,"data_notice_confirmed_at": string,"data_notice_confirmed_by": string | null,"data_notice_version": string,"declared_belt": Database["public"]['Enums']["belt_color"] | null,"declared_degree": number | null,"email": string | null,"enrolled_on": string,"full_name": string,"id": string,"phone": string | null,"photo_path": string | null,"profile_id": string | null,"registration_number": number,"search_name": string,"status": Database["public"]['Enums']["student_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "academy_id": string,"archived_at"?: string | null,"birth_date": string,"created_at"?: string,"created_by"?: string | null,"data_notice_confirmed_at"?: string,"data_notice_confirmed_by"?: string | null,"data_notice_version": string,"declared_belt"?: Database["public"]['Enums']["belt_color"] | null,"declared_degree"?: number | null,"email"?: string | null,"enrolled_on"?: string,"full_name": string,"id"?: string,"phone"?: string | null,"photo_path"?: string | null,"profile_id"?: string | null,"registration_number": number,"search_name"?: string,"status"?: Database["public"]['Enums']["student_status"],"updated_at"?: string
                  }
                  Update: {
                    "academy_id"?: string,"archived_at"?: string | null,"birth_date"?: string,"created_at"?: string,"created_by"?: string | null,"data_notice_confirmed_at"?: string,"data_notice_confirmed_by"?: string | null,"data_notice_version"?: string,"declared_belt"?: Database["public"]['Enums']["belt_color"] | null,"declared_degree"?: number | null,"email"?: string | null,"enrolled_on"?: string,"full_name"?: string,"id"?: string,"phone"?: string | null,"photo_path"?: string | null,"profile_id"?: string | null,"registration_number"?: number,"search_name"?: string,"status"?: Database["public"]['Enums']["student_status"],"updated_at"?: string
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
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_token": string }; Returns: string
                           },
"add_student_note":
{ Args: { "p_body": string,"p_student_id": string }; Returns: string
                           },
"change_member_role":
{ Args: { "p_membership_id": string,"p_role": Database["public"]['Enums']["academy_role"] }; Returns: undefined
                           },
"change_student_status":
{ Args: { "p_reason": string,"p_student_id": string,"p_to": Database["public"]['Enums']["student_status"] }; Returns: undefined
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
"create_student":
{ Args: { "p_academy_id": string,"p_birth_date": string,"p_declared_belt": Database["public"]['Enums']["belt_color"],"p_declared_degree": number,"p_email": string,"p_enrolled_on": string,"p_full_name": string,"p_notice_version": string,"p_phone": string,"p_status": Database["public"]['Enums']["student_status"] }; Returns: string
                           },
"get_invitation_preview":
{ Args: { "p_token": string }; Returns: {
              "academy_name": string,"email_hint": string,"role": Database["public"]['Enums']["academy_role"],"status": string
            }[]
                           },
"is_platform_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"link_guardian":
{ Args: { "p_guardian_id": string,"p_is_legal": boolean,"p_relationship": Database["public"]['Enums']["guardian_relationship"],"p_student_id": string }; Returns: undefined
                           },
"remove_member":
{ Args: { "p_membership_id": string }; Returns: undefined
                           },
"revoke_invitation":
{ Args: { "p_invitation_id": string }; Returns: undefined
                           },
"save_instructor":
{ Args: { "p_academy_id": string,"p_active": boolean,"p_belt": Database["public"]['Enums']["belt_color"],"p_degree": number,"p_full_name": string,"p_instructor_id": string,"p_membership_id": string }; Returns: string
                           },
"set_student_archived":
{ Args: { "p_archived": boolean,"p_student_id": string }; Returns: undefined
                           },
"set_student_photo":
{ Args: { "p_path": string,"p_student_id": string }; Returns: string
                           },
"student_status_reasons":
{ Args: { "p_student_id": string }; Returns: {
              "event_id": number,"reason": string
            }[]
                           },
"unlink_guardian":
{ Args: { "p_guardian_id": string,"p_student_id": string }; Returns: undefined
                           },
"update_academy_settings":
{ Args: { "p_academy_id": string,"p_city": string,"p_name": string,"p_phone": string,"p_state": string,"p_timezone": string }; Returns: undefined
                           },
"update_guardian":
{ Args: { "p_email": string,"p_full_name": string,"p_guardian_id": string,"p_phone": string }; Returns: undefined
                           },
"update_student":
{ Args: { "p_birth_date": string,"p_declared_belt": Database["public"]['Enums']["belt_color"],"p_declared_degree": number,"p_email": string,"p_enrolled_on": string,"p_full_name": string,"p_phone": string,"p_student_id": string }; Returns: undefined
                           }
          }
          Enums: {
            "academy_role": "owner"|"admin"|"instructor"|"financial","academy_status": "active"|"suspended","belt_color": "white"|"grey_white"|"grey"|"grey_black"|"yellow_white"|"yellow"|"yellow_black"|"orange_white"|"orange"|"orange_black"|"green_white"|"green"|"green_black"|"blue"|"purple"|"brown"|"black"|"red_black"|"red_white"|"red","guardian_relationship": "mother"|"father"|"legal_guardian"|"grandparent"|"other","membership_status": "active"|"suspended"|"removed","student_status": "experimental"|"active"|"on_leave"|"inactive"|"cancelled"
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
            "academy_role": ["owner", "admin", "instructor", "financial"],"academy_status": ["active", "suspended"],"belt_color": ["white", "grey_white", "grey", "grey_black", "yellow_white", "yellow", "yellow_black", "orange_white", "orange", "orange_black", "green_white", "green", "green_black", "blue", "purple", "brown", "black", "red_black", "red_white", "red"],"guardian_relationship": ["mother", "father", "legal_guardian", "grandparent", "other"],"membership_status": ["active", "suspended", "removed"],"student_status": ["experimental", "active", "on_leave", "inactive", "cancelled"]
          }
        }
} as const
