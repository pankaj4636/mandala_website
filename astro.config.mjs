// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  site: 'https://example.com', // TODO: replace with the artist's domain (open item §10.3)
  trailingSlash: 'never',
  build: {
    inlineStylesheets: 'auto',
  },
});
