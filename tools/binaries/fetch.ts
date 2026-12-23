/**
 * Downloads the pinned native binaries the app needs for development (research R3, R5):
 * `mongod` (MongoDB Community, unmodified) and `whisper-cli` (whisper.cpp).
 *
 * Every download is verified against the SHA-256 in manifest.json before it is used.
 * Usage: npm run fetch:binaries
 */
import { createHash } from 'node:crypto';
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  chmodSync,
  copyFileSync,
  mkdtempSync,
} from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

export type BinaryEntry = {
  url: string;
  sha256: string;
  /** `archive`: a .tgz with a ready binary. `source`: a source .tgz built with CMake. */
  kind: 'archive' | 'source';
  /** Path of the binary inside the archive (archive) or the CMake build folder (source). */
  binary: string;
  /** CMake target to build (source only). */
  target?: string;
};

export type Manifest = {
  binaries: Record<string, Record<string, BinaryEntry>>;
};

export type EnsureOptions = {
  manifest: Manifest;
  platform: string;
  arch: string;
  binDir: string;
  download: (url: string, dest: string) => Promise<void>;
  extract: (archive: string, entry: BinaryEntry, outFile: string) => Promise<void>;
  log?: (message: string) => void;
};

export function platformKey(platform: string, arch: string): string {
  return `${platform}-${arch}`;
}

async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

/** Makes sure `name` is present for this platform, downloading and verifying it if needed. */
export async function ensureBinary(
  name: string,
  opts: EnsureOptions,
): Promise<{ path: string; downloaded: boolean }> {
  const key = platformKey(opts.platform, opts.arch);
  const builds = opts.manifest.binaries[name];
  if (!builds) throw new Error(`Unknown binary "${name}" in manifest.`);
  const entry = builds[key];
  if (!entry) {
    throw new Error(`No ${name} build for ${key}. Supported: ${Object.keys(builds).join(', ')}.`);
  }

  const dir = join(opts.binDir, key);
  const target = join(dir, name);
  const marker = join(dir, `.${name}.sha256`);

  if (
    existsSync(target) &&
    existsSync(marker) &&
    readFileSync(marker, 'utf8').trim() === entry.sha256
  ) {
    opts.log?.(`${name}: already present (${key})`);
    return { path: target, downloaded: false };
  }

  mkdirSync(dir, { recursive: true });
  const partial = join(dir, `.download-${name}.tmp`);
  try {
    opts.log?.(`${name}: downloading ${entry.url}`);
    await opts.download(entry.url, partial);
    const actual = await sha256File(partial);
    if (actual !== entry.sha256) {
      throw new Error(
        `${name}: checksum mismatch for ${entry.url} (expected ${entry.sha256}, got ${actual}).`,
      );
    }
    opts.log?.(`${name}: checksum ok, installing`);
    await opts.extract(partial, entry, target);
    if (existsSync(target)) chmodSync(target, 0o755);
    writeFileSync(marker, entry.sha256);
    return { path: target, downloaded: true };
  } finally {
    rmSync(partial, { force: true });
  }
}

/** Streams a URL to a file. */
export async function httpDownload(url: string, dest: string): Promise<void> {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`Download failed: ${url} (HTTP ${res.status})`);
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(dest));
}

function cmakeCommand(): string[] {
  try {
    execFileSync('cmake', ['--version'], { stdio: 'ignore' });
    return ['cmake'];
  } catch {
    // No system CMake: use the PyPI CMake through uv, which needs no system install.
    return ['uvx', 'cmake'];
  }
}

/** Unpacks an archive (or builds a source archive) and copies the binary to `outFile`. */
export async function tarExtract(
  archive: string,
  entry: BinaryEntry,
  outFile: string,
): Promise<void> {
  const work = mkdtempSync(join(tmpdir(), 'langapp-extract-'));
  try {
    execFileSync('tar', ['-xzf', archive, '-C', work, '--strip-components=1']);
    if (entry.kind === 'archive') {
      copyFileSync(join(work, entry.binary), outFile);
      return;
    }
    const [cmd, ...pre] = cmakeCommand();
    const build = join(work, 'build');
    const run = (args: string[]) => execFileSync(cmd!, [...pre, ...args], { stdio: 'inherit' });
    run([
      '-S',
      work,
      '-B',
      build,
      '-DCMAKE_BUILD_TYPE=Release',
      '-DBUILD_SHARED_LIBS=OFF',
      '-DWHISPER_BUILD_TESTS=OFF',
    ]);
    run(['--build', build, '--config', 'Release', '-j', '--target', entry.target ?? 'all']);
    copyFileSync(join(build, entry.binary), outFile);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const here = dirname(fileURLToPath(import.meta.url));
  const manifest = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8')) as Manifest;
  const binDir = resolve(here, '../../bin');
  for (const name of Object.keys(manifest.binaries)) {
    const { path, downloaded } = await ensureBinary(name, {
      manifest,
      platform: process.platform,
      arch: process.arch,
      binDir,
      download: httpDownload,
      extract: tarExtract,
      log: (m) => console.log(m),
    });
    console.log(`${name}: ${downloaded ? 'installed' : 'ok'} → ${path}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
