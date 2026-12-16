
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "accountant_requests": {
                  Row: {
                    "created_at": string,"entity_id": string | null,"entity_ref": string | null,"entity_type": string,"id": string,"message": string,"request_type": string,"requested_by": string,"resolved_at": string | null,"responded_at": string | null,"responded_by": string | null,"response": string | null,"status": string,"submission_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"entity_id"?: string | null,"entity_ref"?: string | null,"entity_type": string,"id"?: string,"message": string,"request_type"?: string,"requested_by"?: string,"resolved_at"?: string | null,"responded_at"?: string | null,"responded_by"?: string | null,"response"?: string | null,"status"?: string,"submission_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"entity_id"?: string | null,"entity_ref"?: string | null,"entity_type"?: string,"id"?: string,"message"?: string,"request_type"?: string,"requested_by"?: string,"resolved_at"?: string | null,"responded_at"?: string | null,"responded_by"?: string | null,"response"?: string | null,"status"?: string,"submission_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "accountant_requests_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "accountant_requests_responded_by_fkey"
      columns: ["responded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "accountant_requests_submission_id_fkey"
      columns: ["submission_id"]
isOneToOne: false
      referencedRelation: "accountant_submissions"
      referencedColumns: ["id"]
    }
                  ]
                },"accountant_submission_items": {
                  Row: {
                    "entity_id": string,"entity_type": string,"submission_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "entity_id": string,"entity_type": string,"submission_id": string
                  }
                  Update: {
                    "entity_id"?: string,"entity_type"?: string,"submission_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "accountant_submission_items_submission_id_fkey"
      columns: ["submission_id"]
isOneToOne: false
      referencedRelation: "accountant_submissions"
      referencedColumns: ["id"]
    }
                  ]
                },"accountant_submissions": {
                  Row: {
                    "acknowledged_at": string | null,"completed_at": string | null,"created_at": string,"created_by": string | null,"delivery_methods": (string)[],"excel_path": string | null,"id": string,"message": string | null,"package_generated_at": string | null,"period_end": string | null,"period_start": string | null,"recipient_emails": (string)[],"recipient_ids": (string)[],"ref_no": string | null,"scope_type": string,"sent_at": string | null,"sent_by": string | null,"status": string,"summary": Json | null,"title": string,"updated_at": string,"zip_path": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "acknowledged_at"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"delivery_methods"?: (string)[],"excel_path"?: string | null,"id"?: string,"message"?: string | null,"package_generated_at"?: string | null,"period_end"?: string | null,"period_start"?: string | null,"recipient_emails"?: (string)[],"recipient_ids"?: (string)[],"ref_no"?: string | null,"scope_type": string,"sent_at"?: string | null,"sent_by"?: string | null,"status"?: string,"summary"?: Json | null,"title": string,"updated_at"?: string,"zip_path"?: string | null
                  }
                  Update: {
                    "acknowledged_at"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"delivery_methods"?: (string)[],"excel_path"?: string | null,"id"?: string,"message"?: string | null,"package_generated_at"?: string | null,"period_end"?: string | null,"period_start"?: string | null,"recipient_emails"?: (string)[],"recipient_ids"?: (string)[],"ref_no"?: string | null,"scope_type"?: string,"sent_at"?: string | null,"sent_by"?: string | null,"status"?: string,"summary"?: Json | null,"title"?: string,"updated_at"?: string,"zip_path"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "accountant_submissions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "accountant_submissions_sent_by_fkey"
      columns: ["sent_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_agent_memory": {
                  Row: {
                    "agent_id": string,"content": string,"created_at": string,"created_by": string | null,"expires_at": string | null,"id": string,"kind": string,"source": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "agent_id": string,"content": string,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string | null,"id"?: string,"kind": string,"source"?: string | null
                  }
                  Update: {
                    "agent_id"?: string,"content"?: string,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string | null,"id"?: string,"kind"?: string,"source"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_agent_memory_agent_id_fkey"
      columns: ["agent_id"]
isOneToOne: false
      referencedRelation: "ai_agents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_agent_memory_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_agents": {
                  Row: {
                    "activation": string,"avatar": string,"avatar_color": string,"created_at": string,"department_id": string,"division_ids": (string)[],"employee_code": string,"escalation_rules": string | null,"guardrails": string | null,"id": string,"is_npc": boolean,"job_description": string | null,"job_title": string,"job_title_zh": string | null,"kpis": (string)[],"monthly_ai_budget_usd": number,"name": string,"permission_level": number,"personality": string | null,"reports_to": string | null,"skills": (string)[],"sort_order": number,"tools": (string)[],"updated_at": string,"work_shift": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activation"?: string,"avatar"?: string,"avatar_color"?: string,"created_at"?: string,"department_id": string,"division_ids"?: (string)[],"employee_code": string,"escalation_rules"?: string | null,"guardrails"?: string | null,"id"?: string,"is_npc"?: boolean,"job_description"?: string | null,"job_title": string,"job_title_zh"?: string | null,"kpis"?: (string)[],"monthly_ai_budget_usd"?: number,"name": string,"permission_level"?: number,"personality"?: string | null,"reports_to"?: string | null,"skills"?: (string)[],"sort_order"?: number,"tools"?: (string)[],"updated_at"?: string,"work_shift"?: string
                  }
                  Update: {
                    "activation"?: string,"avatar"?: string,"avatar_color"?: string,"created_at"?: string,"department_id"?: string,"division_ids"?: (string)[],"employee_code"?: string,"escalation_rules"?: string | null,"guardrails"?: string | null,"id"?: string,"is_npc"?: boolean,"job_description"?: string | null,"job_title"?: string,"job_title_zh"?: string | null,"kpis"?: (string)[],"monthly_ai_budget_usd"?: number,"name"?: string,"permission_level"?: number,"personality"?: string | null,"reports_to"?: string | null,"skills"?: (string)[],"sort_order"?: number,"tools"?: (string)[],"updated_at"?: string,"work_shift"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_agents_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "hq_departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_agents_reports_to_fkey"
      columns: ["reports_to"]
isOneToOne: false
      referencedRelation: "ai_agents"
      referencedColumns: ["id"]
    }
                  ]
                },"attachments": {
                  Row: {
                    "bucket": string,"created_at": string,"entity_id": string | null,"entity_type": string | null,"file_name": string,"id": string,"is_current": boolean,"kind": string,"mime_type": string,"processed_path": string | null,"replaces_id": string | null,"sha256": string | null,"size_bytes": number,"storage_path": string,"uploaded_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket"?: string,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string | null,"file_name": string,"id"?: string,"is_current"?: boolean,"kind"?: string,"mime_type": string,"processed_path"?: string | null,"replaces_id"?: string | null,"sha256"?: string | null,"size_bytes": number,"storage_path": string,"uploaded_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "bucket"?: string,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string | null,"file_name"?: string,"id"?: string,"is_current"?: boolean,"kind"?: string,"mime_type"?: string,"processed_path"?: string | null,"replaces_id"?: string | null,"sha256"?: string | null,"size_bytes"?: number,"storage_path"?: string,"uploaded_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "attachments_replaces_id_fkey"
      columns: ["replaces_id"]
isOneToOne: false
      referencedRelation: "attachments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachments_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_email": string | null,"actor_id": string | null,"changed_fields": (string)[] | null,"entity_id": string | null,"entity_type": string,"id": number,"metadata": Json | null,"new_data": Json | null,"occurred_at": string,"old_data": Json | null,"summary": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_email"?: string | null,"actor_id"?: string | null,"changed_fields"?: (string)[] | null,"entity_id"?: string | null,"entity_type": string,"id"?: never,"metadata"?: Json | null,"new_data"?: Json | null,"occurred_at"?: string,"old_data"?: Json | null,"summary"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_email"?: string | null,"actor_id"?: string | null,"changed_fields"?: (string)[] | null,"entity_id"?: string | null,"entity_type"?: string,"id"?: never,"metadata"?: Json | null,"new_data"?: Json | null,"occurred_at"?: string,"old_data"?: Json | null,"summary"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"bank_transactions": {
                  Row: {
                    "account_id": string,"amount": number,"created_at": string,"created_by": string | null,"description": string,"direction": string,"id": string,"is_transfer": boolean,"is_void": boolean,"match_status": string,"matched_id": string | null,"matched_type": string | null,"ref_no": string | null,"reference": string | null,"source": string,"transaction_date": string,"transfer_pair_id": string | null,"void_reason": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"amount": number,"created_at"?: string,"created_by"?: string | null,"description": string,"direction": string,"id"?: string,"is_transfer"?: boolean,"is_void"?: boolean,"match_status"?: string,"matched_id"?: string | null,"matched_type"?: string | null,"ref_no"?: string | null,"reference"?: string | null,"source"?: string,"transaction_date": string,"transfer_pair_id"?: string | null,"void_reason"?: string | null
                  }
                  Update: {
                    "account_id"?: string,"amount"?: number,"created_at"?: string,"created_by"?: string | null,"description"?: string,"direction"?: string,"id"?: string,"is_transfer"?: boolean,"is_void"?: boolean,"match_status"?: string,"matched_id"?: string | null,"matched_type"?: string | null,"ref_no"?: string | null,"reference"?: string | null,"source"?: string,"transaction_date"?: string,"transfer_pair_id"?: string | null,"void_reason"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "bank_transactions_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "financial_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bank_transactions_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bank_transactions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"business_divisions": {
                  Row: {
                    "code": string,"color": string,"created_at": string,"created_by": string | null,"guardrails_zh": string | null,"id": string,"manager_agent_id": string | null,"monthly_ai_budget_usd": number,"monthly_target_myr": number,"name": string,"name_zh": string | null,"revenue_streams": (string)[],"sort_order": number,"status": string,"tagline": string | null,"tagline_zh": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"color"?: string,"created_at"?: string,"created_by"?: string | null,"guardrails_zh"?: string | null,"id"?: string,"manager_agent_id"?: string | null,"monthly_ai_budget_usd"?: number,"monthly_target_myr"?: number,"name": string,"name_zh"?: string | null,"revenue_streams"?: (string)[],"sort_order"?: number,"status"?: string,"tagline"?: string | null,"tagline_zh"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"color"?: string,"created_at"?: string,"created_by"?: string | null,"guardrails_zh"?: string | null,"id"?: string,"manager_agent_id"?: string | null,"monthly_ai_budget_usd"?: number,"monthly_target_myr"?: number,"name"?: string,"name_zh"?: string | null,"revenue_streams"?: (string)[],"sort_order"?: number,"status"?: string,"tagline"?: string | null,"tagline_zh"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_divisions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "business_divisions_manager_fk"
      columns: ["manager_agent_id"]
isOneToOne: false
      referencedRelation: "ai_agents"
      referencedColumns: ["id"]
    }
                  ]
                },"business_units": {
                  Row: {
                    "account_code": string | null,"division_id": string | null,"id": string,"is_active": boolean,"name": string,"name_zh": string | null,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "account_code"?: string | null,"division_id"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"name_zh"?: string | null,"sort_order"?: number
                  }
                  Update: {
                    "account_code"?: string | null,"division_id"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"name_zh"?: string | null,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_units_division_id_fkey"
      columns: ["division_id"]
isOneToOne: false
      referencedRelation: "business_divisions"
      referencedColumns: ["id"]
    }
                  ]
                },"chart_of_accounts": {
                  Row: {
                    "account_type": string,"code": string,"is_active": boolean,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_type": string,"code": string,"is_active"?: boolean,"name": string
                  }
                  Update: {
                    "account_type"?: string,"code"?: string,"is_active"?: boolean,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"claim_status_history": {
                  Row: {
                    "changed_at": string,"changed_by": string | null,"claim_id": string,"from_status": Database["public"]['Enums']["claim_status"] | null,"id": number,"note": string | null,"to_status": Database["public"]['Enums']["claim_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"changed_by"?: string | null,"claim_id": string,"from_status"?: Database["public"]['Enums']["claim_status"] | null,"id"?: never,"note"?: string | null,"to_status": Database["public"]['Enums']["claim_status"]
                  }
                  Update: {
                    "changed_at"?: string,"changed_by"?: string | null,"claim_id"?: string,"from_status"?: Database["public"]['Enums']["claim_status"] | null,"id"?: never,"note"?: string | null,"to_status"?: Database["public"]['Enums']["claim_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "claim_status_history_changed_by_fkey"
      columns: ["changed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "claim_status_history_claim_id_fkey"
      columns: ["claim_id"]
isOneToOne: false
      referencedRelation: "claims"
      referencedColumns: ["id"]
    }
                  ]
                },"claims": {
                  Row: {
                    "accountant_remarks": string | null,"accounting_code": string | null,"accounting_status": Database["public"]['Enums']["accounting_status"],"advance_treatment": string | null,"approved_at": string | null,"approved_by": string | null,"approver_remarks": string | null,"bank_account_name": string | null,"bank_account_number": string | null,"bank_name": string | null,"claim_type": string,"claimant_id": string,"claimant_name": string | null,"created_at": string,"created_by": string,"currency": string,"department": string | null,"id": string,"item_count": number,"payment_account_id": string | null,"payment_reference": string | null,"period_end": string | null,"period_start": string | null,"ref_no": string | null,"reimbursed_at": string | null,"remarks": string | null,"sent_to_accountant_at": string | null,"status": Database["public"]['Enums']["claim_status"],"submitted_at": string | null,"total_amount": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accountant_remarks"?: string | null,"accounting_code"?: string | null,"accounting_status"?: Database["public"]['Enums']["accounting_status"],"advance_treatment"?: string | null,"approved_at"?: string | null,"approved_by"?: string | null,"approver_remarks"?: string | null,"bank_account_name"?: string | null,"bank_account_number"?: string | null,"bank_name"?: string | null,"claim_type"?: string,"claimant_id": string,"claimant_name"?: string | null,"created_at"?: string,"created_by"?: string,"currency"?: string,"department"?: string | null,"id"?: string,"item_count"?: number,"payment_account_id"?: string | null,"payment_reference"?: string | null,"period_end"?: string | null,"period_start"?: string | null,"ref_no"?: string | null,"reimbursed_at"?: string | null,"remarks"?: string | null,"sent_to_accountant_at"?: string | null,"status"?: Database["public"]['Enums']["claim_status"],"submitted_at"?: string | null,"total_amount"?: number,"updated_at"?: string
                  }
                  Update: {
                    "accountant_remarks"?: string | null,"accounting_code"?: string | null,"accounting_status"?: Database["public"]['Enums']["accounting_status"],"advance_treatment"?: string | null,"approved_at"?: string | null,"approved_by"?: string | null,"approver_remarks"?: string | null,"bank_account_name"?: string | null,"bank_account_number"?: string | null,"bank_name"?: string | null,"claim_type"?: string,"claimant_id"?: string,"claimant_name"?: string | null,"created_at"?: string,"created_by"?: string,"currency"?: string,"department"?: string | null,"id"?: string,"item_count"?: number,"payment_account_id"?: string | null,"payment_reference"?: string | null,"period_end"?: string | null,"period_start"?: string | null,"ref_no"?: string | null,"reimbursed_at"?: string | null,"remarks"?: string | null,"sent_to_accountant_at"?: string | null,"status"?: Database["public"]['Enums']["claim_status"],"submitted_at"?: string | null,"total_amount"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "claims_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "claims_claimant_id_fkey"
      columns: ["claimant_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "claims_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "claims_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "claims_payment_account_id_fkey"
      columns: ["payment_account_id"]
isOneToOne: false
      referencedRelation: "financial_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "claims_payment_account_id_fkey"
      columns: ["payment_account_id"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["id"]
    }
                  ]
                },"company_settings": {
                  Row: {
                    "accountant_full_access": boolean,"address_line1": string | null,"address_line2": string | null,"bank_account_name": string | null,"bank_account_number": string | null,"bank_name": string | null,"bank_swift": string | null,"base_currency": string,"business_activity_description": string | null,"city": string | null,"country": string,"default_tax_rate": number,"einvoice_enabled": boolean,"einvoice_environment": string,"email": string | null,"entity_type": string,"financial_year_start_month": number,"id": number,"invoice_footer": string,"invoice_notes": string | null,"invoice_payment_terms": string | null,"legal_name": string,"logo_path": string | null,"msic_code": string | null,"old_registration_number": string | null,"payment_qr_path": string | null,"phone": string | null,"postcode": string | null,"registration_number": string | null,"sst_number": string | null,"sst_registered": boolean,"state": string | null,"tin": string | null,"trading_name": string | null,"updated_at": string,"updated_by": string | null,"website": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accountant_full_access"?: boolean,"address_line1"?: string | null,"address_line2"?: string | null,"bank_account_name"?: string | null,"bank_account_number"?: string | null,"bank_name"?: string | null,"bank_swift"?: string | null,"base_currency"?: string,"business_activity_description"?: string | null,"city"?: string | null,"country"?: string,"default_tax_rate"?: number,"einvoice_enabled"?: boolean,"einvoice_environment"?: string,"email"?: string | null,"entity_type"?: string,"financial_year_start_month"?: number,"id"?: number,"invoice_footer"?: string,"invoice_notes"?: string | null,"invoice_payment_terms"?: string | null,"legal_name"?: string,"logo_path"?: string | null,"msic_code"?: string | null,"old_registration_number"?: string | null,"payment_qr_path"?: string | null,"phone"?: string | null,"postcode"?: string | null,"registration_number"?: string | null,"sst_number"?: string | null,"sst_registered"?: boolean,"state"?: string | null,"tin"?: string | null,"trading_name"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"website"?: string | null
                  }
                  Update: {
                    "accountant_full_access"?: boolean,"address_line1"?: string | null,"address_line2"?: string | null,"bank_account_name"?: string | null,"bank_account_number"?: string | null,"bank_name"?: string | null,"bank_swift"?: string | null,"base_currency"?: string,"business_activity_description"?: string | null,"city"?: string | null,"country"?: string,"default_tax_rate"?: number,"einvoice_enabled"?: boolean,"einvoice_environment"?: string,"email"?: string | null,"entity_type"?: string,"financial_year_start_month"?: number,"id"?: number,"invoice_footer"?: string,"invoice_notes"?: string | null,"invoice_payment_terms"?: string | null,"legal_name"?: string,"logo_path"?: string | null,"msic_code"?: string | null,"old_registration_number"?: string | null,"payment_qr_path"?: string | null,"phone"?: string | null,"postcode"?: string | null,"registration_number"?: string | null,"sst_number"?: string | null,"sst_registered"?: boolean,"state"?: string | null,"tin"?: string | null,"trading_name"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"website"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"currencies": {
                  Row: {
                    "code": string,"decimals": number,"is_active": boolean,"name": string,"sort_order": number,"symbol": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"decimals"?: number,"is_active"?: boolean,"name": string,"sort_order"?: number,"symbol": string
                  }
                  Update: {
                    "code"?: string,"decimals"?: number,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"symbol"?: string
                  }
                  Relationships: [
                    
                  ]
                },"customers": {
                  Row: {
                    "billing_address": string | null,"company_name": string | null,"country": string | null,"created_at": string,"created_by": string | null,"email": string | null,"full_name": string,"id": string,"id_number": string | null,"is_active": boolean,"membership_status": string | null,"phone": string | null,"preferred_language": string | null,"ref_no": string | null,"referral_code": string | null,"remarks": string | null,"tin": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_address"?: string | null,"company_name"?: string | null,"country"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"full_name": string,"id"?: string,"id_number"?: string | null,"is_active"?: boolean,"membership_status"?: string | null,"phone"?: string | null,"preferred_language"?: string | null,"ref_no"?: string | null,"referral_code"?: string | null,"remarks"?: string | null,"tin"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "billing_address"?: string | null,"company_name"?: string | null,"country"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"full_name"?: string,"id"?: string,"id_number"?: string | null,"is_active"?: boolean,"membership_status"?: string | null,"phone"?: string | null,"preferred_language"?: string | null,"ref_no"?: string | null,"referral_code"?: string | null,"remarks"?: string | null,"tin"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"document_sequences": {
                  Row: {
                    "doc_type": string,"last_value": number,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "doc_type": string,"last_value"?: number,"year": number
                  }
                  Update: {
                    "doc_type"?: string,"last_value"?: number,"year"?: number
                  }
                  Relationships: [
                    
                  ]
                },"email_logs": {
                  Row: {
                    "created_at": string,"entity_id": string | null,"entity_type": string | null,"error": string | null,"id": string,"provider_id": string | null,"sent_by": string | null,"status": string,"subject": string,"template": string | null,"to_addresses": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"entity_id"?: string | null,"entity_type"?: string | null,"error"?: string | null,"id"?: string,"provider_id"?: string | null,"sent_by"?: string | null,"status"?: string,"subject": string,"template"?: string | null,"to_addresses": (string)[]
                  }
                  Update: {
                    "created_at"?: string,"entity_id"?: string | null,"entity_type"?: string | null,"error"?: string | null,"id"?: string,"provider_id"?: string | null,"sent_by"?: string | null,"status"?: string,"subject"?: string,"template"?: string | null,"to_addresses"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_logs_sent_by_fkey"
      columns: ["sent_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"exchange_rates": {
                  Row: {
                    "created_at": string,"created_by": string | null,"currency": string,"effective_date": string,"id": string,"rate_to_myr": number,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"currency": string,"effective_date": string,"id"?: string,"rate_to_myr": number,"source"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"currency"?: string,"effective_date"?: string,"id"?: string,"rate_to_myr"?: number,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "exchange_rates_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "exchange_rates_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    }
                  ]
                },"expense_categories": {
                  Row: {
                    "account_code": string | null,"created_at": string,"description": string | null,"id": string,"is_active": boolean,"name": string,"name_zh": string | null,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_code"?: string | null,"created_at"?: string,"description"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"name_zh"?: string | null,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "account_code"?: string | null,"created_at"?: string,"description"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"name_zh"?: string | null,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"expenses": {
                  Row: {
                    "accountant_remarks": string | null,"accounting_code": string | null,"accounting_status": Database["public"]['Enums']["accounting_status"],"ai_extracted": boolean,"amount_myr": number,"approved_at": string | null,"approved_by": string | null,"booked_at": string | null,"booked_by": string | null,"category_id": string | null,"claim_id": string | null,"corrects_expense_id": string | null,"created_at": string,"created_by": string,"currency": string,"description": string | null,"division_id": string | null,"exchange_rate": number,"funding_source": string,"id": string,"invoice_number": string | null,"original_amount": number,"paid_by": string | null,"paid_by_name": string | null,"payment_account_id": string | null,"payment_method": Database["public"]['Enums']["payment_method"] | null,"receipt_missing": boolean,"receipt_number": string | null,"ref_no": string | null,"rejection_reason": string | null,"related_project": string | null,"sent_to_accountant_at": string | null,"status": Database["public"]['Enums']["expense_status"],"supplier_invoice_id": string | null,"tax_amount": number,"tax_amount_myr": number,"tax_code": string | null,"transaction_date": string,"updated_at": string,"vendor_name": string,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accountant_remarks"?: string | null,"accounting_code"?: string | null,"accounting_status"?: Database["public"]['Enums']["accounting_status"],"ai_extracted"?: boolean,"amount_myr"?: number,"approved_at"?: string | null,"approved_by"?: string | null,"booked_at"?: string | null,"booked_by"?: string | null,"category_id"?: string | null,"claim_id"?: string | null,"corrects_expense_id"?: string | null,"created_at"?: string,"created_by"?: string,"currency"?: string,"description"?: string | null,"division_id"?: string | null,"exchange_rate"?: number,"funding_source"?: string,"id"?: string,"invoice_number"?: string | null,"original_amount": number,"paid_by"?: string | null,"paid_by_name"?: string | null,"payment_account_id"?: string | null,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"receipt_missing"?: boolean,"receipt_number"?: string | null,"ref_no"?: string | null,"rejection_reason"?: string | null,"related_project"?: string | null,"sent_to_accountant_at"?: string | null,"status"?: Database["public"]['Enums']["expense_status"],"supplier_invoice_id"?: string | null,"tax_amount"?: number,"tax_amount_myr"?: number,"tax_code"?: string | null,"transaction_date": string,"updated_at"?: string,"vendor_name": string,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "accountant_remarks"?: string | null,"accounting_code"?: string | null,"accounting_status"?: Database["public"]['Enums']["accounting_status"],"ai_extracted"?: boolean,"amount_myr"?: number,"approved_at"?: string | null,"approved_by"?: string | null,"booked_at"?: string | null,"booked_by"?: string | null,"category_id"?: string | null,"claim_id"?: string | null,"corrects_expense_id"?: string | null,"created_at"?: string,"created_by"?: string,"currency"?: string,"description"?: string | null,"division_id"?: string | null,"exchange_rate"?: number,"funding_source"?: string,"id"?: string,"invoice_number"?: string | null,"original_amount"?: number,"paid_by"?: string | null,"paid_by_name"?: string | null,"payment_account_id"?: string | null,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"receipt_missing"?: boolean,"receipt_number"?: string | null,"ref_no"?: string | null,"rejection_reason"?: string | null,"related_project"?: string | null,"sent_to_accountant_at"?: string | null,"status"?: Database["public"]['Enums']["expense_status"],"supplier_invoice_id"?: string | null,"tax_amount"?: number,"tax_amount_myr"?: number,"tax_code"?: string | null,"transaction_date"?: string,"updated_at"?: string,"vendor_name"?: string,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "expenses_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_booked_by_fkey"
      columns: ["booked_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "expense_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_claim_fk"
      columns: ["claim_id"]
isOneToOne: false
      referencedRelation: "claims"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_corrects_expense_id_fkey"
      columns: ["corrects_expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_corrects_expense_id_fkey"
      columns: ["corrects_expense_id"]
isOneToOne: false
      referencedRelation: "v_expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "expenses_division_id_fkey"
      columns: ["division_id"]
isOneToOne: false
      referencedRelation: "business_divisions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_paid_by_fkey"
      columns: ["paid_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_payment_account_id_fkey"
      columns: ["payment_account_id"]
isOneToOne: false
      referencedRelation: "financial_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_payment_account_id_fkey"
      columns: ["payment_account_id"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_supplier_invoice_fk"
      columns: ["supplier_invoice_id"]
isOneToOne: false
      referencedRelation: "supplier_invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_supplier_invoice_fk"
      columns: ["supplier_invoice_id"]
isOneToOne: false
      referencedRelation: "v_supplier_invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_tax_code_fkey"
      columns: ["tax_code"]
isOneToOne: false
      referencedRelation: "tax_codes"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "expenses_voided_by_fkey"
      columns: ["voided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"feature_flags": {
                  Row: {
                    "description_zh": string | null,"enabled": boolean,"key": string,"label": string,"label_zh": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "description_zh"?: string | null,"enabled"?: boolean,"key": string,"label": string,"label_zh"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "description_zh"?: string | null,"enabled"?: boolean,"key"?: string,"label"?: string,"label_zh"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "feature_flags_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"financial_accounts": {
                  Row: {
                    "account_number_last4": string | null,"account_type": Database["public"]['Enums']["account_type"],"bank_name": string | null,"created_at": string,"created_by": string | null,"currency": string,"id": string,"is_active": boolean,"name": string,"notes": string | null,"opening_balance": number,"opening_date": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_number_last4"?: string | null,"account_type": Database["public"]['Enums']["account_type"],"bank_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"id"?: string,"is_active"?: boolean,"name": string,"notes"?: string | null,"opening_balance"?: number,"opening_date"?: string,"updated_at"?: string
                  }
                  Update: {
                    "account_number_last4"?: string | null,"account_type"?: Database["public"]['Enums']["account_type"],"bank_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"notes"?: string | null,"opening_balance"?: number,"opening_date"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "financial_accounts_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_accounts_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    }
                  ]
                },"hq_ai_settings": {
                  Row: {
                    "ai_enabled": boolean,"briefing_time": string,"daily_budget_usd": number,"emergency_reserve_usd": number,"id": number,"max_agent_turns": number,"max_tokens_per_task": number,"monthly_budget_usd": number,"provider": string,"quiet_hours_end": string,"quiet_hours_start": string,"tier1_model": string,"tier2_model": string,"tier3_model": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_enabled"?: boolean,"briefing_time"?: string,"daily_budget_usd"?: number,"emergency_reserve_usd"?: number,"id"?: number,"max_agent_turns"?: number,"max_tokens_per_task"?: number,"monthly_budget_usd"?: number,"provider"?: string,"quiet_hours_end"?: string,"quiet_hours_start"?: string,"tier1_model"?: string,"tier2_model"?: string,"tier3_model"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "ai_enabled"?: boolean,"briefing_time"?: string,"daily_budget_usd"?: number,"emergency_reserve_usd"?: number,"id"?: number,"max_agent_turns"?: number,"max_tokens_per_task"?: number,"monthly_budget_usd"?: number,"provider"?: string,"quiet_hours_end"?: string,"quiet_hours_start"?: string,"tier1_model"?: string,"tier2_model"?: string,"tier3_model"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "hq_ai_settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"hq_ai_usage_logs": {
                  Row: {
                    "agent_id": string | null,"automation_id": string | null,"cache_read_tokens": number,"cost_usd": number,"created_at": string,"division_id": string | null,"id": string,"input_tokens": number,"model": string,"output_tokens": number,"status": string,"task_id": string | null,"tier": number
                  }
                  ComputedFields: never
                  Insert: {
                    "agent_id"?: string | null,"automation_id"?: string | null,"cache_read_tokens"?: number,"cost_usd"?: number,"created_at"?: string,"division_id"?: string | null,"id"?: string,"input_tokens"?: number,"model": string,"output_tokens"?: number,"status"?: string,"task_id"?: string | null,"tier": number
                  }
                  Update: {
                    "agent_id"?: string | null,"automation_id"?: string | null,"cache_read_tokens"?: number,"cost_usd"?: number,"created_at"?: string,"division_id"?: string | null,"id"?: string,"input_tokens"?: number,"model"?: string,"output_tokens"?: number,"status"?: string,"task_id"?: string | null,"tier"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "hq_ai_usage_automation_fk"
      columns: ["automation_id"]
isOneToOne: false
      referencedRelation: "hq_automations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_ai_usage_logs_agent_id_fkey"
      columns: ["agent_id"]
isOneToOne: false
      referencedRelation: "ai_agents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_ai_usage_logs_division_id_fkey"
      columns: ["division_id"]
isOneToOne: false
      referencedRelation: "business_divisions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_ai_usage_logs_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "hq_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"hq_approval_requests": {
                  Row: {
                    "amount_myr": number | null,"category": string,"created_at": string,"decided_at": string | null,"decided_by": string | null,"decision_note": string | null,"details": string | null,"division_id": string | null,"id": string,"ref_no": string | null,"requested_by_agent_id": string | null,"requested_by_user_id": string | null,"status": string,"task_id": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_myr"?: number | null,"category"?: string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"details"?: string | null,"division_id"?: string | null,"id"?: string,"ref_no"?: string | null,"requested_by_agent_id"?: string | null,"requested_by_user_id"?: string | null,"status"?: string,"task_id"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "amount_myr"?: number | null,"category"?: string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"details"?: string | null,"division_id"?: string | null,"id"?: string,"ref_no"?: string | null,"requested_by_agent_id"?: string | null,"requested_by_user_id"?: string | null,"status"?: string,"task_id"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "hq_approval_requests_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_approval_requests_division_id_fkey"
      columns: ["division_id"]
isOneToOne: false
      referencedRelation: "business_divisions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_approval_requests_requested_by_agent_id_fkey"
      columns: ["requested_by_agent_id"]
isOneToOne: false
      referencedRelation: "ai_agents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_approval_requests_requested_by_user_id_fkey"
      columns: ["requested_by_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_approval_requests_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "hq_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"hq_automation_runs": {
                  Row: {
                    "automation_id": string,"details": Json | null,"error": string | null,"findings": number,"finished_at": string | null,"id": string,"message": string | null,"started_at": string,"status": string,"tasks_closed": number,"tasks_created": number,"tasks_updated": number,"trigger": string,"triggered_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "automation_id": string,"details"?: Json | null,"error"?: string | null,"findings"?: number,"finished_at"?: string | null,"id"?: string,"message"?: string | null,"started_at"?: string,"status": string,"tasks_closed"?: number,"tasks_created"?: number,"tasks_updated"?: number,"trigger"?: string,"triggered_by"?: string | null
                  }
                  Update: {
                    "automation_id"?: string,"details"?: Json | null,"error"?: string | null,"findings"?: number,"finished_at"?: string | null,"id"?: string,"message"?: string | null,"started_at"?: string,"status"?: string,"tasks_closed"?: number,"tasks_created"?: number,"tasks_updated"?: number,"trigger"?: string,"triggered_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "hq_automation_runs_automation_id_fkey"
      columns: ["automation_id"]
isOneToOne: false
      referencedRelation: "hq_automations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_automation_runs_triggered_by_fkey"
      columns: ["triggered_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"hq_automations": {
                  Row: {
                    "actions_zh": string | null,"agent_id": string | null,"ai_tier": number,"approval_rule_zh": string | null,"category": string,"code": string,"conditions_zh": string | null,"consecutive_failures": number,"created_at": string,"description_zh": string | null,"division_id": string | null,"frequency": string,"handler": string | null,"id": string,"last_error": string | null,"last_message": string | null,"last_run_at": string | null,"last_status": string | null,"max_ai_cost_usd": number,"name": string,"name_zh": string | null,"next_run_at": string | null,"required_level": number,"requires": (string)[],"retry_max": number,"run_at": string,"sort_order": number,"status": string,"trigger_event": string | null,"trigger_type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actions_zh"?: string | null,"agent_id"?: string | null,"ai_tier"?: number,"approval_rule_zh"?: string | null,"category": string,"code": string,"conditions_zh"?: string | null,"consecutive_failures"?: number,"created_at"?: string,"description_zh"?: string | null,"division_id"?: string | null,"frequency"?: string,"handler"?: string | null,"id"?: string,"last_error"?: string | null,"last_message"?: string | null,"last_run_at"?: string | null,"last_status"?: string | null,"max_ai_cost_usd"?: number,"name": string,"name_zh"?: string | null,"next_run_at"?: string | null,"required_level"?: number,"requires"?: (string)[],"retry_max"?: number,"run_at"?: string,"sort_order"?: number,"status"?: string,"trigger_event"?: string | null,"trigger_type"?: string,"updated_at"?: string
                  }
                  Update: {
                    "actions_zh"?: string | null,"agent_id"?: string | null,"ai_tier"?: number,"approval_rule_zh"?: string | null,"category"?: string,"code"?: string,"conditions_zh"?: string | null,"consecutive_failures"?: number,"created_at"?: string,"description_zh"?: string | null,"division_id"?: string | null,"frequency"?: string,"handler"?: string | null,"id"?: string,"last_error"?: string | null,"last_message"?: string | null,"last_run_at"?: string | null,"last_status"?: string | null,"max_ai_cost_usd"?: number,"name"?: string,"name_zh"?: string | null,"next_run_at"?: string | null,"required_level"?: number,"requires"?: (string)[],"retry_max"?: number,"run_at"?: string,"sort_order"?: number,"status"?: string,"trigger_event"?: string | null,"trigger_type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "hq_automations_agent_id_fkey"
      columns: ["agent_id"]
isOneToOne: false
      referencedRelation: "ai_agents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_automations_division_id_fkey"
      columns: ["division_id"]
isOneToOne: false
      referencedRelation: "business_divisions"
      referencedColumns: ["id"]
    }
                  ]
                },"hq_briefings": {
                  Row: {
                    "agent_id": string | null,"content": NonNullable<Json>,"created_at": string,"for_date": string,"id": string,"kind": string,"title": string,"whatsapp_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agent_id"?: string | null,"content": NonNullable<Json>,"created_at"?: string,"for_date": string,"id"?: string,"kind": string,"title": string,"whatsapp_status"?: string
                  }
                  Update: {
                    "agent_id"?: string | null,"content"?: NonNullable<Json>,"created_at"?: string,"for_date"?: string,"id"?: string,"kind"?: string,"title"?: string,"whatsapp_status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "hq_briefings_agent_id_fkey"
      columns: ["agent_id"]
isOneToOne: false
      referencedRelation: "ai_agents"
      referencedColumns: ["id"]
    }
                  ]
                },"hq_departments": {
                  Row: {
                    "code": string,"description_zh": string | null,"head_agent_id": string | null,"id": string,"kind": string,"name": string,"name_zh": string | null,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"description_zh"?: string | null,"head_agent_id"?: string | null,"id"?: string,"kind"?: string,"name": string,"name_zh"?: string | null,"sort_order"?: number
                  }
                  Update: {
                    "code"?: string,"description_zh"?: string | null,"head_agent_id"?: string | null,"id"?: string,"kind"?: string,"name"?: string,"name_zh"?: string | null,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "hq_departments_head_fk"
      columns: ["head_agent_id"]
isOneToOne: false
      referencedRelation: "ai_agents"
      referencedColumns: ["id"]
    }
                  ]
                },"hq_integrations": {
                  Row: {
                    "auth_status": string | null,"category": string,"data_scope": string | null,"key": string,"last_error": string | null,"last_sync_at": string | null,"name": string,"name_zh": string | null,"permission_scope": string | null,"retry_status": string | null,"sort_order": number,"status": string,"sync_frequency": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth_status"?: string | null,"category": string,"data_scope"?: string | null,"key": string,"last_error"?: string | null,"last_sync_at"?: string | null,"name": string,"name_zh"?: string | null,"permission_scope"?: string | null,"retry_status"?: string | null,"sort_order"?: number,"status"?: string,"sync_frequency"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "auth_status"?: string | null,"category"?: string,"data_scope"?: string | null,"key"?: string,"last_error"?: string | null,"last_sync_at"?: string | null,"name"?: string,"name_zh"?: string | null,"permission_scope"?: string | null,"retry_status"?: string | null,"sort_order"?: number,"status"?: string,"sync_frequency"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"hq_knowledge_docs": {
                  Row: {
                    "access_level": string,"approved_at": string | null,"approved_by": string | null,"body": string,"category": string,"created_at": string,"created_by": string | null,"division_id": string | null,"id": string,"source": string | null,"status": string,"title": string,"updated_at": string,"updated_by": string | null,"valid_until": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "access_level"?: string,"approved_at"?: string | null,"approved_by"?: string | null,"body"?: string,"category": string,"created_at"?: string,"created_by"?: string | null,"division_id"?: string | null,"id"?: string,"source"?: string | null,"status"?: string,"title": string,"updated_at"?: string,"updated_by"?: string | null,"valid_until"?: string | null,"version"?: number
                  }
                  Update: {
                    "access_level"?: string,"approved_at"?: string | null,"approved_by"?: string | null,"body"?: string,"category"?: string,"created_at"?: string,"created_by"?: string | null,"division_id"?: string | null,"id"?: string,"source"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string,"updated_by"?: string | null,"valid_until"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "hq_knowledge_docs_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_knowledge_docs_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_knowledge_docs_division_id_fkey"
      columns: ["division_id"]
isOneToOne: false
      referencedRelation: "business_divisions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_knowledge_docs_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"hq_knowledge_versions": {
                  Row: {
                    "body": string,"changed_at": string,"changed_by": string | null,"doc_id": string,"id": string,"status": string,"title": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"changed_at"?: string,"changed_by"?: string | null,"doc_id": string,"id"?: string,"status": string,"title": string,"version": number
                  }
                  Update: {
                    "body"?: string,"changed_at"?: string,"changed_by"?: string | null,"doc_id"?: string,"id"?: string,"status"?: string,"title"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "hq_knowledge_versions_changed_by_fkey"
      columns: ["changed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_knowledge_versions_doc_id_fkey"
      columns: ["doc_id"]
isOneToOne: false
      referencedRelation: "hq_knowledge_docs"
      referencedColumns: ["id"]
    }
                  ]
                },"hq_meeting_messages": {
                  Row: {
                    "agent_id": string | null,"body": string,"created_at": string,"id": string,"meeting_id": string,"purpose": string,"task_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "agent_id"?: string | null,"body": string,"created_at"?: string,"id"?: string,"meeting_id": string,"purpose": string,"task_id"?: string | null
                  }
                  Update: {
                    "agent_id"?: string | null,"body"?: string,"created_at"?: string,"id"?: string,"meeting_id"?: string,"purpose"?: string,"task_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "hq_meeting_messages_agent_id_fkey"
      columns: ["agent_id"]
isOneToOne: false
      referencedRelation: "ai_agents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_meeting_messages_meeting_id_fkey"
      columns: ["meeting_id"]
isOneToOne: false
      referencedRelation: "hq_meetings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_meeting_messages_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "hq_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"hq_meetings": {
                  Row: {
                    "agenda": NonNullable<Json>,"ai_cost_usd": number,"approval_required": boolean,"automation_id": string | null,"cancel_reason": string | null,"chair_agent_id": string | null,"created_at": string,"created_by": string | null,"decisions": NonNullable<Json>,"ended_at": string | null,"id": string,"kind": string,"minutes": string | null,"mode": string,"objective": string | null,"participant_ids": (string)[],"ref_no": string | null,"risks": NonNullable<Json>,"room_code": string | null,"started_at": string | null,"status": string,"supporting_data": NonNullable<Json>,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agenda"?: NonNullable<Json>,"ai_cost_usd"?: number,"approval_required"?: boolean,"automation_id"?: string | null,"cancel_reason"?: string | null,"chair_agent_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"decisions"?: NonNullable<Json>,"ended_at"?: string | null,"id"?: string,"kind": string,"minutes"?: string | null,"mode"?: string,"objective"?: string | null,"participant_ids"?: (string)[],"ref_no"?: string | null,"risks"?: NonNullable<Json>,"room_code"?: string | null,"started_at"?: string | null,"status"?: string,"supporting_data"?: NonNullable<Json>,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "agenda"?: NonNullable<Json>,"ai_cost_usd"?: number,"approval_required"?: boolean,"automation_id"?: string | null,"cancel_reason"?: string | null,"chair_agent_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"decisions"?: NonNullable<Json>,"ended_at"?: string | null,"id"?: string,"kind"?: string,"minutes"?: string | null,"mode"?: string,"objective"?: string | null,"participant_ids"?: (string)[],"ref_no"?: string | null,"risks"?: NonNullable<Json>,"room_code"?: string | null,"started_at"?: string | null,"status"?: string,"supporting_data"?: NonNullable<Json>,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "hq_meetings_automation_id_fkey"
      columns: ["automation_id"]
isOneToOne: false
      referencedRelation: "hq_automations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_meetings_chair_agent_id_fkey"
      columns: ["chair_agent_id"]
isOneToOne: false
      referencedRelation: "ai_agents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_meetings_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"hq_shift_handovers": {
                  Row: {
                    "agent_id": string | null,"body": string,"created_at": string,"for_date": string,"from_shift": string,"id": string,"summary": NonNullable<Json>,"title": string,"to_shift": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agent_id"?: string | null,"body": string,"created_at"?: string,"for_date": string,"from_shift": string,"id"?: string,"summary": NonNullable<Json>,"title": string,"to_shift": string
                  }
                  Update: {
                    "agent_id"?: string | null,"body"?: string,"created_at"?: string,"for_date"?: string,"from_shift"?: string,"id"?: string,"summary"?: NonNullable<Json>,"title"?: string,"to_shift"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "hq_shift_handovers_agent_id_fkey"
      columns: ["agent_id"]
isOneToOne: false
      referencedRelation: "ai_agents"
      referencedColumns: ["id"]
    }
                  ]
                },"hq_task_events": {
                  Row: {
                    "actor_agent_id": string | null,"actor_user_id": string | null,"body": string | null,"created_at": string,"from_status": string | null,"id": string,"kind": string,"task_id": string,"to_status": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_agent_id"?: string | null,"actor_user_id"?: string | null,"body"?: string | null,"created_at"?: string,"from_status"?: string | null,"id"?: string,"kind": string,"task_id": string,"to_status"?: string | null
                  }
                  Update: {
                    "actor_agent_id"?: string | null,"actor_user_id"?: string | null,"body"?: string | null,"created_at"?: string,"from_status"?: string | null,"id"?: string,"kind"?: string,"task_id"?: string,"to_status"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "hq_task_events_actor_agent_id_fkey"
      columns: ["actor_agent_id"]
isOneToOne: false
      referencedRelation: "ai_agents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_task_events_actor_user_id_fkey"
      columns: ["actor_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_task_events_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "hq_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"hq_tasks": {
                  Row: {
                    "actual_cost_usd": number,"assignee_agent_id": string | null,"assignee_user_id": string | null,"auto_closed": boolean,"automation_id": string | null,"completed_at": string | null,"created_at": string,"created_by": string | null,"created_by_agent_id": string | null,"dedupe_key": string | null,"deliverables": string | null,"department_id": string | null,"division_id": string | null,"due_date": string | null,"estimated_cost_usd": number,"execution_plan": string | null,"id": string,"last_seen_at": string | null,"link": string | null,"meeting_id": string | null,"objective": string | null,"occurrences": number,"parent_task_id": string | null,"priority": string,"ref_no": string | null,"reopen_count": number,"requires_approval": boolean,"result": string | null,"source": string,"started_at": string | null,"status": string,"title": string,"updated_at": string,"verification": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actual_cost_usd"?: number,"assignee_agent_id"?: string | null,"assignee_user_id"?: string | null,"auto_closed"?: boolean,"automation_id"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"created_by_agent_id"?: string | null,"dedupe_key"?: string | null,"deliverables"?: string | null,"department_id"?: string | null,"division_id"?: string | null,"due_date"?: string | null,"estimated_cost_usd"?: number,"execution_plan"?: string | null,"id"?: string,"last_seen_at"?: string | null,"link"?: string | null,"meeting_id"?: string | null,"objective"?: string | null,"occurrences"?: number,"parent_task_id"?: string | null,"priority"?: string,"ref_no"?: string | null,"reopen_count"?: number,"requires_approval"?: boolean,"result"?: string | null,"source"?: string,"started_at"?: string | null,"status"?: string,"title": string,"updated_at"?: string,"verification"?: string | null
                  }
                  Update: {
                    "actual_cost_usd"?: number,"assignee_agent_id"?: string | null,"assignee_user_id"?: string | null,"auto_closed"?: boolean,"automation_id"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"created_by_agent_id"?: string | null,"dedupe_key"?: string | null,"deliverables"?: string | null,"department_id"?: string | null,"division_id"?: string | null,"due_date"?: string | null,"estimated_cost_usd"?: number,"execution_plan"?: string | null,"id"?: string,"last_seen_at"?: string | null,"link"?: string | null,"meeting_id"?: string | null,"objective"?: string | null,"occurrences"?: number,"parent_task_id"?: string | null,"priority"?: string,"ref_no"?: string | null,"reopen_count"?: number,"requires_approval"?: boolean,"result"?: string | null,"source"?: string,"started_at"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string,"verification"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "hq_tasks_assignee_agent_id_fkey"
      columns: ["assignee_agent_id"]
isOneToOne: false
      referencedRelation: "ai_agents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_tasks_assignee_user_id_fkey"
      columns: ["assignee_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_tasks_automation_fk"
      columns: ["automation_id"]
isOneToOne: false
      referencedRelation: "hq_automations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_tasks_created_by_agent_id_fkey"
      columns: ["created_by_agent_id"]
isOneToOne: false
      referencedRelation: "ai_agents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_tasks_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_tasks_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "hq_departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_tasks_division_id_fkey"
      columns: ["division_id"]
isOneToOne: false
      referencedRelation: "business_divisions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_tasks_meeting_id_fkey"
      columns: ["meeting_id"]
isOneToOne: false
      referencedRelation: "hq_meetings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hq_tasks_parent_task_id_fkey"
      columns: ["parent_task_id"]
isOneToOne: false
      referencedRelation: "hq_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"hq_tools": {
                  Row: {
                    "description_zh": string | null,"integration": string | null,"key": string,"level": number,"name": string,"name_zh": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "description_zh"?: string | null,"integration"?: string | null,"key": string,"level": number,"name": string,"name_zh"?: string | null,"status"?: string
                  }
                  Update: {
                    "description_zh"?: string | null,"integration"?: string | null,"key"?: string,"level"?: number,"name"?: string,"name_zh"?: string | null,"status"?: string
                  }
                  Relationships: [
                    
                  ]
                },"income_records": {
                  Row: {
                    "accountant_remarks": string | null,"accounting_code": string | null,"accounting_status": Database["public"]['Enums']["accounting_status"],"amount": number,"amount_myr": number,"business_unit_id": string | null,"commission": number,"created_at": string,"created_by": string | null,"currency": string,"customer_id": string | null,"customer_name": string | null,"deposit_account_id": string | null,"description": string,"exchange_rate": number,"gateway_fee": number,"id": string,"income_date": string,"invoice_id": string | null,"invoice_payment_id": string | null,"is_void": boolean,"order_reference": string | null,"payment_method": string | null,"payment_reference": string | null,"ref_no": string | null,"referral_code": string | null,"source": string,"void_reason": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accountant_remarks"?: string | null,"accounting_code"?: string | null,"accounting_status"?: Database["public"]['Enums']["accounting_status"],"amount": number,"amount_myr"?: number,"business_unit_id"?: string | null,"commission"?: number,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"customer_id"?: string | null,"customer_name"?: string | null,"deposit_account_id"?: string | null,"description": string,"exchange_rate"?: number,"gateway_fee"?: number,"id"?: string,"income_date": string,"invoice_id"?: string | null,"invoice_payment_id"?: string | null,"is_void"?: boolean,"order_reference"?: string | null,"payment_method"?: string | null,"payment_reference"?: string | null,"ref_no"?: string | null,"referral_code"?: string | null,"source"?: string,"void_reason"?: string | null
                  }
                  Update: {
                    "accountant_remarks"?: string | null,"accounting_code"?: string | null,"accounting_status"?: Database["public"]['Enums']["accounting_status"],"amount"?: number,"amount_myr"?: number,"business_unit_id"?: string | null,"commission"?: number,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"customer_id"?: string | null,"customer_name"?: string | null,"deposit_account_id"?: string | null,"description"?: string,"exchange_rate"?: number,"gateway_fee"?: number,"id"?: string,"income_date"?: string,"invoice_id"?: string | null,"invoice_payment_id"?: string | null,"is_void"?: boolean,"order_reference"?: string | null,"payment_method"?: string | null,"payment_reference"?: string | null,"ref_no"?: string | null,"referral_code"?: string | null,"source"?: string,"void_reason"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "income_records_business_unit_id_fkey"
      columns: ["business_unit_id"]
isOneToOne: false
      referencedRelation: "business_units"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "income_records_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "income_records_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "income_records_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "income_records_deposit_account_id_fkey"
      columns: ["deposit_account_id"]
isOneToOne: false
      referencedRelation: "financial_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "income_records_deposit_account_id_fkey"
      columns: ["deposit_account_id"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "income_records_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "sales_invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "income_records_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "v_sales_invoices"
      referencedColumns: ["id"]
    }
                  ]
                },"invoice_payments": {
                  Row: {
                    "amount": number,"created_at": string,"created_by": string | null,"deposit_account_id": string | null,"gateway_fee": number,"id": string,"invoice_id": string,"is_void": boolean,"kind": string,"method": string | null,"notes": string | null,"payment_date": string,"receipt_no": string | null,"reference": string | null,"void_reason": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"created_by"?: string | null,"deposit_account_id"?: string | null,"gateway_fee"?: number,"id"?: string,"invoice_id": string,"is_void"?: boolean,"kind"?: string,"method"?: string | null,"notes"?: string | null,"payment_date": string,"receipt_no"?: string | null,"reference"?: string | null,"void_reason"?: string | null
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"created_by"?: string | null,"deposit_account_id"?: string | null,"gateway_fee"?: number,"id"?: string,"invoice_id"?: string,"is_void"?: boolean,"kind"?: string,"method"?: string | null,"notes"?: string | null,"payment_date"?: string,"receipt_no"?: string | null,"reference"?: string | null,"void_reason"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_payments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_payments_deposit_account_id_fkey"
      columns: ["deposit_account_id"]
isOneToOne: false
      referencedRelation: "financial_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_payments_deposit_account_id_fkey"
      columns: ["deposit_account_id"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_payments_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "sales_invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_payments_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "v_sales_invoices"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "body": string | null,"created_at": string,"entity_id": string | null,"entity_type": string | null,"id": string,"link": string | null,"read_at": string | null,"title": string,"type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string | null,"id"?: string,"link"?: string | null,"read_at"?: string | null,"title": string,"type": string,"user_id": string
                  }
                  Update: {
                    "body"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string | null,"id"?: string,"link"?: string | null,"read_at"?: string | null,"title"?: string,"type"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "bank_account_name": string | null,"bank_account_number": string | null,"bank_name": string | null,"created_at": string,"department": string | null,"email": string,"full_name": string,"id": string,"is_active": boolean,"is_director": boolean,"phone": string | null,"position": string | null,"preferred_locale": string,"require_mfa": boolean,"role": Database["public"]['Enums']["app_role"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bank_account_name"?: string | null,"bank_account_number"?: string | null,"bank_name"?: string | null,"created_at"?: string,"department"?: string | null,"email": string,"full_name"?: string,"id": string,"is_active"?: boolean,"is_director"?: boolean,"phone"?: string | null,"position"?: string | null,"preferred_locale"?: string,"require_mfa"?: boolean,"role"?: Database["public"]['Enums']["app_role"],"updated_at"?: string
                  }
                  Update: {
                    "bank_account_name"?: string | null,"bank_account_number"?: string | null,"bank_name"?: string | null,"created_at"?: string,"department"?: string | null,"email"?: string,"full_name"?: string,"id"?: string,"is_active"?: boolean,"is_director"?: boolean,"phone"?: string | null,"position"?: string | null,"preferred_locale"?: string,"require_mfa"?: boolean,"role"?: Database["public"]['Enums']["app_role"],"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"receipt_scans": {
                  Row: {
                    "attachment_id": string,"confirmed_at": string | null,"created_at": string,"created_by": string,"duplicate_candidates": NonNullable<Json>,"error": string | null,"expense_id": string | null,"extracted": Json | null,"id": string,"model": string | null,"processed_at": string | null,"raw_result": Json | null,"status": string,"suggested_category_id": string | null,"uncertain_fields": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "attachment_id": string,"confirmed_at"?: string | null,"created_at"?: string,"created_by"?: string,"duplicate_candidates"?: NonNullable<Json>,"error"?: string | null,"expense_id"?: string | null,"extracted"?: Json | null,"id"?: string,"model"?: string | null,"processed_at"?: string | null,"raw_result"?: Json | null,"status"?: string,"suggested_category_id"?: string | null,"uncertain_fields"?: (string)[]
                  }
                  Update: {
                    "attachment_id"?: string,"confirmed_at"?: string | null,"created_at"?: string,"created_by"?: string,"duplicate_candidates"?: NonNullable<Json>,"error"?: string | null,"expense_id"?: string | null,"extracted"?: Json | null,"id"?: string,"model"?: string | null,"processed_at"?: string | null,"raw_result"?: Json | null,"status"?: string,"suggested_category_id"?: string | null,"uncertain_fields"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "receipt_scans_attachment_id_fkey"
      columns: ["attachment_id"]
isOneToOne: false
      referencedRelation: "attachments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receipt_scans_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receipt_scans_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receipt_scans_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "v_expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receipt_scans_suggested_category_id_fkey"
      columns: ["suggested_category_id"]
isOneToOne: false
      referencedRelation: "expense_categories"
      referencedColumns: ["id"]
    }
                  ]
                },"sales_invoice_items": {
                  Row: {
                    "business_unit_id": string | null,"description": string,"discount": number,"id": string,"invoice_id": string,"line_total": number,"position": number,"quantity": number,"tax_amount": number,"tax_code": string | null,"tax_rate": number,"unit_price": number
                  }
                  ComputedFields: never
                  Insert: {
                    "business_unit_id"?: string | null,"description": string,"discount"?: number,"id"?: string,"invoice_id": string,"line_total"?: number,"position"?: number,"quantity"?: number,"tax_amount"?: number,"tax_code"?: string | null,"tax_rate"?: number,"unit_price"?: number
                  }
                  Update: {
                    "business_unit_id"?: string | null,"description"?: string,"discount"?: number,"id"?: string,"invoice_id"?: string,"line_total"?: number,"position"?: number,"quantity"?: number,"tax_amount"?: number,"tax_code"?: string | null,"tax_rate"?: number,"unit_price"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sales_invoice_items_business_unit_id_fkey"
      columns: ["business_unit_id"]
isOneToOne: false
      referencedRelation: "business_units"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_invoice_items_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "sales_invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_invoice_items_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "v_sales_invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_invoice_items_tax_code_fkey"
      columns: ["tax_code"]
isOneToOne: false
      referencedRelation: "tax_codes"
      referencedColumns: ["code"]
    }
                  ]
                },"sales_invoices": {
                  Row: {
                    "accountant_remarks": string | null,"accounting_code": string | null,"accounting_status": Database["public"]['Enums']["accounting_status"],"amount_paid": number,"amount_refunded": number,"billing_address": string | null,"business_unit_id": string | null,"cancel_reason": string | null,"cancelled_at": string | null,"created_at": string,"created_by": string | null,"currency": string,"customer_email": string | null,"customer_id": string | null,"customer_name": string,"customer_phone": string | null,"customer_tin": string | null,"discount_total": number,"due_date": string,"einvoice_long_id": string | null,"einvoice_status": string,"einvoice_submitted_at": string | null,"einvoice_uuid": string | null,"einvoice_validated_at": string | null,"exchange_rate": number,"id": string,"invoice_date": string,"issued_at": string | null,"notes": string | null,"payment_method": string | null,"payment_terms": string | null,"public_token": string,"ref_no": string | null,"sent_to_accountant_at": string | null,"status": Database["public"]['Enums']["sales_invoice_status"],"subtotal": number,"tax_total": number,"total": number,"total_myr": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accountant_remarks"?: string | null,"accounting_code"?: string | null,"accounting_status"?: Database["public"]['Enums']["accounting_status"],"amount_paid"?: number,"amount_refunded"?: number,"billing_address"?: string | null,"business_unit_id"?: string | null,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"customer_email"?: string | null,"customer_id"?: string | null,"customer_name": string,"customer_phone"?: string | null,"customer_tin"?: string | null,"discount_total"?: number,"due_date"?: string,"einvoice_long_id"?: string | null,"einvoice_status"?: string,"einvoice_submitted_at"?: string | null,"einvoice_uuid"?: string | null,"einvoice_validated_at"?: string | null,"exchange_rate"?: number,"id"?: string,"invoice_date"?: string,"issued_at"?: string | null,"notes"?: string | null,"payment_method"?: string | null,"payment_terms"?: string | null,"public_token"?: string,"ref_no"?: string | null,"sent_to_accountant_at"?: string | null,"status"?: Database["public"]['Enums']["sales_invoice_status"],"subtotal"?: number,"tax_total"?: number,"total"?: number,"total_myr"?: number,"updated_at"?: string
                  }
                  Update: {
                    "accountant_remarks"?: string | null,"accounting_code"?: string | null,"accounting_status"?: Database["public"]['Enums']["accounting_status"],"amount_paid"?: number,"amount_refunded"?: number,"billing_address"?: string | null,"business_unit_id"?: string | null,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"customer_email"?: string | null,"customer_id"?: string | null,"customer_name"?: string,"customer_phone"?: string | null,"customer_tin"?: string | null,"discount_total"?: number,"due_date"?: string,"einvoice_long_id"?: string | null,"einvoice_status"?: string,"einvoice_submitted_at"?: string | null,"einvoice_uuid"?: string | null,"einvoice_validated_at"?: string | null,"exchange_rate"?: number,"id"?: string,"invoice_date"?: string,"issued_at"?: string | null,"notes"?: string | null,"payment_method"?: string | null,"payment_terms"?: string | null,"public_token"?: string,"ref_no"?: string | null,"sent_to_accountant_at"?: string | null,"status"?: Database["public"]['Enums']["sales_invoice_status"],"subtotal"?: number,"tax_total"?: number,"total"?: number,"total_myr"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sales_invoices_business_unit_id_fkey"
      columns: ["business_unit_id"]
isOneToOne: false
      referencedRelation: "business_units"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_invoices_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_invoices_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "sales_invoices_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    }
                  ]
                },"secure_links": {
                  Row: {
                    "bucket": string,"created_at": string,"created_by": string | null,"download_count": number,"expires_at": string,"file_name": string,"file_path": string,"id": string,"last_downloaded_at": string | null,"max_downloads": number,"revoked_at": string | null,"submission_id": string | null,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket"?: string,"created_at"?: string,"created_by"?: string | null,"download_count"?: number,"expires_at": string,"file_name": string,"file_path": string,"id"?: string,"last_downloaded_at"?: string | null,"max_downloads"?: number,"revoked_at"?: string | null,"submission_id"?: string | null,"token_hash": string
                  }
                  Update: {
                    "bucket"?: string,"created_at"?: string,"created_by"?: string | null,"download_count"?: number,"expires_at"?: string,"file_name"?: string,"file_path"?: string,"id"?: string,"last_downloaded_at"?: string | null,"max_downloads"?: number,"revoked_at"?: string | null,"submission_id"?: string | null,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "secure_links_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "secure_links_submission_id_fkey"
      columns: ["submission_id"]
isOneToOne: false
      referencedRelation: "accountant_submissions"
      referencedColumns: ["id"]
    }
                  ]
                },"supplier_invoices": {
                  Row: {
                    "accountant_remarks": string | null,"accounting_code": string | null,"accounting_status": Database["public"]['Enums']["accounting_status"],"amount_paid": number,"cancel_reason": string | null,"category_id": string | null,"created_at": string,"created_by": string | null,"currency": string,"description": string | null,"due_date": string | null,"exchange_rate": number,"expense_id": string | null,"id": string,"invoice_date": string,"payment_reference": string | null,"payment_status": string,"ref_no": string | null,"sent_to_accountant_at": string | null,"supplier_invoice_number": string,"supplier_name": string,"supplier_tin": string | null,"tax_amount": number,"total_amount": number,"total_myr": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accountant_remarks"?: string | null,"accounting_code"?: string | null,"accounting_status"?: Database["public"]['Enums']["accounting_status"],"amount_paid"?: number,"cancel_reason"?: string | null,"category_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description"?: string | null,"due_date"?: string | null,"exchange_rate"?: number,"expense_id"?: string | null,"id"?: string,"invoice_date": string,"payment_reference"?: string | null,"payment_status"?: string,"ref_no"?: string | null,"sent_to_accountant_at"?: string | null,"supplier_invoice_number": string,"supplier_name": string,"supplier_tin"?: string | null,"tax_amount"?: number,"total_amount": number,"total_myr"?: number,"updated_at"?: string
                  }
                  Update: {
                    "accountant_remarks"?: string | null,"accounting_code"?: string | null,"accounting_status"?: Database["public"]['Enums']["accounting_status"],"amount_paid"?: number,"cancel_reason"?: string | null,"category_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description"?: string | null,"due_date"?: string | null,"exchange_rate"?: number,"expense_id"?: string | null,"id"?: string,"invoice_date"?: string,"payment_reference"?: string | null,"payment_status"?: string,"ref_no"?: string | null,"sent_to_accountant_at"?: string | null,"supplier_invoice_number"?: string,"supplier_name"?: string,"supplier_tin"?: string | null,"tax_amount"?: number,"total_amount"?: number,"total_myr"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_invoices_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "expense_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_invoices_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_invoices_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "supplier_invoices_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_invoices_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "v_expenses"
      referencedColumns: ["id"]
    }
                  ]
                },"supplier_payments": {
                  Row: {
                    "amount": number,"created_at": string,"created_by": string | null,"id": string,"is_void": boolean,"method": string | null,"notes": string | null,"payment_account_id": string | null,"payment_date": string,"reference": string | null,"supplier_invoice_id": string,"void_reason": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_void"?: boolean,"method"?: string | null,"notes"?: string | null,"payment_account_id"?: string | null,"payment_date": string,"reference"?: string | null,"supplier_invoice_id": string,"void_reason"?: string | null
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_void"?: boolean,"method"?: string | null,"notes"?: string | null,"payment_account_id"?: string | null,"payment_date"?: string,"reference"?: string | null,"supplier_invoice_id"?: string,"void_reason"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_payments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_payments_payment_account_id_fkey"
      columns: ["payment_account_id"]
isOneToOne: false
      referencedRelation: "financial_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_payments_payment_account_id_fkey"
      columns: ["payment_account_id"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_payments_supplier_invoice_id_fkey"
      columns: ["supplier_invoice_id"]
isOneToOne: false
      referencedRelation: "supplier_invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_payments_supplier_invoice_id_fkey"
      columns: ["supplier_invoice_id"]
isOneToOne: false
      referencedRelation: "v_supplier_invoices"
      referencedColumns: ["id"]
    }
                  ]
                },"tax_codes": {
                  Row: {
                    "code": string,"description": string,"is_active": boolean,"rate": number,"tax_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"description": string,"is_active"?: boolean,"rate"?: number,"tax_type"?: string
                  }
                  Update: {
                    "code"?: string,"description"?: string,"is_active"?: boolean,"rate"?: number,"tax_type"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "v_account_balances": {
                  Row: {
                    "account_number_last4": string | null,"account_type": Database["public"]['Enums']["account_type"],"bank_name": string | null,"created_at": string,"created_by": string | null,"currency": string,"current_balance": number | null,"id": string,"is_active": boolean,"last_transaction_date": string | null,"name": string,"notes": string | null,"opening_balance": number,"opening_date": string,"updated_at": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "financial_accounts_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_accounts_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    }
                  ]
                },"v_expenses": {
                  Row: {
                    "accountant_remarks": string | null,"accounting_code": string | null,"accounting_status": Database["public"]['Enums']["accounting_status"],"ai_extracted": boolean,"amount_myr": number,"approved_at": string | null,"approved_by": string | null,"booked_at": string | null,"booked_by": string | null,"category_id": string | null,"category_name": string | null,"category_name_zh": string | null,"claim_id": string | null,"claim_ref": string | null,"claim_status": Database["public"]['Enums']["claim_status"] | null,"corrects_expense_id": string | null,"counts_in_pl": boolean | null,"created_at": string,"created_by": string,"created_by_name": string | null,"currency": string,"description": string | null,"exchange_rate": number,"funding_source": string,"id": string,"invoice_number": string | null,"original_amount": number,"paid_by": string | null,"paid_by_name": string | null,"payment_account_id": string | null,"payment_method": Database["public"]['Enums']["payment_method"] | null,"receipt_missing": boolean,"receipt_number": string | null,"ref_no": string | null,"reimbursement_state": string | null,"rejection_reason": string | null,"related_project": string | null,"sent_to_accountant_at": string | null,"status": Database["public"]['Enums']["expense_status"],"supplier_invoice_id": string | null,"tax_amount": number,"tax_amount_myr": number,"tax_code": string | null,"transaction_date": string,"updated_at": string,"vendor_name": string,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "expenses_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_booked_by_fkey"
      columns: ["booked_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "expense_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_claim_fk"
      columns: ["claim_id"]
isOneToOne: false
      referencedRelation: "claims"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_corrects_expense_id_fkey"
      columns: ["corrects_expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_corrects_expense_id_fkey"
      columns: ["corrects_expense_id"]
isOneToOne: false
      referencedRelation: "v_expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "expenses_paid_by_fkey"
      columns: ["paid_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_payment_account_id_fkey"
      columns: ["payment_account_id"]
isOneToOne: false
      referencedRelation: "financial_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_payment_account_id_fkey"
      columns: ["payment_account_id"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_supplier_invoice_fk"
      columns: ["supplier_invoice_id"]
isOneToOne: false
      referencedRelation: "supplier_invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_supplier_invoice_fk"
      columns: ["supplier_invoice_id"]
isOneToOne: false
      referencedRelation: "v_supplier_invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_tax_code_fkey"
      columns: ["tax_code"]
isOneToOne: false
      referencedRelation: "tax_codes"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "expenses_voided_by_fkey"
      columns: ["voided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"v_sales_invoices": {
                  Row: {
                    "accountant_remarks": string | null,"accounting_code": string | null,"accounting_status": Database["public"]['Enums']["accounting_status"],"amount_paid": number,"amount_refunded": number,"balance_due": number | null,"billing_address": string | null,"business_unit_id": string | null,"business_unit_name": string | null,"cancel_reason": string | null,"cancelled_at": string | null,"created_at": string,"created_by": string | null,"currency": string,"customer_email": string | null,"customer_id": string | null,"customer_name": string,"customer_phone": string | null,"customer_tin": string | null,"discount_total": number,"due_date": string,"effective_status": string | null,"einvoice_long_id": string | null,"einvoice_status": string,"einvoice_submitted_at": string | null,"einvoice_uuid": string | null,"einvoice_validated_at": string | null,"exchange_rate": number,"id": string,"invoice_date": string,"issued_at": string | null,"notes": string | null,"payment_method": string | null,"payment_terms": string | null,"public_token": string,"ref_no": string | null,"sent_to_accountant_at": string | null,"status": Database["public"]['Enums']["sales_invoice_status"],"subtotal": number,"tax_total": number,"total": number,"total_myr": number,"updated_at": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "sales_invoices_business_unit_id_fkey"
      columns: ["business_unit_id"]
isOneToOne: false
      referencedRelation: "business_units"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_invoices_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_invoices_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "sales_invoices_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    }
                  ]
                },"v_supplier_invoices": {
                  Row: {
                    "accountant_remarks": string | null,"accounting_code": string | null,"accounting_status": Database["public"]['Enums']["accounting_status"],"amount_paid": number,"cancel_reason": string | null,"category_id": string | null,"category_name": string | null,"created_at": string,"created_by": string | null,"currency": string,"description": string | null,"due_date": string | null,"effective_status": string | null,"exchange_rate": number,"expense_id": string | null,"id": string,"invoice_date": string,"outstanding_amount": number | null,"payment_reference": string | null,"payment_status": string,"ref_no": string | null,"sent_to_accountant_at": string | null,"supplier_invoice_number": string,"supplier_name": string,"supplier_tin": string | null,"tax_amount": number,"total_amount": number,"total_myr": number,"updated_at": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "supplier_invoices_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "expense_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_invoices_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_invoices_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "supplier_invoices_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_invoices_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "v_expenses"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "accountant_can_access":
{ Args: { "p_entity_id": string,"p_entity_type": string }; Returns: boolean
                           },
"accountant_review":
{ Args: { "p_accounting_code"?: string,"p_accounting_status": Database["public"]['Enums']["accounting_status"],"p_advance_treatment"?: string,"p_category_id"?: string,"p_entity_id": string,"p_entity_type": string,"p_remarks"?: string }; Returns: undefined
                           },
"accountant_review_wf":
{ Args: { "p_accounting_code"?: string,"p_accounting_status": Database["public"]['Enums']["accounting_status"],"p_advance_treatment"?: string,"p_category_id"?: string,"p_entity_id": string,"p_entity_type": string,"p_remarks"?: string }; Returns: undefined
                           },
"accountant_update_submission":
{ Args: { "p_status": string,"p_submission": string }; Returns: undefined
                           },
"auth_role":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["app_role"]
                           },
"cancel_sales_invoice":
{ Args: { "p_invoice": string,"p_reason": string }; Returns: undefined
                           },
"claim_set_expenses":
{ Args: { "p_claim": string,"p_expense_ids": (string)[] }; Returns: undefined
                           },
"claim_set_expenses_wf":
{ Args: { "p_claim": string,"p_expense_ids": (string)[] }; Returns: undefined
                           },
"claim_transition":
{ Args: { "p_claim": string,"p_note"?: string,"p_payment_account"?: string,"p_payment_reference"?: string,"p_reimbursed_at"?: string,"p_to": Database["public"]['Enums']["claim_status"] }; Returns: {
              "accountant_remarks": string | null,
"accounting_code": string | null,
"accounting_status": Database["public"]['Enums']["accounting_status"],
"advance_treatment": string | null,
"approved_at": string | null,
"approved_by": string | null,
"approver_remarks": string | null,
"bank_account_name": string | null,
"bank_account_number": string | null,
"bank_name": string | null,
"claim_type": string,
"claimant_id": string,
"claimant_name": string | null,
"created_at": string,
"created_by": string,
"currency": string,
"department": string | null,
"id": string,
"item_count": number,
"payment_account_id": string | null,
"payment_reference": string | null,
"period_end": string | null,
"period_start": string | null,
"ref_no": string | null,
"reimbursed_at": string | null,
"remarks": string | null,
"sent_to_accountant_at": string | null,
"status": Database["public"]['Enums']["claim_status"],
"submitted_at": string | null,
"total_amount": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "claims"
        isOneToOne: true
        isSetofReturn: false
      } },
"claim_transition_wf":
{ Args: { "p_claim": string,"p_note"?: string,"p_payment_account"?: string,"p_payment_reference"?: string,"p_reimbursed_at"?: string,"p_to": Database["public"]['Enums']["claim_status"] }; Returns: {
              "accountant_remarks": string | null,
"accounting_code": string | null,
"accounting_status": Database["public"]['Enums']["accounting_status"],
"advance_treatment": string | null,
"approved_at": string | null,
"approved_by": string | null,
"approver_remarks": string | null,
"bank_account_name": string | null,
"bank_account_number": string | null,
"bank_name": string | null,
"claim_type": string,
"claimant_id": string,
"claimant_name": string | null,
"created_at": string,
"created_by": string,
"currency": string,
"department": string | null,
"id": string,
"item_count": number,
"payment_account_id": string | null,
"payment_reference": string | null,
"period_end": string | null,
"period_start": string | null,
"ref_no": string | null,
"reimbursed_at": string | null,
"remarks": string | null,
"sent_to_accountant_at": string | null,
"status": Database["public"]['Enums']["claim_status"],
"submitted_at": string | null,
"total_amount": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "claims"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_transfer":
{ Args: { "p_amount": number,"p_date": string,"p_description": string,"p_from": string,"p_reference": string,"p_to": string,"p_to_amount": number }; Returns: string
                           },
"dashboard_summary":
{ Args: { "p_from": string,"p_to": string }; Returns: Json
                           },
"dashboard_trends":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "expenses": number,"month": string,"revenue": number
            }[]
                           },
"division_performance":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "code": string,"color": string,"customers": number,"division_id": string,"expenses": number,"monthly_target_myr": number,"name": string,"name_zh": string,"profit": number,"revenue": number,"revenue_count": number,"status": string
            }[]
                           },
"expense_by_category":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "amount": number,"category": string,"category_zh": string,"count": number
            }[]
                           },
"expense_decide":
{ Args: { "p_approve": boolean,"p_expense": string,"p_reason"?: string }; Returns: undefined
                           },
"finance_user_ids":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"find_duplicate_expenses":
{ Args: { "p_amount": number,"p_currency": string,"p_date": string,"p_exclude"?: string,"p_invoice_number": string,"p_receipt_number": string,"p_sha256": string,"p_vendor": string }; Returns: {
              "currency": string,"expense_id": string,"original_amount": number,"reasons": (string)[],"ref_no": string,"transaction_date": string,"vendor_name": string
            }[]
                           },
"has_role":
{ Args: { "roles": (Database["public"]['Enums']["app_role"])[] }; Returns: boolean
                           },
"hq_agent_can":
{ Args: { "p_agent": string,"p_tool": string }; Returns: boolean
                           },
"hq_build_briefing":
{ Args: { "p_date": string }; Returns: Json
                           },
"hq_next_run":
{ Args: { "p_frequency": string,"p_from"?: string,"p_run_at": string }; Returns: string
                           },
"hq_rule_automation_health":
{ Args: { "p_automation": string,"p_dry": boolean }; Returns: Database["public"]['CompositeTypes']["hq_finding"][]
                          SetofOptions: {
        from: "*"
        to: "hq_finding"
        isOneToOne: false
        isSetofReturn: true
      } },
"hq_rule_company_profile":
{ Args: { "p_automation": string,"p_dry": boolean }; Returns: Database["public"]['CompositeTypes']["hq_finding"][]
                          SetofOptions: {
        from: "*"
        to: "hq_finding"
        isOneToOne: false
        isSetofReturn: true
      } },
"hq_rule_customer_contact":
{ Args: { "p_automation": string,"p_dry": boolean }; Returns: Database["public"]['CompositeTypes']["hq_finding"][]
                          SetofOptions: {
        from: "*"
        to: "hq_finding"
        isOneToOne: false
        isSetofReturn: true
      } },
"hq_rule_daily_briefing":
{ Args: { "p_automation": string,"p_dry": boolean }; Returns: Database["public"]['CompositeTypes']["hq_finding"][]
                          SetofOptions: {
        from: "*"
        to: "hq_finding"
        isOneToOne: false
        isSetofReturn: true
      } },
"hq_rule_division_health":
{ Args: { "p_automation": string,"p_dry": boolean }; Returns: Database["public"]['CompositeTypes']["hq_finding"][]
                          SetofOptions: {
        from: "*"
        to: "hq_finding"
        isOneToOne: false
        isSetofReturn: true
      } },
"hq_rule_duplicates":
{ Args: { "p_automation": string,"p_dry": boolean }; Returns: Database["public"]['CompositeTypes']["hq_finding"][]
                          SetofOptions: {
        from: "*"
        to: "hq_finding"
        isOneToOne: false
        isSetofReturn: true
      } },
"hq_rule_meeting":
{ Args: { "p_automation": string,"p_dry": boolean }; Returns: Database["public"]['CompositeTypes']["hq_finding"][]
                          SetofOptions: {
        from: "*"
        to: "hq_finding"
        isOneToOne: false
        isSetofReturn: true
      } },
"hq_rule_missing_receipts":
{ Args: { "p_automation": string,"p_dry": boolean }; Returns: Database["public"]['CompositeTypes']["hq_finding"][]
                          SetofOptions: {
        from: "*"
        to: "hq_finding"
        isOneToOne: false
        isSetofReturn: true
      } },
"hq_rule_receivables":
{ Args: { "p_automation": string,"p_dry": boolean }; Returns: Database["public"]['CompositeTypes']["hq_finding"][]
                          SetofOptions: {
        from: "*"
        to: "hq_finding"
        isOneToOne: false
        isSetofReturn: true
      } },
"hq_rule_sales_targets":
{ Args: { "p_automation": string,"p_dry": boolean }; Returns: Database["public"]['CompositeTypes']["hq_finding"][]
                          SetofOptions: {
        from: "*"
        to: "hq_finding"
        isOneToOne: false
        isSetofReturn: true
      } },
"hq_rule_shift_handover":
{ Args: { "p_automation": string,"p_dry": boolean }; Returns: Database["public"]['CompositeTypes']["hq_finding"][]
                          SetofOptions: {
        from: "*"
        to: "hq_finding"
        isOneToOne: false
        isSetofReturn: true
      } },
"hq_rule_task_backlog":
{ Args: { "p_automation": string,"p_dry": boolean }; Returns: Database["public"]['CompositeTypes']["hq_finding"][]
                          SetofOptions: {
        from: "*"
        to: "hq_finding"
        isOneToOne: false
        isSetofReturn: true
      } },
"hq_rule_weekly_review":
{ Args: { "p_automation": string,"p_dry": boolean }; Returns: Database["public"]['CompositeTypes']["hq_finding"][]
                          SetofOptions: {
        from: "*"
        to: "hq_finding"
        isOneToOne: false
        isSetofReturn: true
      } },
"hq_run_automation":
{ Args: { "p_code": string,"p_dry_run"?: boolean,"p_trigger"?: string }; Returns: Json
                           },
"hq_run_due_automations":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"is_active_user":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_finance":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"issue_sales_invoice":
{ Args: { "p_invoice": string }; Returns: undefined
                           },
"log_action":
{ Args: { "p_action": string,"p_entity_id": string,"p_entity_type": string,"p_metadata"?: Json,"p_summary": string }; Returns: undefined
                           },
"mark_submission_sent":
{ Args: { "p_submission": string }; Returns: undefined
                           },
"mark_submission_sent_wf":
{ Args: { "p_submission": string }; Returns: undefined
                           },
"my_today":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"next_ref":
{ Args: { "p_date"?: string,"p_type": string }; Returns: string
                           },
"notify_users":
{ Args: { "p_body": string,"p_entity_id"?: string,"p_entity_type"?: string,"p_link": string,"p_title": string,"p_type": string,"p_users": (string)[] }; Returns: undefined
                           },
"recalc_claim":
{ Args: { "p_claim": string }; Returns: undefined
                           },
"recalc_sales_invoice":
{ Args: { "p_invoice": string }; Returns: undefined
                           },
"revenue_by_business_unit":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "amount": number,"business_unit": string,"business_unit_zh": string,"count": number
            }[]
                           },
"similarity_simple":
{ Args: { "a": string,"b": string }; Returns: boolean
                           },
"void_expense":
{ Args: { "p_expense": string,"p_reason": string }; Returns: undefined
                           }
          }
          Enums: {
            "account_type": "bank"|"cash"|"stripe"|"ewallet"|"founder_advance"|"other","accounting_status": "not_sent"|"pending_review"|"reviewed"|"query"|"missing_documents"|"booked","app_role": "owner"|"finance_admin"|"accountant"|"employee"|"customer_service","claim_status": "draft"|"submitted"|"pending_approval"|"approved"|"sent_to_accountant"|"processing_payment"|"reimbursed"|"closed"|"rejected"|"returned_for_amendment"|"missing_documents"|"cancelled","expense_status": "draft"|"pending_approval"|"approved"|"rejected"|"void","payment_method": "bank_transfer"|"credit_card"|"debit_card"|"cash"|"ewallet"|"online_banking"|"cheque"|"stripe"|"paypal"|"other","sales_invoice_status": "draft"|"issued"|"unpaid"|"partially_paid"|"paid"|"overdue"|"cancelled"|"refunded"
          }
          CompositeTypes: {
            "hq_finding": {
                        "dedupe_key": string | null,"title": string | null,"objective": string | null,"division_id": string | null,"priority": string | null,"link": string | null,"due_date": string | null
                      }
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
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "account_type": ["bank", "cash", "stripe", "ewallet", "founder_advance", "other"],"accounting_status": ["not_sent", "pending_review", "reviewed", "query", "missing_documents", "booked"],"app_role": ["owner", "finance_admin", "accountant", "employee", "customer_service"],"claim_status": ["draft", "submitted", "pending_approval", "approved", "sent_to_accountant", "processing_payment", "reimbursed", "closed", "rejected", "returned_for_amendment", "missing_documents", "cancelled"],"expense_status": ["draft", "pending_approval", "approved", "rejected", "void"],"payment_method": ["bank_transfer", "credit_card", "debit_card", "cash", "ewallet", "online_banking", "cheque", "stripe", "paypal", "other"],"sales_invoice_status": ["draft", "issued", "unpaid", "partially_paid", "paid", "overdue", "cancelled", "refunded"]
          }
        }
} as const
