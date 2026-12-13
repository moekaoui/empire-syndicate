// Generated from the public PostgreSQL schema using Supabase CLI. See ONLINE_SETUP.md.
export type Json = string | number | boolean | null | {
    [key: string]: Json | undefined;
} | Json[];
export type Database = {
    "public": {
        Tables: {
            "competitive_empires": {
                Row: {
                    "cash_cents": number;
                    "created_at": string;
                    "net_worth_cents": number;
                    "player_id": string;
                    "settled_at": string;
                    "state_version": number;
                    "world_id": string;
                };
                ComputedFields: never;
                Insert: {
                    "cash_cents": number;
                    "created_at": string;
                    "net_worth_cents"?: number;
                    "player_id": string;
                    "settled_at": string;
                    "state_version"?: number;
                    "world_id": string;
                };
                Update: {
                    "cash_cents"?: number;
                    "created_at"?: string;
                    "net_worth_cents"?: number;
                    "player_id"?: string;
                    "settled_at"?: string;
                    "state_version"?: number;
                    "world_id"?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "competitive_empires_world_id_player_id_fkey";
                        columns: [
                            "world_id",
                            "player_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "world_members";
                        referencedColumns: [
                            "world_id",
                            "player_id"
                        ];
                    }
                ];
            };
            "competitive_plots": {
                Row: {
                    "player_id": string;
                    "plot_key": string;
                    "world_id": string;
                };
                ComputedFields: never;
                Insert: {
                    "player_id": string;
                    "plot_key": string;
                    "world_id": string;
                };
                Update: {
                    "player_id"?: string;
                    "plot_key"?: string;
                    "world_id"?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "competitive_plots_world_id_player_id_fkey";
                        columns: [
                            "world_id",
                            "player_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "competitive_empires";
                        referencedColumns: [
                            "world_id",
                            "player_id"
                        ];
                    }
                ];
            };
            "player_profiles": {
                Row: {
                    "created_at": string;
                    "display_name": string;
                    "id": string;
                };
                ComputedFields: never;
                Insert: {
                    "created_at"?: string;
                    "display_name": string;
                    "id": string;
                };
                Update: {
                    "created_at"?: string;
                    "display_name"?: string;
                    "id"?: string;
                };
                Relationships: [
                ];
            };
            "schema_migrations": {
                Row: {
                    "version": string;
                };
                ComputedFields: never;
                Insert: {
                    "version": string;
                };
                Update: {
                    "version"?: string;
                };
                Relationships: [
                ];
            };
            "world_members": {
                Row: {
                    "joined_at": string;
                    "player_id": string;
                    "world_id": string;
                };
                ComputedFields: never;
                Insert: {
                    "joined_at"?: string;
                    "player_id": string;
                    "world_id": string;
                };
                Update: {
                    "joined_at"?: string;
                    "player_id"?: string;
                    "world_id"?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "world_members_player_id_fkey";
                        columns: [
                            "player_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "player_profiles";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "world_members_world_id_fkey";
                        columns: [
                            "world_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "worlds";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            "worlds": {
                Row: {
                    "capacity": number;
                    "created_at": string;
                    "id": string;
                    "market_seed": number;
                    "name": string;
                    "owner_id": string;
                    "ruleset_id": string;
                };
                ComputedFields: never;
                Insert: {
                    "capacity": number;
                    "created_at"?: string;
                    "id"?: string;
                    "market_seed"?: number;
                    "name": string;
                    "owner_id": string;
                    "ruleset_id"?: string;
                };
                Update: {
                    "capacity"?: number;
                    "created_at"?: string;
                    "id"?: string;
                    "market_seed"?: number;
                    "name"?: string;
                    "owner_id"?: string;
                    "ruleset_id"?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "world_owner_is_member";
                        columns: [
                            "id",
                            "owner_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "world_members";
                        referencedColumns: [
                            "world_id",
                            "player_id"
                        ];
                    },
                    {
                        foreignKeyName: "worlds_owner_id_fkey";
                        columns: [
                            "owner_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "player_profiles";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
        };
        Views: {
            [_ in never]: never;
        };
        Functions: {
            "alpha_before_user_created": {
                Args: {
                    "event": Json;
                };
                Returns: Json;
            };
            "create_world": {
                Args: {
                    "p_capacity": number;
                    "p_name": string;
                };
                Returns: {
                    "expires_at": string;
                    "invite_code": string;
                    "world_id": string;
                }[];
            };
            "join_world": {
                Args: {
                    "p_invite_code": string;
                };
                Returns: string;
            };
            "regenerate_world_invite": {
                Args: {
                    "p_world_id": string;
                };
                Returns: {
                    "expires_at": string;
                    "invite_code": string;
                }[];
            };
            "revoke_world_invite": {
                Args: {
                    "p_world_id": string;
                };
                Returns: undefined;
            };
            "save_player_profile": {
                Args: {
                    "p_display_name": string;
                };
                Returns: {
                    "created_at": string;
                    "display_name": string;
                    "id": string;
                };
                SetofOptions: {
                    from: "*";
                    to: "player_profiles";
                    isOneToOne: true;
                    isSetofReturn: false;
                };
            };
            "update_world_settings": {
                Args: {
                    "p_capacity": number;
                    "p_name": string;
                    "p_world_id": string;
                };
                Returns: undefined;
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
type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;
type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];
export type Tables<DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"]) | {
    schema: keyof DatabaseWithoutInternals;
}, TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"]) : never = never> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
    Row: infer R;
} ? R : never : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"]) ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
    Row: infer R;
} ? R : never : never;
export type TablesInsert<DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | {
    schema: keyof DatabaseWithoutInternals;
}, TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] : never = never> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
    Insert: infer I;
} ? I : never : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
    Insert: infer I;
} ? I : never : never;
export type TablesUpdate<DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | {
    schema: keyof DatabaseWithoutInternals;
}, TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] : never = never> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
    Update: infer U;
} ? U : never : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
    Update: infer U;
} ? U : never : never;
export type Enums<DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] | {
    schema: keyof DatabaseWithoutInternals;
}, EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"] : never = never> = DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName] : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions] : never;
export type CompositeTypes<PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"] | {
    schema: keyof DatabaseWithoutInternals;
}, CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"] : never = never> = PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName] : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"] ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions] : never;
export const Constants = {
    "public": {
        Enums: {}
    }
} as const;
