import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/main.ts'],
  format: ['esm'],
  platform: 'node',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // @workhub/shared exports TypeScript source, so it must be bundled, not left for Node to import.
  noExternal: ['@workhub/shared'],
});
