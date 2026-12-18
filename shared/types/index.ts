import type {
  AccountType,
  BillingMode,
  OwnershipType,
  PaymentStatus,
  SubscriptionStatus,
  UserRole,
} from '../constants/roles.js';

export interface AccountRecord {
  account_id: string;
  account_type: AccountType;
  account_name: string;
  account_slug: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
  created_at: string;
  updated_at: string;
}

export interface B2BAccountRecord {
  b2b_id: string;
  account_id: string;
  agency_name: string;
  owner_name: string;
  email: string;
  phone: string | null;
  address: string | null;
  category: string | null;
  logo_url: string | null;
  slug: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
  activated_at: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface B2CAccountRecord {
  b2c_id: string;
  account_id: string;
  ownership_type: OwnershipType;
  parent_b2b_id: string | null;
  billing_mode: BillingMode;
  status: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
  created_at: string;
  updated_at: string;
}

export interface BusinessLocationRecord {
  location_id: string;
  b2c_id: string;
  business_id: string;
  location_name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string | null;
  google_maps_url: string | null;
  google_review_url: string;
  created_at: string;
  updated_at: string;
}

export interface AccountLimitsRecord {
  limit_id: string;
  account_id: string;
  max_b2c_businesses: number;
  max_qr_per_b2c: 1;
  max_locations_per_b2c: 1;
  max_nfc_per_b2c: number;
  max_ai_generations_month: number;
  max_ai_tokens_month: number;
  max_scans_month: number;
  max_staff_users: number;
  updated_at: string;
}

export interface SubscriptionPlanRecord {
  plan_id: string;
  plan_name: string;
  target_account_type: 'B2B' | 'B2C';
  price_monthly_inr: number;
  price_yearly_inr: number;
  max_b2c_businesses: number;
  max_nfc_per_b2c: number;
  max_ai_generations_month: number;
  max_scans_month: number;
  max_staff_users: number;
  is_active: boolean;
}

export interface SubscriptionRecord {
  subscription_id: string;
  account_id: string;
  plan_id: string;
  billing_cycle: 'MONTHLY' | 'YEARLY';
  status: SubscriptionStatus;
  starts_at: string;
  ends_at: string;
}

export interface PaymentRecord {
  payment_id: string;
  account_id: string;
  subscription_id: string | null;
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  amount_paise: number;
  currency: string;
  status: PaymentStatus;
  created_at: string;
}

export interface AuthenticatedContext {
  userId: string;
  fullName: string;
  email: string;
  role: UserRole;
  accountId: string | null;
  accountType: AccountType | null;
  b2bId: string | null;
  b2cId: string | null;
  assignedBusinessIds: string[];
}
