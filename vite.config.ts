import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// Everything is inlined into one HTML file so any version can be played by double-clicking it.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  server: { port: 5199 },
});
