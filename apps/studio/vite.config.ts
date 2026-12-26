import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { studioAssets } from '../../tools/player-assets.ts';

const assets = studioAssets();
export default defineConfig({
  base: './', define: assets.define,
  plugins: [react(), viteSingleFile({ useRecommendedBuildConfig: true }),
    { name: 'preview-integrity', apply: 'build', closeBundle: assets.closeBundle }],
});
