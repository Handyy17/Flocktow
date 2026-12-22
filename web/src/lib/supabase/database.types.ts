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
          sku: string;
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
          sku: string;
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
          sku?: string;
          unit_cost?: number;
          unit_price?: number;
          variant?: string;
        };
        Relationships: [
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
          created_at: string;
          created_by: string;
          customer: string;
          discount: number;
          fee: number;
          id: string;
          item_count: number;
          method: string;
          notes: string;
          order_date: string;
          order_number: string;
          pay_status: string;
          platform: string;
          request_hash: string | null;
          request_id: string | null;
          ship_status: string;
          source: string;
          state: string;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          created_by: string;
          customer: string;
          discount: number;
          fee: number;
          id?: string;
          item_count: number;
          method: string;
          notes: string;
          order_date: string;
          order_number: string;
          pay_status: string;
          platform: string;
          request_hash?: string | null;
          request_id?: string | null;
          ship_status: string;
          source: string;
          state: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          created_by?: string;
          customer?: string;
          discount?: number;
          fee?: number;
          id?: string;
          item_count?: number;
          method?: string;
          notes?: string;
          order_date?: string;
          order_number?: string;
          pay_status?: string;
          platform?: string;
          request_hash?: string | null;
          request_id?: string | null;
          ship_status?: string;
          source?: string;
          state?: string;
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
      [_ in never]: never;
    };
    Functions: {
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
