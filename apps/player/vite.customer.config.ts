import { readFileSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { playerAssets, secureTemplate } from '../../tools/player-assets.ts';

export default defineConfig({
  root: 'customer', base: './', define: playerAssets,
  build: { outDir: '../dist/customer', emptyOutDir: true },
  plugins: [react(), viteSingleFile({ useRecommendedBuildConfig: true }), {
    name: 'customer-orders', apply: 'build', closeBundle() {
      const path = 'dist/customer/';
      const template = secureTemplate(readFileSync(path + 'index.html', 'utf8'));
      writeFileSync(path + 'template.html', template);
      writeFileSync(path + 'index.html', template);
    },
  }],
});
