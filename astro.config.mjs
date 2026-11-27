// @ts-check
import { defineConfig, envField } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import preact from '@astrojs/preact';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  site: 'https://example.com', // TODO: replace with the artist's domain (open item §10.3)
  trailingSlash: 'never',

  // Preact (~3 KB) for interactive islands only: cart, filters, admin forms (SRS §6.1).
  integrations: [preact({ compat: false })],

  // Public pages are prerendered (SSG) by default; cart, checkout, account,
  // order status, webhooks and admin opt in to SSR with `export const prerender = false`.
  output: 'static',
  adapter: cloudflare({
    // Artwork images come from Cloudinary (f_auto,q_auto), so Astro does no image work.
    imageService: 'passthrough',
    // Prerender static pages in Node: they only fetch from Supabase at build time.
    prerenderEnvironment: 'node',
  }),

  env: {
    schema: {
      // public, safe in the browser
      PUBLIC_SITE_NAME: envField.string({ context: 'client', access: 'public', default: 'Mandala Art' }),
      PUBLIC_WHATSAPP_NUMBER: envField.string({
        context: 'client',
        access: 'public',
        default: '910000000000',
      }),
      PUBLIC_CONTACT_EMAIL: envField.string({
        context: 'client',
        access: 'public',
        default: 'hello@example.com',
      }),
      PUBLIC_SUPABASE_URL: envField.string({ context: 'client', access: 'public', optional: true }),
      PUBLIC_SUPABASE_ANON_KEY: envField.string({ context: 'client', access: 'public', optional: true }),
      PUBLIC_CLOUDINARY_CLOUD_NAME: envField.string({ context: 'client', access: 'public', optional: true }),
      PUBLIC_RAZORPAY_KEY_ID: envField.string({ context: 'client', access: 'public', optional: true }),
      PUBLIC_CF_ANALYTICS_TOKEN: envField.string({ context: 'client', access: 'public', optional: true }),
      PUBLIC_TURNSTILE_SITE_KEY: envField.string({ context: 'client', access: 'public', optional: true }),

      // secrets — server only, never bundled (NFR-SC-05)
      SUPABASE_SERVICE_ROLE_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
      RAZORPAY_KEY_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      RAZORPAY_WEBHOOK_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      RESEND_API_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
      CLOUDINARY_API_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
      CLOUDINARY_API_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      TURNSTILE_SECRET_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
      CRON_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      EMAIL_FROM: envField.string({ context: 'server', access: 'secret', optional: true }),
      DEPLOY_HOOK_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
      RESEND_WEBHOOK_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      SENTRY_DSN: envField.string({ context: 'server', access: 'secret', optional: true }),
      POSTAL_ADDRESS: envField.string({ context: 'server', access: 'secret', optional: true }),
      EMAIL_TOKEN_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
    },
  },

  vite: {
    plugins: [tailwindcss()],
  },
  build: {
    inlineStylesheets: 'auto',
  },
});
