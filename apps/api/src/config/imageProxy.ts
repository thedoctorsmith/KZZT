import crypto from 'crypto';
import { env } from './env.js';

/**
 * External images served by KZZT (route /api/link-preview/image): the original site never sees
 * readers' IP addresses. The URL is signed so the route is not an open proxy for anyone.
 */
export const proxySignature = (url: string) =>
  crypto
    .createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update(`link-preview-image:${url}`)
    .digest('base64url')
    .slice(0, 22);

export const proxiedImageUrl = (url: string) =>
  `/api/link-preview/image?u=${encodeURIComponent(url)}&s=${proxySignature(url)}`;
