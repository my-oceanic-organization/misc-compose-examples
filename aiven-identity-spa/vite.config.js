import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { fakeIdentity } from './dev/fake-identity.js';

export default defineConfig({
  root: 'web',
  build: { outDir: '../dist', emptyOutDir: true },
  plugins: [
    react(),
    fakeIdentity({
      issuer: 'http://localhost:5180/fake-idp',
      email: process.env.DEV_EMAIL ?? 'dev@example.com',
    }),
  ],
  server: { port: 5180, strictPort: true, proxy: { '/api/': 'http://localhost:5181' } },
});
