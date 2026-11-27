import { defineMiddleware } from 'astro:middleware';
import { withSecurityHeaders } from '@/lib/security-headers';

export const onRequest = defineMiddleware(async (_ctx, next) => withSecurityHeaders(await next()));
