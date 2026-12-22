import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// `site` drives the canonical URL, OG tags and the sitemap.
export default defineConfig({
  site: 'https://hofstaycation.com',
  integrations: [sitemap()],
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  build: { inlineStylesheets: 'auto' },
});
