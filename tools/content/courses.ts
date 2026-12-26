/** Course folders of a content folder: those with a manifest.json. */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export function courseFolders(contentDir: string): string[] {
  if (!existsSync(contentDir)) return [];
  return readdirSync(contentDir)
    .filter((f) => existsSync(join(contentDir, f, 'manifest.json')))
    .sort();
}
