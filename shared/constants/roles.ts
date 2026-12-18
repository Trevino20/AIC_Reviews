export const ACCOUNT_TYPES = ['SUPER_ADMIN', 'B2B', 'B2C'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const USER_ROLES = [
  'SUPER_ADMIN',
  'B2B_OWNER',
  'B2B_STAFF',
  'B2C_OWNER',
  'B2C_STAFF',
  'CUSTOMER',
] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ROLE_IDS: Record<UserRole, number> = {
  SUPER_ADMIN: 1,
  B2C_OWNER: 2,
  B2C_STAFF: 3,
  CUSTOMER: 4,
  B2B_OWNER: 5,
  B2B_STAFF: 6,
};

export const OWNERSHIP_TYPES = ['DIRECT', 'B2B_MANAGED'] as const;
export type OwnershipType = (typeof OWNERSHIP_TYPES)[number];

export const BILLING_MODES = ['INHERITED', 'INDEPENDENT'] as const;
export type BillingMode = (typeof BILLING_MODES)[number];

export const PAYMENT_STATES = ['PENDING', 'SUCCESS', 'FAILED', 'REFUNDED'] as const;
export type PaymentStatus = (typeof PAYMENT_STATES)[number];

export const SUBSCRIPTION_STATUSES = ['ACTIVE', 'PENDING', 'EXPIRED', 'CANCELLED', 'SUSPENDED'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const COMMENT_STATUSES = ['AVAILABLE', 'COPIED'] as const;
export type CommentStatus = (typeof COMMENT_STATUSES)[number];

export const ANALYTICS_EVENT_TYPES = [
  'PAGE_VISIT',
  'QR_SCAN',
  'NFC_SCAN',
  'AI_GENERATION',
  'REVIEW_COPIED',
  'GOOGLE_REDIRECT',
] as const;
export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number];
