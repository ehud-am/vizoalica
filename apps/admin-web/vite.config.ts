import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * The region package splits finer borders (levels 1 and 2, used from zoom 8) into hundreds of
 * files that would be most of the published package. The map stops below zoom 8, so each of
 * those imports points at the country's coarse file instead and nothing extra is bundled.
 */
const coarseRegionsOnly: Plugin = {
  name: 'coarse-regions-only',
  enforce: 'pre',
  async resolveId(source, importer) {
    const fine = /^\.\/regions\/([A-Z]{2})-(?:[A-Z]+-)?[12]-\d+(\.c?js)$/.exec(source);
    if (!fine || !importer?.includes('react-svg-worldmap-regions')) return null;
    return this.resolve(`./regions/${fine[1]}${fine[2]}`, importer, { skipSelf: true });
  }
};

/** Finer country borders and water labels, which the console's map never turns on (about 4 MB). */
const unusedMapAssets: Plugin = {
  name: 'unused-map-assets',
  load: (id) =>
    /react-svg-worldmap\/dist\/map-assets\/(?:countries-detailed|water)\.cjs$/.test(id)
      ? 'module.exports = {};'
      : null
};

export default defineConfig({
  plugins: [unusedMapAssets, coarseRegionsOnly, react(), tailwindcss()],
  server: {
    host: '127.0.0.1',
    proxy: { '/api': 'http://127.0.0.1:4318' }
  }
});
