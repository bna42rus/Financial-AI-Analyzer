import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// A production transform may lose the JS while still reporting a successful
// build and emitting usable CSS and other chunks. Inspect final output, not
// only the input graph or the presence of some hashed assets.
const requireBrowserEntry:Plugin={
  name:'cashneuro-require-browser-entry',apply:'build',
  generateBundle:{order:'post',handler(_options,bundle){
    const html=bundle['index.html'];
    const entry=Object.values(bundle).find(part=>part.type==='chunk'&&part.isEntry&&part.facadeModuleId?.endsWith('/index.html'));
    if(!entry||entry.type!=='chunk'||!entry.code.trim()||html?.type!=='asset'||typeof html.source!=='string'||!html.source.includes(entry.fileName))
      this.error('WEB_BROWSER_ENTRY_NOT_EMITTED');
    if(Object.values(bundle).some(part=>part.type==='chunk'&&!part.code.trim()))this.error('WEB_JAVASCRIPT_CHUNK_EMPTY');
  }},
};

export default defineConfig(({mode}) => {
  if(mode==='staging'&&!process.env.VITE_API_ORIGIN)throw Error('CONNECTED_BUILD_API_REQUIRED');
  return {
  plugins: [react(),requireBrowserEntry],
  // The device-only PDF entry is lazy; prebundle it to avoid a first-use dev-server reload.
  optimizeDeps: { include: ['pdfjs-dist', 'tesseract.js'] },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
};
});
