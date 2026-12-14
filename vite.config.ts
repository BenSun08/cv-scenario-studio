import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'mount-after-root',
      apply: 'build',
      // Vite hoists the entry to <head>. Move it before the single-file plugin embeds it.
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          const entry = html.match(/<script type="module"[^>]* src="[^"]+"><\/script>/);
          if (!entry || !html.includes('<div id="root"></div>')) {
            throw new Error('Missing application root or Vite module entry');
          }
          return html.replace(entry[0], '').replace('</body>', entry[0] + '\n  </body>');
        },
      },
    },
    viteSingleFile(),
  ],
});
