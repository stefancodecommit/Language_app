/** Where the app finds its binaries, content, UI and server, in development and when packaged. */
import { app } from 'electron';
import { join, resolve } from 'node:path';

export function appPaths() {
  const packaged = app.isPackaged;
  const resources = process.resourcesPath;
  const repo = resolve(app.getAppPath(), '../..');
  const platform = `${process.platform}-${process.arch}`;
  const exe = process.platform === 'win32' ? '.exe' : '';
  return {
    mongod: packaged
      ? join(resources, 'bin', `mongod${exe}`)
      : join(repo, 'bin', platform, `mongod${exe}`),
    whisper: packaged
      ? join(resources, 'bin', `whisper-cli${exe}`)
      : join(repo, 'bin', platform, `whisper-cli${exe}`),
    // Development and tests may point at another content folder (e.g. a broken one, V13).
    content: packaged
      ? join(resources, 'content')
      : (process.env.LANGAPP_CONTENT_DIR ?? join(repo, 'content')),
    web: packaged ? join(resources, 'web') : join(repo, 'apps', 'web', 'dist'),
    serverEntry: packaged
      ? join(resources, 'server', 'index.js')
      : join(repo, 'apps', 'server', 'dist', 'index.js'),
    dataDir: process.env.LANGAPP_DATA_DIR ?? app.getPath('userData'),
  };
}
