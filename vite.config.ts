import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        redactPdf: resolve(__dirname, 'redact-pdf-offline/index.html'),
        removeExif: resolve(__dirname, 'remove-exif-gps-photos/index.html'),
        combineId: resolve(__dirname, 'combine-id-front-back-pdf/index.html'),
        compressKb: resolve(__dirname, 'compress-image-to-exact-kb/index.html'),
        faq: resolve(__dirname, 'faq/index.html'),
        about: resolve(__dirname, 'about/index.html'),
        privacy: resolve(__dirname, 'privacy/index.html'),
        notFound: resolve(__dirname, '404.html'),
      },
    },
  },
});
