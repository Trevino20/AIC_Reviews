import type { Request } from 'express';

/**
 * Resolves the live public frontend base URL for QR codes and NFC redirect links.
 * Priority:
 * 1. Request Origin header (exact browser origin, works seamlessly on Netlify, custom domains, and Vite dev)
 * 2. Netlify's automatic URL env var (if not localhost) or APP_BASE_URL (if not localhost when deployed)
 * 3. Forwarded proto + host headers
 * 4. Fallback to http://localhost:5173
 */
export function resolvePublicBaseUrl(req?: Request): string {
  if (req) {
    const originHeader = req.headers.origin;
    if (typeof originHeader === 'string' && /^https?:\/\//i.test(originHeader)) {
      return originHeader.replace(/\/$/, '');
    }

    const refererHeader = req.headers.referer;
    if (typeof refererHeader === 'string' && /^https?:\/\//i.test(refererHeader)) {
      try {
        return new URL(refererHeader).origin;
      } catch {
        // ignore invalid referer
      }
    }

    const fwdHost = (req.headers['x-forwarded-host'] as string | undefined) || req.get('host');
    const fwdProto = (req.headers['x-forwarded-proto'] as string | undefined) || req.protocol || 'https';
    if (fwdHost && !fwdHost.includes('127.0.0.1:') && !fwdHost.startsWith('localhost:4000')) {
      return `${fwdProto.split(',')[0].trim()}://${fwdHost.split(',')[0].trim()}`.replace(/\/$/, '');
    }
  }

  const netlifyUrl = process.env.URL || process.env.DEPLOY_PRIME_URL;
  if (netlifyUrl && /^https?:\/\//i.test(netlifyUrl)) {
    return netlifyUrl.replace(/\/$/, '');
  }

  if (process.env.APP_BASE_URL) {
    return process.env.APP_BASE_URL.replace(/\/$/, '');
  }

  return 'http://localhost:5173';
}
