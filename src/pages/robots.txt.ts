import type { APIRoute } from 'astro';
import { buildRobotsTxt } from '@/lib/sitemap';

export const prerender = true;

export const GET: APIRoute = ({ site }) =>
  new Response(buildRobotsTxt((site ?? new URL('https://example.com')).toString()), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
