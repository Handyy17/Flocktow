export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      business_members: {
        Row: {
          id: string; business_id: string; user_id: string; role: "owner";
          granted_at: string; revoked_at: string | null;
        };
        ComputedFields: never; Insert: never; Update: never;
        Relationships: [{
          foreignKeyName: "business_members_business_id_fkey";
          columns: ["business_id"];
          isOneToOne: false;
          referencedRelation: "businesses";
          referencedColumns: ["id"];
        }];
      };
      hosts: {
        Row: {
          id: string; business_id: string; name: string; platform: string; active: boolean;
          version: number; created_at: string; updated_at: string;
        };
        ComputedFields: never; Insert: never; Update: never; Relationships: [];
      };
      host_shifts: {
        Row: {
          business_id: string; host_id: string; position: number; shift_start: string; shift_end: string; days: number[];
          location: string; version: number;
        };
        ComputedFields: never; Insert: never; Update: never; Relationships: [];
      };
      host_attendance: {
        Row: {
          id: string; business_id: string; host_id: string; work_date: string; shift_start: string; shift_end: string;
          location: string | null; check_in: string | null; check_out: string | null; status: string; version: number; created_at: string; updated_at: string;
        };
        ComputedFields: never; Insert: never; Update: never; Relationships: [];
      };
      host_attendance_changes: {
        Row: {
          business_id: string; host_id: string; attendance_id: string | null; actor: string; action: string;
          request_id: string; command: Json; reason: string | null; before_data: Json | null; after_data: Json; created_at: string;
        };
        ComputedFields: never; Insert: never; Update: never; Relationships: [];
      };
      live_sessions: {
        Row: {
          id: string; business_id: string; host_id: string; attendance_id: string; platform: string; note: string | null;
          started_at: string; ended_at: string | null; version: number; created_at: string; updated_at: string;
        };
        ComputedFields: never; Insert: never; Update: never; Relationships: [];
      };
      live_session_changes: {
        Row: {
          business_id: string; session_id: string; actor: string; action: string; request_id: string; command: Json;
          reason: string | null; before_data: Json | null; after_data: Json; created_at: string;
        };
        ComputedFields: never; Insert: never; Update: never; Relationships: [];
      };
      assets: {
        Row: {
          id: string; business_id: string; asset_number: number; purchase_date: string;
          name: string; category: string; location: string; cost: number; residual: number; life: number; status: string;
          version: number; created_by: string; created_at: string; updated_at: string; deleted_at: string | null;
        };
        ComputedFields: never;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      asset_changes: {
        Row: {
          business_id: string; asset_id: string; actor: string; action: string; request_id: string; command: Json;
          before_data: Json | null; after_data: Json; created_at: string;
        };
        ComputedFields: never;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      operating_expenses: {
        Row: {
          id: string; business_id: string; request_id: string; request_payload: Json;
          expense_date: string; category: string; description: string; amount: number; status: string; method: string;
          version: number; created_by: string; created_at: string; updated_at: string; deleted_at: string | null;
        };
        ComputedFields: never;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      operating_expense_changes: {
        Row: {
          id: string; business_id: string; expense_id: string; actor: string; action: string;
          before_data: Json | null; after_data: Json; created_at: string;
        };
        ComputedFields: never;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      businesses: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          owner_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          owner_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          owner_id?: string;
        };
        Relationships: [];
      };
      import_changes: {
        Row: {
          after_data: NonNullable<Json>;
          after_version: number;
          before_data: Json | null;
          business_id: string;
          expected_version: number | null;
          external_id: string | null;
          kind: string;
          linked_hash: string | null;
          linked_version: number | null;
          record_id: string;
          sample: boolean;
          session_id: string;
          store_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          after_data: NonNullable<Json>;
          after_version: number;
          before_data?: Json | null;
          business_id: string;
          expected_version?: number | null;
          external_id?: string | null;
          kind: string;
          linked_hash?: string | null;
          linked_version?: number | null;
          record_id: string;
          sample?: boolean;
          session_id: string;
          store_id?: string | null;
        };
        Update: {
          after_data?: NonNullable<Json>;
          after_version?: number;
          before_data?: Json | null;
          business_id?: string;
          expected_version?: number | null;
          external_id?: string | null;
          kind?: string;
          linked_hash?: string | null;
          linked_version?: number | null;
          record_id?: string;
          sample?: boolean;
          session_id?: string;
          store_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "import_changes_business_id_session_id_fkey";
            columns: ["business_id", "session_id"];
            isOneToOne: false;
            referencedRelation: "import_batches";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "import_changes_business_id_session_id_fkey";
            columns: ["business_id", "session_id"];
            isOneToOne: false;
            referencedRelation: "import_sessions";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      import_examples: {
        Row: {
          business_id: string;
          id: string;
          payload: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          id?: string;
          payload: NonNullable<Json>;
        };
        Update: {
          business_id?: string;
          id?: string;
          payload?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "import_examples_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "import_settings";
            referencedColumns: ["business_id"];
          },
        ];
      };
      import_sessions: {
        Row: {
          actor: string;
          business_id: string;
          changes: number | null;
          committed_at: string | null;
          expires_at: string;
          files: NonNullable<Json>;
          id: string;
          parts: number;
          revision: number;
          row_count: number;
        };
        ComputedFields: never;
        Insert: {
          actor: string;
          business_id: string;
          changes?: number | null;
          committed_at?: string | null;
          expires_at?: string;
          files: NonNullable<Json>;
          id: string;
          parts: number;
          revision: number;
          row_count: number;
        };
        Update: {
          actor?: string;
          business_id?: string;
          changes?: number | null;
          committed_at?: string | null;
          expires_at?: string;
          files?: NonNullable<Json>;
          id?: string;
          parts?: number;
          revision?: number;
          row_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "import_sessions_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "import_settings";
            referencedColumns: ["business_id"];
          },
        ];
      };
      import_settings: {
        Row: {
          business_id: string;
          revision: number;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          revision?: number;
        };
        Update: {
          business_id?: string;
          revision?: number;
        };
        Relationships: [
          {
            foreignKeyName: "import_settings_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: true;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      import_staging: {
        Row: {
          business_id: string;
          digest: string;
          part: number;
          payload: Json | null;
          session_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          digest: string;
          part: number;
          payload?: Json | null;
          session_id: string;
        };
        Update: {
          business_id?: string;
          digest?: string;
          part?: number;
          payload?: Json | null;
          session_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "import_staging_business_id_session_id_fkey";
            columns: ["business_id", "session_id"];
            isOneToOne: false;
            referencedRelation: "import_batches";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "import_staging_business_id_session_id_fkey";
            columns: ["business_id", "session_id"];
            isOneToOne: false;
            referencedRelation: "import_sessions";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      import_undos: {
        Row: {
          actor: string;
          business_id: string;
          preserved: string[];
          revision: number;
          sample: boolean;
          session_id: string;
          undone_at: string;
        };
        ComputedFields: never;
        Insert: {
          actor: string;
          business_id: string;
          preserved: string[];
          revision: number;
          sample: boolean;
          session_id: string;
          undone_at?: string;
        };
        Update: {
          actor?: string;
          business_id?: string;
          preserved?: string[];
          revision?: number;
          sample?: boolean;
          session_id?: string;
          undone_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "import_undos_business_id_session_id_fkey";
            columns: ["business_id", "session_id"];
            isOneToOne: false;
            referencedRelation: "import_batches";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "import_undos_business_id_session_id_fkey";
            columns: ["business_id", "session_id"];
            isOneToOne: false;
            referencedRelation: "import_sessions";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      marketplace_reports: {
        Row: {
          business_id: string;
          event_date: string | null;
          event_key: string;
          external_id: string;
          id: string;
          kind: string;
          payload: NonNullable<Json>;
          platform: string;
          store_id: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          event_date?: string | null;
          event_key: string;
          external_id: string;
          id?: string;
          kind: string;
          payload: NonNullable<Json>;
          platform: string;
          store_id: string;
          version?: number;
        };
        Update: {
          business_id?: string;
          event_date?: string | null;
          event_key?: string;
          external_id?: string;
          id?: string;
          kind?: string;
          payload?: NonNullable<Json>;
          platform?: string;
          store_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "marketplace_reports_business_id_platform_store_id_fkey";
            columns: ["business_id", "platform", "store_id"];
            isOneToOne: false;
            referencedRelation: "marketplace_stores";
            referencedColumns: ["business_id", "platform", "id"];
          },
        ];
      };
      marketplace_stores: {
        Row: {
          business_id: string;
          id: string;
          name: string;
          platform: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          id?: string;
          name: string;
          platform: string;
        };
        Update: {
          business_id?: string;
          id?: string;
          name?: string;
          platform?: string;
        };
        Relationships: [
          {
            foreignKeyName: "marketplace_stores_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "import_settings";
            referencedColumns: ["business_id"];
          },
        ];
      };
      products: {
        Row: {
          barcode: string | null;
          business_id: string;
          category: string;
          color: string;
          cost_price: number;
          created_at: string;
          id: string;
          is_active: boolean;
          location: string;
          min_stock: number;
          name: string;
          selling_price: number;
          size: string;
          sku: string;
          stock_qty: number;
          updated_at: string;
          variant: string;
        };
        ComputedFields: never;
        Insert: {
          barcode?: string | null;
          business_id: string;
          category?: string;
          color?: string;
          cost_price?: number;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          location?: string;
          min_stock?: number;
          name: string;
          selling_price?: number;
          size?: string;
          sku: string;
          stock_qty?: number;
          updated_at?: string;
          variant?: string;
        };
        Update: {
          barcode?: string | null;
          business_id?: string;
          category?: string;
          color?: string;
          cost_price?: number;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          location?: string;
          min_stock?: number;
          name?: string;
          selling_price?: number;
          size?: string;
          sku?: string;
          stock_qty?: number;
          updated_at?: string;
          variant?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      sales_order_items: {
        Row: {
          business_id: string;
          id: string;
          name: string;
          order_id: string;
          position: number;
          product_id: string;
          qty: number;
          returned_units: number;
          sku: string;
          source_sku: string | null;
          source_total: number | null;
          unit_cost: number;
          unit_price: number;
          variant: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          id?: string;
          name: string;
          order_id: string;
          position: number;
          product_id: string;
          qty: number;
          returned_units?: number;
          sku: string;
          source_sku?: string | null;
          source_total?: number | null;
          unit_cost: number;
          unit_price: number;
          variant: string;
        };
        Update: {
          business_id?: string;
          id?: string;
          name?: string;
          order_id?: string;
          position?: number;
          product_id?: string;
          qty?: number;
          returned_units?: number;
          sku?: string;
          source_sku?: string | null;
          source_total?: number | null;
          unit_cost?: number;
          unit_price?: number;
          variant?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sales_order_items_business_id_order_id_fkey";
            columns: ["business_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "marketplace_orders";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "sales_order_items_business_id_order_id_fkey";
            columns: ["business_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "sales_orders";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "sales_order_items_business_id_product_id_fkey";
            columns: ["business_id", "product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      sales_orders: {
        Row: {
          business_id: string;
          completed_date: string | null;
          created_at: string;
          created_by: string;
          customer: string;
          discount: number;
          external_id: string | null;
          fee: number;
          id: string;
          item_count: number;
          method: string;
          net_revenue: number | null;
          notes: string;
          order_date: string;
          order_number: string;
          pay_status: string;
          platform: string;
          request_hash: string | null;
          request_id: string | null;
          ship_status: string;
          source: string;
          source_state: string | null;
          state: string;
          store_id: string | null;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          completed_date?: string | null;
          created_at?: string;
          created_by: string;
          customer: string;
          discount: number;
          external_id?: string | null;
          fee: number;
          id?: string;
          item_count: number;
          method: string;
          net_revenue?: number | null;
          notes: string;
          order_date: string;
          order_number: string;
          pay_status: string;
          platform: string;
          request_hash?: string | null;
          request_id?: string | null;
          ship_status: string;
          source: string;
          source_state?: string | null;
          state: string;
          store_id?: string | null;
          updated_at?: string;
          version?: number;
        };
        Update: {
          business_id?: string;
          completed_date?: string | null;
          created_at?: string;
          created_by?: string;
          customer?: string;
          discount?: number;
          external_id?: string | null;
          fee?: number;
          id?: string;
          item_count?: number;
          method?: string;
          net_revenue?: number | null;
          notes?: string;
          order_date?: string;
          order_number?: string;
          pay_status?: string;
          platform?: string;
          request_hash?: string | null;
          request_id?: string | null;
          ship_status?: string;
          source?: string;
          source_state?: string | null;
          state?: string;
          store_id?: string | null;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "sales_orders_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_orders_business_id_platform_store_id_fkey";
            columns: ["business_id", "platform", "store_id"];
            isOneToOne: false;
            referencedRelation: "marketplace_stores";
            referencedColumns: ["business_id", "platform", "id"];
          },
        ];
      };
      stock_movements: {
        Row: {
          actor_id: string;
          after_qty: number;
          before_qty: number;
          business_id: string;
          created_at: string;
          id: string;
          movement_type: string;
          note: string;
          product_id: string;
          qty_delta: number;
          reference: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor_id: string;
          after_qty: number;
          before_qty: number;
          business_id: string;
          created_at?: string;
          id?: string;
          movement_type: string;
          note: string;
          product_id: string;
          qty_delta: number;
          reference?: string | null;
        };
        Update: {
          actor_id?: string;
          after_qty?: number;
          before_qty?: number;
          business_id?: string;
          created_at?: string;
          id?: string;
          movement_type?: string;
          note?: string;
          product_id?: string;
          qty_delta?: number;
          reference?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "stock_movements_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      operating_expense_entries: {
        Row: {
          id: string; record_id: string; business_id: string; number: string; source: string; version: number;
          expense_date: string; category: string; description: string; amount: number; status: string; method: string;
          store_id: string | null; platform: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      import_batches: {
        Row: {
          actor: string;
          ads: number;
          business_id: string;
          changes: number;
          committed_at: string | null;
          created: number;
          csv: boolean | null;
          files: NonNullable<Json>;
          first_date: string | null;
          id: string;
          last_date: string | null;
          ledger: number;
          platforms: string[] | null;
          preserved: string[] | null;
          refs: NonNullable<Json>;
          returns: number;
          revision: number;
          sample: boolean;
          sku: number;
          undone_at: string | null;
          updated: number;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "import_sessions_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "import_settings";
            referencedColumns: ["business_id"];
          },
        ];
      };
      marketplace_cash: {
        Row: {
          amount: number | null;
          business_id: string;
          cash_date: string | null;
          external_id: string;
          id: string;
          kind: string;
          platform: string;
          store_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "marketplace_reports_business_id_platform_store_id_fkey";
            columns: ["business_id", "platform", "store_id"];
            isOneToOne: false;
            referencedRelation: "marketplace_stores";
            referencedColumns: ["business_id", "platform", "id"];
          },
        ];
      };
      marketplace_expenses: {
        Row: {
          amount: number | null;
          business_id: string;
          campaign: string | null;
          expense_date: string | null;
          id: string;
          platform: string;
          store_id: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          amount?: never;
          business_id?: string | null;
          campaign?: never;
          expense_date?: string | null;
          id?: string | null;
          platform?: string | null;
          store_id?: string | null;
          version?: number | null;
        };
        Update: {
          amount?: never;
          business_id?: string | null;
          campaign?: never;
          expense_date?: string | null;
          id?: string | null;
          platform?: string | null;
          store_id?: string | null;
          version?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "marketplace_reports_business_id_platform_store_id_fkey";
            columns: ["business_id", "platform", "store_id"];
            isOneToOne: false;
            referencedRelation: "marketplace_stores";
            referencedColumns: ["business_id", "platform", "id"];
          },
        ];
      };
      marketplace_orders: {
        Row: {
          business_id: string;
          external_id: string | null;
          id: string;
          payload: Json | null;
          store_id: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          business_id?: string | null;
          external_id?: string | null;
          id?: string | null;
          payload?: never;
          store_id?: string | null;
          version?: number | null;
        };
        Update: {
          business_id?: string | null;
          external_id?: string | null;
          id?: string | null;
          payload?: never;
          store_id?: string | null;
          version?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "sales_orders_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      flocktow_host_profile: {
        Args: never;
        Returns: { host_id: string; name: string; active: boolean; must_change_password: boolean }[];
      };
      flocktow_host_accounts: {
        Args: { p_business_id: string };
        Returns: {
          host_id: string; user_id: string; email: string; created_at: string; last_sign_in_at: string | null; must_change_password: boolean;
          revision: string; reset_pending: boolean;
        }[];
      };
      flocktow_host_leftover: {
        Args: { p_business_id: string; p_email: string };
        Returns: { user_id: string; revoked: boolean }[];
      };
      flocktow_save_host_account: {
        Args: { p_business_id: string; p_command: Json };
        Returns: string | null;
      };
      flocktow_host_punch: {
        Args: { p_command: Json };
        Returns: string;
      };
      flocktow_host_live: {
        Args: { p_command: Json };
        Returns: string;
      };
      flocktow_correct_live: {
        Args: { p_business_id: string; p_command: Json };
        Returns: string;
      };
      flocktow_studio_display: {
        Args: never;
        Returns: { screen_name: string; business_name: string; code: string; server_time: string }[];
      };
      flocktow_studio_screens: {
        Args: { p_business_id: string };
        Returns: { screen_id: string; name: string; user_id: string; email: string; created_at: string; last_sign_in_at: string | null }[];
      };
      flocktow_save_studio_screen: {
        Args: { p_business_id: string; p_command: Json };
        Returns: string;
      };
      flocktow_save_attendance: {
        Args: { p_business_id: string; p_command: Json };
        Returns: string;
      };
      flocktow_save_asset: {
        Args: { p_business_id: string; p_command: Json };
        Returns: string;
      };
      flocktow_save_expense: {
        Args: { p_business_id: string; p_command: Json };
        Returns: string;
      };
      flocktow_cancel_sale: {
        Args: { p_business_id: string; p_order_id: string; p_version: number };
        Returns: string;
      };
      flocktow_change_stock: {
        Args: {
          p_delta: number;
          p_kind?: string;
          p_product_id: string;
          p_reason: string;
          p_reference?: string;
        };
        Returns: number;
      };
      flocktow_correct_return: {
        Args: {
          p_business_id: string;
          p_ref: string;
          p_revision: number;
          p_store: string;
          p_units: number[];
        };
        Returns: undefined;
      };
      flocktow_create_product: {
        Args: {
          p_barcode?: string;
          p_business_id: string;
          p_category?: string;
          p_color?: string;
          p_cost_price?: number;
          p_initial_stock?: number;
          p_location?: string;
          p_min_stock?: number;
          p_name: string;
          p_selling_price?: number;
          p_size?: string;
          p_sku: string;
          p_variant?: string;
        };
        Returns: string;
      };
      flocktow_create_sale: {
        Args: { p_business_id: string; p_order: Json; p_request_id: string };
        Returns: string;
      };
      flocktow_import_csv: {
        Args: { p_business_id: string; p_revision: number; p_session: string };
        Returns: number;
      };
      flocktow_import_sales: {
        Args: { p_business_id: string; p_revision: number; p_session: string };
        Returns: number;
      };
      flocktow_preview_undo: {
        Args: { p_business_id: string; p_sample: boolean; p_session: string };
        Returns: Json;
      };
      flocktow_stage_import: {
        Args: {
          p_business_id: string;
          p_count: number;
          p_files: Json;
          p_part: number;
          p_parts: number;
          p_revision: number;
          p_rows: Json;
          p_session: string;
        };
        Returns: boolean;
      };
      flocktow_undo_import: {
        Args: {
          p_business_id: string;
          p_guard: string;
          p_sample: boolean;
          p_session: string;
        };
        Returns: boolean;
      };
      flocktow_update_sale: {
        Args: {
          p_business_id: string;
          p_order: Json;
          p_order_id: string;
          p_version: number;
        };
        Returns: string;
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
