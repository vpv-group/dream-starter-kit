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
      mod_notes_activity: {
        Row: {
          actor_id: string | null;
          created_at: string;
          id: string;
          kind: string;
          note_id: string;
          workspace_id: string;
        };
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          note_id: string;
          workspace_id: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          note_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_notes_activity_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_activity_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_activity_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_notes_comments: {
        Row: {
          body: string | null;
          content_rich: Json;
          created_at: string;
          created_by: string;
          discussion_id: string;
          id: string;
          note_id: string;
          parent_id: string | null;
          reactions: Json;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          body?: string | null;
          content_rich?: Json;
          created_at?: string;
          created_by: string;
          discussion_id: string;
          id?: string;
          note_id: string;
          parent_id?: string | null;
          reactions?: Json;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          body?: string | null;
          content_rich?: Json;
          created_at?: string;
          created_by?: string;
          discussion_id?: string;
          id?: string;
          note_id?: string;
          parent_id?: string | null;
          reactions?: Json;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_notes_comments_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_comments_discussion_id_fkey";
            columns: ["discussion_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_discussions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_comments_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_comments_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_comments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_comments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_notes_discussions: {
        Row: {
          created_at: string;
          created_by: string | null;
          document_content: string | null;
          id: string;
          is_resolved: boolean;
          note_id: string;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          document_content?: string | null;
          id?: string;
          is_resolved?: boolean;
          note_id: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          document_content?: string | null;
          id?: string;
          is_resolved?: boolean;
          note_id?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_notes_discussions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_discussions_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_discussions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_notes_folders: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          parent_id: string | null;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          parent_id?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          parent_id?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_notes_folders_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_folders_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_folders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_folders_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_notes_grants: {
        Row: {
          created_at: string;
          id: string;
          invited_by: string | null;
          note_id: string;
          role: string;
          user_id: string;
          workspace_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          invited_by?: string | null;
          note_id: string;
          role?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          invited_by?: string | null;
          note_id?: string;
          role?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_notes_grants_invited_by_fkey";
            columns: ["invited_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_grants_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_grants_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_grants_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_notes_items: {
        Row: {
          appearance: Json;
          content: Json;
          cover_url: string | null;
          created_at: string;
          created_by: string;
          due_at: string | null;
          folder_id: string | null;
          icon: string | null;
          id: string;
          link_url: string | null;
          locked_at: string | null;
          locked_by: string | null;
          notify_level: string;
          place: string | null;
          priority: string;
          start_at: string | null;
          status: string;
          tags: string[];
          template_id: string | null;
          title: string;
          updated_at: string;
          updated_by: string | null;
          visibility: string;
          workspace_id: string;
        };
        Insert: {
          appearance?: Json;
          content?: Json;
          cover_url?: string | null;
          created_at?: string;
          created_by: string;
          due_at?: string | null;
          folder_id?: string | null;
          icon?: string | null;
          id?: string;
          link_url?: string | null;
          locked_at?: string | null;
          locked_by?: string | null;
          notify_level?: string;
          place?: string | null;
          priority?: string;
          start_at?: string | null;
          status?: string;
          tags?: string[];
          template_id?: string | null;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
          visibility?: string;
          workspace_id: string;
        };
        Update: {
          appearance?: Json;
          content?: Json;
          cover_url?: string | null;
          created_at?: string;
          created_by?: string;
          due_at?: string | null;
          folder_id?: string | null;
          icon?: string | null;
          id?: string;
          link_url?: string | null;
          locked_at?: string | null;
          locked_by?: string | null;
          notify_level?: string;
          place?: string | null;
          priority?: string;
          start_at?: string | null;
          status?: string;
          tags?: string[];
          template_id?: string | null;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
          visibility?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_notes_items_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_items_folder_id_fkey";
            columns: ["folder_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_folders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_items_locked_by_fkey";
            columns: ["locked_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_items_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_templates";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_items_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_items_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_notes_note_reads: {
        Row: {
          comments_seen_at: string;
          last_viewed_at: string;
          note_id: string;
          user_id: string;
          view_count: number;
        };
        Insert: {
          comments_seen_at?: string;
          last_viewed_at?: string;
          note_id: string;
          user_id: string;
          view_count?: number;
        };
        Update: {
          comments_seen_at?: string;
          last_viewed_at?: string;
          note_id?: string;
          user_id?: string;
          view_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "mod_notes_note_reads_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_note_reads_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_notes_share_links: {
        Row: {
          created_at: string;
          created_by: string;
          expires_at: string | null;
          id: string;
          note_id: string;
          revoked_at: string | null;
          token_hash: string;
          workspace_id: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          expires_at?: string | null;
          id?: string;
          note_id: string;
          revoked_at?: string | null;
          token_hash: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          expires_at?: string | null;
          id?: string;
          note_id?: string;
          revoked_at?: string | null;
          token_hash?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_notes_share_links_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_share_links_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_share_links_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_notes_site: {
        Row: {
          id: boolean;
          locked_by: string | null;
          locked_mode: string | null;
          mode: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          id?: boolean;
          locked_by?: string | null;
          locked_mode?: string | null;
          mode?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          id?: boolean;
          locked_by?: string | null;
          locked_mode?: string | null;
          mode?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mod_notes_site_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_notes_templates: {
        Row: {
          content: Json;
          created_at: string;
          created_by: string | null;
          icon: string | null;
          id: string;
          is_default: boolean;
          name: string;
          position: number;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          content?: Json;
          created_at?: string;
          created_by?: string | null;
          icon?: string | null;
          id?: string;
          is_default?: boolean;
          name: string;
          position?: number;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          content?: Json;
          created_at?: string;
          created_by?: string | null;
          icon?: string | null;
          id?: string;
          is_default?: boolean;
          name?: string;
          position?: number;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_notes_templates_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_templates_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_notes_versions: {
        Row: {
          bookmarked: boolean;
          content: Json;
          cover_url: string | null;
          created_at: string;
          created_by: string | null;
          icon: string | null;
          id: string;
          locked: boolean;
          note_id: string;
          title: string;
          workspace_id: string;
        };
        Insert: {
          bookmarked?: boolean;
          content?: Json;
          cover_url?: string | null;
          created_at?: string;
          created_by?: string | null;
          icon?: string | null;
          id?: string;
          locked?: boolean;
          note_id: string;
          title: string;
          workspace_id: string;
        };
        Update: {
          bookmarked?: boolean;
          content?: Json;
          cover_url?: string | null;
          created_at?: string;
          created_by?: string | null;
          icon?: string | null;
          id?: string;
          locked?: boolean;
          note_id?: string;
          title?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_notes_versions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_versions_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_versions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_notes_views: {
        Row: {
          config: Json;
          created_at: string;
          created_by: string | null;
          icon: string | null;
          id: string;
          layout: string;
          name: string;
          position: number;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          config?: Json;
          created_at?: string;
          created_by?: string | null;
          icon?: string | null;
          id?: string;
          layout: string;
          name: string;
          position?: number;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          config?: Json;
          created_at?: string;
          created_by?: string | null;
          icon?: string | null;
          id?: string;
          layout?: string;
          name?: string;
          position?: number;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mod_notes_views_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_views_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "mod_notes_workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      mod_notes_workspaces: {
        Row: {
          archived_at: string | null;
          created_at: string;
          id: string;
          kind: string;
          name: string;
          org_id: string | null;
          owner_id: string | null;
          sample_notes_seeded: boolean;
        };
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          name: string;
          org_id?: string | null;
          owner_id?: string | null;
          sample_notes_seeded?: boolean;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          name?: string;
          org_id?: string | null;
          owner_id?: string | null;
          sample_notes_seeded?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "mod_notes_workspaces_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mod_notes_workspaces_owner_id_fkey";
            columns: ["owner_id"];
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
      mod_notes_access_ok: { Args: never; Returns: boolean };
      mod_notes_can_manage: { Args: { _ws: string }; Returns: boolean };
      mod_notes_effective_mode: { Args: never; Returns: string };
      mod_notes_emit_comment_notifications: {
        Args: { _comment_id: string };
        Returns: undefined;
      };
      mod_notes_emit_share_notification: {
        Args: { _invited_by: string; _note_id: string; _user_id: string };
        Returns: undefined;
      };
      mod_notes_emit_visibility_shared: {
        Args: { _actor: string; _note_id: string };
        Returns: undefined;
      };
      mod_notes_ensure_workspace: {
        Args: { _org?: string };
        Returns: {
          archived_at: string | null;
          created_at: string;
          id: string;
          kind: string;
          name: string;
          org_id: string | null;
          owner_id: string | null;
          sample_notes_seeded: boolean;
        };
        SetofOptions: {
          from: "*";
          to: "mod_notes_workspaces";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mod_notes_is_staff: { Args: never; Returns: boolean };
      mod_notes_lock_mode: {
        Args: { _by: string; _mode: string };
        Returns: undefined;
      };
      mod_notes_mode: { Args: never; Returns: string };
      mod_notes_my_workspace_ids: { Args: never; Returns: string[] };
      mod_notes_resolve_share: {
        Args: { _token_hash: string };
        Returns: {
          content: Json;
          icon: string;
          note_id: string;
          title: string;
          updated_at: string;
          workspace_id: string;
        }[];
      };
      mod_notes_seed_sample_notes: {
        Args: { _created_by: string; _workspace_id: string };
        Returns: undefined;
      };
      mod_notes_set_mode: { Args: { _mode: string }; Returns: undefined };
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
