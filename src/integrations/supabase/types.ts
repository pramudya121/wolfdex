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
      aggregator_routers: {
        Row: {
          address: string
          created_at: string
          label: string
        }
        ComputedFields: never
        Insert: {
          address: string
          created_at?: string
          label?: string
        }
        Update: {
          address?: string
          created_at?: string
          label?: string
        }
        Relationships: []
      }
      airdrop_completions: {
        Row: {
          created_at: string
          day: string
          points: number
          task_key: string
          tx_hash: string
          wallet: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: string
          points: number
          task_key: string
          tx_hash: string
          wallet: string
        }
        Update: {
          created_at?: string
          day?: string
          points?: number
          task_key?: string
          tx_hash?: string
          wallet?: string
        }
        Relationships: []
      }
      airdrop_point_events: {
        Row: {
          created_at: string
          event_type: string
          id: number
          multiplier: number
          points: number | null
          task_key: string | null
          wallet: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: never
          multiplier?: number
          points?: number | null
          task_key?: string | null
          wallet: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: never
          multiplier?: number
          points?: number | null
          task_key?: string | null
          wallet?: string
        }
        Relationships: []
      }
      domain_requests: {
        Row: {
          created_at: string
          domain_name: string
          email: string
          id: string
          message: string | null
          status: string
          updated_at: string
          wallet_address: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          domain_name: string
          email: string
          id?: string
          message?: string | null
          status?: string
          updated_at?: string
          wallet_address?: string | null
        }
        Update: {
          created_at?: string
          domain_name?: string
          email?: string
          id?: string
          message?: string | null
          status?: string
          updated_at?: string
          wallet_address?: string | null
        }
        Relationships: []
      }
      ecosystem_dapps: {
        Row: {
          category: string
          created_at: string
          description: string | null
          id: string
          logo_url: string | null
          name: string
          sort_order: number
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          logo_url?: string | null
          name: string
          sort_order?: number
          updated_at?: string
          url: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          logo_url?: string | null
          name?: string
          sort_order?: number
          updated_at?: string
          url?: string
        }
        Relationships: []
      }
      launchpad_curve_trades: {
        Row: {
          account_address: string
          block_hash: string
          block_number: number
          block_timestamp: number
          chain_id: number
          created_at: string
          curve_address: string
          eth_refunded_wei: number
          eth_wei: number
          log_index: number
          price_wei: number
          side: string
          token_address: string
          token_amount: number
          transaction_hash: string
        }
        ComputedFields: never
        Insert: {
          account_address: string
          block_hash: string
          block_number: number
          block_timestamp: number
          chain_id: number
          created_at?: string
          curve_address: string
          eth_refunded_wei?: number
          eth_wei: number
          log_index: number
          price_wei: number
          side: string
          token_address: string
          token_amount: number
          transaction_hash: string
        }
        Update: {
          account_address?: string
          block_hash?: string
          block_number?: number
          block_timestamp?: number
          chain_id?: number
          created_at?: string
          curve_address?: string
          eth_refunded_wei?: number
          eth_wei?: number
          log_index?: number
          price_wei?: number
          side?: string
          token_address?: string
          token_amount?: number
          transaction_hash?: string
        }
        Relationships: []
      }
      launchpad_indexer_state: {
        Row: {
          chain_id: number
          cursor_block: number
          cursor_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          chain_id: number
          cursor_block: number
          cursor_hash: string
          updated_at?: string
        }
        Update: {
          chain_id?: number
          cursor_block?: number
          cursor_hash?: string
          updated_at?: string
        }
        Relationships: []
      }
      launchpad_token_comments: {
        Row: {
          author_address: string
          body: string
          chain_id: number
          created_at: string
          id: string
          token_address: string
        }
        ComputedFields: never
        Insert: {
          author_address: string
          body: string
          chain_id: number
          created_at?: string
          id?: string
          token_address: string
        }
        Update: {
          author_address?: string
          body?: string
          chain_id?: number
          created_at?: string
          id?: string
          token_address?: string
        }
        Relationships: []
      }
      launchpad_tokens: {
        Row: {
          address: string
          created_at: string
          creator: string | null
          decimals: number
          logo_url: string | null
          name: string
          social_links: NonNullable<Json>
          symbol: string
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          address: string
          created_at?: string
          creator?: string | null
          decimals?: number
          logo_url?: string | null
          name: string
          social_links?: NonNullable<Json>
          symbol: string
          verified?: boolean
        }
        Update: {
          address?: string
          created_at?: string
          creator?: string | null
          decimals?: number
          logo_url?: string | null
          name?: string
          social_links?: NonNullable<Json>
          symbol?: string
          verified?: boolean
        }
        Relationships: []
      }
      launchpad_watchlists: {
        Row: {
          created_at: string
          token_address: string
          wallet_address: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          token_address: string
          wallet_address: string
        }
        Update: {
          created_at?: string
          token_address?: string
          wallet_address?: string
        }
        Relationships: []
      }
      market_metrics: {
        Row: {
          change_24h: number
          liquidity: number
          liquidity_usd: number
          pair_address: string | null
          price: number
          price_usd: number
          token_address: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          change_24h?: number
          liquidity?: number
          liquidity_usd?: number
          pair_address?: string | null
          price?: number
          price_usd?: number
          token_address: string
          updated_at?: string
        }
        Update: {
          change_24h?: number
          liquidity?: number
          liquidity_usd?: number
          pair_address?: string | null
          price?: number
          price_usd?: number
          token_address?: string
          updated_at?: string
        }
        Relationships: []
      }
      og_passport_holders: {
        Row: {
          created_at: string
          multiplier: number
          quantity: number
          source: string
          tx_hash: string | null
          wallet: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          multiplier?: number
          quantity?: number
          source?: string
          tx_hash?: string | null
          wallet: string
        }
        Update: {
          created_at?: string
          multiplier?: number
          quantity?: number
          source?: string
          tx_hash?: string | null
          wallet?: string
        }
        Relationships: []
      }
      page_visibility: {
        Row: {
          is_hidden: boolean
          page_key: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          is_hidden?: boolean
          page_key: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          is_hidden?: boolean
          page_key?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      pair_swap_events: {
        Row: {
          block_hash: string
          block_number: number
          block_timestamp: number
          chain_id: number
          created_at: string
          data: string
          log_index: number
          pair_address: string
          topics: NonNullable<Json>
          transaction_hash: string
        }
        ComputedFields: never
        Insert: {
          block_hash: string
          block_number: number
          block_timestamp: number
          chain_id: number
          created_at?: string
          data: string
          log_index: number
          pair_address: string
          topics: NonNullable<Json>
          transaction_hash: string
        }
        Update: {
          block_hash?: string
          block_number?: number
          block_timestamp?: number
          chain_id?: number
          created_at?: string
          data?: string
          log_index?: number
          pair_address?: string
          topics?: NonNullable<Json>
          transaction_hash?: string
        }
        Relationships: []
      }
      pair_swap_indexer_state: {
        Row: {
          chain_id: number
          history_complete: boolean
          next_page_params: Json | null
          pair_address: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          chain_id: number
          history_complete?: boolean
          next_page_params?: Json | null
          pair_address: string
          updated_at?: string
        }
        Update: {
          chain_id?: number
          history_complete?: boolean
          next_page_params?: Json | null
          pair_address?: string
          updated_at?: string
        }
        Relationships: []
      }
      token_holder_snapshots: {
        Row: {
          balance_raw: number
          chain_id: number
          fetched_at: string
          holder_address: string
          rank: number
          token_address: string
        }
        ComputedFields: never
        Insert: {
          balance_raw: number
          chain_id: number
          fetched_at?: string
          holder_address: string
          rank: number
          token_address: string
        }
        Update: {
          balance_raw?: number
          chain_id?: number
          fetched_at?: string
          holder_address?: string
          rank?: number
          token_address?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      airdrop_leaderboard: {
        Args: { p_limit?: number; p_wallet?: string }
        Returns: {
          active_days: number
          last_claim_at: string
          multiplier: number
          participants: number
          points_ahead: number
          rank_position: number
          streak_days: number
          today_points: number
          total_points: number
          wallet: string
        }[]
      }
      airdrop_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          claims_today: number
          holders: number
          participants: number
          total_claims: number
          total_points: number
        }[]
      }
      get_launchpad_candles: {
        Args: {
          p_chain_id: number
          p_interval_seconds?: number
          p_token: string
        }
        Returns: {
          bucket: number
          close: number
          high: number
          low: number
          open: number
          trades: number
          volume_eth: number
        }[]
      }
      get_launchpad_trade_stats_24h: {
        Args: { p_chain_id: number; p_tokens?: string[] }
        Returns: {
          curve_address: string
          first_price_24h_wei: number
          last_price_24h_wei: number
          last_trade_at: number
          token_address: string
          trades_24h: number
          volume_24h_wei: number
        }[]
      }
      nft_points_leaderboard: {
        Args: { p_limit?: number; p_wallet?: string }
        Returns: {
          days_held: number
          holder_since: string
          nfts: number
          participants: number
          points_ahead: number
          points_per_day: number
          rank_position: number
          total_points: number
          wallet: string
        }[]
      }
      nft_points_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          holders: number
          points_per_day: number
          total_nfts: number
          total_points: number
        }[]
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
