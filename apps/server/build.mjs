// Bundles the server into dist/index.js. Our own workspace packages (@langapp/*) are bundled,
// because they ship as TypeScript source; all other packages stay normal runtime dependencies.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  sourcemap: true,
  plugins: [
    {
      name: 'external-npm',
      setup(b) {
        b.onResolve({ filter: /^[^./]/ }, (args) =>
          args.path.startsWith('@langapp/') ? undefined : { path: args.path, external: true },
        );
      },
    },
  ],
});
console.log('built dist/index.js');
