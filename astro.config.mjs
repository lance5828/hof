import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// `site` drives the canonical URL, OG tags and the sitemap.
export default defineConfig({
  site: 'https://hofstaycation.com',
  integrations: [sitemap()],
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  // Styles ship inside the HTML: one fewer round trip before the headline paints on phones.
  build: { inlineStylesheets: 'always' },
});
