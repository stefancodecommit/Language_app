/**
 * Stages the local server for packaging (T124): one bundled file with all JavaScript dependencies,
 * plus node-llama-cpp (native, cannot be bundled) installed next to it with only the Linux x64 CPU
 * and Vulkan binaries. Output: apps/desktop/build/server/ → packaged as resources/server.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../..');
const out = join(here, '../build/server');
const serverPkg = JSON.parse(readFileSync(join(root, 'apps/server/package.json'), 'utf8'));
const llamaVersion = serverPkg.dependencies['node-llama-cpp'];

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
  entryPoints: [join(root, 'apps/server/src/index.ts')],
  outfile: join(out, 'index.js'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  // CommonJS dependencies bundled into ESM still call require() for Node built-ins.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  external: [
    'node-llama-cpp',
    // Optional MongoDB driver features we do not use.
    '@aws-sdk/credential-providers',
    '@mongodb-js/zstd',
    'kerberos',
    'snappy',
    'mongodb-client-encryption',
    'gcp-metadata',
    'socks',
  ],
  legalComments: 'external',
  logLevel: 'warning',
});

writeFileSync(
  join(out, 'package.json'),
  JSON.stringify(
    {
      name: 'taal-app-server',
      private: true,
      type: 'module',
      main: 'index.js',
      dependencies: {
        'node-llama-cpp': llamaVersion,
        '@node-llama-cpp/linux-x64': llamaVersion,
        '@node-llama-cpp/linux-x64-vulkan': llamaVersion,
      },
    },
    null,
    2,
  ),
);
// --omit=optional keeps out the CUDA and other platforms' binaries (hundreds of MB);
// --ignore-scripts: the prebuilt binaries need no install step.
execFileSync(
  'npm',
  [
    'install',
    '--omit=dev',
    '--omit=optional',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    '--prefer-offline',
  ],
  { cwd: out, stdio: 'inherit' },
);
console.log(`staged server in ${out}`);
