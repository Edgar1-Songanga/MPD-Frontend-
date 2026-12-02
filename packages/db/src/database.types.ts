export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      platform_admins: {
        Row: {
          created_at: string
          created_by: string | null
          role: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          role: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          role?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_audit_logs: {
        Row: {
          action: string
          actor_user_id: string | null
          correlation_id: string | null
          created_at: string
          id: string
          metadata: NonNullable<Json>
          outcome: string
          resource_id: string | null
          resource_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          correlation_id?: string | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          outcome?: string
          resource_id?: string | null
          resource_type: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          correlation_id?: string | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          outcome?: string
          resource_id?: string | null
          resource_type?: string
        }
        Relationships: []
      }
      platform_company: {
        Row: {
          base_currency: string
          company_status: string
          created_at: string
          display_name: string
          id: string
          jurisdiction: string
          legal_form: string | null
          legal_name: string
          timezone: string
          updated_at: string
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          base_currency?: string
          company_status?: string
          created_at?: string
          display_name: string
          id?: string
          jurisdiction?: string
          legal_form?: string | null
          legal_name: string
          timezone?: string
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          base_currency?: string
          company_status?: string
          created_at?: string
          display_name?: string
          id?: string
          jurisdiction?: string
          legal_form?: string | null
          legal_name?: string
          timezone?: string
          updated_at?: string
          website_url?: string | null
        }
        Relationships: []
      }
      platform_operation_controls: {
        Row: {
          created_at: string
          description: string
          display_name: string
          implementation_state: string
          is_critical: boolean
          maintenance_message: string | null
          operation_key: string
          operational_state: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          display_name: string
          implementation_state?: string
          is_critical?: boolean
          maintenance_message?: string | null
          operation_key: string
          operational_state?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          description?: string
          display_name?: string
          implementation_state?: string
          is_critical?: boolean
          maintenance_message?: string | null
          operation_key?: string
          operational_state?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      platform_permissions: {
        Row: {
          action: string
          created_at: string
          description: string
          is_sensitive: boolean
          permission_key: string
          resource: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          description: string
          is_sensitive?: boolean
          permission_key: string
          resource: string
        }
        Update: {
          action?: string
          created_at?: string
          description?: string
          is_sensitive?: boolean
          permission_key?: string
          resource?: string
        }
        Relationships: []
      }
      platform_products: {
        Row: {
          category: string | null
          created_at: string
          description: string | null
          id: string
          launched_at: string | null
          lifecycle_status: string
          name: string
          product_key: string
          repository_url: string | null
          slug: string
          supabase_project_ref: string | null
          updated_at: string
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          description?: string | null
          id?: string
          launched_at?: string | null
          lifecycle_status?: string
          name: string
          product_key: string
          repository_url?: string | null
          slug: string
          supabase_project_ref?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          category?: string | null
          created_at?: string
          description?: string | null
          id?: string
          launched_at?: string | null
          lifecycle_status?: string
          name?: string
          product_key?: string
          repository_url?: string | null
          slug?: string
          supabase_project_ref?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Relationships: []
      }
      platform_role_permissions: {
        Row: {
          created_at: string
          permission_key: string
          role: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          permission_key: string
          role: string
        }
        Update: {
          created_at?: string
          permission_key?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_role_permissions_permission_key_fkey"
            columns: ["permission_key"]
            isOneToOne: false
            referencedRelation: "platform_permissions"
            referencedColumns: ["permission_key"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      platform_admin_create: {
        Args: {
          p_actor_user_id: string
          p_correlation_id: string
          p_role: string
          p_user_id: string
        }
        Returns: undefined
      }
      platform_admin_delete: {
        Args: {
          p_actor_user_id: string
          p_correlation_id: string
          p_user_id: string
        }
        Returns: undefined
      }
      platform_admin_update: {
        Args: {
          p_actor_user_id: string
          p_correlation_id: string
          p_role: string
          p_status: string
          p_user_id: string
        }
        Returns: undefined
      }
      platform_audit_append: {
        Args: {
          p_action: string
          p_actor_user_id: string
          p_correlation_id: string
          p_metadata: Json
          p_outcome: string
          p_resource_id: string
          p_resource_type: string
        }
        Returns: string
      }
      platform_company_update: {
        Args: {
          p_actor_user_id: string
          p_base_currency: string
          p_correlation_id: string
          p_display_name: string
          p_jurisdiction: string
          p_legal_form: string
          p_legal_name: string
          p_timezone: string
          p_website_url: string
        }
        Returns: undefined
      }
      platform_operation_set: {
        Args: {
          p_actor_user_id: string
          p_correlation_id: string
          p_maintenance_message: string
          p_operation_key: string
          p_operational_state: string
        }
        Returns: undefined
      }
      platform_role_permissions_replace: {
        Args: {
          p_actor_user_id: string
          p_correlation_id: string
          p_permission_keys: string[]
          p_role: string
        }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
