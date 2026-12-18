export type AccountType = 'SUPER_ADMIN' | 'B2B' | 'B2C';
export type UserRole =
  | 'SUPER_ADMIN'
  | 'B2B_OWNER'
  | 'B2B_STAFF'
  | 'B2C_OWNER'
  | 'B2C_STAFF'
  | 'CUSTOMER';

export interface AssignedBusinessSummary {
  business_id: string;
  business_name: string;
  business_slug: string;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface AuthUser {
  user_id: string;
  full_name: string;
  email: string;
  role: UserRole;
  account_id?: string | null;
  account_type?: AccountType | null;
  b2b_id?: string | null;
  b2c_id?: string | null;
  assigned_businesses: AssignedBusinessSummary[];
}

export interface BusinessRecord {
  business_id: string;
  business_name: string;
  business_slug: string;
  logo_url: string | null;
  description: string | null;
  category: string | null;
  address: string | null;
  contact_number: string | null;
  email: string | null;
  website_url: string | null;
  google_review_url: string;
  welcome_message: string | null;
  feedback_heading: string | null;
  allow_business_prompt_edit: boolean;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at: string;
  ai_provider?: string;
  ai_active?: boolean;
  device_count?: number;
  metrics?: {
    page_visits: number;
    qr_scans: number;
    nfc_scans: number;
    ai_generations: number;
    reviews_copied: number;
  };
}

export interface UserRecord {
  user_id: string;
  full_name: string;
  email: string;
  role: UserRole;
  status: 'ACTIVE' | 'INACTIVE';
  last_login_at: string | null;
  created_at: string;
  assigned_businesses: Array<{
    business_id: string;
    business_name: string;
    business_slug: string;
  }>;
}

export interface AIConfigRecord {
  configuration_id: string;
  business_id: string;
  provider: 'local_ai' | 'openai' | 'anthropic' | 'gemini' | 'groq' | 'openrouter' | 'custom_openai';
  api_id: string;
  api_endpoint: string;
  has_api_key: boolean;
  api_key_hint: string;
  model_name: string;
  system_prompt: string;
  business_prompt: string;
  temperature: number;
  max_tokens: number;
  language: string;
  is_active: boolean;
  updated_at: string;
  allow_business_prompt_edit: boolean;
}

export interface PublicCommentRecord {
  comment_id: string;
  style_label: string;
  comment_text: string;
  language: string;
  provider_used: string | null;
  created_at: string;
}

export interface CopiedHistoryRecord {
  history_id: string;
  comment_id: string | null;
  style_label: string | null;
  original_comment: string;
  copied_comment: string;
  language: string;
  provider_used: string | null;
  session_id: string | null;
  device_code: string | null;
  copied_at: string;
}

export interface QRNFCDeviceRecord {
  device_id: string;
  business_id: string;
  device_type: 'QR' | 'NFC';
  device_label: string;
  device_code: string;
  redirect_url: string;
  status: 'ACTIVE' | 'INACTIVE';
  scan_count: number;
  created_at: string;
  qr_data_url?: string | null;
}

export interface TimeSeriesPoint {
  label: string;
  visits: number;
  qr_scans: number;
  nfc_scans: number;
  ai_generations: number;
  copies: number;
}

export interface AdminDashboardData {
  summary: {
    total_businesses: number;
    active_businesses: number;
    total_users: number;
    total_qr_codes: number;
    total_nfc_tags: number;
    total_nfc_scans: number;
    total_qr_scans: number;
    total_page_visits: number;
    total_ai_generations: number;
    total_review_copies: number;
  };
  time_series: TimeSeriesPoint[];
  business_breakdown: Array<{
    business_id: string;
    business_name: string;
    business_slug: string;
    category: string | null;
    status: string;
    visits: number;
    qr_scans: number;
    nfc_scans: number;
    ai_generations: number;
    copies: number;
    conversion_rate: number;
  }>;
  recent_audit_logs: Array<{
    log_id: string;
    action: string;
    details: string | null;
    created_at: string;
    user_name: string | null;
    business_name: string | null;
  }>;
}

export interface ReviewOption {
  style: string;
  text: string;
}

const TOKEN_KEY = 'rp_auth_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const isFormData = options.body instanceof FormData;
  const headers = new Headers(options.headers || {});
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    const errBody = contentType.includes('application/json')
      ? await response.json().catch(() => ({ error: `Request failed (${response.status})` }))
      : { error: `Request failed (${response.status})` };
    throw new Error(errBody.error || `Request failed (${response.status})`);
  }

  if (!contentType.includes('application/json')) {
    throw new Error('Server returned HTML instead of JSON. Ensure Netlify Functions and DATABASE_URL are deployed.');
  }

  return response.json() as Promise<T>;
}

export async function downloadProtectedFile(url: string, filename: string): Promise<void> {
  const token = getStoredToken();
  const headers = new Headers();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const response = await fetch(url, { headers, credentials: 'include' });
  if (!response.ok) {
    throw new Error('Failed to download file');
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}
