import { cp } from 'node:fs/promises';
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    main: 'src/main.ts',
    migrate: 'src/db/migrate.ts',
    seed: 'src/db/seed.ts',
    worker: 'src/worker.ts',
  },
  format: ['esm'],
  platform: 'node',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // Keeps every entry at the root of dist/, so "./migrations" resolves from each bundle.
  splitting: false,
  noExternal: ['@devflow/shared'],
  onSuccess: async () => {
    await cp('src/db/migrations', 'dist/migrations', { recursive: true });
  },
});
