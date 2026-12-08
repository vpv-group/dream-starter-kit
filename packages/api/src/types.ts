export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      auth_events: {
        Row: {
          action: string;
          audit_id: string | null;
          category: string;
          email: string | null;
          email_kind: string | null;
          id: string;
          occurred_at: string;
          user_id: string;
        };
        Insert: {
          action: string;
          audit_id?: string | null;
          category: string;
          email?: string | null;
          email_kind?: string | null;
          id?: string;
          occurred_at?: string;
          user_id: string;
        };
        Update: {
          action?: string;
          audit_id?: string | null;
          category?: string;
          email?: string | null;
          email_kind?: string | null;
          id?: string;
          occurred_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      content_favorites: {
        Row: {
          collection: string;
          created_at: string;
          id: string;
          item_id: string;
          user_id: string;
        };
        Insert: {
          collection: string;
          created_at?: string;
          id?: string;
          item_id: string;
          user_id: string;
        };
        Update: {
          collection?: string;
          created_at?: string;
          id?: string;
          item_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      files: {
        Row: {
          bucket: string;
          created_at: string;
          id: string;
          mime_type: string | null;
          path: string;
          size_bytes: number | null;
          user_id: string;
        };
        Insert: {
          bucket?: string;
          created_at?: string;
          id?: string;
          mime_type?: string | null;
          path: string;
          size_bytes?: number | null;
          user_id: string;
        };
        Update: {
          bucket?: string;
          created_at?: string;
          id?: string;
          mime_type?: string | null;
          path?: string;
          size_bytes?: number | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "files_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      invitations: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          created_at: string;
          email: string;
          expires_at: string | null;
          id: string;
          invited_by: string | null;
          org_id: string;
          role: string;
          status: string;
          token_hash: string | null;
        };
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email: string;
          expires_at?: string | null;
          id?: string;
          invited_by?: string | null;
          org_id: string;
          role?: string;
          status?: string;
          token_hash?: string | null;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email?: string;
          expires_at?: string | null;
          id?: string;
          invited_by?: string | null;
          org_id?: string;
          role?: string;
          status?: string;
          token_hash?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "invitations_accepted_by_fkey";
            columns: ["accepted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invitations_invited_by_fkey";
            columns: ["invited_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invitations_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      kit_embed_origins: {
        Row: {
          created_at: string;
          module: string;
          origin: string;
        };
        Insert: {
          created_at?: string;
          module: string;
          origin: string;
        };
        Update: {
          created_at?: string;
          module?: string;
          origin?: string;
        };
        Relationships: [];
      };
      kit_permissions: {
        Row: {
          category: string;
          created_at: string;
          defaults: Json;
          description: string | null;
          key: string;
          label: string;
          levels: string[];
          module: string | null;
          partner_ok: boolean;
          sort: number;
        };
        Insert: {
          category: string;
          created_at?: string;
          defaults?: Json;
          description?: string | null;
          key: string;
          label: string;
          levels?: string[];
          module?: string | null;
          partner_ok?: boolean;
          sort?: number;
        };
        Update: {
          category?: string;
          created_at?: string;
          defaults?: Json;
          description?: string | null;
          key?: string;
          label?: string;
          levels?: string[];
          module?: string | null;
          partner_ok?: boolean;
          sort?: number;
        };
        Relationships: [];
      };
      kit_role_permissions: {
        Row: {
          customized: boolean;
          level: string;
          permission_key: string;
          role_key: string;
        };
        Insert: {
          customized?: boolean;
          level: string;
          permission_key: string;
          role_key: string;
        };
        Update: {
          customized?: boolean;
          level?: string;
          permission_key?: string;
          role_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: "kit_role_permissions_permission_key_fkey";
            columns: ["permission_key"];
            isOneToOne: false;
            referencedRelation: "kit_permissions";
            referencedColumns: ["key"];
          },
          {
            foreignKeyName: "kit_role_permissions_role_key_fkey";
            columns: ["role_key"];
            isOneToOne: false;
            referencedRelation: "kit_roles";
            referencedColumns: ["key"];
          },
        ];
      };
      kit_roles: {
        Row: {
          based_on: string | null;
          created_at: string;
          description: string | null;
          is_system: boolean;
          key: string;
          kind: string;
          label: string;
          rank: number;
          updated_at: string;
        };
        Insert: {
          based_on?: string | null;
          created_at?: string;
          description?: string | null;
          is_system?: boolean;
          key: string;
          kind: string;
          label: string;
          rank?: number;
          updated_at?: string;
        };
        Update: {
          based_on?: string | null;
          created_at?: string;
          description?: string | null;
          is_system?: boolean;
          key?: string;
          kind?: string;
          label?: string;
          rank?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "kit_roles_based_on_fkey";
            columns: ["based_on"];
            isOneToOne: false;
            referencedRelation: "kit_roles";
            referencedColumns: ["key"];
          },
        ];
      };
      kit_user_roles: {
        Row: {
          role_key: string;
          updated_at: string;
          updated_by: string | null;
          user_id: string;
        };
        Insert: {
          role_key: string;
          updated_at?: string;
          updated_by?: string | null;
          user_id: string;
        };
        Update: {
          role_key?: string;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "kit_user_roles_role_key_fkey";
            columns: ["role_key"];
            isOneToOne: false;
            referencedRelation: "kit_roles";
            referencedColumns: ["key"];
          },
          {
            foreignKeyName: "kit_user_roles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mcp_authorization_codes: {
        Row: {
          client_id: string;
          code: string;
          code_challenge: string;
          code_challenge_method: string;
          consumed_at: string | null;
          created_at: string;
          expires_at: string;
          redirect_uri: string;
          scope: string | null;
          supabase_user_id: string;
        };
        Insert: {
          client_id: string;
          code: string;
          code_challenge: string;
          code_challenge_method?: string;
          consumed_at?: string | null;
          created_at?: string;
          expires_at: string;
          redirect_uri: string;
          scope?: string | null;
          supabase_user_id: string;
        };
        Update: {
          client_id?: string;
          code?: string;
          code_challenge?: string;
          code_challenge_method?: string;
          consumed_at?: string | null;
          created_at?: string;
          expires_at?: string;
          redirect_uri?: string;
          scope?: string | null;
          supabase_user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mcp_authorization_codes_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "mcp_oauth_clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mcp_authorization_codes_supabase_user_id_fkey";
            columns: ["supabase_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mcp_oauth_clients: {
        Row: {
          client_name: string | null;
          client_secret_hash: string | null;
          created_at: string;
          grant_types: string[];
          id: string;
          redirect_uris: string[];
          scope: string | null;
          token_endpoint_auth_method: string;
        };
        Insert: {
          client_name?: string | null;
          client_secret_hash?: string | null;
          created_at?: string;
          grant_types?: string[];
          id: string;
          redirect_uris: string[];
          scope?: string | null;
          token_endpoint_auth_method?: string;
        };
        Update: {
          client_name?: string | null;
          client_secret_hash?: string | null;
          created_at?: string;
          grant_types?: string[];
          id?: string;
          redirect_uris?: string[];
          scope?: string | null;
          token_endpoint_auth_method?: string;
        };
        Relationships: [];
      };
      mcp_refresh_tokens: {
        Row: {
          client_id: string;
          created_at: string;
          expires_at: string;
          revoked_at: string | null;
          rotated_to: string | null;
          scope: string | null;
          supabase_user_id: string;
          token_hash: string;
        };
        Insert: {
          client_id: string;
          created_at?: string;
          expires_at: string;
          revoked_at?: string | null;
          rotated_to?: string | null;
          scope?: string | null;
          supabase_user_id: string;
          token_hash: string;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          expires_at?: string;
          revoked_at?: string | null;
          rotated_to?: string | null;
          scope?: string | null;
          supabase_user_id?: string;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mcp_refresh_tokens_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "mcp_oauth_clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mcp_refresh_tokens_supabase_user_id_fkey";
            columns: ["supabase_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      memberships: {
        Row: {
          created_at: string;
          id: string;
          onboarding_completed_at: string | null;
          onboarding_done: string[];
          onboarding_step: string | null;
          org_id: string;
          role: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          onboarding_completed_at?: string | null;
          onboarding_done?: string[];
          onboarding_step?: string | null;
          org_id: string;
          role?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          onboarding_completed_at?: string | null;
          onboarding_done?: string[];
          onboarding_step?: string | null;
          org_id?: string;
          role?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "memberships_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "memberships_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_billing_customer_links: {
        Row: {
          billing_email: string | null;
          created_at: string;
          provider: string;
          provider_customer_id: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          billing_email?: string | null;
          created_at?: string;
          provider: string;
          provider_customer_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          billing_email?: string | null;
          created_at?: string;
          provider?: string;
          provider_customer_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_billing_customer_links_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_billing_customers: {
        Row: {
          billing_email: string | null;
          created_at: string;
          id: string;
          provider: string;
          stripe_customer_id: string;
          user_id: string;
        };
        Insert: {
          billing_email?: string | null;
          created_at?: string;
          id?: string;
          provider?: string;
          stripe_customer_id: string;
          user_id: string;
        };
        Update: {
          billing_email?: string | null;
          created_at?: string;
          id?: string;
          provider?: string;
          stripe_customer_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_billing_customers_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_billing_managed_tags: {
        Row: {
          created_at: string;
          tag_group: string;
          tag_id: string;
          value: string;
        };
        Insert: {
          created_at?: string;
          tag_group: string;
          tag_id: string;
          value: string;
        };
        Update: {
          created_at?: string;
          tag_group?: string;
          tag_id?: string;
          value?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_billing_managed_tags_tag_id_fkey";
            columns: ["tag_id"];
            isOneToOne: true;
            referencedRelation: "tags";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_billing_org_customer_links: {
        Row: {
          billing_email: string | null;
          created_at: string;
          org_id: string;
          provider: string;
          provider_customer_id: string;
          updated_at: string;
        };
        Insert: {
          billing_email?: string | null;
          created_at?: string;
          org_id: string;
          provider: string;
          provider_customer_id: string;
          updated_at?: string;
        };
        Update: {
          billing_email?: string | null;
          created_at?: string;
          org_id?: string;
          provider?: string;
          provider_customer_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_billing_org_customer_links_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_billing_prices: {
        Row: {
          active: boolean;
          created_at: string;
          currency: string | null;
          id: string;
          interval: string | null;
          interval_count: number | null;
          metadata: Json | null;
          product_id: string | null;
          provider: string;
          type: string | null;
          unit_amount: number | null;
        };
        Insert: {
          active?: boolean;
          created_at?: string;
          currency?: string | null;
          id: string;
          interval?: string | null;
          interval_count?: number | null;
          metadata?: Json | null;
          product_id?: string | null;
          provider?: string;
          type?: string | null;
          unit_amount?: number | null;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          currency?: string | null;
          id?: string;
          interval?: string | null;
          interval_count?: number | null;
          metadata?: Json | null;
          product_id?: string | null;
          provider?: string;
          type?: string | null;
          unit_amount?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_billing_prices_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "mod_billing_products";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_billing_products: {
        Row: {
          active: boolean;
          created_at: string;
          description: string | null;
          id: string;
          image: string | null;
          metadata: Json | null;
          name: string | null;
          provider: string;
        };
        Insert: {
          active?: boolean;
          created_at?: string;
          description?: string | null;
          id: string;
          image?: string | null;
          metadata?: Json | null;
          name?: string | null;
          provider?: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          description?: string | null;
          id?: string;
          image?: string | null;
          metadata?: Json | null;
          name?: string | null;
          provider?: string;
        };
        Relationships: [];
      };
      mod_billing_subscriptions: {
        Row: {
          cancel_at_period_end: boolean;
          created_at: string;
          current_period_end: string | null;
          entitlement: string;
          environment: string | null;
          granted_by: string | null;
          id: string;
          kind: string;
          note: string | null;
          org_id: string | null;
          plan_id: string | null;
          price_id: string | null;
          provider: string;
          provider_event_at: string | null;
          quantity: number | null;
          status: string | null;
          store: string;
          stripe_event_at: string | null;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          cancel_at_period_end?: boolean;
          created_at?: string;
          current_period_end?: string | null;
          entitlement?: string;
          environment?: string | null;
          granted_by?: string | null;
          id: string;
          kind?: string;
          note?: string | null;
          org_id?: string | null;
          plan_id?: string | null;
          price_id?: string | null;
          provider?: string;
          provider_event_at?: string | null;
          quantity?: number | null;
          status?: string | null;
          store?: string;
          stripe_event_at?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          cancel_at_period_end?: boolean;
          created_at?: string;
          current_period_end?: string | null;
          entitlement?: string;
          environment?: string | null;
          granted_by?: string | null;
          id?: string;
          kind?: string;
          note?: string | null;
          org_id?: string | null;
          plan_id?: string | null;
          price_id?: string | null;
          provider?: string;
          provider_event_at?: string | null;
          quantity?: number | null;
          status?: string | null;
          store?: string;
          stripe_event_at?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_billing_subscriptions_granted_by_fkey";
            columns: ["granted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_billing_subscriptions_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_billing_subscriptions_price_id_fkey";
            columns: ["price_id"];
            isOneToOne: false;
            referencedRelation: "mod_billing_prices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_billing_subscriptions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_billing_webhook_events: {
        Row: {
          claimed_at: string | null;
          id: string;
          provider: string;
          received_at: string;
          status: string;
          type: string;
        };
        Insert: {
          claimed_at?: string | null;
          id: string;
          provider?: string;
          received_at?: string;
          status?: string;
          type: string;
        };
        Update: {
          claimed_at?: string | null;
          id?: string;
          provider?: string;
          received_at?: string;
          status?: string;
          type?: string;
        };
        Relationships: [];
      };
      mod_chat_channel_contacts: {
        Row: {
          channel: string;
          contact_key: string;
          created_at: string;
          display_name: string | null;
          opted_out: boolean;
          user_id: string | null;
        };
        Insert: {
          channel: string;
          contact_key: string;
          created_at?: string;
          display_name?: string | null;
          opted_out?: boolean;
          user_id?: string | null;
        };
        Update: {
          channel?: string;
          contact_key?: string;
          created_at?: string;
          display_name?: string | null;
          opted_out?: boolean;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_chat_channel_contacts_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_chat_content_chunks: {
        Row: {
          access_level: string;
          chunk_index: number;
          collection: string;
          content: string;
          doc_id: string;
          embedding: string;
          id: string;
          indexed_at: string;
          source_updated_at: string | null;
          title: string;
          url: string | null;
        };
        Insert: {
          access_level?: string;
          chunk_index: number;
          collection: string;
          content: string;
          doc_id: string;
          embedding: string;
          id?: string;
          indexed_at?: string;
          source_updated_at?: string | null;
          title?: string;
          url?: string | null;
        };
        Update: {
          access_level?: string;
          chunk_index?: number;
          collection?: string;
          content?: string;
          doc_id?: string;
          embedding?: string;
          id?: string;
          indexed_at?: string;
          source_updated_at?: string | null;
          title?: string;
          url?: string | null;
        };
        Relationships: [];
      };
      mod_chat_documents: {
        Row: {
          content: string | null;
          created_at: string;
          id: string;
          kind: string;
          title: string;
          user_id: string;
        };
        Insert: {
          content?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          title: string;
          user_id: string;
        };
        Update: {
          content?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_chat_documents_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_chat_messages: {
        Row: {
          attachments: Json;
          content: string;
          created_at: string;
          id: string;
          parts: Json | null;
          role: string;
          thread_id: string;
          token_usage: Json | null;
        };
        Insert: {
          attachments?: Json;
          content?: string;
          created_at?: string;
          id?: string;
          parts?: Json | null;
          role: string;
          thread_id: string;
          token_usage?: Json | null;
        };
        Update: {
          attachments?: Json;
          content?: string;
          created_at?: string;
          id?: string;
          parts?: Json | null;
          role?: string;
          thread_id?: string;
          token_usage?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_chat_messages_thread_id_fkey";
            columns: ["thread_id"];
            isOneToOne: false;
            referencedRelation: "mod_chat_threads";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_chat_outbound_counters: {
        Row: {
          count: number;
          day: string;
          sender: string;
        };
        Insert: {
          count?: number;
          day: string;
          sender: string;
        };
        Update: {
          count?: number;
          day?: string;
          sender?: string;
        };
        Relationships: [];
      };
      mod_chat_paywall_events: {
        Row: {
          created_at: string;
          detail: string | null;
          id: string;
          kind: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          detail?: string | null;
          id?: string;
          kind: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          detail?: string | null;
          id?: string;
          kind?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_chat_paywall_events_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_chat_processed_inbound: {
        Row: {
          channel: string;
          message_handle: string;
          received_at: string;
        };
        Insert: {
          channel: string;
          message_handle: string;
          received_at?: string;
        };
        Update: {
          channel?: string;
          message_handle?: string;
          received_at?: string;
        };
        Relationships: [];
      };
      mod_chat_suggestions: {
        Row: {
          created_at: string;
          description: string | null;
          document_created_at: string;
          document_id: string;
          id: string;
          is_resolved: boolean;
          original_text: string;
          suggested_text: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          document_created_at: string;
          document_id: string;
          id?: string;
          is_resolved?: boolean;
          original_text: string;
          suggested_text: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          document_created_at?: string;
          document_id?: string;
          id?: string;
          is_resolved?: boolean;
          original_text?: string;
          suggested_text?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_chat_suggestions_document_id_document_created_at_fkey";
            columns: ["document_id", "document_created_at"];
            isOneToOne: false;
            referencedRelation: "mod_chat_documents";
            referencedColumns: ["id", "created_at"];
          },
          {
            foreignKeyName: "mod_chat_suggestions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_chat_threads: {
        Row: {
          active_skill_slug: string | null;
          active_skill_turns_remaining: number;
          channel: string;
          channel_thread_key: string | null;
          contact_key: string | null;
          created_at: string;
          id: string;
          last_context: Json | null;
          title: string | null;
          updated_at: string;
          user_id: string | null;
          visibility: string;
        };
        Insert: {
          active_skill_slug?: string | null;
          active_skill_turns_remaining?: number;
          channel?: string;
          channel_thread_key?: string | null;
          contact_key?: string | null;
          created_at?: string;
          id?: string;
          last_context?: Json | null;
          title?: string | null;
          updated_at?: string;
          user_id?: string | null;
          visibility?: string;
        };
        Update: {
          active_skill_slug?: string | null;
          active_skill_turns_remaining?: number;
          channel?: string;
          channel_thread_key?: string | null;
          contact_key?: string | null;
          created_at?: string;
          id?: string;
          last_context?: Json | null;
          title?: string | null;
          updated_at?: string;
          user_id?: string | null;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_chat_threads_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_chat_votes: {
        Row: {
          is_upvoted: boolean;
          message_id: string;
          thread_id: string;
        };
        Insert: {
          is_upvoted: boolean;
          message_id: string;
          thread_id: string;
        };
        Update: {
          is_upvoted?: boolean;
          message_id?: string;
          thread_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_chat_votes_message_id_fkey";
            columns: ["message_id"];
            isOneToOne: false;
            referencedRelation: "mod_chat_messages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_chat_votes_thread_id_fkey";
            columns: ["thread_id"];
            isOneToOne: false;
            referencedRelation: "mod_chat_threads";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_client_portal_accounts: {
        Row: {
          account_id: string;
          enabled: boolean;
          enabled_at: string;
          enabled_by: string | null;
          scope_id: string;
          updated_at: string;
          visibility: string | null;
        };
        Insert: {
          account_id: string;
          enabled?: boolean;
          enabled_at?: string;
          enabled_by?: string | null;
          scope_id: string;
          updated_at?: string;
          visibility?: string | null;
        };
        Update: {
          account_id?: string;
          enabled?: boolean;
          enabled_at?: string;
          enabled_by?: string | null;
          scope_id?: string;
          updated_at?: string;
          visibility?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_client_portal_accounts_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: true;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_accounts_enabled_by_fkey";
            columns: ["enabled_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_accounts_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
        ];
      };
      mod_client_portal_attachments: {
        Row: {
          account_id: string | null;
          contact_id: string | null;
          created_at: string;
          file_name: string;
          id: string;
          is_internal: boolean;
          mime_type: string;
          owner_id: string;
          owner_type: string;
          path: string;
          scope_id: string;
          size_bytes: number;
          uploaded_by: string | null;
        };
        Insert: {
          account_id?: string | null;
          contact_id?: string | null;
          created_at?: string;
          file_name: string;
          id?: string;
          is_internal?: boolean;
          mime_type: string;
          owner_id: string;
          owner_type: string;
          path: string;
          scope_id: string;
          size_bytes: number;
          uploaded_by?: string | null;
        };
        Update: {
          account_id?: string | null;
          contact_id?: string | null;
          created_at?: string;
          file_name?: string;
          id?: string;
          is_internal?: boolean;
          mime_type?: string;
          owner_id?: string;
          owner_type?: string;
          path?: string;
          scope_id?: string;
          size_bytes?: number;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_client_portal_attachments_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_attachments_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_attachments_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_client_portal_attachments_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_client_portal_connection_secrets: {
        Row: {
          connection_id: string;
          key_version: number;
          secret_enc: string;
          updated_at: string;
        };
        Insert: {
          connection_id: string;
          key_version?: number;
          secret_enc: string;
          updated_at?: string;
        };
        Update: {
          connection_id?: string;
          key_version?: number;
          secret_enc?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_client_portal_connection_secrets_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: true;
            referencedRelation: "mod_client_portal_connections";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_client_portal_connections: {
        Row: {
          config: Json;
          created_at: string;
          created_by: string | null;
          cursor: Json | null;
          direction: string;
          id: string;
          label: string;
          last_error: string | null;
          last_synced_at: string | null;
          provider: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          config?: Json;
          created_at?: string;
          created_by?: string | null;
          cursor?: Json | null;
          direction?: string;
          id?: string;
          label: string;
          last_error?: string | null;
          last_synced_at?: string | null;
          provider: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          config?: Json;
          created_at?: string;
          created_by?: string | null;
          cursor?: Json | null;
          direction?: string;
          id?: string;
          label?: string;
          last_error?: string | null;
          last_synced_at?: string | null;
          provider?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_client_portal_connections_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_connections_provider_fkey";
            columns: ["provider"];
            isOneToOne: false;
            referencedRelation: "mod_client_portal_providers";
            referencedColumns: ["slug"];
          },
        ];
      };
      mod_client_portal_contacts: {
        Row: {
          activated_at: string | null;
          contact_id: string;
          invited_at: string;
          invited_by: string | null;
          last_seen_at: string | null;
          scope_id: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          activated_at?: string | null;
          contact_id: string;
          invited_at?: string;
          invited_by?: string | null;
          last_seen_at?: string | null;
          scope_id: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          activated_at?: string | null;
          contact_id?: string;
          invited_at?: string;
          invited_by?: string | null;
          last_seen_at?: string | null;
          scope_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_client_portal_contacts_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: true;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_contacts_invited_by_fkey";
            columns: ["invited_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_contacts_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
        ];
      };
      mod_client_portal_external_links: {
        Row: {
          connection_id: string;
          external_id: string;
          external_url: string | null;
          external_version: string | null;
          id: string;
          last_synced_at: string;
          local_id: string;
          local_kind: string;
        };
        Insert: {
          connection_id: string;
          external_id: string;
          external_url?: string | null;
          external_version?: string | null;
          id?: string;
          last_synced_at?: string;
          local_id: string;
          local_kind: string;
        };
        Update: {
          connection_id?: string;
          external_id?: string;
          external_url?: string | null;
          external_version?: string | null;
          id?: string;
          last_synced_at?: string;
          local_id?: string;
          local_kind?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_client_portal_external_links_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: false;
            referencedRelation: "mod_client_portal_connections";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_client_portal_form_routes: {
        Row: {
          action: string;
          case_priority: string | null;
          case_type: string | null;
          description: string | null;
          form_id: string;
          opportunity_stage: string | null;
          show_in_portal: boolean;
          sort_order: number;
          title: string | null;
          updated_at: string;
        };
        Insert: {
          action?: string;
          case_priority?: string | null;
          case_type?: string | null;
          description?: string | null;
          form_id: string;
          opportunity_stage?: string | null;
          show_in_portal?: boolean;
          sort_order?: number;
          title?: string | null;
          updated_at?: string;
        };
        Update: {
          action?: string;
          case_priority?: string | null;
          case_type?: string | null;
          description?: string | null;
          form_id?: string;
          opportunity_stage?: string | null;
          show_in_portal?: boolean;
          sort_order?: number;
          title?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      mod_client_portal_inbound_emails: {
        Row: {
          from_address: string | null;
          id: string;
          message_id: string;
          provider: string;
          reason: string | null;
          received_at: string;
          routed_id: string | null;
          routed_kind: string | null;
          status: string;
          subject: string | null;
          to_addresses: string[];
        };
        Insert: {
          from_address?: string | null;
          id?: string;
          message_id: string;
          provider: string;
          reason?: string | null;
          received_at?: string;
          routed_id?: string | null;
          routed_kind?: string | null;
          status: string;
          subject?: string | null;
          to_addresses?: string[];
        };
        Update: {
          from_address?: string | null;
          id?: string;
          message_id?: string;
          provider?: string;
          reason?: string | null;
          received_at?: string;
          routed_id?: string | null;
          routed_kind?: string | null;
          status?: string;
          subject?: string | null;
          to_addresses?: string[];
        };
        Relationships: [];
      };
      mod_client_portal_messages: {
        Row: {
          author_id: string | null;
          author_kind: string;
          body: string;
          channel: string;
          created_at: string;
          deleted_at: string | null;
          edited_at: string | null;
          id: string;
          is_internal: boolean;
          message_identifier: string | null;
          thread_id: string;
        };
        Insert: {
          author_id?: string | null;
          author_kind?: string;
          body: string;
          channel?: string;
          created_at?: string;
          deleted_at?: string | null;
          edited_at?: string | null;
          id?: string;
          is_internal?: boolean;
          message_identifier?: string | null;
          thread_id: string;
        };
        Update: {
          author_id?: string | null;
          author_kind?: string;
          body?: string;
          channel?: string;
          created_at?: string;
          deleted_at?: string | null;
          edited_at?: string | null;
          id?: string;
          is_internal?: boolean;
          message_identifier?: string | null;
          thread_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_client_portal_messages_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_messages_thread_id_fkey";
            columns: ["thread_id"];
            isOneToOne: false;
            referencedRelation: "mod_client_portal_threads";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_client_portal_providers: {
        Row: {
          created_at: string;
          description: string | null;
          icon: string | null;
          kinds: string[];
          name: string;
          settings_href: string | null;
          slug: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          icon?: string | null;
          kinds?: string[];
          name: string;
          settings_href?: string | null;
          slug: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          icon?: string | null;
          kinds?: string[];
          name?: string;
          settings_href?: string | null;
          slug?: string;
        };
        Relationships: [];
      };
      mod_client_portal_quote_lines: {
        Row: {
          amount: number | null;
          description: string;
          id: string;
          position: number;
          quantity: number;
          quote_id: string;
          unit_price: number;
        };
        Insert: {
          amount?: number | null;
          description: string;
          id?: string;
          position?: number;
          quantity?: number;
          quote_id: string;
          unit_price?: number;
        };
        Update: {
          amount?: number | null;
          description?: string;
          id?: string;
          position?: number;
          quantity?: number;
          quote_id?: string;
          unit_price?: number;
        };
        Relationships: [
          {
            foreignKeyName: "mod_client_portal_quote_lines_quote_id_fkey";
            columns: ["quote_id"];
            isOneToOne: false;
            referencedRelation: "mod_client_portal_quotes";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_client_portal_quotes: {
        Row: {
          accepted_by_name: string | null;
          account_id: string | null;
          contact_id: string;
          created_at: string;
          created_by: string | null;
          currency: string;
          decline_reason: string | null;
          discount: number;
          id: string;
          notes: string | null;
          number: string;
          opportunity_id: string | null;
          responded_at: string | null;
          scope_id: string;
          sent_at: string | null;
          status: string;
          subtotal: number;
          tax_rate: number;
          terms: string | null;
          title: string;
          total: number;
          updated_at: string;
          valid_until: string | null;
        };
        Insert: {
          accepted_by_name?: string | null;
          account_id?: string | null;
          contact_id: string;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          decline_reason?: string | null;
          discount?: number;
          id?: string;
          notes?: string | null;
          number?: string;
          opportunity_id?: string | null;
          responded_at?: string | null;
          scope_id: string;
          sent_at?: string | null;
          status?: string;
          subtotal?: number;
          tax_rate?: number;
          terms?: string | null;
          title: string;
          total?: number;
          updated_at?: string;
          valid_until?: string | null;
        };
        Update: {
          accepted_by_name?: string | null;
          account_id?: string | null;
          contact_id?: string;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          decline_reason?: string | null;
          discount?: number;
          id?: string;
          notes?: string | null;
          number?: string;
          opportunity_id?: string | null;
          responded_at?: string | null;
          scope_id?: string;
          sent_at?: string | null;
          status?: string;
          subtotal?: number;
          tax_rate?: number;
          terms?: string | null;
          title?: string;
          total?: number;
          updated_at?: string;
          valid_until?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_client_portal_quotes_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_quotes_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_quotes_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_quotes_opportunity_id_fkey";
            columns: ["opportunity_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_opportunities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_quotes_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
        ];
      };
      mod_client_portal_reads: {
        Row: {
          last_read_at: string;
          thread_id: string;
          user_id: string;
        };
        Insert: {
          last_read_at?: string;
          thread_id: string;
          user_id: string;
        };
        Update: {
          last_read_at?: string;
          thread_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_client_portal_reads_thread_id_fkey";
            columns: ["thread_id"];
            isOneToOne: false;
            referencedRelation: "mod_client_portal_threads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_reads_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_client_portal_site: {
        Row: {
          access: string;
          assign_round_robin: boolean;
          client_priorities: string[];
          client_types: string[];
          default_visibility: string;
          email_to_case: boolean;
          forms_enabled: boolean;
          id: boolean;
          inbound_domain: string | null;
          messaging_enabled: boolean;
          quote_accept_stage: string;
          quote_currency: string;
          quote_terms: string | null;
          quote_valid_days: number;
          quotes_enabled: boolean;
          reopen_on_reply: boolean;
          reply_by_email: boolean;
          reply_local: string;
          reply_status: string;
          status_labels: Json;
          tenancy: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          access?: string;
          assign_round_robin?: boolean;
          client_priorities?: string[];
          client_types?: string[];
          default_visibility?: string;
          email_to_case?: boolean;
          forms_enabled?: boolean;
          id?: boolean;
          inbound_domain?: string | null;
          messaging_enabled?: boolean;
          quote_accept_stage?: string;
          quote_currency?: string;
          quote_terms?: string | null;
          quote_valid_days?: number;
          quotes_enabled?: boolean;
          reopen_on_reply?: boolean;
          reply_by_email?: boolean;
          reply_local?: string;
          reply_status?: string;
          status_labels?: Json;
          tenancy?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          access?: string;
          assign_round_robin?: boolean;
          client_priorities?: string[];
          client_types?: string[];
          default_visibility?: string;
          email_to_case?: boolean;
          forms_enabled?: boolean;
          id?: boolean;
          inbound_domain?: string | null;
          messaging_enabled?: boolean;
          quote_accept_stage?: string;
          quote_currency?: string;
          quote_terms?: string | null;
          quote_valid_days?: number;
          quotes_enabled?: boolean;
          reopen_on_reply?: boolean;
          reply_by_email?: boolean;
          reply_local?: string;
          reply_status?: string;
          status_labels?: Json;
          tenancy?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_client_portal_site_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_client_portal_site_secrets: {
        Row: {
          created_at: string;
          id: boolean;
          reply_key: string;
        };
        Insert: {
          created_at?: string;
          id?: boolean;
          reply_key?: string;
        };
        Update: {
          created_at?: string;
          id?: boolean;
          reply_key?: string;
        };
        Relationships: [];
      };
      mod_client_portal_sync_inbound: {
        Row: {
          connection_id: string;
          event_key: string;
          received_at: string;
        };
        Insert: {
          connection_id: string;
          event_key: string;
          received_at?: string;
        };
        Update: {
          connection_id?: string;
          event_key?: string;
          received_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_client_portal_sync_inbound_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: false;
            referencedRelation: "mod_client_portal_connections";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_client_portal_sync_outbox: {
        Row: {
          attempts: number;
          changed_at: string;
          changed_fields: string[];
          claimed_until: string | null;
          connection_id: string;
          id: number;
          last_error: string | null;
          local_id: string;
          local_kind: string;
          op: string;
          processed_at: string | null;
        };
        Insert: {
          attempts?: number;
          changed_at?: string;
          changed_fields?: string[];
          claimed_until?: string | null;
          connection_id: string;
          id?: never;
          last_error?: string | null;
          local_id: string;
          local_kind: string;
          op: string;
          processed_at?: string | null;
        };
        Update: {
          attempts?: number;
          changed_at?: string;
          changed_fields?: string[];
          claimed_until?: string | null;
          connection_id?: string;
          id?: never;
          last_error?: string | null;
          local_id?: string;
          local_kind?: string;
          op?: string;
          processed_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_client_portal_sync_outbox_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: false;
            referencedRelation: "mod_client_portal_connections";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_client_portal_sync_runs: {
        Row: {
          connection_id: string;
          counts: Json;
          direction: string;
          error: string | null;
          finished_at: string | null;
          id: string;
          started_at: string;
          status: string;
        };
        Insert: {
          connection_id: string;
          counts?: Json;
          direction: string;
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          started_at?: string;
          status: string;
        };
        Update: {
          connection_id?: string;
          counts?: Json;
          direction?: string;
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          started_at?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_client_portal_sync_runs_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: false;
            referencedRelation: "mod_client_portal_connections";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_client_portal_threads: {
        Row: {
          account_id: string | null;
          assigned_to: string | null;
          case_id: string | null;
          contact_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          last_message_at: string;
          last_message_kind: string | null;
          last_message_preview: string | null;
          opportunity_id: string | null;
          scope_id: string;
          status: string;
          subject: string;
          updated_at: string;
        };
        Insert: {
          account_id?: string | null;
          assigned_to?: string | null;
          case_id?: string | null;
          contact_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          last_message_at?: string;
          last_message_kind?: string | null;
          last_message_preview?: string | null;
          opportunity_id?: string | null;
          scope_id: string;
          status?: string;
          subject: string;
          updated_at?: string;
        };
        Update: {
          account_id?: string | null;
          assigned_to?: string | null;
          case_id?: string | null;
          contact_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          last_message_at?: string;
          last_message_kind?: string | null;
          last_message_preview?: string | null;
          opportunity_id?: string | null;
          scope_id?: string;
          status?: string;
          subject?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_client_portal_threads_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_threads_assigned_to_fkey";
            columns: ["assigned_to"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_threads_case_id_fkey";
            columns: ["case_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_cases";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_threads_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_threads_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_threads_opportunity_id_fkey";
            columns: ["opportunity_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_opportunities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_client_portal_threads_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
        ];
      };
      mod_crm_accounts: {
        Row: {
          account_number: string | null;
          account_source: string | null;
          annual_revenue: number | null;
          billing_city: string | null;
          billing_country: string | null;
          billing_mrr: number | null;
          billing_plan: string | null;
          billing_postal_code: string | null;
          billing_since: string | null;
          billing_state: string | null;
          billing_status: string | null;
          billing_street: string | null;
          created_at: string;
          created_by: string | null;
          custom_fields: Json;
          deleted_at: string | null;
          description: string | null;
          fax: string | null;
          hs_domain: string | null;
          hs_lastmodifieddate: string | null;
          hs_lifecycle_stage: string | null;
          hs_object_id: string | null;
          hs_properties: Json;
          id: string;
          industry: string | null;
          is_person_account: boolean;
          is_sample: boolean;
          linked_org_id: string | null;
          name: string;
          number_of_employees: number | null;
          org_id: string | null;
          owner_id: string | null;
          ownership: string | null;
          parent_id: string | null;
          person_contact_id: string | null;
          phone: string | null;
          rating: string | null;
          scope_id: string;
          sf_id: string | null;
          sf_system_modstamp: string | null;
          shipping_city: string | null;
          shipping_country: string | null;
          shipping_postal_code: string | null;
          shipping_state: string | null;
          shipping_street: string | null;
          sic: string | null;
          sic_desc: string | null;
          site: string | null;
          sync_locked_fields: string[];
          ticker_symbol: string | null;
          type: string | null;
          updated_at: string;
          updated_by: string | null;
          user_id: string | null;
          website: string | null;
        };
        Insert: {
          account_number?: string | null;
          account_source?: string | null;
          annual_revenue?: number | null;
          billing_city?: string | null;
          billing_country?: string | null;
          billing_mrr?: number | null;
          billing_plan?: string | null;
          billing_postal_code?: string | null;
          billing_since?: string | null;
          billing_state?: string | null;
          billing_status?: string | null;
          billing_street?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          description?: string | null;
          fax?: string | null;
          hs_domain?: string | null;
          hs_lastmodifieddate?: string | null;
          hs_lifecycle_stage?: string | null;
          hs_object_id?: string | null;
          hs_properties?: Json;
          id?: string;
          industry?: string | null;
          is_person_account?: boolean;
          is_sample?: boolean;
          linked_org_id?: string | null;
          name: string;
          number_of_employees?: number | null;
          org_id?: string | null;
          owner_id?: string | null;
          ownership?: string | null;
          parent_id?: string | null;
          person_contact_id?: string | null;
          phone?: string | null;
          rating?: string | null;
          scope_id: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          shipping_city?: string | null;
          shipping_country?: string | null;
          shipping_postal_code?: string | null;
          shipping_state?: string | null;
          shipping_street?: string | null;
          sic?: string | null;
          sic_desc?: string | null;
          site?: string | null;
          sync_locked_fields?: string[];
          ticker_symbol?: string | null;
          type?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
          website?: string | null;
        };
        Update: {
          account_number?: string | null;
          account_source?: string | null;
          annual_revenue?: number | null;
          billing_city?: string | null;
          billing_country?: string | null;
          billing_mrr?: number | null;
          billing_plan?: string | null;
          billing_postal_code?: string | null;
          billing_since?: string | null;
          billing_state?: string | null;
          billing_status?: string | null;
          billing_street?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          description?: string | null;
          fax?: string | null;
          hs_domain?: string | null;
          hs_lastmodifieddate?: string | null;
          hs_lifecycle_stage?: string | null;
          hs_object_id?: string | null;
          hs_properties?: Json;
          id?: string;
          industry?: string | null;
          is_person_account?: boolean;
          is_sample?: boolean;
          linked_org_id?: string | null;
          name?: string;
          number_of_employees?: number | null;
          org_id?: string | null;
          owner_id?: string | null;
          ownership?: string | null;
          parent_id?: string | null;
          person_contact_id?: string | null;
          phone?: string | null;
          rating?: string | null;
          scope_id?: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          shipping_city?: string | null;
          shipping_country?: string | null;
          shipping_postal_code?: string | null;
          shipping_state?: string | null;
          shipping_street?: string | null;
          sic?: string | null;
          sic_desc?: string | null;
          site?: string | null;
          sync_locked_fields?: string[];
          ticker_symbol?: string | null;
          type?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
          website?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_accounts_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_accounts_linked_org_id_fkey";
            columns: ["linked_org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_accounts_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_accounts_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_accounts_person_contact_fk";
            columns: ["scope_id", "person_contact_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_accounts_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_accounts_scope_id_parent_id_fkey";
            columns: ["scope_id", "parent_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_accounts_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_accounts_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_activity_events: {
        Row: {
          account_id: string | null;
          body: string | null;
          case_id: string | null;
          contact_id: string | null;
          data: Json;
          id: string;
          kind: string;
          lead_id: string | null;
          occurred_at: string;
          opportunity_id: string | null;
          org_id: string | null;
          scope_id: string;
          source: string;
          source_id: string;
          title: string;
          url: string | null;
          user_id: string | null;
        };
        Insert: {
          account_id?: string | null;
          body?: string | null;
          case_id?: string | null;
          contact_id?: string | null;
          data?: Json;
          id?: string;
          kind: string;
          lead_id?: string | null;
          occurred_at?: string;
          opportunity_id?: string | null;
          org_id?: string | null;
          scope_id: string;
          source: string;
          source_id: string;
          title: string;
          url?: string | null;
          user_id?: string | null;
        };
        Update: {
          account_id?: string | null;
          body?: string | null;
          case_id?: string | null;
          contact_id?: string | null;
          data?: Json;
          id?: string;
          kind?: string;
          lead_id?: string | null;
          occurred_at?: string;
          opportunity_id?: string | null;
          org_id?: string | null;
          scope_id?: string;
          source?: string;
          source_id?: string;
          title?: string;
          url?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_activity_events_case_fk";
            columns: ["scope_id", "case_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_cases";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_activity_events_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_activity_events_scope_id_account_id_fkey";
            columns: ["scope_id", "account_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_activity_events_scope_id_contact_id_fkey";
            columns: ["scope_id", "contact_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_activity_events_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_activity_events_scope_id_lead_id_fkey";
            columns: ["scope_id", "lead_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_leads";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_activity_events_scope_id_opportunity_id_fkey";
            columns: ["scope_id", "opportunity_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_opportunities";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_activity_events_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_activity_relations: {
        Row: {
          activity_id: string;
          activity_type: string;
          created_at: string;
          id: string;
          org_id: string | null;
          record_id: string;
          record_object: string;
          scope_id: string;
          user_id: string | null;
        };
        Insert: {
          activity_id: string;
          activity_type: string;
          created_at?: string;
          id?: string;
          org_id?: string | null;
          record_id: string;
          record_object: string;
          scope_id: string;
          user_id?: string | null;
        };
        Update: {
          activity_id?: string;
          activity_type?: string;
          created_at?: string;
          id?: string;
          org_id?: string | null;
          record_id?: string;
          record_object?: string;
          scope_id?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_activity_relations_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_activity_relations_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_activity_relations_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_api_keys: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          key_hash: string;
          last_used_at: string | null;
          name: string;
          org_id: string | null;
          prefix: string;
          revoked_at: string | null;
          scope_id: string;
          scopes: Json;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          key_hash: string;
          last_used_at?: string | null;
          name: string;
          org_id?: string | null;
          prefix: string;
          revoked_at?: string | null;
          scope_id: string;
          scopes?: Json;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          key_hash?: string;
          last_used_at?: string | null;
          name?: string;
          org_id?: string | null;
          prefix?: string;
          revoked_at?: string | null;
          scope_id?: string;
          scopes?: Json;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_api_keys_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_api_keys_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_api_keys_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_api_keys_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_associations: {
        Row: {
          created_at: string;
          created_by: string | null;
          from_id: string;
          from_object: string;
          id: string;
          is_primary: boolean;
          label: string;
          org_id: string | null;
          scope_id: string;
          source: string;
          to_id: string;
          to_object: string;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          from_id: string;
          from_object: string;
          id?: string;
          is_primary?: boolean;
          label?: string;
          org_id?: string | null;
          scope_id: string;
          source?: string;
          to_id: string;
          to_object: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          from_id?: string;
          from_object?: string;
          id?: string;
          is_primary?: boolean;
          label?: string;
          org_id?: string | null;
          scope_id?: string;
          source?: string;
          to_id?: string;
          to_object?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_associations_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_associations_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_associations_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_associations_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_audit_log: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          details: Json;
          id: string;
          object: string | null;
          org_id: string | null;
          record_id: string | null;
          scope_id: string;
          user_id: string | null;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          details?: Json;
          id?: string;
          object?: string | null;
          org_id?: string | null;
          record_id?: string | null;
          scope_id: string;
          user_id?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          details?: Json;
          id?: string;
          object?: string | null;
          org_id?: string | null;
          record_id?: string | null;
          scope_id?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_audit_log_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_audit_log_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_audit_log_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_audit_log_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_case_comments: {
        Row: {
          case_id: string;
          comment_body: string;
          created_at: string;
          created_by: string | null;
          deleted_at: string | null;
          hs_object_id: string | null;
          id: string;
          is_published: boolean;
          org_id: string | null;
          origin: string;
          scope_id: string;
          sf_id: string | null;
          updated_at: string;
          updated_by: string | null;
          user_id: string | null;
        };
        Insert: {
          case_id: string;
          comment_body: string;
          created_at?: string;
          created_by?: string | null;
          deleted_at?: string | null;
          hs_object_id?: string | null;
          id?: string;
          is_published?: boolean;
          org_id?: string | null;
          origin?: string;
          scope_id: string;
          sf_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
        };
        Update: {
          case_id?: string;
          comment_body?: string;
          created_at?: string;
          created_by?: string | null;
          deleted_at?: string | null;
          hs_object_id?: string | null;
          id?: string;
          is_published?: boolean;
          org_id?: string | null;
          origin?: string;
          scope_id?: string;
          sf_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_case_comments_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_case_comments_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_case_comments_scope_id_case_id_fkey";
            columns: ["scope_id", "case_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_cases";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_case_comments_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_case_comments_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_case_comments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_cases: {
        Row: {
          account_id: string | null;
          case_number: string;
          closed_date: string | null;
          contact_id: string | null;
          created_at: string;
          created_by: string | null;
          custom_fields: Json;
          deleted_at: string | null;
          description: string | null;
          hs_lastmodifieddate: string | null;
          hs_object_id: string | null;
          hs_pipeline: string | null;
          hs_pipeline_stage: string | null;
          hs_properties: Json;
          id: string;
          is_closed: boolean;
          is_closed_on_create: boolean;
          is_escalated: boolean;
          is_sample: boolean;
          labels: string[];
          opportunity_id: string | null;
          org_id: string | null;
          origin: string | null;
          owner_id: string | null;
          parent_id: string | null;
          priority: string | null;
          reason: string | null;
          scope_id: string;
          sf_id: string | null;
          sf_system_modstamp: string | null;
          status: string;
          subject: string | null;
          supplied_company: string | null;
          supplied_email: string | null;
          supplied_name: string | null;
          supplied_phone: string | null;
          type: string | null;
          updated_at: string;
          updated_by: string | null;
          user_id: string | null;
        };
        Insert: {
          account_id?: string | null;
          case_number?: string;
          closed_date?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          description?: string | null;
          hs_lastmodifieddate?: string | null;
          hs_object_id?: string | null;
          hs_pipeline?: string | null;
          hs_pipeline_stage?: string | null;
          hs_properties?: Json;
          id?: string;
          is_closed?: boolean;
          is_closed_on_create?: boolean;
          is_escalated?: boolean;
          is_sample?: boolean;
          labels?: string[];
          opportunity_id?: string | null;
          org_id?: string | null;
          origin?: string | null;
          owner_id?: string | null;
          parent_id?: string | null;
          priority?: string | null;
          reason?: string | null;
          scope_id: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          status?: string;
          subject?: string | null;
          supplied_company?: string | null;
          supplied_email?: string | null;
          supplied_name?: string | null;
          supplied_phone?: string | null;
          type?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
        };
        Update: {
          account_id?: string | null;
          case_number?: string;
          closed_date?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          description?: string | null;
          hs_lastmodifieddate?: string | null;
          hs_object_id?: string | null;
          hs_pipeline?: string | null;
          hs_pipeline_stage?: string | null;
          hs_properties?: Json;
          id?: string;
          is_closed?: boolean;
          is_closed_on_create?: boolean;
          is_escalated?: boolean;
          is_sample?: boolean;
          labels?: string[];
          opportunity_id?: string | null;
          org_id?: string | null;
          origin?: string | null;
          owner_id?: string | null;
          parent_id?: string | null;
          priority?: string | null;
          reason?: string | null;
          scope_id?: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          status?: string;
          subject?: string | null;
          supplied_company?: string | null;
          supplied_email?: string | null;
          supplied_name?: string | null;
          supplied_phone?: string | null;
          type?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_cases_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_cases_opportunity_fk";
            columns: ["scope_id", "opportunity_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_opportunities";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_cases_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_cases_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_cases_parent_fk";
            columns: ["scope_id", "parent_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_cases";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_cases_scope_id_account_id_fkey";
            columns: ["scope_id", "account_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_cases_scope_id_contact_id_fkey";
            columns: ["scope_id", "contact_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_cases_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_cases_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_cases_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_connectors: {
        Row: {
          created_at: string;
          description: string | null;
          icon: string | null;
          name: string;
          settings_href: string | null;
          slug: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          icon?: string | null;
          name: string;
          settings_href?: string | null;
          slug: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          icon?: string | null;
          name?: string;
          settings_href?: string | null;
          slug?: string;
        };
        Relationships: [];
      };
      mod_crm_contacts: {
        Row: {
          account_deleted: boolean;
          account_id: string | null;
          assistant_name: string | null;
          assistant_phone: string | null;
          billing_mrr: number | null;
          billing_plan: string | null;
          billing_since: string | null;
          billing_status: string | null;
          birthdate: string | null;
          created_at: string;
          created_by: string | null;
          custom_fields: Json;
          deleted_at: string | null;
          department: string | null;
          description: string | null;
          do_not_call: boolean;
          email: string | null;
          email_bounced_date: string | null;
          email_bounced_reason: string | null;
          fax: string | null;
          first_name: string | null;
          gender_identity: string | null;
          has_opted_out_of_email: boolean;
          has_opted_out_of_fax: boolean;
          home_phone: string | null;
          hs_lastmodifieddate: string | null;
          hs_lead_status: string | null;
          hs_lifecycle_stage: string | null;
          hs_object_id: string | null;
          hs_properties: Json;
          id: string;
          is_sample: boolean;
          last_active_at: string | null;
          last_name: string;
          lead_source: string | null;
          linked_user_id: string | null;
          mailing_city: string | null;
          mailing_country: string | null;
          mailing_postal_code: string | null;
          mailing_state: string | null;
          mailing_street: string | null;
          middle_name: string | null;
          mobile_phone: string | null;
          name: string | null;
          org_id: string | null;
          other_city: string | null;
          other_country: string | null;
          other_phone: string | null;
          other_postal_code: string | null;
          other_state: string | null;
          other_street: string | null;
          owner_id: string | null;
          phone: string | null;
          pronouns: string | null;
          reports_to_id: string | null;
          salutation: string | null;
          scope_id: string;
          sf_id: string | null;
          sf_system_modstamp: string | null;
          signed_up_at: string | null;
          suffix: string | null;
          sync_locked_fields: string[];
          title: string | null;
          updated_at: string;
          updated_by: string | null;
          user_id: string | null;
        };
        Insert: {
          account_deleted?: boolean;
          account_id?: string | null;
          assistant_name?: string | null;
          assistant_phone?: string | null;
          billing_mrr?: number | null;
          billing_plan?: string | null;
          billing_since?: string | null;
          billing_status?: string | null;
          birthdate?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          department?: string | null;
          description?: string | null;
          do_not_call?: boolean;
          email?: string | null;
          email_bounced_date?: string | null;
          email_bounced_reason?: string | null;
          fax?: string | null;
          first_name?: string | null;
          gender_identity?: string | null;
          has_opted_out_of_email?: boolean;
          has_opted_out_of_fax?: boolean;
          home_phone?: string | null;
          hs_lastmodifieddate?: string | null;
          hs_lead_status?: string | null;
          hs_lifecycle_stage?: string | null;
          hs_object_id?: string | null;
          hs_properties?: Json;
          id?: string;
          is_sample?: boolean;
          last_active_at?: string | null;
          last_name: string;
          lead_source?: string | null;
          linked_user_id?: string | null;
          mailing_city?: string | null;
          mailing_country?: string | null;
          mailing_postal_code?: string | null;
          mailing_state?: string | null;
          mailing_street?: string | null;
          middle_name?: string | null;
          mobile_phone?: string | null;
          name?: string | null;
          org_id?: string | null;
          other_city?: string | null;
          other_country?: string | null;
          other_phone?: string | null;
          other_postal_code?: string | null;
          other_state?: string | null;
          other_street?: string | null;
          owner_id?: string | null;
          phone?: string | null;
          pronouns?: string | null;
          reports_to_id?: string | null;
          salutation?: string | null;
          scope_id: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          signed_up_at?: string | null;
          suffix?: string | null;
          sync_locked_fields?: string[];
          title?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
        };
        Update: {
          account_deleted?: boolean;
          account_id?: string | null;
          assistant_name?: string | null;
          assistant_phone?: string | null;
          billing_mrr?: number | null;
          billing_plan?: string | null;
          billing_since?: string | null;
          billing_status?: string | null;
          birthdate?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          department?: string | null;
          description?: string | null;
          do_not_call?: boolean;
          email?: string | null;
          email_bounced_date?: string | null;
          email_bounced_reason?: string | null;
          fax?: string | null;
          first_name?: string | null;
          gender_identity?: string | null;
          has_opted_out_of_email?: boolean;
          has_opted_out_of_fax?: boolean;
          home_phone?: string | null;
          hs_lastmodifieddate?: string | null;
          hs_lead_status?: string | null;
          hs_lifecycle_stage?: string | null;
          hs_object_id?: string | null;
          hs_properties?: Json;
          id?: string;
          is_sample?: boolean;
          last_active_at?: string | null;
          last_name?: string;
          lead_source?: string | null;
          linked_user_id?: string | null;
          mailing_city?: string | null;
          mailing_country?: string | null;
          mailing_postal_code?: string | null;
          mailing_state?: string | null;
          mailing_street?: string | null;
          middle_name?: string | null;
          mobile_phone?: string | null;
          name?: string | null;
          org_id?: string | null;
          other_city?: string | null;
          other_country?: string | null;
          other_phone?: string | null;
          other_postal_code?: string | null;
          other_state?: string | null;
          other_street?: string | null;
          owner_id?: string | null;
          phone?: string | null;
          pronouns?: string | null;
          reports_to_id?: string | null;
          salutation?: string | null;
          scope_id?: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          signed_up_at?: string | null;
          suffix?: string | null;
          sync_locked_fields?: string[];
          title?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_contacts_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_contacts_linked_user_id_fkey";
            columns: ["linked_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_contacts_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_contacts_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_contacts_scope_id_account_id_fkey";
            columns: ["scope_id", "account_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_contacts_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_contacts_scope_id_reports_to_id_fkey";
            columns: ["scope_id", "reports_to_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_contacts_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_contacts_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_email_messages: {
        Row: {
          account_id: string | null;
          bcc_address: string | null;
          case_id: string | null;
          cc_address: string | null;
          contact_id: string | null;
          created_at: string;
          custom_fields: Json;
          deleted_at: string | null;
          email_kind: string | null;
          from_address: string | null;
          from_name: string | null;
          has_attachment: boolean;
          headers: string | null;
          hs_associations: Json;
          hs_lastmodifieddate: string | null;
          hs_object_id: string | null;
          hs_properties: Json;
          html_body: string | null;
          id: string;
          incoming: boolean;
          lead_id: string | null;
          message_date: string;
          message_identifier: string | null;
          opportunity_id: string | null;
          org_id: string | null;
          owner_id: string | null;
          reply_to_email_message_id: string | null;
          scope_id: string;
          sf_id: string | null;
          sf_system_modstamp: string | null;
          source: string;
          status: string;
          subject: string | null;
          text_body: string | null;
          thread_identifier: string | null;
          to_address: string | null;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          account_id?: string | null;
          bcc_address?: string | null;
          case_id?: string | null;
          cc_address?: string | null;
          contact_id?: string | null;
          created_at?: string;
          custom_fields?: Json;
          deleted_at?: string | null;
          email_kind?: string | null;
          from_address?: string | null;
          from_name?: string | null;
          has_attachment?: boolean;
          headers?: string | null;
          hs_associations?: Json;
          hs_lastmodifieddate?: string | null;
          hs_object_id?: string | null;
          hs_properties?: Json;
          html_body?: string | null;
          id?: string;
          incoming?: boolean;
          lead_id?: string | null;
          message_date?: string;
          message_identifier?: string | null;
          opportunity_id?: string | null;
          org_id?: string | null;
          owner_id?: string | null;
          reply_to_email_message_id?: string | null;
          scope_id: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          source?: string;
          status?: string;
          subject?: string | null;
          text_body?: string | null;
          thread_identifier?: string | null;
          to_address?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          account_id?: string | null;
          bcc_address?: string | null;
          case_id?: string | null;
          cc_address?: string | null;
          contact_id?: string | null;
          created_at?: string;
          custom_fields?: Json;
          deleted_at?: string | null;
          email_kind?: string | null;
          from_address?: string | null;
          from_name?: string | null;
          has_attachment?: boolean;
          headers?: string | null;
          hs_associations?: Json;
          hs_lastmodifieddate?: string | null;
          hs_object_id?: string | null;
          hs_properties?: Json;
          html_body?: string | null;
          id?: string;
          incoming?: boolean;
          lead_id?: string | null;
          message_date?: string;
          message_identifier?: string | null;
          opportunity_id?: string | null;
          org_id?: string | null;
          owner_id?: string | null;
          reply_to_email_message_id?: string | null;
          scope_id?: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          source?: string;
          status?: string;
          subject?: string | null;
          text_body?: string | null;
          thread_identifier?: string | null;
          to_address?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_email_messages_case_fk";
            columns: ["scope_id", "case_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_cases";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_email_messages_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_email_messages_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_email_messages_scope_id_account_id_fkey";
            columns: ["scope_id", "account_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_email_messages_scope_id_contact_id_fkey";
            columns: ["scope_id", "contact_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_email_messages_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_email_messages_scope_id_lead_id_fkey";
            columns: ["scope_id", "lead_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_leads";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_email_messages_scope_id_opportunity_id_fkey";
            columns: ["scope_id", "opportunity_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_opportunities";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_email_messages_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_events: {
        Row: {
          account_id: string | null;
          activity_date: string | null;
          activity_date_time: string | null;
          contact_id: string | null;
          created_at: string;
          created_by: string | null;
          custom_fields: Json;
          deleted_at: string | null;
          description: string | null;
          duration_in_minutes: number | null;
          end_date_time: string;
          event_subtype: string;
          hs_associations: Json;
          hs_lastmodifieddate: string | null;
          hs_object_id: string | null;
          hs_properties: Json;
          id: string;
          is_all_day_event: boolean;
          is_private: boolean;
          is_reminder_set: boolean;
          is_sample: boolean;
          lead_id: string | null;
          location: string | null;
          opportunity_id: string | null;
          org_id: string | null;
          owner_id: string | null;
          recurrence_pattern_text: string | null;
          reminder_date_time: string | null;
          scope_id: string;
          sf_id: string | null;
          sf_system_modstamp: string | null;
          show_as: string;
          source: string;
          start_date_time: string;
          subject: string;
          type: string | null;
          updated_at: string;
          updated_by: string | null;
          user_id: string | null;
        };
        Insert: {
          account_id?: string | null;
          activity_date?: string | null;
          activity_date_time?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          description?: string | null;
          duration_in_minutes?: number | null;
          end_date_time: string;
          event_subtype?: string;
          hs_associations?: Json;
          hs_lastmodifieddate?: string | null;
          hs_object_id?: string | null;
          hs_properties?: Json;
          id?: string;
          is_all_day_event?: boolean;
          is_private?: boolean;
          is_reminder_set?: boolean;
          is_sample?: boolean;
          lead_id?: string | null;
          location?: string | null;
          opportunity_id?: string | null;
          org_id?: string | null;
          owner_id?: string | null;
          recurrence_pattern_text?: string | null;
          reminder_date_time?: string | null;
          scope_id: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          show_as?: string;
          source?: string;
          start_date_time: string;
          subject: string;
          type?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
        };
        Update: {
          account_id?: string | null;
          activity_date?: string | null;
          activity_date_time?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          description?: string | null;
          duration_in_minutes?: number | null;
          end_date_time?: string;
          event_subtype?: string;
          hs_associations?: Json;
          hs_lastmodifieddate?: string | null;
          hs_object_id?: string | null;
          hs_properties?: Json;
          id?: string;
          is_all_day_event?: boolean;
          is_private?: boolean;
          is_reminder_set?: boolean;
          is_sample?: boolean;
          lead_id?: string | null;
          location?: string | null;
          opportunity_id?: string | null;
          org_id?: string | null;
          owner_id?: string | null;
          recurrence_pattern_text?: string | null;
          reminder_date_time?: string | null;
          scope_id?: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          show_as?: string;
          source?: string;
          start_date_time?: string;
          subject?: string;
          type?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_events_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_events_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_events_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_events_scope_id_account_id_fkey";
            columns: ["scope_id", "account_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_events_scope_id_contact_id_fkey";
            columns: ["scope_id", "contact_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_events_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_events_scope_id_lead_id_fkey";
            columns: ["scope_id", "lead_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_leads";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_events_scope_id_opportunity_id_fkey";
            columns: ["scope_id", "opportunity_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_opportunities";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_events_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_events_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_field_definitions: {
        Row: {
          api_name: string;
          created_at: string;
          help_text: string | null;
          hubspot_property: string | null;
          id: string;
          is_active: boolean;
          label: string;
          object: string;
          org_id: string | null;
          picklist_values: Json;
          required: boolean;
          scope_id: string;
          section: string;
          show_in_list: boolean;
          sort_order: number;
          type: string;
          user_id: string | null;
        };
        Insert: {
          api_name: string;
          created_at?: string;
          help_text?: string | null;
          hubspot_property?: string | null;
          id?: string;
          is_active?: boolean;
          label: string;
          object: string;
          org_id?: string | null;
          picklist_values?: Json;
          required?: boolean;
          scope_id: string;
          section?: string;
          show_in_list?: boolean;
          sort_order?: number;
          type: string;
          user_id?: string | null;
        };
        Update: {
          api_name?: string;
          created_at?: string;
          help_text?: string | null;
          hubspot_property?: string | null;
          id?: string;
          is_active?: boolean;
          label?: string;
          object?: string;
          org_id?: string | null;
          picklist_values?: Json;
          required?: boolean;
          scope_id?: string;
          section?: string;
          show_in_list?: boolean;
          sort_order?: number;
          type?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_field_definitions_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_field_definitions_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_field_definitions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_field_history: {
        Row: {
          changed_at: string;
          changed_by: string | null;
          field: string;
          id: string;
          new_value: string | null;
          object: string;
          old_value: string | null;
          org_id: string | null;
          record_id: string;
          scope_id: string;
          user_id: string | null;
        };
        Insert: {
          changed_at?: string;
          changed_by?: string | null;
          field: string;
          id?: string;
          new_value?: string | null;
          object: string;
          old_value?: string | null;
          org_id?: string | null;
          record_id: string;
          scope_id: string;
          user_id?: string | null;
        };
        Update: {
          changed_at?: string;
          changed_by?: string | null;
          field?: string;
          id?: string;
          new_value?: string | null;
          object?: string;
          old_value?: string | null;
          org_id?: string | null;
          record_id?: string;
          scope_id?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_field_history_changed_by_fkey";
            columns: ["changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_field_history_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_field_history_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_field_history_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_import_jobs: {
        Row: {
          created_at: string;
          created_by: string | null;
          error: string | null;
          finished_at: string | null;
          format: string;
          id: string;
          kind: string;
          options: Json;
          org_id: string | null;
          report: Json;
          scope_id: string;
          started_at: string | null;
          status: string;
          totals: Json;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          error?: string | null;
          finished_at?: string | null;
          format: string;
          id?: string;
          kind?: string;
          options?: Json;
          org_id?: string | null;
          report?: Json;
          scope_id: string;
          started_at?: string | null;
          status?: string;
          totals?: Json;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          error?: string | null;
          finished_at?: string | null;
          format?: string;
          id?: string;
          kind?: string;
          options?: Json;
          org_id?: string | null;
          report?: Json;
          scope_id?: string;
          started_at?: string | null;
          status?: string;
          totals?: Json;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_import_jobs_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_import_jobs_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_import_jobs_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_import_jobs_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_import_rows: {
        Row: {
          data: Json;
          id: number;
          job_id: string;
          message: string | null;
          object: string;
          org_id: string | null;
          record_id: string | null;
          scope_id: string;
          seq: number;
          status: string;
          user_id: string | null;
        };
        Insert: {
          data: Json;
          id?: never;
          job_id: string;
          message?: string | null;
          object: string;
          org_id?: string | null;
          record_id?: string | null;
          scope_id: string;
          seq: number;
          status?: string;
          user_id?: string | null;
        };
        Update: {
          data?: Json;
          id?: never;
          job_id?: string;
          message?: string | null;
          object?: string;
          org_id?: string | null;
          record_id?: string | null;
          scope_id?: string;
          seq?: number;
          status?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_import_rows_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_import_jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_import_rows_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_import_rows_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_import_rows_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_job_runs: {
        Row: {
          details: Json;
          finished_at: string | null;
          id: string;
          job: string;
          org_id: string | null;
          scope_id: string | null;
          started_at: string;
          status: string;
          user_id: string | null;
        };
        Insert: {
          details?: Json;
          finished_at?: string | null;
          id?: string;
          job: string;
          org_id?: string | null;
          scope_id?: string | null;
          started_at?: string;
          status: string;
          user_id?: string | null;
        };
        Update: {
          details?: Json;
          finished_at?: string | null;
          id?: string;
          job?: string;
          org_id?: string | null;
          scope_id?: string | null;
          started_at?: string;
          status?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_job_runs_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_job_runs_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_job_runs_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_leads: {
        Row: {
          annual_revenue: number | null;
          city: string | null;
          company: string;
          converted_account_id: string | null;
          converted_contact_id: string | null;
          converted_date: string | null;
          converted_opportunity_id: string | null;
          country: string | null;
          created_at: string;
          created_by: string | null;
          custom_fields: Json;
          deleted_at: string | null;
          description: string | null;
          email: string | null;
          email_bounced_date: string | null;
          email_bounced_reason: string | null;
          fax: string | null;
          first_name: string | null;
          gender_identity: string | null;
          has_opted_out_of_email: boolean;
          has_opted_out_of_fax: boolean;
          hs_lastmodifieddate: string | null;
          hs_lead_status: string | null;
          hs_lifecycle_stage: string | null;
          hs_object_id: string | null;
          hs_properties: Json;
          id: string;
          industry: string | null;
          is_converted: boolean;
          is_sample: boolean;
          is_unread_by_owner: boolean;
          last_name: string;
          lead_source: string | null;
          middle_name: string | null;
          mobile_phone: string | null;
          name: string | null;
          number_of_employees: number | null;
          org_id: string | null;
          owner_id: string | null;
          phone: string | null;
          postal_code: string | null;
          pronouns: string | null;
          rating: string | null;
          salutation: string | null;
          scope_id: string;
          sf_id: string | null;
          sf_system_modstamp: string | null;
          state: string | null;
          status: string;
          street: string | null;
          suffix: string | null;
          title: string | null;
          updated_at: string;
          updated_by: string | null;
          user_id: string | null;
          website: string | null;
        };
        Insert: {
          annual_revenue?: number | null;
          city?: string | null;
          company: string;
          converted_account_id?: string | null;
          converted_contact_id?: string | null;
          converted_date?: string | null;
          converted_opportunity_id?: string | null;
          country?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          description?: string | null;
          email?: string | null;
          email_bounced_date?: string | null;
          email_bounced_reason?: string | null;
          fax?: string | null;
          first_name?: string | null;
          gender_identity?: string | null;
          has_opted_out_of_email?: boolean;
          has_opted_out_of_fax?: boolean;
          hs_lastmodifieddate?: string | null;
          hs_lead_status?: string | null;
          hs_lifecycle_stage?: string | null;
          hs_object_id?: string | null;
          hs_properties?: Json;
          id?: string;
          industry?: string | null;
          is_converted?: boolean;
          is_sample?: boolean;
          is_unread_by_owner?: boolean;
          last_name: string;
          lead_source?: string | null;
          middle_name?: string | null;
          mobile_phone?: string | null;
          name?: string | null;
          number_of_employees?: number | null;
          org_id?: string | null;
          owner_id?: string | null;
          phone?: string | null;
          postal_code?: string | null;
          pronouns?: string | null;
          rating?: string | null;
          salutation?: string | null;
          scope_id: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          state?: string | null;
          status?: string;
          street?: string | null;
          suffix?: string | null;
          title?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
          website?: string | null;
        };
        Update: {
          annual_revenue?: number | null;
          city?: string | null;
          company?: string;
          converted_account_id?: string | null;
          converted_contact_id?: string | null;
          converted_date?: string | null;
          converted_opportunity_id?: string | null;
          country?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          description?: string | null;
          email?: string | null;
          email_bounced_date?: string | null;
          email_bounced_reason?: string | null;
          fax?: string | null;
          first_name?: string | null;
          gender_identity?: string | null;
          has_opted_out_of_email?: boolean;
          has_opted_out_of_fax?: boolean;
          hs_lastmodifieddate?: string | null;
          hs_lead_status?: string | null;
          hs_lifecycle_stage?: string | null;
          hs_object_id?: string | null;
          hs_properties?: Json;
          id?: string;
          industry?: string | null;
          is_converted?: boolean;
          is_sample?: boolean;
          is_unread_by_owner?: boolean;
          last_name?: string;
          lead_source?: string | null;
          middle_name?: string | null;
          mobile_phone?: string | null;
          name?: string | null;
          number_of_employees?: number | null;
          org_id?: string | null;
          owner_id?: string | null;
          phone?: string | null;
          postal_code?: string | null;
          pronouns?: string | null;
          rating?: string | null;
          salutation?: string | null;
          scope_id?: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          state?: string | null;
          status?: string;
          street?: string | null;
          suffix?: string | null;
          title?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
          website?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_leads_converted_opp_fk";
            columns: ["scope_id", "converted_opportunity_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_opportunities";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_leads_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_leads_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_leads_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_leads_scope_id_converted_account_id_fkey";
            columns: ["scope_id", "converted_account_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_leads_scope_id_converted_contact_id_fkey";
            columns: ["scope_id", "converted_contact_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_leads_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_leads_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_leads_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_list_views: {
        Row: {
          columns: string[];
          created_at: string;
          filters: Json;
          id: string;
          name: string;
          object: string;
          org_id: string | null;
          owner_id: string | null;
          scope_id: string;
          sort: Json | null;
          updated_at: string;
          user_id: string | null;
          visibility: string;
        };
        Insert: {
          columns?: string[];
          created_at?: string;
          filters?: Json;
          id?: string;
          name: string;
          object: string;
          org_id?: string | null;
          owner_id?: string | null;
          scope_id: string;
          sort?: Json | null;
          updated_at?: string;
          user_id?: string | null;
          visibility?: string;
        };
        Update: {
          columns?: string[];
          created_at?: string;
          filters?: Json;
          id?: string;
          name?: string;
          object?: string;
          org_id?: string | null;
          owner_id?: string | null;
          scope_id?: string;
          sort?: Json | null;
          updated_at?: string;
          user_id?: string | null;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_list_views_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_list_views_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_list_views_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_list_views_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_member_roles: {
        Row: {
          created_at: string;
          notification_prefs: Json;
          org_id: string | null;
          role: string | null;
          scope_id: string;
          sync_mailbox: boolean;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          notification_prefs?: Json;
          org_id?: string | null;
          role?: string | null;
          scope_id: string;
          sync_mailbox?: boolean;
          user_id: string;
        };
        Update: {
          created_at?: string;
          notification_prefs?: Json;
          org_id?: string | null;
          role?: string | null;
          scope_id?: string;
          sync_mailbox?: boolean;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_member_roles_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_member_roles_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_member_roles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_notes: {
        Row: {
          account_id: string | null;
          body: string | null;
          contact_id: string | null;
          created_at: string;
          created_by: string | null;
          custom_fields: Json;
          deleted_at: string | null;
          hs_associations: Json;
          hs_lastmodifieddate: string | null;
          hs_object_id: string | null;
          hs_properties: Json;
          id: string;
          is_sample: boolean;
          lead_id: string | null;
          opportunity_id: string | null;
          org_id: string | null;
          owner_id: string | null;
          scope_id: string;
          sf_id: string | null;
          sf_system_modstamp: string | null;
          title: string;
          updated_at: string;
          updated_by: string | null;
          user_id: string | null;
        };
        Insert: {
          account_id?: string | null;
          body?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          hs_associations?: Json;
          hs_lastmodifieddate?: string | null;
          hs_object_id?: string | null;
          hs_properties?: Json;
          id?: string;
          is_sample?: boolean;
          lead_id?: string | null;
          opportunity_id?: string | null;
          org_id?: string | null;
          owner_id?: string | null;
          scope_id: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
        };
        Update: {
          account_id?: string | null;
          body?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          hs_associations?: Json;
          hs_lastmodifieddate?: string | null;
          hs_object_id?: string | null;
          hs_properties?: Json;
          id?: string;
          is_sample?: boolean;
          lead_id?: string | null;
          opportunity_id?: string | null;
          org_id?: string | null;
          owner_id?: string | null;
          scope_id?: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_notes_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_notes_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_notes_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_notes_scope_id_account_id_fkey";
            columns: ["scope_id", "account_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_notes_scope_id_contact_id_fkey";
            columns: ["scope_id", "contact_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_notes_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_notes_scope_id_lead_id_fkey";
            columns: ["scope_id", "lead_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_leads";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_notes_scope_id_opportunity_id_fkey";
            columns: ["scope_id", "opportunity_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_opportunities";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_notes_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_notes_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_opportunities: {
        Row: {
          account_id: string | null;
          amount: number | null;
          close_date: string;
          contact_id: string | null;
          created_at: string;
          created_by: string | null;
          custom_fields: Json;
          deleted_at: string | null;
          description: string | null;
          expected_revenue: number | null;
          forecast_category_name: string | null;
          has_opportunity_line_item: boolean;
          hs_dealstage: string | null;
          hs_lastmodifieddate: string | null;
          hs_object_id: string | null;
          hs_pipeline: string | null;
          hs_properties: Json;
          id: string;
          is_closed: boolean;
          is_private: boolean;
          is_sample: boolean;
          is_won: boolean;
          last_stage_change_date: string | null;
          lead_source: string | null;
          name: string;
          next_step: string | null;
          org_id: string | null;
          owner_id: string | null;
          pipeline_id: string | null;
          probability: number | null;
          push_count: number;
          scope_id: string;
          sf_id: string | null;
          sf_system_modstamp: string | null;
          stage_name: string;
          total_opportunity_quantity: number | null;
          type: string | null;
          updated_at: string;
          updated_by: string | null;
          user_id: string | null;
        };
        Insert: {
          account_id?: string | null;
          amount?: number | null;
          close_date: string;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          description?: string | null;
          expected_revenue?: number | null;
          forecast_category_name?: string | null;
          has_opportunity_line_item?: boolean;
          hs_dealstage?: string | null;
          hs_lastmodifieddate?: string | null;
          hs_object_id?: string | null;
          hs_pipeline?: string | null;
          hs_properties?: Json;
          id?: string;
          is_closed?: boolean;
          is_private?: boolean;
          is_sample?: boolean;
          is_won?: boolean;
          last_stage_change_date?: string | null;
          lead_source?: string | null;
          name: string;
          next_step?: string | null;
          org_id?: string | null;
          owner_id?: string | null;
          pipeline_id?: string | null;
          probability?: number | null;
          push_count?: number;
          scope_id: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          stage_name: string;
          total_opportunity_quantity?: number | null;
          type?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
        };
        Update: {
          account_id?: string | null;
          amount?: number | null;
          close_date?: string;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          description?: string | null;
          expected_revenue?: number | null;
          forecast_category_name?: string | null;
          has_opportunity_line_item?: boolean;
          hs_dealstage?: string | null;
          hs_lastmodifieddate?: string | null;
          hs_object_id?: string | null;
          hs_pipeline?: string | null;
          hs_properties?: Json;
          id?: string;
          is_closed?: boolean;
          is_private?: boolean;
          is_sample?: boolean;
          is_won?: boolean;
          last_stage_change_date?: string | null;
          lead_source?: string | null;
          name?: string;
          next_step?: string | null;
          org_id?: string | null;
          owner_id?: string | null;
          pipeline_id?: string | null;
          probability?: number | null;
          push_count?: number;
          scope_id?: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          stage_name?: string;
          total_opportunity_quantity?: number | null;
          type?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_opportunities_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_opportunities_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_opportunities_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_opportunities_scope_id_account_id_fkey";
            columns: ["scope_id", "account_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_opportunities_scope_id_contact_id_fkey";
            columns: ["scope_id", "contact_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_opportunities_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_opportunities_scope_id_pipeline_id_fkey";
            columns: ["scope_id", "pipeline_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_pipelines";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_opportunities_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_opportunities_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_outbox: {
        Row: {
          attempts: number;
          changed_fields: string[];
          created_at: string;
          depth: number;
          id: number;
          locked_until: string | null;
          object: string;
          op: string;
          org_id: string | null;
          processed_at: string | null;
          record_id: string;
          scope_id: string;
          user_id: string | null;
        };
        Insert: {
          attempts?: number;
          changed_fields?: string[];
          created_at?: string;
          depth?: number;
          id?: never;
          locked_until?: string | null;
          object: string;
          op: string;
          org_id?: string | null;
          processed_at?: string | null;
          record_id: string;
          scope_id: string;
          user_id?: string | null;
        };
        Update: {
          attempts?: number;
          changed_fields?: string[];
          created_at?: string;
          depth?: number;
          id?: never;
          locked_until?: string | null;
          object?: string;
          op?: string;
          org_id?: string | null;
          processed_at?: string | null;
          record_id?: string;
          scope_id?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_outbox_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_outbox_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_outbox_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_partner_assignments: {
        Row: {
          account_id: string | null;
          contact_id: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          partner_org_id: string;
          scope_id: string;
        };
        Insert: {
          account_id?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          partner_org_id: string;
          scope_id: string;
        };
        Update: {
          account_id?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          partner_org_id?: string;
          scope_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_partner_assignments_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_partner_assignments_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_partner_assignments_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_partner_assignments_partner_org_id_fkey";
            columns: ["partner_org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_partner_assignments_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
        ];
      };
      mod_crm_partner_member_limits: {
        Row: {
          account_id: string | null;
          contact_id: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          partner_org_id: string;
          user_id: string;
        };
        Insert: {
          account_id?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          partner_org_id: string;
          user_id: string;
        };
        Update: {
          account_id?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          partner_org_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_partner_member_limits_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_partner_member_limits_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_partner_member_limits_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_partner_member_limits_partner_org_id_fkey";
            columns: ["partner_org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_partner_member_limits_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_picklist_values: {
        Row: {
          created_at: string;
          field: string;
          forecast_category: string | null;
          hubspot_value: string | null;
          id: string;
          is_active: boolean;
          is_closed: boolean;
          is_converted: boolean;
          is_default: boolean;
          is_won: boolean;
          label: string;
          object: string;
          org_id: string | null;
          pipeline_id: string | null;
          probability: number | null;
          scope_id: string;
          sort_order: number;
          tone: string;
          user_id: string | null;
          value: string;
        };
        Insert: {
          created_at?: string;
          field: string;
          forecast_category?: string | null;
          hubspot_value?: string | null;
          id?: string;
          is_active?: boolean;
          is_closed?: boolean;
          is_converted?: boolean;
          is_default?: boolean;
          is_won?: boolean;
          label: string;
          object: string;
          org_id?: string | null;
          pipeline_id?: string | null;
          probability?: number | null;
          scope_id: string;
          sort_order?: number;
          tone?: string;
          user_id?: string | null;
          value: string;
        };
        Update: {
          created_at?: string;
          field?: string;
          forecast_category?: string | null;
          hubspot_value?: string | null;
          id?: string;
          is_active?: boolean;
          is_closed?: boolean;
          is_converted?: boolean;
          is_default?: boolean;
          is_won?: boolean;
          label?: string;
          object?: string;
          org_id?: string | null;
          pipeline_id?: string | null;
          probability?: number | null;
          scope_id?: string;
          sort_order?: number;
          tone?: string;
          user_id?: string | null;
          value?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_picklist_values_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_picklist_values_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_picklist_values_scope_id_pipeline_id_fkey";
            columns: ["scope_id", "pipeline_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_pipelines";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_picklist_values_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_pipelines: {
        Row: {
          created_at: string;
          hs_pipeline_id: string | null;
          id: string;
          is_default: boolean;
          name: string;
          object: string;
          org_id: string | null;
          scope_id: string;
          sort_order: number;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          hs_pipeline_id?: string | null;
          id?: string;
          is_default?: boolean;
          name: string;
          object?: string;
          org_id?: string | null;
          scope_id: string;
          sort_order?: number;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          hs_pipeline_id?: string | null;
          id?: string;
          is_default?: boolean;
          name?: string;
          object?: string;
          org_id?: string | null;
          scope_id?: string;
          sort_order?: number;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_pipelines_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_pipelines_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_pipelines_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_recent_items: {
        Row: {
          object: string;
          org_id: string | null;
          record_id: string;
          scope_id: string;
          user_id: string;
          viewed_at: string;
        };
        Insert: {
          object: string;
          org_id?: string | null;
          record_id: string;
          scope_id: string;
          user_id: string;
          viewed_at?: string;
        };
        Update: {
          object?: string;
          org_id?: string | null;
          record_id?: string;
          scope_id?: string;
          user_id?: string;
          viewed_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_recent_items_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_recent_items_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_recent_items_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_record_links: {
        Row: {
          created_at: string;
          href_template: string;
          icon: string | null;
          id: string;
          label: string;
          module: string;
          object: string;
          sort_order: number;
        };
        Insert: {
          created_at?: string;
          href_template: string;
          icon?: string | null;
          id?: string;
          label: string;
          module: string;
          object: string;
          sort_order?: number;
        };
        Update: {
          created_at?: string;
          href_template?: string;
          icon?: string | null;
          id?: string;
          label?: string;
          module?: string;
          object?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      mod_crm_reports: {
        Row: {
          aggregate: string;
          aggregate_field: string | null;
          chart: string;
          created_at: string;
          date_field: string | null;
          date_range: string | null;
          description: string | null;
          filters: Json;
          group_by: string[];
          id: string;
          is_standard: boolean;
          name: string;
          object: string;
          org_id: string | null;
          owner_id: string | null;
          pinned: boolean;
          scope_id: string;
          sort_order: number;
          updated_at: string;
          user_id: string | null;
          visibility: string;
        };
        Insert: {
          aggregate?: string;
          aggregate_field?: string | null;
          chart?: string;
          created_at?: string;
          date_field?: string | null;
          date_range?: string | null;
          description?: string | null;
          filters?: Json;
          group_by?: string[];
          id?: string;
          is_standard?: boolean;
          name: string;
          object: string;
          org_id?: string | null;
          owner_id?: string | null;
          pinned?: boolean;
          scope_id: string;
          sort_order?: number;
          updated_at?: string;
          user_id?: string | null;
          visibility?: string;
        };
        Update: {
          aggregate?: string;
          aggregate_field?: string | null;
          chart?: string;
          created_at?: string;
          date_field?: string | null;
          date_range?: string | null;
          description?: string | null;
          filters?: Json;
          group_by?: string[];
          id?: string;
          is_standard?: boolean;
          name?: string;
          object?: string;
          org_id?: string | null;
          owner_id?: string | null;
          pinned?: boolean;
          scope_id?: string;
          sort_order?: number;
          updated_at?: string;
          user_id?: string | null;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_reports_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_reports_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_reports_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_reports_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_rule_runs: {
        Row: {
          actions_done: Json;
          depth: number;
          error: string | null;
          finished_at: string | null;
          id: string;
          org_id: string | null;
          record_id: string | null;
          record_object: string | null;
          rule_id: string | null;
          rule_version: number | null;
          scope_id: string;
          started_at: string;
          status: string;
          user_id: string | null;
        };
        Insert: {
          actions_done?: Json;
          depth?: number;
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          org_id?: string | null;
          record_id?: string | null;
          record_object?: string | null;
          rule_id?: string | null;
          rule_version?: number | null;
          scope_id: string;
          started_at?: string;
          status: string;
          user_id?: string | null;
        };
        Update: {
          actions_done?: Json;
          depth?: number;
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          org_id?: string | null;
          record_id?: string | null;
          record_object?: string | null;
          rule_id?: string | null;
          rule_version?: number | null;
          scope_id?: string;
          started_at?: string;
          status?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_rule_runs_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_rule_runs_rule_id_fkey";
            columns: ["rule_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_rules";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_rule_runs_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_rule_runs_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_rules: {
        Row: {
          actions: Json;
          conditions: Json;
          created_at: string;
          created_by: string | null;
          id: string;
          is_active: boolean;
          name: string;
          object: string;
          org_id: string | null;
          scope_id: string;
          trigger: string;
          trigger_field: string | null;
          trigger_value: string | null;
          updated_at: string;
          user_id: string | null;
          version: number;
        };
        Insert: {
          actions?: Json;
          conditions?: Json;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          object: string;
          org_id?: string | null;
          scope_id: string;
          trigger: string;
          trigger_field?: string | null;
          trigger_value?: string | null;
          updated_at?: string;
          user_id?: string | null;
          version?: number;
        };
        Update: {
          actions?: Json;
          conditions?: Json;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          object?: string;
          org_id?: string | null;
          scope_id?: string;
          trigger?: string;
          trigger_field?: string | null;
          trigger_value?: string | null;
          updated_at?: string;
          user_id?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_rules_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_rules_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_rules_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_rules_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_settings: {
        Row: {
          ai_enabled: boolean;
          created_at: string;
          currency_iso_code: string;
          default_owner_id: string | null;
          employee_domains: string[];
          fiscal_year_start_month: number;
          form_capture: Json;
          google_sync_mode: string;
          hs_portal_id: string | null;
          log_email_bodies: boolean;
          next_case_number: number;
          org_id: string | null;
          quarterly_target: number | null;
          receives_signups: boolean;
          retention_days: number;
          round_robin_cursor: number;
          round_robin_user_ids: string[];
          scope_id: string;
          tab_config: Json;
          template: string;
          updated_at: string;
          user_id: string | null;
          visibility: Json;
        };
        Insert: {
          ai_enabled?: boolean;
          created_at?: string;
          currency_iso_code?: string;
          default_owner_id?: string | null;
          employee_domains?: string[];
          fiscal_year_start_month?: number;
          form_capture?: Json;
          google_sync_mode?: string;
          hs_portal_id?: string | null;
          log_email_bodies?: boolean;
          next_case_number?: number;
          org_id?: string | null;
          quarterly_target?: number | null;
          receives_signups?: boolean;
          retention_days?: number;
          round_robin_cursor?: number;
          round_robin_user_ids?: string[];
          scope_id: string;
          tab_config?: Json;
          template?: string;
          updated_at?: string;
          user_id?: string | null;
          visibility?: Json;
        };
        Update: {
          ai_enabled?: boolean;
          created_at?: string;
          currency_iso_code?: string;
          default_owner_id?: string | null;
          employee_domains?: string[];
          fiscal_year_start_month?: number;
          form_capture?: Json;
          google_sync_mode?: string;
          hs_portal_id?: string | null;
          log_email_bodies?: boolean;
          next_case_number?: number;
          org_id?: string | null;
          quarterly_target?: number | null;
          receives_signups?: boolean;
          retention_days?: number;
          round_robin_cursor?: number;
          round_robin_user_ids?: string[];
          scope_id?: string;
          tab_config?: Json;
          template?: string;
          updated_at?: string;
          user_id?: string | null;
          visibility?: Json;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_settings_default_owner_id_fkey";
            columns: ["default_owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_settings_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_settings_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_site: {
        Row: {
          access: string;
          id: boolean;
          partners_enabled: boolean;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          access?: string;
          id?: boolean;
          partners_enabled?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          access?: string;
          id?: boolean;
          partners_enabled?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_site_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_sync_connections: {
        Row: {
          account_email: string;
          backfill_days: number;
          calendar_updated_min: string | null;
          created_at: string;
          gmail_history_id: string | null;
          id: string;
          last_error: string | null;
          last_synced_at: string | null;
          locked_until: string | null;
          mode: string;
          next_sync_at: string;
          org_id: string | null;
          provider: string;
          scope_id: string;
          scopes: string[];
          status: string;
          sync_calendar: boolean;
          sync_email: boolean;
          user_id: string;
        };
        Insert: {
          account_email: string;
          backfill_days?: number;
          calendar_updated_min?: string | null;
          created_at?: string;
          gmail_history_id?: string | null;
          id?: string;
          last_error?: string | null;
          last_synced_at?: string | null;
          locked_until?: string | null;
          mode?: string;
          next_sync_at?: string;
          org_id?: string | null;
          provider?: string;
          scope_id: string;
          scopes?: string[];
          status?: string;
          sync_calendar?: boolean;
          sync_email?: boolean;
          user_id: string;
        };
        Update: {
          account_email?: string;
          backfill_days?: number;
          calendar_updated_min?: string | null;
          created_at?: string;
          gmail_history_id?: string | null;
          id?: string;
          last_error?: string | null;
          last_synced_at?: string | null;
          locked_until?: string | null;
          mode?: string;
          next_sync_at?: string;
          org_id?: string | null;
          provider?: string;
          scope_id?: string;
          scopes?: string[];
          status?: string;
          sync_calendar?: boolean;
          sync_email?: boolean;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_sync_connections_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_sync_connections_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_sync_connections_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_sync_errors: {
        Row: {
          created_at: string;
          details: string | null;
          id: string;
          source: string;
        };
        Insert: {
          created_at?: string;
          details?: string | null;
          id?: string;
          source: string;
        };
        Update: {
          created_at?: string;
          details?: string | null;
          id?: string;
          source?: string;
        };
        Relationships: [];
      };
      mod_crm_sync_items: {
        Row: {
          connection_id: string | null;
          email_id: string | null;
          event_id: string | null;
          external_etag: string | null;
          external_key: string;
          id: string;
          kind: string;
          org_id: string | null;
          provider: string;
          scope_id: string;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          connection_id?: string | null;
          email_id?: string | null;
          event_id?: string | null;
          external_etag?: string | null;
          external_key: string;
          id?: string;
          kind: string;
          org_id?: string | null;
          provider: string;
          scope_id: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          connection_id?: string | null;
          email_id?: string | null;
          event_id?: string | null;
          external_etag?: string | null;
          external_key?: string;
          id?: string;
          kind?: string;
          org_id?: string | null;
          provider?: string;
          scope_id?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_sync_items_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_sync_connections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_sync_items_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_sync_items_scope_id_email_id_fkey";
            columns: ["scope_id", "email_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_email_messages";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_sync_items_scope_id_event_id_fkey";
            columns: ["scope_id", "event_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_events";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_sync_items_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_sync_items_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_sync_runs: {
        Row: {
          connection_id: string;
          counts: Json;
          error: string | null;
          finished_at: string | null;
          id: string;
          started_at: string;
          status: string;
          user_id: string;
        };
        Insert: {
          connection_id: string;
          counts?: Json;
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          started_at?: string;
          status: string;
          user_id: string;
        };
        Update: {
          connection_id?: string;
          counts?: Json;
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          started_at?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_sync_runs_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_sync_connections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_sync_runs_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_sync_secrets: {
        Row: {
          access_expires_at: string | null;
          access_token_enc: string | null;
          connection_id: string;
          key_version: number;
          refresh_token_enc: string | null;
          updated_at: string;
        };
        Insert: {
          access_expires_at?: string | null;
          access_token_enc?: string | null;
          connection_id: string;
          key_version?: number;
          refresh_token_enc?: string | null;
          updated_at?: string;
        };
        Update: {
          access_expires_at?: string | null;
          access_token_enc?: string | null;
          connection_id?: string;
          key_version?: number;
          refresh_token_enc?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_sync_secrets_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: true;
            referencedRelation: "mod_crm_sync_connections";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_tasks: {
        Row: {
          account_id: string | null;
          activity_date: string | null;
          assigned_to_client: boolean;
          call_disposition: string | null;
          call_duration_in_seconds: number | null;
          call_object: string | null;
          call_type: string | null;
          completed_date_time: string | null;
          contact_id: string | null;
          created_at: string;
          created_by: string | null;
          custom_fields: Json;
          deleted_at: string | null;
          description: string | null;
          hs_associations: Json;
          hs_lastmodifieddate: string | null;
          hs_object_id: string | null;
          hs_object_type: string | null;
          hs_properties: Json;
          id: string;
          is_closed: boolean;
          is_high_priority: boolean;
          is_reminder_set: boolean;
          is_sample: boolean;
          lead_id: string | null;
          opportunity_id: string | null;
          org_id: string | null;
          owner_id: string | null;
          priority: string;
          reminder_date_time: string | null;
          reminder_sent_at: string | null;
          scope_id: string;
          sf_id: string | null;
          sf_system_modstamp: string | null;
          source: string;
          status: string;
          subject: string;
          task_subtype: string;
          type: string | null;
          updated_at: string;
          updated_by: string | null;
          user_id: string | null;
          visible_to_client: boolean;
        };
        Insert: {
          account_id?: string | null;
          activity_date?: string | null;
          assigned_to_client?: boolean;
          call_disposition?: string | null;
          call_duration_in_seconds?: number | null;
          call_object?: string | null;
          call_type?: string | null;
          completed_date_time?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          description?: string | null;
          hs_associations?: Json;
          hs_lastmodifieddate?: string | null;
          hs_object_id?: string | null;
          hs_object_type?: string | null;
          hs_properties?: Json;
          id?: string;
          is_closed?: boolean;
          is_high_priority?: boolean;
          is_reminder_set?: boolean;
          is_sample?: boolean;
          lead_id?: string | null;
          opportunity_id?: string | null;
          org_id?: string | null;
          owner_id?: string | null;
          priority?: string;
          reminder_date_time?: string | null;
          reminder_sent_at?: string | null;
          scope_id: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          source?: string;
          status?: string;
          subject: string;
          task_subtype?: string;
          type?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
          visible_to_client?: boolean;
        };
        Update: {
          account_id?: string | null;
          activity_date?: string | null;
          assigned_to_client?: boolean;
          call_disposition?: string | null;
          call_duration_in_seconds?: number | null;
          call_object?: string | null;
          call_type?: string | null;
          completed_date_time?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          deleted_at?: string | null;
          description?: string | null;
          hs_associations?: Json;
          hs_lastmodifieddate?: string | null;
          hs_object_id?: string | null;
          hs_object_type?: string | null;
          hs_properties?: Json;
          id?: string;
          is_closed?: boolean;
          is_high_priority?: boolean;
          is_reminder_set?: boolean;
          is_sample?: boolean;
          lead_id?: string | null;
          opportunity_id?: string | null;
          org_id?: string | null;
          owner_id?: string | null;
          priority?: string;
          reminder_date_time?: string | null;
          reminder_sent_at?: string | null;
          scope_id?: string;
          sf_id?: string | null;
          sf_system_modstamp?: string | null;
          source?: string;
          status?: string;
          subject?: string;
          task_subtype?: string;
          type?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string | null;
          visible_to_client?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_tasks_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_tasks_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_tasks_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_tasks_scope_id_account_id_fkey";
            columns: ["scope_id", "account_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_accounts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_tasks_scope_id_contact_id_fkey";
            columns: ["scope_id", "contact_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_contacts";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_tasks_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_tasks_scope_id_lead_id_fkey";
            columns: ["scope_id", "lead_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_leads";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_tasks_scope_id_opportunity_id_fkey";
            columns: ["scope_id", "opportunity_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_opportunities";
            referencedColumns: ["scope_id", "id"];
          },
          {
            foreignKeyName: "mod_crm_tasks_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_tasks_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_tombstones: {
        Row: {
          created_at: string;
          email: string;
          org_id: string | null;
          scope_id: string;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          email: string;
          org_id?: string | null;
          scope_id: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string;
          org_id?: string | null;
          scope_id?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_tombstones_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_tombstones_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_tombstones_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_webhook_deliveries: {
        Row: {
          attempts: number;
          created_at: string;
          delivered_at: string | null;
          event: string;
          id: string;
          next_attempt_at: string;
          org_id: string | null;
          payload: Json;
          response_code: number | null;
          scope_id: string;
          status: string;
          user_id: string | null;
          webhook_id: string;
        };
        Insert: {
          attempts?: number;
          created_at?: string;
          delivered_at?: string | null;
          event: string;
          id?: string;
          next_attempt_at?: string;
          org_id?: string | null;
          payload: Json;
          response_code?: number | null;
          scope_id: string;
          status?: string;
          user_id?: string | null;
          webhook_id: string;
        };
        Update: {
          attempts?: number;
          created_at?: string;
          delivered_at?: string | null;
          event?: string;
          id?: string;
          next_attempt_at?: string;
          org_id?: string | null;
          payload?: Json;
          response_code?: number | null;
          scope_id?: string;
          status?: string;
          user_id?: string | null;
          webhook_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_webhook_deliveries_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_webhook_deliveries_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_webhook_deliveries_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_webhook_deliveries_webhook_id_fkey";
            columns: ["webhook_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_webhooks";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_webhooks: {
        Row: {
          created_at: string;
          created_by: string | null;
          events: string[];
          id: string;
          is_active: boolean;
          objects: string[];
          org_id: string | null;
          scope_id: string;
          secret: string;
          url: string;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          events?: string[];
          id?: string;
          is_active?: boolean;
          objects?: string[];
          org_id?: string | null;
          scope_id: string;
          secret?: string;
          url: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          events?: string[];
          id?: string;
          is_active?: boolean;
          objects?: string[];
          org_id?: string | null;
          scope_id?: string;
          secret?: string;
          url?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_webhooks_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_webhooks_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_webhooks_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_webhooks_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_dashboard_defaults: {
        Row: {
          id: string;
          layout: Json;
          org_id: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          id?: string;
          layout: Json;
          org_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          id?: string;
          layout?: Json;
          org_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_dashboard_defaults_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_dashboard_defaults_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_dashboard_layouts: {
        Row: {
          id: string;
          layout: Json;
          org_id: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          id?: string;
          layout: Json;
          org_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          id?: string;
          layout?: Json;
          org_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_dashboard_layouts_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_dashboard_layouts_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_notifications: {
        Row: {
          actor_id: string | null;
          body: string | null;
          category: string | null;
          channels: string[] | null;
          created_at: string;
          data: Json;
          dedupe_key: string | null;
          entity_id: string | null;
          entity_type: string | null;
          id: string;
          payload: Json;
          read_at: string | null;
          source_module: string | null;
          title: string | null;
          type: string;
          url: string | null;
          user_id: string;
        };
        Insert: {
          actor_id?: string | null;
          body?: string | null;
          category?: string | null;
          channels?: string[] | null;
          created_at?: string;
          data?: Json;
          dedupe_key?: string | null;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: string;
          payload?: Json;
          read_at?: string | null;
          source_module?: string | null;
          title?: string | null;
          type: string;
          url?: string | null;
          user_id: string;
        };
        Update: {
          actor_id?: string | null;
          body?: string | null;
          category?: string | null;
          channels?: string[] | null;
          created_at?: string;
          data?: Json;
          dedupe_key?: string | null;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: string;
          payload?: Json;
          read_at?: string | null;
          source_module?: string | null;
          title?: string | null;
          type?: string;
          url?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_notifications_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notifications_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_notifications_categories: {
        Row: {
          audience: string;
          created_at: string;
          default_channels: string[];
          description: string | null;
          key: string;
          label: string;
          module: string;
          transactional: boolean;
          updated_at: string;
        };
        Insert: {
          audience?: string;
          created_at?: string;
          default_channels?: string[];
          description?: string | null;
          key: string;
          label: string;
          module: string;
          transactional?: boolean;
          updated_at?: string;
        };
        Update: {
          audience?: string;
          created_at?: string;
          default_channels?: string[];
          description?: string | null;
          key?: string;
          label?: string;
          module?: string;
          transactional?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      mod_notifications_push_tickets: {
        Row: {
          created_at: string;
          id: string;
          token: string;
        };
        Insert: {
          created_at?: string;
          id: string;
          token: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          token?: string;
        };
        Relationships: [];
      };
      mod_notifications_push_tokens: {
        Row: {
          created_at: string;
          id: string;
          platform: string;
          token: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          platform: string;
          token: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          platform?: string;
          token?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_notifications_push_tokens_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_reminders: {
        Row: {
          attempts: number;
          body: string | null;
          channel: string;
          claimed_at: string | null;
          created_at: string;
          due_at: string;
          id: string;
          status: string;
          title: string | null;
          user_id: string;
        };
        Insert: {
          attempts?: number;
          body?: string | null;
          channel?: string;
          claimed_at?: string | null;
          created_at?: string;
          due_at: string;
          id?: string;
          status?: string;
          title?: string | null;
          user_id: string;
        };
        Update: {
          attempts?: number;
          body?: string | null;
          channel?: string;
          claimed_at?: string | null;
          created_at?: string;
          due_at?: string;
          id?: string;
          status?: string;
          title?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_reminders_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      organizations: {
        Row: {
          allowed_domains: string[];
          auto_join: boolean;
          created_at: string;
          data: Json;
          id: string;
          join_link_enabled: boolean;
          join_token_hash: string | null;
          kind: string;
          logo_url: string | null;
          name: string;
          owner_id: string | null;
          partner_default_role: string | null;
          slug: string;
        };
        Insert: {
          allowed_domains?: string[];
          auto_join?: boolean;
          created_at?: string;
          data?: Json;
          id?: string;
          join_link_enabled?: boolean;
          join_token_hash?: string | null;
          kind?: string;
          logo_url?: string | null;
          name: string;
          owner_id?: string | null;
          partner_default_role?: string | null;
          slug?: string;
        };
        Update: {
          allowed_domains?: string[];
          auto_join?: boolean;
          created_at?: string;
          data?: Json;
          id?: string;
          join_link_enabled?: boolean;
          join_token_hash?: string | null;
          kind?: string;
          logo_url?: string | null;
          name?: string;
          owner_id?: string | null;
          partner_default_role?: string | null;
          slug?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organizations_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organizations_partner_default_role_fkey";
            columns: ["partner_default_role"];
            isOneToOne: false;
            referencedRelation: "kit_roles";
            referencedColumns: ["key"];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          created_at: string;
          display_name: string | null;
          email: string | null;
          email_preferences: Json;
          id: string;
          is_anonymous: boolean;
          is_staff: boolean;
          last_org_id: string | null;
          phone: string | null;
          title: string | null;
        };
        Insert: {
          avatar_url?: string | null;
          created_at?: string;
          display_name?: string | null;
          email?: string | null;
          email_preferences?: Json;
          id: string;
          is_anonymous?: boolean;
          is_staff?: boolean;
          last_org_id?: string | null;
          phone?: string | null;
          title?: string | null;
        };
        Update: {
          avatar_url?: string | null;
          created_at?: string;
          display_name?: string | null;
          email?: string | null;
          email_preferences?: Json;
          id?: string;
          is_anonymous?: boolean;
          is_staff?: boolean;
          last_org_id?: string | null;
          phone?: string | null;
          title?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_last_org_id_fkey";
            columns: ["last_org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      staff_member_previews: {
        Row: {
          org_id: string;
          session_id: string;
          started_at: string;
          user_id: string;
        };
        Insert: {
          org_id: string;
          session_id: string;
          started_at?: string;
          user_id: string;
        };
        Update: {
          org_id?: string;
          session_id?: string;
          started_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "staff_member_previews_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      tags: {
        Row: {
          color: string | null;
          created_at: string;
          id: string;
          is_system: boolean;
          name: string;
        };
        Insert: {
          color?: string | null;
          created_at?: string;
          id?: string;
          is_system?: boolean;
          name: string;
        };
        Update: {
          color?: string | null;
          created_at?: string;
          id?: string;
          is_system?: boolean;
          name?: string;
        };
        Relationships: [];
      };
      user_tags: {
        Row: {
          created_at: string;
          id: string;
          tag_id: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          tag_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          tag_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_tags_tag_id_fkey";
            columns: ["tag_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_tags_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      mod_billing_entitlements: {
        Row: {
          cancel_at_period_end: boolean | null;
          entitlement: string | null;
          expires_at: string | null;
          kind: string | null;
          org_id: string | null;
          plan_id: string | null;
          price_id: string | null;
          provider: string | null;
          status: string | null;
          store: string | null;
          subscription_id: string | null;
          user_id: string | null;
        };
        Insert: {
          cancel_at_period_end?: boolean | null;
          entitlement?: string | null;
          expires_at?: string | null;
          kind?: string | null;
          org_id?: string | null;
          plan_id?: string | null;
          price_id?: string | null;
          provider?: string | null;
          status?: string | null;
          store?: string | null;
          subscription_id?: string | null;
          user_id?: string | null;
        };
        Update: {
          cancel_at_period_end?: boolean | null;
          entitlement?: string | null;
          expires_at?: string | null;
          kind?: string | null;
          org_id?: string | null;
          plan_id?: string | null;
          price_id?: string | null;
          provider?: string | null;
          status?: string | null;
          store?: string | null;
          subscription_id?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_billing_subscriptions_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_billing_subscriptions_price_id_fkey";
            columns: ["price_id"];
            isOneToOne: false;
            referencedRelation: "mod_billing_prices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_billing_subscriptions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_crm_closed_won_by_period: {
        Row: {
          amount: number | null;
          deals: number | null;
          month: string | null;
          owner_id: string | null;
          scope_id: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_opportunities_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_opportunities_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
        ];
      };
      mod_crm_leads_by_source: {
        Row: {
          lead_source: string | null;
          leads: number | null;
          month: string | null;
          scope_id: string | null;
          status: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_leads_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
        ];
      };
      mod_crm_pipeline_by_stage: {
        Row: {
          amount: number | null;
          deals: number | null;
          expected_revenue: number | null;
          owner_id: string | null;
          pipeline_id: string | null;
          scope_id: string | null;
          stage_name: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_crm_opportunities_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_crm_opportunities_scope_id_fkey";
            columns: ["scope_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_settings";
            referencedColumns: ["scope_id"];
          },
          {
            foreignKeyName: "mod_crm_opportunities_scope_id_pipeline_id_fkey";
            columns: ["scope_id", "pipeline_id"];
            isOneToOne: false;
            referencedRelation: "mod_crm_pipelines";
            referencedColumns: ["scope_id", "id"];
          },
        ];
      };
    };
    Functions: {
      accept_invitation: {
        Args: { _token: string };
        Returns: {
          allowed_domains: string[];
          auto_join: boolean;
          created_at: string;
          data: Json;
          id: string;
          join_link_enabled: boolean;
          join_token_hash: string | null;
          kind: string;
          logo_url: string | null;
          name: string;
          owner_id: string | null;
          partner_default_role: string | null;
          slug: string;
        };
        SetofOptions: {
          from: "*";
          to: "organizations";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      accept_pending_invitation: {
        Args: { _invitation_id: string };
        Returns: {
          allowed_domains: string[];
          auto_join: boolean;
          created_at: string;
          data: Json;
          id: string;
          join_link_enabled: boolean;
          join_token_hash: string | null;
          kind: string;
          logo_url: string | null;
          name: string;
          owner_id: string | null;
          partner_default_role: string | null;
          slug: string;
        };
        SetofOptions: {
          from: "*";
          to: "organizations";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      apply_invitation: {
        Args: { _inv: Database["public"]["Tables"]["invitations"]["Row"] };
        Returns: {
          allowed_domains: string[];
          auto_join: boolean;
          created_at: string;
          data: Json;
          id: string;
          join_link_enabled: boolean;
          join_token_hash: string | null;
          kind: string;
          logo_url: string | null;
          name: string;
          owner_id: string | null;
          partner_default_role: string | null;
          slug: string;
        };
        SetofOptions: {
          from: "invitations";
          to: "organizations";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      audit_log_event: {
        Args: {
          _action: string;
          _actor_id?: string;
          _actor_type?: string;
          _entity_id?: string;
          _entity_type?: string;
          _meta?: Json;
          _org_id?: string;
        };
        Returns: number;
      };
      blocking_owned_workspaces: {
        Args: { _user: string };
        Returns: {
          member_count: number;
          org_id: string;
          org_name: string;
        }[];
      };
      caller_partner_org_id: { Args: never; Returns: string };
      caller_partner_org_ids: { Args: never; Returns: string[] };
      caller_role: { Args: never; Returns: string };
      caller_role_kind: { Args: never; Returns: string };
      check_invitation_for_caller: {
        Args: { _inv: Database["public"]["Tables"]["invitations"]["Row"] };
        Returns: undefined;
      };
      cms_user_sync_ack: { Args: { _msg_ids: number[] }; Returns: number };
      cms_user_sync_enqueue_all: { Args: never; Returns: number };
      cms_user_sync_read: {
        Args: { _n?: number; _vt?: number };
        Returns: {
          msg_id: number;
          read_ct: number;
          user_id: string;
        }[];
      };
      confirmed_email: { Args: never; Returns: string };
      create_invitations: {
        Args: {
          _emails: string[];
          _expires_days?: number;
          _org: string;
          _role?: string;
        };
        Returns: {
          invitation_id: string;
          invite_email: string;
          invite_token: string;
          result: string;
        }[];
      };
      create_workspace: {
        Args: { _name: string; _slug: string };
        Returns: {
          allowed_domains: string[];
          auto_join: boolean;
          created_at: string;
          data: Json;
          id: string;
          join_link_enabled: boolean;
          join_token_hash: string | null;
          kind: string;
          logo_url: string | null;
          name: string;
          owner_id: string | null;
          partner_default_role: string | null;
          slug: string;
        };
        SetofOptions: {
          from: "*";
          to: "organizations";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      ensure_my_workspace: {
        Args: {
          _accept_invites?: boolean;
          _create?: boolean;
          _join_by_domain?: boolean;
          _name?: string;
        };
        Returns: {
          org_id: string;
          outcome: string;
        }[];
      };
      has_permission: {
        Args: { _key: string; _level?: string };
        Returns: boolean;
      };
      invitation_preview: {
        Args: { _token: string };
        Returns: {
          email: string;
          expires_at: string;
          inviter_name: string;
          logo_url: string;
          org_name: string;
          org_slug: string;
          role: string;
          status: string;
        }[];
      };
      is_anonymous_session: { Args: never; Returns: boolean };
      is_free_mail_domain: { Args: { _domain: string }; Returns: boolean };
      is_org_admin: { Args: { _org: string }; Returns: boolean };
      is_org_member: { Args: { _org: string }; Returns: boolean };
      is_org_owner: { Args: { _org: string }; Returns: boolean };
      is_partner_caller: { Args: never; Returns: boolean };
      is_partner_owner: { Args: { _org: string }; Returns: boolean };
      is_reserved_slug: { Args: { _slug: string }; Returns: boolean };
      is_slug_available: { Args: { _slug: string }; Returns: boolean };
      join_link_preview: {
        Args: { _token: string };
        Returns: {
          allowed_domains: string[];
          logo_url: string;
          org_name: string;
          org_slug: string;
          status: string;
        }[];
      };
      join_workspace_by_link: {
        Args: { _token: string };
        Returns: {
          allowed_domains: string[];
          auto_join: boolean;
          created_at: string;
          data: Json;
          id: string;
          join_link_enabled: boolean;
          join_token_hash: string | null;
          kind: string;
          logo_url: string | null;
          name: string;
          owner_id: string | null;
          partner_default_role: string | null;
          slug: string;
        };
        SetofOptions: {
          from: "*";
          to: "organizations";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      kit_define_role: {
        Args: {
          _based_on: string;
          _description: string;
          _key: string;
          _kind: string;
          _label: string;
          _levels?: Json;
        };
        Returns: string;
      };
      kit_delete_role: { Args: { _key: string }; Returns: undefined };
      kit_merge_anon_data: {
        Args: { _from: string; _to: string };
        Returns: Json;
      };
      kit_register_anon_data: {
        Args: { _has_data_fn: string; _merge_fn: string; _module: string };
        Returns: undefined;
      };
      kit_register_app_schedule: {
        Args: { _cron: string; _name: string; _path: string };
        Returns: undefined;
      };
      kit_register_housekeeping: {
        Args: { _fn: string; _module: string };
        Returns: undefined;
      };
      kit_register_permissions: {
        Args: { _module: string; _perms: Json };
        Returns: number;
      };
      kit_register_retention: {
        Args: { _class: string; _description?: string; _keep_days: number };
        Returns: undefined;
      };
      kit_reset_role_permissions: {
        Args: { _role: string };
        Returns: undefined;
      };
      kit_role_level: {
        Args: { _key: string; _role: string };
        Returns: string;
      };
      kit_save_role: {
        Args: {
          _based_on?: string;
          _description?: string;
          _key: string;
          _kind?: string;
          _label: string;
        };
        Returns: {
          based_on: string | null;
          created_at: string;
          description: string | null;
          is_system: boolean;
          key: string;
          kind: string;
          label: string;
          rank: number;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "kit_roles";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      kit_scheduler_status: { Args: never; Returns: Json };
      kit_set_embed_origins: {
        Args: { _module: string; _origins: string[] };
        Returns: undefined;
      };
      kit_set_role_permissions: {
        Args: { _levels: Json; _role: string };
        Returns: number;
      };
      kit_set_user_role: {
        Args: { _role: string; _user: string };
        Returns: undefined;
      };
      kit_unregister_anon_data: {
        Args: { _module: string };
        Returns: undefined;
      };
      kit_unregister_app_schedule: {
        Args: { _name: string };
        Returns: undefined;
      };
      kit_unregister_housekeeping: {
        Args: { _module: string };
        Returns: undefined;
      };
      kit_unregister_permissions: {
        Args: { _module: string };
        Returns: undefined;
      };
      mod_billing_adapter_stripe_set_webhook_secret: {
        Args: { _secret: string };
        Returns: undefined;
      };
      mod_billing_adapter_stripe_webhook_secret: {
        Args: never;
        Returns: string;
      };
      mod_billing_apply_subscription: {
        Args: { _event_at: string; _row: Json };
        Returns: boolean;
      };
      mod_billing_claim_event: {
        Args: { _id: string; _provider: string; _type: string };
        Returns: string;
      };
      mod_billing_claim_webhook_event: {
        Args: { _id: string; _type: string };
        Returns: string;
      };
      mod_billing_finish_event: {
        Args: { _id: string; _ok: boolean; _provider: string };
        Returns: undefined;
      };
      mod_billing_purge: { Args: never; Returns: number };
      mod_billing_set_webhook_secret: {
        Args: { _secret: string };
        Returns: undefined;
      };
      mod_billing_user_id_by_email: {
        Args: { _email: string };
        Returns: string;
      };
      mod_billing_webhook_secret: { Args: never; Returns: string };
      mod_chat_claim_outbound: {
        Args: { _day: string; _limit: number; _sender: string };
        Returns: boolean;
      };
      mod_chat_match_content: {
        Args: {
          match_count?: number;
          min_similarity?: number;
          query_embedding: string;
        };
        Returns: {
          access_level: string;
          collection: string;
          content: string;
          doc_id: string;
          id: string;
          similarity: number;
          title: string;
          url: string;
        }[];
      };
      mod_client_portal_access_ok: { Args: never; Returns: boolean };
      mod_client_portal_account_name: {
        Args: { _account: string };
        Returns: string;
      };
      mod_client_portal_account_open: {
        Args: { _account: string };
        Returns: boolean;
      };
      mod_client_portal_active_account: { Args: never; Returns: string };
      mod_client_portal_add_attachment: {
        Args: {
          _account?: string;
          _contact?: string;
          _file_name: string;
          _is_internal: boolean;
          _mime_type: string;
          _owner_id: string;
          _owner_type: string;
          _path: string;
          _scope: string;
          _size: number;
          _uploaded_by: string;
        };
        Returns: string;
      };
      mod_client_portal_add_case_comment: {
        Args: { _body: string; _case: string };
        Returns: Json;
      };
      mod_client_portal_after_client_reply: {
        Args: { _case: string };
        Returns: undefined;
      };
      mod_client_portal_apply_inbound_email: {
        Args: {
          _from: string;
          _from_name: string;
          _full_text?: string;
          _message_id: string;
          _provider: string;
          _subject: string;
          _text: string;
          _to: string[];
        };
        Returns: Json;
      };
      mod_client_portal_assert_client: { Args: never; Returns: undefined };
      mod_client_portal_assert_writable: { Args: never; Returns: undefined };
      mod_client_portal_authorize_upload: {
        Args: { _owner_id: string; _owner_type: string };
        Returns: {
          account_id: string;
          contact_id: string;
          is_internal: boolean;
          scope_id: string;
        }[];
      };
      mod_client_portal_can_see: {
        Args: { _account: string; _contact: string };
        Returns: boolean;
      };
      mod_client_portal_case: { Args: { _id: string }; Returns: Json };
      mod_client_portal_case_json: {
        Args: {
          _c: Database["public"]["Tables"]["mod_crm_cases"]["Row"];
          _me: string;
        };
        Returns: Json;
      };
      mod_client_portal_case_recipient: {
        Args: { _case: Database["public"]["Tables"]["mod_crm_cases"]["Row"] };
        Returns: string;
      };
      mod_client_portal_cases: {
        Args: {
          _filter?: string;
          _limit?: number;
          _offset?: number;
          _q?: string;
        };
        Returns: Json;
      };
      mod_client_portal_complete_task: {
        Args: { _done?: boolean; _id: string };
        Returns: Json;
      };
      mod_client_portal_consistency: {
        Args: never;
        Returns: {
          detail: string;
          kind: string;
          name: string;
          record_id: string;
        }[];
      };
      mod_client_portal_contact_name: {
        Args: { _contact: string };
        Returns: string;
      };
      mod_client_portal_create_case: {
        Args: {
          _description?: string;
          _labels?: string[];
          _opportunity?: string;
          _priority?: string;
          _subject: string;
          _type?: string;
        };
        Returns: Json;
      };
      mod_client_portal_create_client_workspace: {
        Args: { _account: string; _name?: string };
        Returns: string;
      };
      mod_client_portal_create_opportunity_project: {
        Args: { _opportunity: string };
        Returns: Json;
      };
      mod_client_portal_crm_internal: {
        Args: { _on: boolean };
        Returns: string;
      };
      mod_client_portal_housekeeping: { Args: never; Returns: Json };
      mod_client_portal_identity: {
        Args: never;
        Returns: {
          account_ids: string[];
          contact_id: string;
          scope_id: string;
          visibility: string;
        }[];
      };
      mod_client_portal_internal: { Args: never; Returns: boolean };
      mod_client_portal_is_staff: { Args: never; Returns: boolean };
      mod_client_portal_kit_housekeeping: { Args: never; Returns: number };
      mod_client_portal_me: { Args: never; Returns: Json };
      mod_client_portal_open_accounts: { Args: never; Returns: string[] };
      mod_client_portal_opportunities: {
        Args: never;
        Returns: {
          account_id: string;
          id: string;
          name: string;
          stage_name: string;
        }[];
      };
      mod_client_portal_parse_reply_address: {
        Args: { _address: string };
        Returns: {
          id: string;
          kind: string;
        }[];
      };
      mod_client_portal_partner: { Args: never; Returns: Json };
      mod_client_portal_partner_accounts: { Args: never; Returns: string[] };
      mod_client_portal_person_name: {
        Args: { _user: string };
        Returns: string;
      };
      mod_client_portal_pick_owner: {
        Args: { _scope: string };
        Returns: string;
      };
      mod_client_portal_preview_account: { Args: never; Returns: string };
      mod_client_portal_preview_org: { Args: never; Returns: string };
      mod_client_portal_previewing: { Args: never; Returns: boolean };
      mod_client_portal_register_provider: {
        Args: {
          _description?: string;
          _icon?: string;
          _kinds?: string[];
          _name: string;
          _settings_href?: string;
          _slug: string;
        };
        Returns: undefined;
      };
      mod_client_portal_reply_address: {
        Args: { _id: string; _kind: string };
        Returns: string;
      };
      mod_client_portal_request_quote: {
        Args: {
          _budget?: string;
          _details: string;
          _summary: string;
          _timeline?: string;
        };
        Returns: Json;
      };
      mod_client_portal_respond_quote: {
        Args: {
          _accept: boolean;
          _name?: string;
          _quote: string;
          _reason?: string;
        };
        Returns: Json;
      };
      mod_client_portal_save_settings: {
        Args: { _patch: Json };
        Returns: {
          access: string;
          assign_round_robin: boolean;
          client_priorities: string[];
          client_types: string[];
          default_visibility: string;
          email_to_case: boolean;
          forms_enabled: boolean;
          id: boolean;
          inbound_domain: string | null;
          messaging_enabled: boolean;
          quote_accept_stage: string;
          quote_currency: string;
          quote_terms: string | null;
          quote_valid_days: number;
          quotes_enabled: boolean;
          reopen_on_reply: boolean;
          reply_by_email: boolean;
          reply_local: string;
          reply_status: string;
          status_labels: Json;
          tenancy: string;
          updated_at: string;
          updated_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "mod_client_portal_site";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mod_client_portal_send_quote: { Args: { _quote: string }; Returns: Json };
      mod_client_portal_set_account: {
        Args: { _account: string; _enabled: boolean; _visibility?: string };
        Returns: undefined;
      };
      mod_client_portal_set_case_open: {
        Args: { _case: string; _open: boolean };
        Returns: Json;
      };
      mod_client_portal_set_contact: {
        Args: { _contact: string; _status: string };
        Returns: {
          email: string;
          linked_user_id: string;
          name: string;
        }[];
      };
      mod_client_portal_staff_reply: {
        Args: { _body: string; _case: string; _internal?: boolean };
        Returns: Json;
      };
      mod_client_portal_staff_sees_case: {
        Args: { _c: Database["public"]["Tables"]["mod_crm_cases"]["Row"] };
        Returns: boolean;
      };
      mod_client_portal_staff_set_case_open: {
        Args: { _case: string; _open: boolean };
        Returns: Json;
      };
      mod_client_portal_staff_view: { Args: never; Returns: string };
      mod_client_portal_status_view: {
        Args: { _status: string };
        Returns: Json;
      };
      mod_client_portal_submit_form: {
        Args: {
          _answers: Json;
          _form_id: string;
          _form_title: string;
          _submission_id?: string;
        };
        Returns: Json;
      };
      mod_client_portal_sync_apply: {
        Args: {
          _connection: string;
          _event_key: string;
          _external_id: string;
          _kind: string;
          _parent_external_id?: string;
          _patch: Json;
          _version?: string;
        };
        Returns: Json;
      };
      mod_client_portal_sync_claim: {
        Args: { _limit?: number; _provider: string };
        Returns: {
          attempts: number;
          changed_at: string;
          changed_fields: string[];
          claimed_until: string | null;
          connection_id: string;
          id: number;
          last_error: string | null;
          local_id: string;
          local_kind: string;
          op: string;
          processed_at: string | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "mod_client_portal_sync_outbox";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      mod_client_portal_sync_complete: {
        Args: { _error?: string; _ids: number[] };
        Returns: undefined;
      };
      mod_client_portal_sync_link: {
        Args: {
          _connection: string;
          _external_id: string;
          _external_url?: string;
          _kind: string;
          _local_id: string;
          _version?: string;
        };
        Returns: undefined;
      };
      mod_client_portal_tasks: {
        Args: {
          _filter?: string;
          _limit?: number;
          _offset?: number;
          _q?: string;
          _scope?: string;
        };
        Returns: Json;
      };
      mod_client_portal_thread_to_case: {
        Args: { _thread: string };
        Returns: Json;
      };
      mod_client_portal_threads_with_unread: {
        Args: { _limit?: number; _offset?: number; _status?: string };
        Returns: {
          account_id: string;
          account_name: string;
          assigned_to: string;
          case_id: string;
          contact_id: string;
          contact_name: string;
          created_at: string;
          id: string;
          last_message_at: string;
          last_message_kind: string;
          last_message_preview: string;
          status: string;
          subject: string;
          unread: number;
        }[];
      };
      mod_client_portal_unregister_provider: {
        Args: { _slug: string };
        Returns: undefined;
      };
      mod_client_portal_view_accounts: { Args: never; Returns: string[] };
      mod_crm_access_mode: { Args: never; Returns: string };
      mod_crm_access_ok: { Args: never; Returns: boolean };
      mod_crm_account_overview: { Args: { _account: string }; Returns: Json };
      mod_crm_assign_partner: {
        Args: { _account?: string; _contact?: string; _partner_org: string };
        Returns: string;
      };
      mod_crm_audit: {
        Args: {
          _action: string;
          _details?: Json;
          _object?: string;
          _record?: string;
          _scope: string;
        };
        Returns: undefined;
      };
      mod_crm_backfill_cases: { Args: never; Returns: number };
      mod_crm_backfill_signups: { Args: never; Returns: Json };
      mod_crm_bulk_update: {
        Args: {
          _field: string;
          _ids: string[];
          _object: string;
          _scope: string;
          _value: string;
        };
        Returns: number;
      };
      mod_crm_bulk_update_each: {
        Args: {
          _field: string;
          _ids: string[];
          _object: string;
          _scope: string;
          _value: string;
        };
        Returns: {
          id: string;
          reason: string;
          result: string;
        }[];
      };
      mod_crm_can: {
        Args: {
          _action: string;
          _object: string;
          _owner: string;
          _scope: string;
        };
        Returns: boolean;
      };
      mod_crm_can_manage_partners: { Args: never; Returns: boolean };
      mod_crm_company_scope: { Args: never; Returns: string };
      mod_crm_convert_lead: {
        Args: {
          _account_id?: string;
          _account_name?: string;
          _contact_id?: string;
          _converted_status?: string;
          _create_opportunity?: boolean;
          _lead: string;
          _opportunity_name?: string;
          _owner?: string;
        };
        Returns: Json;
      };
      mod_crm_current_scope: { Args: { _org?: string }; Returns: Json };
      mod_crm_customer_identity: {
        Args: never;
        Returns: {
          account_ids: string[];
          contact_id: string;
          scope_id: string;
        }[];
      };
      mod_crm_dashboard: {
        Args: { _from: string; _scope: string; _to: string };
        Returns: Json;
      };
      mod_crm_delete_case_comment: {
        Args: { _comment: string };
        Returns: boolean;
      };
      mod_crm_delete_person: {
        Args: { _id: string; _object: string };
        Returns: undefined;
      };
      mod_crm_domain_of: { Args: { _email: string }; Returns: string };
      mod_crm_ensure_account: { Args: { _org: string }; Returns: string };
      mod_crm_ensure_contact: { Args: { _user: string }; Returns: string };
      mod_crm_ensure_scope: { Args: { _org?: string }; Returns: Json };
      mod_crm_housekeeping: { Args: never; Returns: number };
      mod_crm_internal: { Args: never; Returns: boolean };
      mod_crm_is_client: { Args: never; Returns: boolean };
      mod_crm_is_employee: {
        Args: { _email: string; _scope: string; _user: string };
        Returns: boolean;
      };
      mod_crm_is_employee_email: {
        Args: { _email: string; _scope: string };
        Returns: boolean;
      };
      mod_crm_is_partner: { Args: never; Returns: boolean };
      mod_crm_is_public_domain: { Args: { _domain: string }; Returns: boolean };
      mod_crm_is_staff: { Args: never; Returns: boolean };
      mod_crm_kit_role: { Args: never; Returns: string };
      mod_crm_link_membership: {
        Args: { _at: string; _org: string; _role: string; _user: string };
        Returns: undefined;
      };
      mod_crm_load_sample_data: { Args: { _scope: string }; Returns: Json };
      mod_crm_log_event: {
        Args: {
          _account: string;
          _at?: string;
          _body: string;
          _case?: string;
          _contact: string;
          _data?: Json;
          _kind: string;
          _lead: string;
          _opportunity?: string;
          _scope: string;
          _source: string;
          _source_id: string;
          _title: string;
          _url: string;
        };
        Returns: undefined;
      };
      mod_crm_log_sync_error: {
        Args: { _details: string; _source: string };
        Returns: undefined;
      };
      mod_crm_make_partner: {
        Args: { _account: string; _default_role?: string };
        Returns: string;
      };
      mod_crm_mark_viewed: {
        Args: { _id: string; _object: string; _scope: string };
        Returns: undefined;
      };
      mod_crm_merge: {
        Args: {
          _losers: string[];
          _master: string;
          _object: string;
          _values?: Json;
        };
        Returns: string;
      };
      mod_crm_merge_records: {
        Args: { _losers: string[]; _master: string; _object: string };
        Returns: string;
      };
      mod_crm_partner_account_ids: { Args: never; Returns: string[] };
      mod_crm_partner_contact_ids: { Args: never; Returns: string[] };
      mod_crm_partner_ensure_scope: { Args: never; Returns: Json };
      mod_crm_partner_opportunity_ids: { Args: never; Returns: string[] };
      mod_crm_partner_org: { Args: never; Returns: string };
      mod_crm_partner_people: {
        Args: never;
        Returns: {
          avatar_url: string;
          display_name: string;
          user_id: string;
        }[];
      };
      mod_crm_partner_scope: { Args: never; Returns: Json };
      mod_crm_partners_enabled: { Args: never; Returns: boolean };
      mod_crm_purge: { Args: { _scope?: string }; Returns: Json };
      mod_crm_refresh_billing: { Args: { _scope?: string }; Returns: number };
      mod_crm_register_connector: {
        Args: {
          _description?: string;
          _icon?: string;
          _name: string;
          _settings_href?: string;
          _slug: string;
        };
        Returns: undefined;
      };
      mod_crm_register_record_link: {
        Args: {
          _href_template: string;
          _icon?: string;
          _label: string;
          _module: string;
          _object: string;
          _sort_order?: number;
        };
        Returns: undefined;
      };
      mod_crm_remove_sample_data: {
        Args: { _scope: string };
        Returns: undefined;
      };
      mod_crm_report: {
        Args: {
          _date_field?: string;
          _field?: string;
          _filters?: Json;
          _from?: string;
          _group_by?: string;
          _limit?: number;
          _measure?: string;
          _object: string;
          _scope: string;
          _to?: string;
        };
        Returns: {
          group_key: string;
          records: number;
          value: number;
        }[];
      };
      mod_crm_role: { Args: { _scope: string }; Returns: string };
      mod_crm_round_robin_next: { Args: { _scope: string }; Returns: string };
      mod_crm_run_report: {
        Args: {
          _aggregate?: string;
          _aggregate_field?: string;
          _date_field?: string;
          _filters?: Json;
          _from?: string;
          _group_by?: string[];
          _limit?: number;
          _object: string;
          _scope: string;
          _to?: string;
        };
        Returns: {
          group1: string;
          group2: string;
          records: number;
          value: number;
        }[];
      };
      mod_crm_scope_has_member: {
        Args: { _scope: string; _user: string };
        Returns: boolean;
      };
      mod_crm_search: {
        Args: { _limit?: number; _q: string; _scope: string };
        Returns: {
          badge: string;
          id: string;
          object: string;
          score: number;
          subtitle: string;
          title: string;
        }[];
      };
      mod_crm_seed_case_picklists: {
        Args: { _scope: string };
        Returns: undefined;
      };
      mod_crm_seed_picklists: { Args: { _scope: string }; Returns: undefined };
      mod_crm_set_access: { Args: { _access: string }; Returns: string };
      mod_crm_set_member: {
        Args: {
          _role?: string;
          _scope: string;
          _sync_mailbox?: boolean;
          _user: string;
        };
        Returns: undefined;
      };
      mod_crm_set_operator_crm: {
        Args: { _on?: boolean; _scope: string; _sync_existing?: boolean };
        Returns: undefined;
      };
      mod_crm_set_owner: {
        Args: {
          _ids: string[];
          _object: string;
          _owner: string;
          _scope: string;
        };
        Returns: number;
      };
      mod_crm_set_owner_each: {
        Args: {
          _ids: string[];
          _object: string;
          _owner: string;
          _scope: string;
        };
        Returns: {
          id: string;
          reason: string;
          result: string;
        }[];
      };
      mod_crm_set_partner_member_limits: {
        Args: {
          _accounts?: string[];
          _contacts?: string[];
          _partner_org: string;
          _user: string;
        };
        Returns: undefined;
      };
      mod_crm_set_partners_enabled: {
        Args: { _on: boolean };
        Returns: boolean;
      };
      mod_crm_setting_on: { Args: { _name: string }; Returns: boolean };
      mod_crm_staff_admin: { Args: { _scope: string }; Returns: boolean };
      mod_crm_staff_member: { Args: { _scope: string }; Returns: boolean };
      mod_crm_sync_claim: {
        Args: { _limit?: number };
        Returns: {
          account_email: string;
          backfill_days: number;
          calendar_updated_min: string | null;
          created_at: string;
          gmail_history_id: string | null;
          id: string;
          last_error: string | null;
          last_synced_at: string | null;
          locked_until: string | null;
          mode: string;
          next_sync_at: string;
          org_id: string | null;
          provider: string;
          scope_id: string;
          scopes: string[];
          status: string;
          sync_calendar: boolean;
          sync_email: boolean;
          user_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "mod_crm_sync_connections";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      mod_crm_sync_workspace: {
        Args: never;
        Returns: {
          ai_enabled: boolean;
          created_at: string;
          currency_iso_code: string;
          default_owner_id: string | null;
          employee_domains: string[];
          fiscal_year_start_month: number;
          form_capture: Json;
          google_sync_mode: string;
          hs_portal_id: string | null;
          log_email_bodies: boolean;
          next_case_number: number;
          org_id: string | null;
          quarterly_target: number | null;
          receives_signups: boolean;
          retention_days: number;
          round_robin_cursor: number;
          round_robin_user_ids: string[];
          scope_id: string;
          tab_config: Json;
          template: string;
          updated_at: string;
          user_id: string | null;
          visibility: Json;
        };
        SetofOptions: {
          from: "*";
          to: "mod_crm_settings";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mod_crm_table_for: { Args: { _object: string }; Returns: string };
      mod_crm_timeline: {
        Args: {
          _before?: string;
          _id: string;
          _limit?: number;
          _object: string;
        };
        Returns: {
          actor_id: string;
          body: string;
          id: string;
          kind: string;
          meta: Json;
          occurred_at: string;
          status: string;
          title: string;
        }[];
      };
      mod_crm_unassign_partner: {
        Args: { _account?: string; _contact?: string; _partner_org: string };
        Returns: undefined;
      };
      mod_crm_unmake_partner: {
        Args: { _account: string };
        Returns: undefined;
      };
      mod_crm_unregister_module: {
        Args: { _module: string };
        Returns: undefined;
      };
      mod_crm_workspace_members: {
        Args: { _scope: string };
        Returns: {
          avatar_url: string;
          display_name: string;
          email: string;
          role: string;
          role_override: string;
          sync_mailbox: boolean;
          user_id: string;
          workspace_role: string;
        }[];
      };
      mod_notifications_audience: {
        Args: {
          _audience: string;
          _tag_names?: string[];
          _user_ids?: string[];
        };
        Returns: {
          user_id: string;
        }[];
      };
      mod_notifications_audience_tokens: {
        Args: {
          _after?: string;
          _audience: string;
          _limit?: number;
          _tag_names?: string[];
          _user_ids?: string[];
        };
        Returns: {
          id: string;
          token: string;
        }[];
      };
      mod_notifications_broadcast: {
        Args: {
          _audience?: string;
          _body?: string;
          _category: string;
          _data?: Json;
          _dedupe_key: string;
          _source_module?: string;
          _tag_names?: string[];
          _title?: string;
          _url?: string;
          _user_ids?: string[];
        };
        Returns: number;
      };
      mod_notifications_emit: {
        Args: {
          _actor?: string;
          _body?: string;
          _category: string;
          _channels?: string[];
          _data?: Json;
          _dedupe_key?: string;
          _entity_id?: string;
          _entity_type?: string;
          _payload?: Json;
          _source_module?: string;
          _title?: string;
          _url?: string;
          _user: string;
        };
        Returns: string;
      };
      mod_notifications_mark_all_read: { Args: never; Returns: number };
      mod_notifications_register_category: {
        Args: {
          _audience?: string;
          _default_channels?: string[];
          _description?: string;
          _key: string;
          _label: string;
          _module: string;
          _transactional?: boolean;
        };
        Returns: undefined;
      };
      mod_notifications_register_push_token: {
        Args: { _platform: string; _token: string };
        Returns: undefined;
      };
      mod_notifications_unread_count: { Args: never; Returns: number };
      mod_notifications_unregister_module: {
        Args: { _module: string };
        Returns: undefined;
      };
      mod_notifications_unregister_push_token: {
        Args: { _token: string };
        Returns: undefined;
      };
      mod_reminders_claim: {
        Args: { _limit?: number; _stale_after?: string };
        Returns: {
          attempts: number;
          channel: string;
          id: string;
          user_id: string;
        }[];
      };
      my_blocking_workspaces: {
        Args: never;
        Returns: {
          member_count: number;
          org_id: string;
          org_name: string;
        }[];
      };
      my_pending_invitations: {
        Args: never;
        Returns: {
          expires_at: string;
          invitation_id: string;
          inviter_name: string;
          logo_url: string;
          org_id: string;
          org_name: string;
          org_slug: string;
          role: string;
        }[];
      };
      my_permissions: {
        Args: never;
        Returns: {
          key: string;
          level: string;
        }[];
      };
      new_url_token: { Args: never; Returns: string };
      partner_workspaces: {
        Args: never;
        Returns: {
          default_role: string;
          id: string;
          members: number;
          name: string;
          slug: string;
        }[];
      };
      permission_level: { Args: { _key: string }; Returns: string };
      remove_workspace_member: {
        Args: { _org: string; _user: string };
        Returns: undefined;
      };
      resend_invitation: {
        Args: { _expires_days?: number; _invitation_id: string };
        Returns: {
          invite_email: string;
          invite_token: string;
        }[];
      };
      reset_join_link: { Args: { _org: string }; Returns: string };
      revoke_invitation: {
        Args: { _invitation_id: string };
        Returns: undefined;
      };
      save_onboarding_progress: {
        Args: {
          _completed?: boolean;
          _done?: string;
          _org_id: string;
          _step: string;
        };
        Returns: undefined;
      };
      set_domain_auto_join: {
        Args: { _enabled: boolean; _org: string };
        Returns: undefined;
      };
      set_join_link: {
        Args: { _allowed_domains?: string[]; _enabled: boolean; _org: string };
        Returns: undefined;
      };
      set_partner_default_role: {
        Args: { _org: string; _role: string };
        Returns: undefined;
      };
      set_staff_member_preview: { Args: { _org: string }; Returns: undefined };
      set_workspace_member_role: {
        Args: { _org: string; _role: string; _user: string };
        Returns: undefined;
      };
      set_workspace_partner: {
        Args: { _default_role?: string; _org: string; _partner?: boolean };
        Returns: undefined;
      };
      sha256_hex: { Args: { _value: string }; Returns: string };
      staff_create_workspace: {
        Args: { _data?: Json; _name: string; _slug?: string };
        Returns: {
          allowed_domains: string[];
          auto_join: boolean;
          created_at: string;
          data: Json;
          id: string;
          join_link_enabled: boolean;
          join_token_hash: string | null;
          kind: string;
          logo_url: string | null;
          name: string;
          owner_id: string | null;
          partner_default_role: string | null;
          slug: string;
        };
        SetofOptions: {
          from: "*";
          to: "organizations";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      staff_member_preview_org: { Args: never; Returns: string };
      staff_partner_preview_org: { Args: never; Returns: string };
      staff_rename_workspace: {
        Args: { _name: string; _org: string };
        Returns: undefined;
      };
      staff_workspaces: {
        Args: { _ids?: string[]; _limit?: number; _q?: string };
        Returns: {
          id: string;
          logo_url: string;
          member_count: number;
          name: string;
          slug: string;
        }[];
      };
      transfer_workspace_ownership: {
        Args: { _new_owner: string; _org: string };
        Returns: undefined;
      };
      user_access: { Args: { _user: string }; Returns: Json };
      user_permission_level: {
        Args: { _key: string; _user: string };
        Returns: string;
      };
      user_permissions: {
        Args: { _user: string };
        Returns: {
          key: string;
          level: string;
        }[];
      };
      workspace_invitations: {
        Args: { _org: string };
        Returns: {
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          role: string;
          status: string;
        }[];
      };
      workspace_members: {
        Args: { _after?: string; _limit?: number; _org: string };
        Returns: {
          avatar_url: string;
          display_name: string;
          email: string;
          is_you: boolean;
          joined_at: string;
          role: string;
          title: string;
          user_id: string;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;
