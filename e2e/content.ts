/** A temporary copy of the real course content that tests may change. */
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ITEMS, type Item } from './helpers.js';

export type ChapterFile = {
  number: number;
  title: string;
  review: Record<string, unknown>;
  sources: Record<string, string>[];
  exercises: (Item & { placement?: boolean })[];
};

export function copyContent() {
  const content = mkdtempSync(join(tmpdir(), 'langapp-content-'));
  cpSync('content/nl-es', join(content, 'nl-es'), { recursive: true });
  return content;
}

/** Changes every A1 chapter of a copy; chapters for which `change` returns false are removed. */
export function editChapters(content: string, change: (c: ChapterFile) => boolean | void) {
  const dir = join(content, 'nl-es/A1');
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const chapter = JSON.parse(readFileSync(path, 'utf8')) as ChapterFile;
    if (change(chapter) === false) rmSync(path);
    else writeFileSync(path, JSON.stringify(chapter));
  }
}

/** Adds (or replaces) chapter `n` as a copy of A1 chapter 1; returns its slug and audio folder. */
export function copyChapter(content: string, n: number, change?: (c: ChapterFile) => void) {
  const course = join(content, 'nl-es');
  const slug = n === 1 ? 'kennismaken' : `kopie-${n}`;
  const original = readFileSync('content/nl-es/A1/01-kennismaken.json', 'utf8');
  const chapter = JSON.parse(original.replaceAll('kennismaken', slug)) as ChapterFile;
  chapter.number = n;
  if (n > 1) chapter.title = `Kopie ${n}`;
  change?.(chapter);
  for (const e of chapter.exercises) ITEMS.set(e.id, e);
  const file = `A1/0${n}-${slug}.json`;
  writeFileSync(join(course, file), JSON.stringify(chapter));
  const audio = join(course, 'audio/A1', slug);
  if (n > 1) cpSync(join(course, 'audio/A1/kennismaken'), audio, { recursive: true });
  return { slug, audio, file: `nl-es/${file}` };
}
