import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: {
    shared: 'src/shared/index.ts',
    server: 'src/server/index.ts',
    client: 'src/client/index.ts',
    testing: 'src/testing/index.ts',
  },
  format: 'esm',
  platform: 'node',
  dts: true,
  clean: true,
});
