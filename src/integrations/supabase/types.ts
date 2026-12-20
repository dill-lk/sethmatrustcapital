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
      app_settings: {
        Row: {
          key: string
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          value?: string
        }
        Update: {
          key?: string
          value?: string
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          action: string
          at: string
          detail: string | null
          id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          at?: string
          detail?: string | null
          id?: string
          user_id?: string | null
        }
        Update: {
          action?: string
          at?: string
          detail?: string | null
          id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      daily_prices: {
        Row: {
          close: number
          date: string
          final_close: boolean
          high: number | null
          low: number | null
          symbol: string
          turnover: number | null
          volume: number | null
        }
        ComputedFields: never
        Insert: {
          close: number
          date: string
          final_close?: boolean
          high?: number | null
          low?: number | null
          symbol: string
          turnover?: number | null
          volume?: number | null
        }
        Update: {
          close?: number
          date?: string
          final_close?: boolean
          high?: number | null
          low?: number | null
          symbol?: string
          turnover?: number | null
          volume?: number | null
        }
        Relationships: []
      }
      data_health: {
        Row: {
          endpoint: string
          error: string | null
          last_error_at: string | null
          last_ok_at: string | null
          ok: boolean
          raw_sample: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          endpoint: string
          error?: string | null
          last_error_at?: string | null
          last_ok_at?: string | null
          ok: boolean
          raw_sample?: string | null
          updated_at?: string
        }
        Update: {
          endpoint?: string
          error?: string | null
          last_error_at?: string | null
          last_ok_at?: string | null
          ok?: boolean
          raw_sample?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      holidays: {
        Row: {
          date: string
          name: string
        }
        ComputedFields: never
        Insert: {
          date: string
          name?: string
        }
        Update: {
          date?: string
          name?: string
        }
        Relationships: []
      }
      index_daily: {
        Row: {
          change_pct: number | null
          code: string
          date: string
          value: number
        }
        ComputedFields: never
        Insert: {
          change_pct?: number | null
          code: string
          date: string
          value: number
        }
        Update: {
          change_pct?: number | null
          code?: string
          date?: string
          value?: number
        }
        Relationships: []
      }
      market_snapshot: {
        Row: {
          data: NonNullable<Json>
          fetched_at: string
          id: number
          session_date: string | null
        }
        ComputedFields: never
        Insert: {
          data: NonNullable<Json>
          fetched_at?: string
          id?: number
          session_date?: string | null
        }
        Update: {
          data?: NonNullable<Json>
          fetched_at?: string
          id?: number
          session_date?: string | null
        }
        Relationships: []
      }
      message_log: {
        Row: {
          error: string | null
          id: string
          kind: string
          ok: boolean
          payload: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          id?: string
          kind: string
          ok: boolean
          payload?: string
          sent_at?: string
        }
        Update: {
          error?: string | null
          id?: string
          kind?: string
          ok?: boolean
          payload?: string
          sent_at?: string
        }
        Relationships: []
      }
      model_runs: {
        Row: {
          created_at: string
          for_date: string
          id: string
          model_version: string
          n_predicted: number
          n_skipped: number
          report: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          for_date: string
          id?: string
          model_version: string
          n_predicted?: number
          n_skipped?: number
          report?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          for_date?: string
          id?: string
          model_version?: string
          n_predicted?: number
          n_skipped?: number
          report?: NonNullable<Json>
        }
        Relationships: []
      }
      prediction_learning: {
        Row: {
          absolute_error_pct: number | null
          actual_pct: number | null
          base_close: number
          candidates: NonNullable<Json>
          direction_hit: boolean | null
          evaluated_at: string | null
          for_date: string
          hi_pct: number
          in_range: boolean | null
          issued_at: string
          lo_pct: number
          model_version: string
          predicted_pct: number
          selected_model: string
          selection_basis: string
          symbol: string
          trained_through: string
        }
        ComputedFields: never
        Insert: {
          absolute_error_pct?: number | null
          actual_pct?: number | null
          base_close: number
          candidates: NonNullable<Json>
          direction_hit?: boolean | null
          evaluated_at?: string | null
          for_date: string
          hi_pct: number
          in_range?: boolean | null
          issued_at?: string
          lo_pct: number
          model_version: string
          predicted_pct: number
          selected_model: string
          selection_basis: string
          symbol: string
          trained_through: string
        }
        Update: {
          absolute_error_pct?: number | null
          actual_pct?: number | null
          base_close?: number
          candidates?: NonNullable<Json>
          direction_hit?: boolean | null
          evaluated_at?: string | null
          for_date?: string
          hi_pct?: number
          in_range?: boolean | null
          issued_at?: string
          lo_pct?: number
          model_version?: string
          predicted_pct?: number
          selected_model?: string
          selection_basis?: string
          symbol?: string
          trained_through?: string
        }
        Relationships: []
      }
      predictions: {
        Row: {
          backtest_hit_rate: number | null
          created_at: string
          for_date: string
          hi_pct: number
          lo_pct: number
          model_version: string
          n_validation: number | null
          predicted_return_pct: number
          resid_std_pct: number | null
          symbol: string
        }
        ComputedFields: never
        Insert: {
          backtest_hit_rate?: number | null
          created_at?: string
          for_date: string
          hi_pct: number
          lo_pct: number
          model_version: string
          n_validation?: number | null
          predicted_return_pct: number
          resid_std_pct?: number | null
          symbol: string
        }
        Update: {
          backtest_hit_rate?: number | null
          created_at?: string
          for_date?: string
          hi_pct?: number
          lo_pct?: number
          model_version?: string
          n_validation?: number | null
          predicted_return_pct?: number
          resid_std_pct?: number | null
          symbol?: string
        }
        Relationships: []
      }
      securities: {
        Row: {
          active: boolean
          backfill_attempted_at: string | null
          backfill_error: string | null
          name: string
          sector: string | null
          stock_id: number | null
          symbol: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          backfill_attempted_at?: string | null
          backfill_error?: string | null
          name?: string
          sector?: string | null
          stock_id?: number | null
          symbol: string
          type?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          backfill_attempted_at?: string | null
          backfill_error?: string | null
          name?: string
          sector?: string | null
          stock_id?: number | null
          symbol?: string
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_exists: { Args: Record<PropertyKey, never>; Returns: boolean }
      avg_stock_returns: {
        Args: Record<PropertyKey, never>
        Returns: {
          avg_ret: number
          date: string
          n: number
        }[]
      }
      cse_collect: {
        Args: { p_id: number }
        Returns: {
          body: string
          problem: string
          status: number
        }[]
      }
      cse_request: {
        Args: { p_endpoint: string; p_params?: Json }
        Returns: number
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      learning_candidates: {
        Args: { _before: string; _symbols: string[] }
        Returns: {
          mae: number
          model: string
          n: number
          symbol: string
        }[]
      }
      learning_price_series: {
        Args: { _symbols: string[]; _through: string }
        Returns: {
          closes: number[]
          dates: string[]
          symbol: string
          volumes: number[]
        }[]
      }
      learning_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      price_series: {
        Args: { _symbols: string[] }
        Returns: {
          closes: number[]
          dates: string[]
          symbol: string
          volumes: number[]
        }[]
      }
      score_prediction_learning: { Args: { _through: string }; Returns: number }
      security_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          changes_60: number
          close_1m: number
          hi_52w: number
          last_close: number
          last_date: string
          lo_52w: number
          sessions: number
          symbol: string
        }[]
      }
    }
    Enums: {
      app_role: "admin"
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
    Enums: {
      app_role: ["admin"],
    },
  },
} as const
