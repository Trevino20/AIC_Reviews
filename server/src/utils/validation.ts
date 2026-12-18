import { z } from 'zod';

export const RESERVED_SLUGS = new Set([
  'api',
  'admin',
  'business',
  'login',
  'logout',
  'register',
  'auth',
  'dashboard',
  'assets',
  'uploads',
  'go',
  'health',
  'static',
  'favicon.ico',
]);

export function normalizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function isValidSlug(slug: string): boolean {
  if (!slug || slug.length < 2 || slug.length > 100) return false;
  if (RESERVED_SLUGS.has(slug)) return false;
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

/**
 * Validates that a Google Review URL is a genuine HTTP/HTTPS URL and not a dangerous protocol (e.g. javascript:).
 */
export function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isValidGoogleReviewUrl(value: string): boolean {
  if (!isValidHttpUrl(value)) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    // Allow official Google domains & shorteners commonly used for Google Review links
    const allowedHosts = [
      'g.page',
      'share.google',
      'maps.app.goo.gl',
      'goo.gl',
      'search.google.com',
      'www.google.com',
      'google.com',
      'maps.google.com',
    ];
    return allowedHosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

/**
 * Strips HTML tags and control characters from plain text inputs to prevent stored XSS.
 */
export function sanitizePlainText(input: string): string {
  return input
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

export const loginSchema = z.object({
  email: z.string().email('Valid email is required').max(180),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

export const directRegisterSchema = z.object({
  full_name: z.string().min(2, 'Full name is required').max(150),
  email: z.string().email('Valid email is required').max(180),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  business_name: z.string().min(2, 'Business name is required').max(180),
  business_slug: z.string().min(2).max(120).optional(),
  category: z.string().max(100).optional(),
  description: z.string().max(2000).optional(),
  google_review_url: z.string().min(8, 'Valid Google Review URL is required').max(1000),
  location_name: z.string().max(180).optional(),
  address: z.string().max(500).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(100).optional(),
  postal_code: z.string().max(20).optional(),
  country: z.string().max(100).optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email('Valid email is required').max(180),
});

export const businessCreateSchema = z.object({
  business_name: z.string().min(2).max(180),
  business_slug: z.string().min(2).max(120).optional(),
  logo_url: z.string().max(2000).optional().nullable(),
  description: z.string().max(2000).optional().nullable(),
  category: z.string().max(100).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  contact_number: z.string().max(40).optional().nullable(),
  email: z.string().email().max(180).optional().or(z.literal('')).nullable(),
  website_url: z.string().max(500).optional().or(z.literal('')).nullable(),
  google_review_url: z.string().min(8).max(1000),
  welcome_message: z.string().max(1000).optional().nullable(),
  feedback_heading: z.string().max(255).optional().nullable(),
  allow_business_prompt_edit: z.boolean().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  api_id: z.string().max(180).optional().nullable(),
  api_key: z.string().max(500).optional().nullable(),
  provider: z.enum(['local_ai', 'openai', 'anthropic', 'gemini', 'groq', 'openrouter', 'custom_openai']).optional(),
});

export const businessUpdateSchema = businessCreateSchema.partial();

export const userCreateSchema = z.object({
  full_name: z.string().min(2).max(150),
  email: z.string().email().max(180),
  password: z.string().min(6).max(128),
  role: z.enum(['SUPER_ADMIN', 'B2B_OWNER', 'B2B_STAFF', 'B2C_OWNER', 'B2C_STAFF', 'CUSTOMER']),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  business_ids: z.array(z.string()).optional(),
});

export const userUpdateSchema = z.object({
  full_name: z.string().min(2).max(150).optional(),
  email: z.string().email().max(180).optional(),
  role: z.enum(['SUPER_ADMIN', 'B2B_OWNER', 'B2B_STAFF', 'B2C_OWNER', 'B2C_STAFF', 'CUSTOMER']).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  business_ids: z.array(z.string()).optional(),
});

export const resetPasswordSchema = z.object({
  new_password: z.string().min(6).max(128),
});

export const aiConfigSchema = z.object({
  provider: z.enum(['local_ai', 'openai', 'anthropic', 'gemini', 'groq', 'openrouter', 'custom_openai']),
  api_id: z.string().max(180).optional().nullable(),
  api_endpoint: z.string().max(500).optional().nullable(),
  api_key: z.string().max(500).optional().nullable(),
  clear_api_key: z.boolean().optional(),
  model_name: z.string().min(1).max(120),
  system_prompt: z.string().min(10).max(4000),
  business_prompt: z.string().min(10).max(4000),
  temperature: z.number().min(0).max(1.5),
  max_tokens: z.number().int().min(100).max(4000),
  language: z.string().min(2).max(50),
  is_active: z.boolean(),
});

export const generateReviewSchema = z.object({
  experience: z
    .string()
    .min(5, 'Please share at least a few words about your actual visit experience.')
    .max(1500, 'Experience description is too long (max 1500 characters).'),
  language: z.string().min(2).max(50).optional(),
  session_id: z.string().max(100).optional(),
});

export const deviceCreateSchema = z.object({
  device_type: z.enum(['QR', 'NFC']),
  device_label: z.string().min(2).max(150),
});
