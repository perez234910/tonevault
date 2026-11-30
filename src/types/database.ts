import type { Authenticity } from "@/src/lib/inspection/rubric";
import type { InspectionRecordRow } from "@/src/lib/inspection/types";
import type {
  EscrowStatus,
  CheckoutDetails,
  Order,
  OrderInsert,
  OrderUpdate,
  Product,
  ProductInsert,
  ProductStatus,
  ProductUpdate,
  User,
  UserInsert,
  UserRole,
  UserUpdate,
  VerificationOption,
  VerificationStatus,
} from "./index";

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      users: {
        Row: User;
        Insert: UserInsert;
        Update: UserUpdate;
        Relationships: [];
      };
      products: {
        Row: Product;
        Insert: ProductInsert;
        Update: ProductUpdate;
        Relationships: [
          {
            foreignKeyName: "products_seller_id_fkey";
            columns: ["seller_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      inspections: {
        Row: InspectionRecordRow;
        Insert: Omit<InspectionRecordRow, "id" | "inspected_at"> & {
          id?: string;
          inspected_at?: string;
        };
        Update: Partial<InspectionRecordRow>;
        Relationships: [
          {
            foreignKeyName: "inspections_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inspections_inspector_id_fkey";
            columns: ["inspector_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      order_checkout_details: {
        Row: CheckoutDetails;
        Insert: CheckoutDetails;
        Update: Partial<CheckoutDetails>;
        Relationships: [];
      };
      orders: {
        Row: Order;
        Insert: OrderInsert;
        Update: OrderUpdate;
        Relationships: [
          {
            foreignKeyName: "orders_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_buyer_id_fkey";
            columns: ["buyer_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: { [_ in never]: never; };
    Functions: {
      place_checkout_order: {
        Args: Database["public"]["Functions"]["place_catalog_order"]["Args"] & {
          p_full_name: string; p_email: string; p_phone: string;
          p_address: string; p_payment_method: string; p_guest_token_hash: string | null;
        };
        Returns: Order;
      };
      is_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      record_inspection: {
        Args: {
          p_product_id: string;
          p_originality: number;
          p_structural_integrity: number;
          p_neck_condition: number;
          p_fret_condition: number;
          p_playability: number;
          p_electronics: number;
          p_hardware: number;
          p_finish_wear: number;
          p_dents_and_chips: number;
          p_cleanliness: number;
          p_authenticity: Authenticity;
          p_public_notes: string | null;
          p_rubric_version: string;
        };
        Returns: Json;
      };
      place_catalog_order: {
        Args: {
          p_product_id: string;
          p_buyer_id: string | null;
          p_quantity: number;
          p_verification_option: VerificationOption;
          p_expected_unit_price: number;
          p_subtotal_amount: number;
          p_verification_fee: number;
          p_commission_rate_bps: number;
          p_commission_amount: number;
          p_seller_payout_amount: number;
          p_platform_revenue_amount: number;
          p_total_amount: number;
        };
        Returns: Order;
      };
    };
    Enums: {
      user_role: UserRole;
      verification_status: VerificationStatus;
      product_status: ProductStatus;
      escrow_status: EscrowStatus;
      verification_option: VerificationOption;
      inspection_authenticity: Authenticity;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}

export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];

export type TablesInsert<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Insert"];

export type TablesUpdate<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Update"];

export type Enums<T extends keyof Database["public"]["Enums"]> =
  Database["public"]["Enums"][T];
