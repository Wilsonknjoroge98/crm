import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
export default defineConfig({
  root: path.resolve(__dirname),
  plugins: [react()],
  resolve: { alias: [{ find: /^\.\.\/utils\/query(\.js)?$/, replacement: path.resolve(__dirname, 'mockQuery.js') }] },
  server: { port: 5199, fs: { allow: ['..'] } },
});
