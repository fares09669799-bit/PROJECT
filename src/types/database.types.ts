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
      approvals: {
        Row: {
          approval_type: string
          branch_id: string | null
          created_at: string
          decided_at: string | null
          decision_by: string | null
          decision_notes: string | null
          entity_id: string
          entity_type: string
          id: string
          organization_id: string
          requested_by: string
          status: string
        }
        ComputedFields: never
        Insert: {
          approval_type: string
          branch_id?: string | null
          created_at?: string
          decided_at?: string | null
          decision_by?: string | null
          decision_notes?: string | null
          entity_id: string
          entity_type: string
          id?: string
          organization_id: string
          requested_by: string
          status?: string
        }
        Update: {
          approval_type?: string
          branch_id?: string | null
          created_at?: string
          decided_at?: string | null
          decision_by?: string | null
          decision_notes?: string | null
          entity_id?: string
          entity_type?: string
          id?: string
          organization_id?: string
          requested_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "approvals_decision_by_fkey"
            columns: ["decision_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approvals_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "approvals_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "branch_id"]
          },
          {
            foreignKeyName: "approvals_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approvals_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_user_id: string | null
          branch_id: string | null
          created_at: string
          device_id: string | null
          entity_id: string | null
          entity_type: string
          id: string
          ip_address: unknown
          new_values: Json | null
          old_values: Json | null
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          branch_id?: string | null
          created_at?: string
          device_id?: string | null
          entity_id?: string | null
          entity_type: string
          id?: string
          ip_address?: unknown
          new_values?: Json | null
          old_values?: Json | null
          organization_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          branch_id?: string | null
          created_at?: string
          device_id?: string | null
          entity_id?: string | null
          entity_type?: string
          id?: string
          ip_address?: unknown
          new_values?: Json | null
          old_values?: Json | null
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_logs_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_logs_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "audit_logs_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "branch_id"]
          },
          {
            foreignKeyName: "audit_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      bakeries: {
        Row: {
          address: string | null
          code: string
          created_at: string
          email: string | null
          id: string
          name: string
          organization_id: string
          phone: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          code: string
          created_at?: string
          email?: string | null
          id?: string
          name: string
          organization_id: string
          phone?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          code?: string
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          organization_id?: string
          phone?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bakeries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      bakery_memberships: {
        Row: {
          assigned_by: string | null
          bakery_id: string
          created_at: string
          id: string
          organization_id: string
          role_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          bakery_id: string
          created_at?: string
          id?: string
          organization_id: string
          role_id: string
          status?: string
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          bakery_id?: string
          created_at?: string
          id?: string
          organization_id?: string
          role_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bakery_memberships_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bakery_memberships_org_bakery_fkey"
            columns: ["organization_id", "bakery_id"]
            isOneToOne: false
            referencedRelation: "bakeries"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "bakery_memberships_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bakery_memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      branch_memberships: {
        Row: {
          bakery_id: string
          branch_id: string
          created_at: string
          effective_from: string
          effective_to: string | null
          id: string
          is_primary: boolean
          organization_id: string
          role_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bakery_id: string
          branch_id: string
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          is_primary?: boolean
          organization_id: string
          role_id: string
          status?: string
          user_id: string
        }
        Update: {
          bakery_id?: string
          branch_id?: string
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          is_primary?: boolean
          organization_id?: string
          role_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "branch_memberships_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "bakery_id", "id"]
          },
          {
            foreignKeyName: "branch_memberships_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "bakery_id", "branch_id"]
          },
          {
            foreignKeyName: "branch_memberships_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "branch_memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      branch_settings: {
        Row: {
          allow_bank_transfer_pos: boolean
          allow_credit_sales: boolean
          auto_print_receipt: boolean
          branch_id: string
          id: string
          organization_id: string
          require_open_shift_for_pos: boolean
          thermal_paper_width: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allow_bank_transfer_pos?: boolean
          allow_credit_sales?: boolean
          auto_print_receipt?: boolean
          branch_id: string
          id?: string
          organization_id: string
          require_open_shift_for_pos?: boolean
          thermal_paper_width?: string
          updated_at?: string
        }
        Update: {
          allow_bank_transfer_pos?: boolean
          allow_credit_sales?: boolean
          auto_print_receipt?: boolean
          branch_id?: string
          id?: string
          organization_id?: string
          require_open_shift_for_pos?: boolean
          thermal_paper_width?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branch_settings_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "branch_settings_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "branch_id"]
          },
        ]
      }
      branches: {
        Row: {
          address: string | null
          bakery_id: string
          code: string
          created_at: string
          id: string
          manager_name: string | null
          name: string
          organization_id: string
          phone: string | null
          status: string
          updated_at: string
          working_hours: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          bakery_id: string
          code: string
          created_at?: string
          id?: string
          manager_name?: string | null
          name: string
          organization_id: string
          phone?: string | null
          status?: string
          updated_at?: string
          working_hours?: NonNullable<Json>
        }
        Update: {
          address?: string | null
          bakery_id?: string
          code?: string
          created_at?: string
          id?: string
          manager_name?: string | null
          name?: string
          organization_id?: string
          phone?: string | null
          status?: string
          updated_at?: string
          working_hours?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "branches_org_bakery_fkey"
            columns: ["organization_id", "bakery_id"]
            isOneToOne: false
            referencedRelation: "bakeries"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      cash_handovers: {
        Row: {
          amount: number
          branch_id: string
          cash_session_id: string
          created_at: string
          handed_over_by: string
          handover_type: string
          id: string
          idempotency_key: string
          local_created_at: string
          notes: string | null
          organization_id: string
          received_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id: string
          cash_session_id: string
          created_at?: string
          handed_over_by: string
          handover_type: string
          id?: string
          idempotency_key: string
          local_created_at: string
          notes?: string | null
          organization_id: string
          received_by?: string | null
          status?: string
        }
        Update: {
          amount?: number
          branch_id?: string
          cash_session_id?: string
          created_at?: string
          handed_over_by?: string
          handover_type?: string
          id?: string
          idempotency_key?: string
          local_created_at?: string
          notes?: string | null
          organization_id?: string
          received_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_handovers_handed_over_by_fkey"
            columns: ["handed_over_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_handovers_org_branch_session_fkey"
            columns: ["organization_id", "branch_id", "cash_session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["organization_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "cash_handovers_received_by_fkey"
            columns: ["received_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_sessions: {
        Row: {
          actual_cash: number | null
          bakery_id: string
          branch_id: string
          cashier_id: string
          client_expected_cash: number | null
          closed_at: string | null
          created_at: string
          device_id: string | null
          expected_cash: number
          id: string
          idempotency_key: string | null
          manager_approved_at: string | null
          manager_approved_by: string | null
          opened_at: string
          opening_cash: number
          organization_id: string
          session_number: string
          status: string
          sync_status: string
          variance_amount: number | null
          variance_reason: string | null
        }
        ComputedFields: never
        Insert: {
          actual_cash?: number | null
          bakery_id: string
          branch_id: string
          cashier_id: string
          client_expected_cash?: number | null
          closed_at?: string | null
          created_at?: string
          device_id?: string | null
          expected_cash?: number
          id?: string
          idempotency_key?: string | null
          manager_approved_at?: string | null
          manager_approved_by?: string | null
          opened_at: string
          opening_cash?: number
          organization_id: string
          session_number: string
          status?: string
          sync_status?: string
          variance_amount?: number | null
          variance_reason?: string | null
        }
        Update: {
          actual_cash?: number | null
          bakery_id?: string
          branch_id?: string
          cashier_id?: string
          client_expected_cash?: number | null
          closed_at?: string | null
          created_at?: string
          device_id?: string | null
          expected_cash?: number
          id?: string
          idempotency_key?: string | null
          manager_approved_at?: string | null
          manager_approved_by?: string | null
          opened_at?: string
          opening_cash?: number
          organization_id?: string
          session_number?: string
          status?: string
          sync_status?: string
          variance_amount?: number | null
          variance_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cash_sessions_cashier_id_fkey"
            columns: ["cashier_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_sessions_manager_approved_by_fkey"
            columns: ["manager_approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_sessions_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "bakery_id", "id"]
          },
          {
            foreignKeyName: "cash_sessions_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "bakery_id", "branch_id"]
          },
          {
            foreignKeyName: "cash_sessions_org_branch_device_fkey"
            columns: ["organization_id", "branch_id", "device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["organization_id", "branch_id", "id"]
          },
        ]
      }
      cash_transactions: {
        Row: {
          amount: number
          branch_id: string
          cash_session_id: string | null
          created_at: string
          created_by: string
          direction: string
          id: string
          idempotency_key: string | null
          local_created_at: string | null
          notes: string | null
          organization_id: string
          reference_id: string
          reference_type: string
          transaction_type: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id: string
          cash_session_id?: string | null
          created_at?: string
          created_by: string
          direction: string
          id?: string
          idempotency_key?: string | null
          local_created_at?: string | null
          notes?: string | null
          organization_id: string
          reference_id: string
          reference_type: string
          transaction_type: string
        }
        Update: {
          amount?: number
          branch_id?: string
          cash_session_id?: string | null
          created_at?: string
          created_by?: string
          direction?: string
          id?: string
          idempotency_key?: string | null
          local_created_at?: string | null
          notes?: string | null
          organization_id?: string
          reference_id?: string
          reference_type?: string
          transaction_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_transactions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_tx_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "cash_tx_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "branch_id"]
          },
          {
            foreignKeyName: "cash_tx_org_branch_session_fkey"
            columns: ["organization_id", "branch_id", "cash_session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["organization_id", "branch_id", "id"]
          },
        ]
      }
      customer_credit_receipts: {
        Row: {
          amount: number
          branch_id: string
          cash_session_id: string | null
          created_at: string
          created_by: string
          id: string
          idempotency_key: string
          local_created_at: string
          organization_id: string
          payment_method: string
          sale_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id: string
          cash_session_id?: string | null
          created_at?: string
          created_by: string
          id?: string
          idempotency_key: string
          local_created_at: string
          organization_id: string
          payment_method: string
          sale_id: string
        }
        Update: {
          amount?: number
          branch_id?: string
          cash_session_id?: string | null
          created_at?: string
          created_by?: string
          id?: string
          idempotency_key?: string
          local_created_at?: string
          organization_id?: string
          payment_method?: string
          sale_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_receipts_org_branch_sale_fkey"
            columns: ["organization_id", "branch_id", "sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["organization_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "credit_receipts_org_branch_session_fkey"
            columns: ["organization_id", "branch_id", "cash_session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["organization_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "customer_credit_receipts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      devices: {
        Row: {
          branch_id: string
          created_at: string
          device_code: string
          device_fingerprint: string
          device_name: string
          id: string
          is_active: boolean
          last_seen_at: string | null
          last_sync_at: string | null
          organization_id: string
          platform: string
          registered_by: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          device_code: string
          device_fingerprint: string
          device_name: string
          id?: string
          is_active?: boolean
          last_seen_at?: string | null
          last_sync_at?: string | null
          organization_id: string
          platform: string
          registered_by: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          device_code?: string
          device_fingerprint?: string
          device_name?: string
          id?: string
          is_active?: boolean
          last_seen_at?: string | null
          last_sync_at?: string | null
          organization_id?: string
          platform?: string
          registered_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "devices_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "devices_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "branch_id"]
          },
          {
            foreignKeyName: "devices_registered_by_fkey"
            columns: ["registered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_payments: {
        Row: {
          amount: number
          branch_id: string
          cash_session_id: string | null
          created_at: string
          created_by: string
          employee_id: string
          id: string
          idempotency_key: string
          notes: string | null
          organization_id: string
          paid_at: string
          payment_source: string
          payment_type: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id: string
          cash_session_id?: string | null
          created_at?: string
          created_by: string
          employee_id: string
          id?: string
          idempotency_key: string
          notes?: string | null
          organization_id: string
          paid_at: string
          payment_source: string
          payment_type: string
          status?: string
        }
        Update: {
          amount?: number
          branch_id?: string
          cash_session_id?: string | null
          created_at?: string
          created_by?: string
          employee_id?: string
          id?: string
          idempotency_key?: string
          notes?: string | null
          organization_id?: string
          paid_at?: string
          payment_source?: string
          payment_type?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "emp_payments_org_branch_emp_fkey"
            columns: ["organization_id", "branch_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["organization_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "emp_payments_org_branch_session_fkey"
            columns: ["organization_id", "branch_id", "cash_session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["organization_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "employee_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          bakery_id: string
          base_rate: number
          branch_id: string
          created_at: string
          full_name: string
          hired_at: string
          id: string
          job_title: string
          organization_id: string
          phone: string | null
          profile_id: string | null
          salary_type: string
          status: string
        }
        ComputedFields: never
        Insert: {
          bakery_id: string
          base_rate: number
          branch_id: string
          created_at?: string
          full_name: string
          hired_at: string
          id?: string
          job_title: string
          organization_id: string
          phone?: string | null
          profile_id?: string | null
          salary_type: string
          status?: string
        }
        Update: {
          bakery_id?: string
          base_rate?: number
          branch_id?: string
          created_at?: string
          full_name?: string
          hired_at?: string
          id?: string
          job_title?: string
          organization_id?: string
          phone?: string | null
          profile_id?: string | null
          salary_type?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "employees_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "bakery_id", "id"]
          },
          {
            foreignKeyName: "employees_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "bakery_id", "branch_id"]
          },
          {
            foreignKeyName: "employees_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_categories: {
        Row: {
          code: string
          id: string
          is_system: boolean
          name_ar: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          id?: string
          is_system?: boolean
          name_ar: string
          organization_id: string
        }
        Update: {
          code?: string
          id?: string
          is_system?: boolean
          name_ar?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_categories_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          approved_by: string | null
          attachment_path: string | null
          bakery_id: string
          branch_id: string
          cash_session_id: string | null
          category_id: string
          created_at: string
          created_by: string
          description: string
          employee_payment_id: string | null
          expense_date: string
          id: string
          idempotency_key: string | null
          organization_id: string
          payment_source: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          approved_by?: string | null
          attachment_path?: string | null
          bakery_id: string
          branch_id: string
          cash_session_id?: string | null
          category_id: string
          created_at?: string
          created_by: string
          description: string
          employee_payment_id?: string | null
          expense_date: string
          id?: string
          idempotency_key?: string | null
          organization_id: string
          payment_source: string
          status?: string
        }
        Update: {
          amount?: number
          approved_by?: string | null
          attachment_path?: string | null
          bakery_id?: string
          branch_id?: string
          cash_session_id?: string | null
          category_id?: string
          created_at?: string
          created_by?: string
          description?: string
          employee_payment_id?: string | null
          expense_date?: string
          id?: string
          idempotency_key?: string | null
          organization_id?: string
          payment_source?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "bakery_id", "id"]
          },
          {
            foreignKeyName: "expenses_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "bakery_id", "branch_id"]
          },
          {
            foreignKeyName: "expenses_org_branch_emp_pay_fkey"
            columns: ["organization_id", "branch_id", "employee_payment_id"]
            isOneToOne: false
            referencedRelation: "employee_payments"
            referencedColumns: ["organization_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "expenses_org_branch_session_fkey"
            columns: ["organization_id", "branch_id", "cash_session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["organization_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "expenses_org_cat_fkey"
            columns: ["organization_id", "category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      inventory_balances: {
        Row: {
          avg_unit_cost: number
          branch_id: string
          current_qty: number
          id: string
          in_qty: number
          opening_qty: number
          organization_id: string
          out_qty: number
          raw_material_id: string
          reorder_level: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avg_unit_cost?: number
          branch_id: string
          current_qty?: number
          id?: string
          in_qty?: number
          opening_qty?: number
          organization_id: string
          out_qty?: number
          raw_material_id: string
          reorder_level?: number
          updated_at?: string
        }
        Update: {
          avg_unit_cost?: number
          branch_id?: string
          current_qty?: number
          id?: string
          in_qty?: number
          opening_qty?: number
          organization_id?: string
          out_qty?: number
          raw_material_id?: string
          reorder_level?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inv_bal_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "inv_bal_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "branch_id"]
          },
          {
            foreignKeyName: "inv_bal_org_material_fkey"
            columns: ["organization_id", "raw_material_id"]
            isOneToOne: false
            referencedRelation: "raw_materials"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      inventory_movements: {
        Row: {
          actual_weight_kg: number | null
          balance_after: number
          balance_before: number
          branch_id: string
          created_at: string
          created_by: string
          id: string
          idempotency_key: string | null
          input_qty: number
          input_unit: string
          movement_type: string
          notes: string | null
          organization_id: string
          quantity: number
          raw_material_id: string
          reference_id: string
          reference_type: string
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          actual_weight_kg?: number | null
          balance_after: number
          balance_before: number
          branch_id: string
          created_at?: string
          created_by: string
          id?: string
          idempotency_key?: string | null
          input_qty: number
          input_unit: string
          movement_type: string
          notes?: string | null
          organization_id: string
          quantity: number
          raw_material_id: string
          reference_id: string
          reference_type: string
          unit_cost?: number
        }
        Update: {
          actual_weight_kg?: number | null
          balance_after?: number
          balance_before?: number
          branch_id?: string
          created_at?: string
          created_by?: string
          id?: string
          idempotency_key?: string | null
          input_qty?: number
          input_unit?: string
          movement_type?: string
          notes?: string | null
          organization_id?: string
          quantity?: number
          raw_material_id?: string
          reference_id?: string
          reference_type?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "inv_mov_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "inv_mov_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "branch_id"]
          },
          {
            foreignKeyName: "inv_mov_org_material_fkey"
            columns: ["organization_id", "raw_material_id"]
            isOneToOne: false
            referencedRelation: "raw_materials"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "inventory_movements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_memberships: {
        Row: {
          assigned_by: string | null
          created_at: string
          id: string
          organization_id: string
          role_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          organization_id: string
          role_id: string
          status?: string
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          organization_id?: string
          role_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_memberships_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_memberships_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_memberships_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_settings: {
        Row: {
          allow_negative_inventory: boolean
          branch_offline_threshold_minutes: number
          cash_variance_approval_threshold: number
          device_clock_skew_max_minutes: number
          id: string
          offline_max_hours: number
          organization_id: string
          price_offline_grace_hours: number
          receipt_footer_text: string | null
          require_approval_for_price_change: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allow_negative_inventory?: boolean
          branch_offline_threshold_minutes?: number
          cash_variance_approval_threshold?: number
          device_clock_skew_max_minutes?: number
          id?: string
          offline_max_hours?: number
          organization_id: string
          price_offline_grace_hours?: number
          receipt_footer_text?: string | null
          require_approval_for_price_change?: boolean
          updated_at?: string
        }
        Update: {
          allow_negative_inventory?: boolean
          branch_offline_threshold_minutes?: number
          cash_variance_approval_threshold?: number
          device_clock_skew_max_minutes?: number
          id?: string
          offline_max_hours?: number
          organization_id?: string
          price_offline_grace_hours?: number
          receipt_footer_text?: string | null
          require_approval_for_price_change?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          currency: string
          id: string
          name: string
          status: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          name: string
          status?: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          name?: string
          status?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organizations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          code: string
          id: string
          module: string
          name_ar: string
        }
        ComputedFields: never
        Insert: {
          code: string
          id?: string
          module: string
          name_ar: string
        }
        Update: {
          code?: string
          id?: string
          module?: string
          name_ar?: string
        }
        Relationships: []
      }
      product_inventory_balances: {
        Row: {
          avg_unit_cost: number
          branch_id: string
          current_qty: number
          id: string
          in_qty: number
          is_negative_alert: boolean | null
          opening_qty: number
          organization_id: string
          out_qty: number
          product_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avg_unit_cost?: number
          branch_id: string
          current_qty?: number
          id?: string
          in_qty?: number
          is_negative_alert?: never
          opening_qty?: number
          organization_id: string
          out_qty?: number
          product_id: string
          updated_at?: string
        }
        Update: {
          avg_unit_cost?: number
          branch_id?: string
          current_qty?: number
          id?: string
          in_qty?: number
          is_negative_alert?: never
          opening_qty?: number
          organization_id?: string
          out_qty?: number
          product_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prod_inv_bal_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "prod_inv_bal_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "branch_id"]
          },
          {
            foreignKeyName: "prod_inv_bal_org_product_fkey"
            columns: ["organization_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      product_inventory_movements: {
        Row: {
          balance_after: number
          balance_before: number
          branch_id: string
          created_at: string
          created_by: string
          id: string
          idempotency_key: string | null
          movement_type: string
          notes: string | null
          organization_id: string
          product_id: string
          quantity: number
          reference_id: string
          reference_type: string
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          balance_after: number
          balance_before: number
          branch_id: string
          created_at?: string
          created_by: string
          id?: string
          idempotency_key?: string | null
          movement_type: string
          notes?: string | null
          organization_id: string
          product_id: string
          quantity: number
          reference_id: string
          reference_type: string
          unit_cost?: number
        }
        Update: {
          balance_after?: number
          balance_before?: number
          branch_id?: string
          created_at?: string
          created_by?: string
          id?: string
          idempotency_key?: string | null
          movement_type?: string
          notes?: string | null
          organization_id?: string
          product_id?: string
          quantity?: number
          reference_id?: string
          reference_type?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "prod_inv_mov_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "prod_inv_mov_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "branch_id"]
          },
          {
            foreignKeyName: "prod_inv_mov_org_product_fkey"
            columns: ["organization_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "product_inventory_movements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      product_prices: {
        Row: {
          approval_status: string
          approved_by: string | null
          branch_id: string | null
          created_at: string
          effective_from: string
          effective_to: string | null
          id: string
          is_active: boolean
          organization_id: string
          product_id: string
          unit_price: number
          version: number
        }
        ComputedFields: never
        Insert: {
          approval_status?: string
          approved_by?: string | null
          branch_id?: string | null
          created_at?: string
          effective_from: string
          effective_to?: string | null
          id?: string
          is_active?: boolean
          organization_id: string
          product_id: string
          unit_price: number
          version?: number
        }
        Update: {
          approval_status?: string
          approved_by?: string | null
          branch_id?: string | null
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          is_active?: boolean
          organization_id?: string
          product_id?: string
          unit_price?: number
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_prices_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_prices_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "product_prices_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "branch_id"]
          },
          {
            foreignKeyName: "product_prices_org_product_fkey"
            columns: ["organization_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      production_batch_items: {
        Row: {
          actual_qty: number
          id: string
          organization_id: string
          production_batch_id: string
          raw_material_id: string
          theoretical_qty: number
          total_cost: number
          unit_cost: number
          variance_qty: number | null
        }
        ComputedFields: never
        Insert: {
          actual_qty: number
          id?: string
          organization_id: string
          production_batch_id: string
          raw_material_id: string
          theoretical_qty: number
          total_cost?: number
          unit_cost?: number
          variance_qty?: never
        }
        Update: {
          actual_qty?: number
          id?: string
          organization_id?: string
          production_batch_id?: string
          raw_material_id?: string
          theoretical_qty?: number
          total_cost?: number
          unit_cost?: number
          variance_qty?: never
        }
        Relationships: [
          {
            foreignKeyName: "prod_batch_items_org_batch_fkey"
            columns: ["organization_id", "production_batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "prod_batch_items_org_material_fkey"
            columns: ["organization_id", "raw_material_id"]
            isOneToOne: false
            referencedRelation: "raw_materials"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      production_batches: {
        Row: {
          bakery_id: string
          batch_number: string
          branch_id: string
          created_at: string
          damaged_loaves: number
          id: string
          notes: string | null
          organization_id: string
          posted_at: string | null
          posted_by: string | null
          produced_at: string
          produced_loaves: number
          recipe_id: string
          sellable_loaves: number | null
          status: string
          supervisor_id: string
          total_material_cost: number
          unit_loaf_cost: number
        }
        ComputedFields: never
        Insert: {
          bakery_id: string
          batch_number: string
          branch_id: string
          created_at?: string
          damaged_loaves?: number
          id?: string
          notes?: string | null
          organization_id: string
          posted_at?: string | null
          posted_by?: string | null
          produced_at: string
          produced_loaves: number
          recipe_id: string
          sellable_loaves?: never
          status?: string
          supervisor_id: string
          total_material_cost?: number
          unit_loaf_cost?: number
        }
        Update: {
          bakery_id?: string
          batch_number?: string
          branch_id?: string
          created_at?: string
          damaged_loaves?: number
          id?: string
          notes?: string | null
          organization_id?: string
          posted_at?: string | null
          posted_by?: string | null
          produced_at?: string
          produced_loaves?: number
          recipe_id?: string
          sellable_loaves?: never
          status?: string
          supervisor_id?: string
          total_material_cost?: number
          unit_loaf_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "prod_batches_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "bakery_id", "id"]
          },
          {
            foreignKeyName: "prod_batches_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "bakery_id", "branch_id"]
          },
          {
            foreignKeyName: "prod_batches_org_recipe_fkey"
            columns: ["organization_id", "recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "production_batches_posted_by_fkey"
            columns: ["posted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_batches_supervisor_id_fkey"
            columns: ["supervisor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          organization_id: string
          unit_name: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          unit_name?: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          unit_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          default_organization_id: string | null
          email: string | null
          full_name: string
          id: string
          is_active: boolean
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          default_organization_id?: string | null
          email?: string | null
          full_name: string
          id: string
          is_active?: boolean
          phone?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_organization_id?: string | null
          email?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_default_organization_fkey"
            columns: ["default_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_items: {
        Row: {
          actual_weight_kg: number | null
          base_qty_converted: number
          id: string
          line_total: number
          organization_id: string
          purchase_id: string
          quantity: number
          raw_material_id: string
          unit: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          actual_weight_kg?: number | null
          base_qty_converted: number
          id?: string
          line_total: number
          organization_id: string
          purchase_id: string
          quantity: number
          raw_material_id: string
          unit: string
          unit_price: number
        }
        Update: {
          actual_weight_kg?: number | null
          base_qty_converted?: number
          id?: string
          line_total?: number
          organization_id?: string
          purchase_id?: string
          quantity?: number
          raw_material_id?: string
          unit?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_items_org_material_fkey"
            columns: ["organization_id", "raw_material_id"]
            isOneToOne: false
            referencedRelation: "raw_materials"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "purchase_items_org_purchase_fkey"
            columns: ["organization_id", "purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      purchases: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          attachment_paths: NonNullable<Json>
          bakery_id: string
          branch_id: string
          created_at: string
          created_by: string
          id: string
          initial_paid_amount: number
          invoice_number: string
          organization_id: string
          payment_method: string
          purchase_date: string
          remaining_amount: number | null
          settled_later_amount: number
          status: string
          supplier_id: string
          total_amount: number
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          attachment_paths?: NonNullable<Json>
          bakery_id: string
          branch_id: string
          created_at?: string
          created_by: string
          id?: string
          initial_paid_amount?: number
          invoice_number: string
          organization_id: string
          payment_method: string
          purchase_date: string
          remaining_amount?: never
          settled_later_amount?: number
          status?: string
          supplier_id: string
          total_amount: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          attachment_paths?: NonNullable<Json>
          bakery_id?: string
          branch_id?: string
          created_at?: string
          created_by?: string
          id?: string
          initial_paid_amount?: number
          invoice_number?: string
          organization_id?: string
          payment_method?: string
          purchase_date?: string
          remaining_amount?: never
          settled_later_amount?: number
          status?: string
          supplier_id?: string
          total_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchases_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "bakery_id", "id"]
          },
          {
            foreignKeyName: "purchases_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "bakery_id", "branch_id"]
          },
          {
            foreignKeyName: "purchases_org_supplier_fkey"
            columns: ["organization_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      raw_materials: {
        Row: {
          base_unit: string
          category: string
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          organization_id: string
          reorder_level_default: number
          requires_actual_weight: boolean
        }
        ComputedFields: never
        Insert: {
          base_unit: string
          category: string
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          reorder_level_default?: number
          requires_actual_weight?: boolean
        }
        Update: {
          base_unit?: string
          category?: string
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          reorder_level_default?: number
          requires_actual_weight?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "raw_materials_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_items: {
        Row: {
          id: string
          organization_id: string
          raw_material_id: string
          recipe_id: string
          theoretical_qty: number
          unit: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          organization_id: string
          raw_material_id: string
          recipe_id: string
          theoretical_qty: number
          unit: string
        }
        Update: {
          id?: string
          organization_id?: string
          raw_material_id?: string
          recipe_id?: string
          theoretical_qty?: number
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_items_org_material_fkey"
            columns: ["organization_id", "raw_material_id"]
            isOneToOne: false
            referencedRelation: "raw_materials"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "recipe_items_org_recipe_fkey"
            columns: ["organization_id", "recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      recipes: {
        Row: {
          created_at: string
          created_by: string
          id: string
          is_active: boolean
          name: string
          organization_id: string
          product_id: string
          standard_output_loaves: number
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          product_id: string
          standard_output_loaves: number
          version?: number
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          product_id?: string
          standard_output_loaves?: number
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "recipes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipes_org_product_fkey"
            columns: ["organization_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          permission_id: string
          role_id: string
        }
        ComputedFields: never
        Insert: {
          permission_id: string
          role_id: string
        }
        Update: {
          permission_id?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_id_fkey"
            columns: ["permission_id"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          code: string
          description: string | null
          id: string
          name_ar: string
        }
        ComputedFields: never
        Insert: {
          code: string
          description?: string | null
          id?: string
          name_ar: string
        }
        Update: {
          code?: string
          description?: string | null
          id?: string
          name_ar?: string
        }
        Relationships: []
      }
      sale_items: {
        Row: {
          id: string
          line_total: number
          organization_id: string
          product_id: string
          product_price_id: string
          quantity: number
          sale_id: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          line_total: number
          organization_id: string
          product_id: string
          product_price_id: string
          quantity: number
          sale_id: string
          unit_price: number
        }
        Update: {
          id?: string
          line_total?: number
          organization_id?: string
          product_id?: string
          product_price_id?: string
          quantity?: number
          sale_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_items_org_price_fkey"
            columns: ["organization_id", "product_price_id"]
            isOneToOne: false
            referencedRelation: "product_prices"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "sale_items_org_product_fkey"
            columns: ["organization_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "sale_items_org_sale_fkey"
            columns: ["organization_id", "sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      sales: {
        Row: {
          amount_received: number | null
          bakery_id: string
          bank_transfer_amount: number
          branch_id: string
          cash_received_amount: number
          cash_session_id: string
          cashier_id: string
          change_amount: number
          created_by: string
          device_id: string | null
          id: string
          idempotency_key: string
          is_voided: boolean
          local_created_at: string
          organization_id: string
          payment_method: string
          remaining_amount: number
          sale_number: string
          server_received_at: string
          sync_status: string
          total_amount: number
          total_quantity: number
          void_reason: string | null
        }
        ComputedFields: never
        Insert: {
          amount_received?: never
          bakery_id: string
          bank_transfer_amount?: number
          branch_id: string
          cash_received_amount?: number
          cash_session_id: string
          cashier_id: string
          change_amount?: number
          created_by: string
          device_id?: string | null
          id?: string
          idempotency_key: string
          is_voided?: boolean
          local_created_at: string
          organization_id: string
          payment_method: string
          remaining_amount?: number
          sale_number: string
          server_received_at?: string
          sync_status?: string
          total_amount: number
          total_quantity: number
          void_reason?: string | null
        }
        Update: {
          amount_received?: never
          bakery_id?: string
          bank_transfer_amount?: number
          branch_id?: string
          cash_received_amount?: number
          cash_session_id?: string
          cashier_id?: string
          change_amount?: number
          created_by?: string
          device_id?: string | null
          id?: string
          idempotency_key?: string
          is_voided?: boolean
          local_created_at?: string
          organization_id?: string
          payment_method?: string
          remaining_amount?: number
          sale_number?: string
          server_received_at?: string
          sync_status?: string
          total_amount?: number
          total_quantity?: number
          void_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_cashier_id_fkey"
            columns: ["cashier_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "bakery_id", "id"]
          },
          {
            foreignKeyName: "sales_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "bakery_id", "branch_id"]
          },
          {
            foreignKeyName: "sales_org_branch_device_fkey"
            columns: ["organization_id", "branch_id", "device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["organization_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "sales_org_branch_session_fkey"
            columns: ["organization_id", "branch_id", "cash_session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["organization_id", "branch_id", "id"]
          },
        ]
      }
      stock_transfer_items: {
        Row: {
          actual_weight_kg: number | null
          base_dispatched_qty: number
          base_received_qty: number
          discrepancy_qty: number | null
          discrepancy_reason: string | null
          discrepancy_status: string
          dispatched_qty: number
          id: string
          organization_id: string
          raw_material_id: string
          received_qty: number
          requested_qty: number
          transfer_id: string
          unit: string
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          actual_weight_kg?: number | null
          base_dispatched_qty?: number
          base_received_qty?: number
          discrepancy_qty?: never
          discrepancy_reason?: string | null
          discrepancy_status?: string
          dispatched_qty?: number
          id?: string
          organization_id: string
          raw_material_id: string
          received_qty?: number
          requested_qty: number
          transfer_id: string
          unit: string
          unit_cost?: number
        }
        Update: {
          actual_weight_kg?: number | null
          base_dispatched_qty?: number
          base_received_qty?: number
          discrepancy_qty?: never
          discrepancy_reason?: string | null
          discrepancy_status?: string
          dispatched_qty?: number
          id?: string
          organization_id?: string
          raw_material_id?: string
          received_qty?: number
          requested_qty?: number
          transfer_id?: string
          unit?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "transfer_items_org_material_fkey"
            columns: ["organization_id", "raw_material_id"]
            isOneToOne: false
            referencedRelation: "raw_materials"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transfer_items_org_transfer_fkey"
            columns: ["organization_id", "transfer_id"]
            isOneToOne: false
            referencedRelation: "stock_transfers"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transfer_items_org_transfer_fkey"
            columns: ["organization_id", "transfer_id"]
            isOneToOne: false
            referencedRelation: "v_in_transit_stock"
            referencedColumns: ["organization_id", "transfer_id"]
          },
        ]
      }
      stock_transfers: {
        Row: {
          approved_by: string | null
          created_at: string
          destination_branch_id: string
          dispatched_at: string | null
          dispatched_by: string | null
          id: string
          notes: string | null
          organization_id: string
          received_at: string | null
          received_by: string | null
          requested_by: string
          source_branch_id: string
          status: string
          transfer_number: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          created_at?: string
          destination_branch_id: string
          dispatched_at?: string | null
          dispatched_by?: string | null
          id?: string
          notes?: string | null
          organization_id: string
          received_at?: string | null
          received_by?: string | null
          requested_by: string
          source_branch_id: string
          status?: string
          transfer_number: string
          updated_at?: string
        }
        Update: {
          approved_by?: string | null
          created_at?: string
          destination_branch_id?: string
          dispatched_at?: string | null
          dispatched_by?: string | null
          id?: string
          notes?: string | null
          organization_id?: string
          received_at?: string | null
          received_by?: string | null
          requested_by?: string
          source_branch_id?: string
          status?: string
          transfer_number?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfers_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_dispatched_by_fkey"
            columns: ["dispatched_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_dst_fkey"
            columns: ["organization_id", "destination_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_transfers_dst_fkey"
            columns: ["organization_id", "destination_branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "branch_id"]
          },
          {
            foreignKeyName: "stock_transfers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_received_by_fkey"
            columns: ["received_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_src_fkey"
            columns: ["organization_id", "source_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_transfers_src_fkey"
            columns: ["organization_id", "source_branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "branch_id"]
          },
        ]
      }
      supplier_payments: {
        Row: {
          amount: number
          bakery_id: string
          branch_id: string
          cash_session_id: string | null
          created_at: string
          created_by: string
          id: string
          idempotency_key: string
          notes: string | null
          organization_id: string
          paid_at: string
          payment_source: string
          purchase_id: string | null
          status: string
          supplier_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          bakery_id: string
          branch_id: string
          cash_session_id?: string | null
          created_at?: string
          created_by: string
          id?: string
          idempotency_key: string
          notes?: string | null
          organization_id: string
          paid_at: string
          payment_source: string
          purchase_id?: string | null
          status?: string
          supplier_id: string
        }
        Update: {
          amount?: number
          bakery_id?: string
          branch_id?: string
          cash_session_id?: string | null
          created_at?: string
          created_by?: string
          id?: string
          idempotency_key?: string
          notes?: string | null
          organization_id?: string
          paid_at?: string
          payment_source?: string
          purchase_id?: string | null
          status?: string
          supplier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_payments_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "bakery_id", "id"]
          },
          {
            foreignKeyName: "supplier_payments_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "bakery_id", "branch_id"]
          },
          {
            foreignKeyName: "supplier_payments_org_branch_purchase_fkey"
            columns: ["organization_id", "branch_id", "purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["organization_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "supplier_payments_org_branch_session_fkey"
            columns: ["organization_id", "branch_id", "cash_session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["organization_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "supplier_payments_org_supplier_fkey"
            columns: ["organization_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          organization_id: string
          outstanding_balance: number
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          outstanding_balance?: number
          phone?: string | null
        }
        Update: {
          address?: string | null
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          outstanding_balance?: number
          phone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_conflicts: {
        Row: {
          branch_id: string
          client_payload: NonNullable<Json>
          conflict_type: string
          created_at: string
          id: string
          organization_id: string
          resolution_notes: string | null
          resolution_status: string
          resolved_at: string | null
          resolved_by: string | null
          server_snapshot: NonNullable<Json>
          sync_operation_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          client_payload: NonNullable<Json>
          conflict_type: string
          created_at?: string
          id?: string
          organization_id: string
          resolution_notes?: string | null
          resolution_status?: string
          resolved_at?: string | null
          resolved_by?: string | null
          server_snapshot: NonNullable<Json>
          sync_operation_id: string
        }
        Update: {
          branch_id?: string
          client_payload?: NonNullable<Json>
          conflict_type?: string
          created_at?: string
          id?: string
          organization_id?: string
          resolution_notes?: string | null
          resolution_status?: string
          resolved_at?: string | null
          resolved_by?: string | null
          server_snapshot?: NonNullable<Json>
          sync_operation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sync_conflicts_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "sync_conflicts_org_branch_fkey"
            columns: ["organization_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "branch_id"]
          },
          {
            foreignKeyName: "sync_conflicts_org_sync_op_fkey"
            columns: ["organization_id", "sync_operation_id"]
            isOneToOne: false
            referencedRelation: "sync_operations"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "sync_conflicts_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_operations: {
        Row: {
          branch_id: string
          device_id: string
          entity_id: string
          entity_type: string
          error_message: string | null
          id: string
          local_created_at: string
          local_seq: number
          operation_type: string
          operation_uuid: string
          organization_id: string
          payload: NonNullable<Json>
          retry_count: number
          server_received_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          device_id: string
          entity_id: string
          entity_type: string
          error_message?: string | null
          id?: string
          local_created_at: string
          local_seq: number
          operation_type: string
          operation_uuid: string
          organization_id: string
          payload: NonNullable<Json>
          retry_count?: number
          server_received_at?: string
          status: string
          user_id: string
        }
        Update: {
          branch_id?: string
          device_id?: string
          entity_id?: string
          entity_type?: string
          error_message?: string | null
          id?: string
          local_created_at?: string
          local_seq?: number
          operation_type?: string
          operation_uuid?: string
          organization_id?: string
          payload?: NonNullable<Json>
          retry_count?: number
          server_received_at?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sync_operations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sync_ops_org_branch_device_fkey"
            columns: ["organization_id", "branch_id", "device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["organization_id", "branch_id", "id"]
          },
        ]
      }
    }
    Views: {
      v_branch_connectivity_status: {
        Row: {
          bakery_id: string | null
          branch_id: string | null
          branch_name: string | null
          branch_offline_threshold_minutes: number | null
          branch_status: string | null
          is_offline: boolean | null
          last_seen_at: string | null
          last_sync_at: string | null
          organization_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "branches_org_bakery_fkey"
            columns: ["organization_id", "bakery_id"]
            isOneToOne: false
            referencedRelation: "bakeries"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      v_daily_branch_pnl: {
        Row: {
          branch_id: string | null
          cogs_sdg: number | null
          gross_profit_sdg: number | null
          khartoum_date: string | null
          net_profit_sdg: number | null
          operating_expenses_sdg: number | null
          operating_profit_sdg: number | null
          organization_id: string | null
          post_production_waste_sdg: number | null
          total_sales_sdg: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_daily_branch_sales: {
        Row: {
          bakery_id: string | null
          bank_transfer_receipts_sdg: number | null
          branch_id: string | null
          credit_sales_sdg: number | null
          khartoum_date: string | null
          net_cash_receipts_sdg: number | null
          organization_id: string | null
          total_loaves_sold: number | null
          total_sales_sdg: number | null
          transactions_count: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "sales_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "bakery_id", "id"]
          },
          {
            foreignKeyName: "sales_org_bakery_branch_fkey"
            columns: ["organization_id", "bakery_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "bakery_id", "branch_id"]
          },
        ]
      }
      v_in_transit_stock: {
        Row: {
          base_dispatched_qty: number | null
          base_unit: string | null
          destination_branch_id: string | null
          dispatched_at: string | null
          in_transit_value_sdg: number | null
          organization_id: string | null
          raw_material_id: string | null
          raw_material_name: string | null
          source_branch_id: string | null
          transfer_id: string | null
          transfer_item_id: string | null
          transfer_number: string | null
          unit_cost: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "stock_transfers_dst_fkey"
            columns: ["organization_id", "destination_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_transfers_dst_fkey"
            columns: ["organization_id", "destination_branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "branch_id"]
          },
          {
            foreignKeyName: "stock_transfers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_src_fkey"
            columns: ["organization_id", "source_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_transfers_src_fkey"
            columns: ["organization_id", "source_branch_id"]
            isOneToOne: false
            referencedRelation: "v_branch_connectivity_status"
            referencedColumns: ["organization_id", "branch_id"]
          },
        ]
      }
    }
    Functions: {
      rpc_approve_purchase: {
        Args: { p_cash_session_id?: string; p_purchase_id: string }
        Returns: undefined
      }
      rpc_close_cash_session: {
        Args: { p_actual_cash: number; p_reason?: string; p_session_id: string }
        Returns: string
      }
      rpc_create_organization: {
        Args: { p_code: string; p_name: string }
        Returns: string
      }
      rpc_create_pos_sale: {
        Args: {
          p_bank_transfer_amount: number
          p_branch_id: string
          p_cash_received_amount: number
          p_cash_session_id: string
          p_change_amount: number
          p_device_id?: string
          p_idempotency_key: string
          p_local_created_at?: string
          p_organization_id: string
          p_payment_method: string
          p_product_id: string
          p_product_price_id: string
          p_quantity: number
          p_remaining_amount: number
          p_sale_number: string
          p_unit_price: number
        }
        Returns: string
      }
      rpc_decide_approval: {
        Args: { p_approval_id: string; p_decision: string; p_notes?: string }
        Returns: undefined
      }
      rpc_device_heartbeat: { Args: { p_device_id: string }; Returns: string }
      rpc_dispatch_transfer: {
        Args: { p_items: Json; p_transfer_id: string }
        Returns: undefined
      }
      rpc_open_cash_session: {
        Args: {
          p_branch_id: string
          p_device_id: string
          p_idempotency_key: string
          p_opening_cash: number
          p_organization_id: string
          p_session_id?: string
          p_session_number: string
        }
        Returns: string
      }
      rpc_post_production_batch: {
        Args: { p_batch_id: string }
        Returns: undefined
      }
      rpc_receive_transfer: {
        Args: { p_items: Json; p_transfer_id: string }
        Returns: undefined
      }
      rpc_record_bread_waste: {
        Args: {
          p_branch_id: string
          p_idempotency_key: string
          p_movement_type: string
          p_notes?: string
          p_organization_id: string
          p_product_id: string
          p_quantity: number
        }
        Returns: string
      }
      rpc_record_cash_handover: {
        Args: {
          p_amount: number
          p_branch_id: string
          p_cash_session_id: string
          p_handover_type: string
          p_idempotency_key: string
          p_notes?: string
          p_organization_id: string
        }
        Returns: string
      }
      rpc_record_customer_credit_receipt: {
        Args: {
          p_amount: number
          p_branch_id: string
          p_cash_session_id: string
          p_idempotency_key: string
          p_organization_id: string
          p_payment_method: string
          p_sale_id: string
        }
        Returns: string
      }
      rpc_record_employee_payment: {
        Args: {
          p_amount: number
          p_branch_id: string
          p_cash_session_id: string
          p_employee_id: string
          p_idempotency_key: string
          p_notes?: string
          p_organization_id: string
          p_paid_at: string
          p_payment_source: string
          p_payment_type: string
        }
        Returns: string
      }
      rpc_record_expense: {
        Args: {
          p_amount: number
          p_attachment_path?: string
          p_branch_id: string
          p_cash_session_id: string
          p_category_id: string
          p_description: string
          p_expense_date: string
          p_idempotency_key: string
          p_organization_id: string
          p_payment_source: string
        }
        Returns: string
      }
      rpc_record_inventory_adjustment: {
        Args: {
          p_actual_weight_kg: number
          p_branch_id: string
          p_idempotency_key: string
          p_input_qty: number
          p_input_unit: string
          p_movement_type: string
          p_notes?: string
          p_organization_id: string
          p_raw_material_id: string
          p_unit_cost: number
        }
        Returns: string
      }
      rpc_record_supplier_payment: {
        Args: {
          p_amount: number
          p_branch_id: string
          p_cash_session_id: string
          p_idempotency_key: string
          p_notes?: string
          p_organization_id: string
          p_payment_source: string
          p_purchase_id: string
          p_supplier_id: string
        }
        Returns: string
      }
      rpc_reject_cash_event: {
        Args: { p_entity_id: string; p_entity_type: string; p_reason: string }
        Returns: undefined
      }
      rpc_request_sale_void: {
        Args: { p_reason: string; p_sale_id: string }
        Returns: string
      }
      rpc_resolve_sync_conflict: {
        Args: {
          p_conflict_id: string
          p_notes: string
          p_resolution_status: string
        }
        Returns: undefined
      }
      rpc_resolve_transfer_discrepancy: {
        Args: {
          p_notes?: string
          p_resolution: string
          p_transfer_item_id: string
        }
        Returns: undefined
      }
      rpc_sync_offline_batch: {
        Args: { p_device_id: string; p_operations: Json }
        Returns: Json
      }
      rpc_transfer_employee: {
        Args: {
          p_from_branch_id: string
          p_organization_id: string
          p_role_id: string
          p_to_branch_id: string
          p_user_id: string
        }
        Returns: string
      }
      rpc_upsert_product_price: {
        Args: {
          p_branch_id: string
          p_effective_from?: string
          p_organization_id: string
          p_product_id: string
          p_unit_price: number
        }
        Returns: string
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
