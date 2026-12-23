import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, existsSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ensureBinary, platformKey, type Manifest } from './fetch.js';

const GOOD = Buffer.from('pretend archive bytes');
const GOOD_SHA = createHash('sha256').update(GOOD).digest('hex');

function manifest(sha256 = GOOD_SHA): Manifest {
  return {
    binaries: {
      mongod: {
        'linux-x64': {
          url: 'https://example.invalid/mongod.tgz',
          sha256,
          kind: 'archive',
          binary: 'mongodb/bin/mongod',
        },
      },
    },
  };
}

describe('tools/binaries/fetch', () => {
  let binDir: string;
  const download = vi.fn(async (_url: string, dest: string) => writeFileSync(dest, GOOD));
  const extract = vi.fn(async (_archive: string, _entry: unknown, outFile: string) => {
    writeFileSync(outFile, 'binary');
  });

  beforeEach(() => {
    binDir = mkdtempSync(join(tmpdir(), 'langapp-bin-'));
    download.mockClear();
    extract.mockClear();
  });
  afterEach(() => rmSync(binDir, { recursive: true, force: true }));

  it('maps node platform and arch to a manifest key', () => {
    expect(platformKey('linux', 'x64')).toBe('linux-x64');
    expect(platformKey('darwin', 'arm64')).toBe('darwin-arm64');
  });

  it('downloads, verifies and extracts a binary', async () => {
    const result = await ensureBinary('mongod', {
      manifest: manifest(),
      platform: 'linux',
      arch: 'x64',
      binDir,
      download,
      extract,
    });
    expect(result.downloaded).toBe(true);
    expect(result.path).toBe(join(binDir, 'linux-x64', 'mongod'));
    expect(existsSync(result.path)).toBe(true);
    expect(download).toHaveBeenCalledOnce();
  });

  it('rejects a checksum mismatch and removes the partial file', async () => {
    await expect(
      ensureBinary('mongod', {
        manifest: manifest('0'.repeat(64)),
        platform: 'linux',
        arch: 'x64',
        binDir,
        download,
        extract,
      }),
    ).rejects.toThrow(/checksum mismatch/i);
    expect(extract).not.toHaveBeenCalled();
    const dir = join(binDir, 'linux-x64');
    const left = existsSync(dir) ? readdirSync(dir) : [];
    expect(left).toEqual([]);
  });

  it('gives a clear error for an unsupported platform', async () => {
    await expect(
      ensureBinary('mongod', {
        manifest: manifest(),
        platform: 'win32',
        arch: 'ia32',
        binDir,
        download,
        extract,
      }),
    ).rejects.toThrow(/no mongod build for win32-ia32.*supported: linux-x64/i);
    expect(download).not.toHaveBeenCalled();
  });

  it('does not download again when a verified binary is already present', async () => {
    const dir = join(binDir, 'linux-x64');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'mongod'), 'binary');
    writeFileSync(join(dir, '.mongod.sha256'), GOOD_SHA);

    const result = await ensureBinary('mongod', {
      manifest: manifest(),
      platform: 'linux',
      arch: 'x64',
      binDir,
      download,
      extract,
    });
    expect(result.downloaded).toBe(false);
    expect(download).not.toHaveBeenCalled();
  });

  it('downloads again when the stored checksum belongs to another version', async () => {
    const dir = join(binDir, 'linux-x64');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'mongod'), 'old binary');
    writeFileSync(join(dir, '.mongod.sha256'), 'f'.repeat(64));

    const result = await ensureBinary('mongod', {
      manifest: manifest(),
      platform: 'linux',
      arch: 'x64',
      binDir,
      download,
      extract,
    });
    expect(result.downloaded).toBe(true);
  });
});
