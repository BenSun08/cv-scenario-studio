import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { buildTemplate, playerAssets } from '../../tools/player-assets.ts';

export default defineConfig({
  base: './', define: playerAssets,
  plugins: [react(), viteSingleFile({ useRecommendedBuildConfig: true }),
    { name: 'offline-player', apply: 'build', closeBundle: buildTemplate }],
});
