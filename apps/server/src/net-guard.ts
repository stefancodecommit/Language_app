/**
 * Loopback-only network guard (SC-009, T116). Installed only in end-to-end runs
 * (LANGAPP_E2E_BLOCK_NETWORK=1): every TCP connection that does not go to this computer is
 * refused and reported, so a test can prove the app works — and tries nothing — without internet.
 * Covers `net`, `tls`, `http(s)` and `fetch`, which all connect through `net.Socket`.
 */
import net from 'node:net';

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost', '::ffff:127.0.0.1']);

function hostOf(args: unknown[]): string | null {
  const first = args[0];
  if (Array.isArray(first)) return hostOf(first); // internal normalized form
  if (typeof first === 'object' && first !== null) {
    const o = first as { host?: string; path?: string };
    if (o.path) return null; // local socket or pipe
    return o.host ?? 'localhost';
  }
  if (typeof first === 'string' && Number.isNaN(Number(first))) return null; // pipe path
  return typeof args[1] === 'string' ? args[1] : 'localhost';
}

export function installLoopbackOnlyGuard(onBlocked: (host: string) => void): () => void {
  const original = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
    const host = hostOf(args);
    if (host !== null && !LOOPBACK.has(host)) {
      onBlocked(host);
      const err = Object.assign(new Error(`network blocked (offline test): ${host}`), {
        code: 'ECONNREFUSED',
      });
      process.nextTick(() => this.destroy(err));
      return this;
    }
    return (original as (...a: unknown[]) => net.Socket).apply(this, args);
  } as typeof net.Socket.prototype.connect;
  return () => {
    net.Socket.prototype.connect = original;
  };
}
