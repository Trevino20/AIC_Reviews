import { z } from 'zod';
import { USER_ROLES } from '../constants/roles.js';

export const loginPayloadSchema = z.object({
  email: z.string().email('Valid email is required').max(180),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

export const directB2CRegisterSchema = z.object({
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

export const accountLimitsSchema = z.object({
  max_b2c_businesses: z.number().int().min(0).max(10000),
  max_nfc_per_b2c: z.number().int().min(0).max(1000),
  max_ai_generations_month: z.number().int().min(0).max(10000000),
  max_ai_tokens_month: z.number().int().min(0).max(100000000).optional(),
  max_scans_month: z.number().int().min(0).max(10000000),
  max_staff_users: z.number().int().min(0).max(500),
});

export const roleEnumSchema = z.enum(USER_ROLES);
