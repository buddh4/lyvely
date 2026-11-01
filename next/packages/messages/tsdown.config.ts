import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: { shared: 'src/shared/index.ts', server: 'src/server/index.ts' },
  format: 'esm',
  platform: 'node',
  dts: true,
  clean: true,
  tsconfig: 'tsconfig.build.json',
});
