/**
 * Validates a course folder on disk against contracts/content-format.md rules 1–7.
 * Node-only (uses the file system): import from "@langapp/shared/node".
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Level } from '../enums.js';
import {
  validateLevelFile,
  validateManifest,
  type ContentIssue,
  type Exercise as ContentExercise,
  type Manifest,
} from './schema.js';

export function readJson(path: string, file: string): { data?: unknown; issue?: ContentIssue } {
  try {
    // Rule 1: UTF-8 JSON (BOM tolerated).
    const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
    return { data: JSON.parse(text) };
  } catch (err) {
    const reason = err instanceof SyntaxError ? `invalid JSON (${err.message})` : 'cannot be read';
    return { issue: { file, field: '(file)', message: reason } };
  }
}

export type ValidCourse = { manifest: Manifest; exercises: (ContentExercise & { level: Level })[] };

/** Validates one course folder. Returns the parsed course or the list of issues. */
export function validateCourseFolder(
  contentDir: string,
  folder: string,
): { course?: ValidCourse; issues: ContentIssue[] } {
  const base = join(contentDir, folder);
  const manifestFile = `${folder}/manifest.json`;
  const m = readJson(join(base, 'manifest.json'), manifestFile);
  if (m.issue) return { issues: [m.issue] };
  const { manifest, issues: manifestIssues } = validateManifest(m.data, manifestFile);
  if (!manifest) return { issues: manifestIssues };
  if (manifest.courseId !== folder) {
    return {
      issues: [
        {
          file: manifestFile,
          field: 'courseId',
          message: `must be "${folder}" to match the folder name`,
        },
      ],
    };
  }

  const issues: ContentIssue[] = [];
  const exercises: ValidCourse['exercises'] = [];
  const seen = new Map<string, string>();
  for (const level of manifest.levels) {
    const file = `${folder}/${level}.json`;
    const path = join(base, `${level}.json`);
    if (!existsSync(path)) {
      issues.push({ file, field: '(file)', message: 'file not found (listed in manifest levels)' });
      continue;
    }
    const raw = readJson(path, file);
    if (raw.issue) {
      issues.push(raw.issue);
      continue;
    }
    const result = validateLevelFile(raw.data, { file, manifest });
    issues.push(...result.issues);
    for (const ex of result.level?.exercises ?? []) {
      // Rule 4: ids unique across the whole course.
      const other = seen.get(ex.id);
      if (other && other !== file) {
        issues.push({
          file,
          exerciseId: ex.id,
          field: 'id',
          message: `duplicate id (also in ${other})`,
        });
      }
      seen.set(ex.id, file);
      // Rule 6: referenced audio files exist.
      if (ex.prompt.audio && !isFile(join(base, ex.prompt.audio))) {
        issues.push({ file, exerciseId: ex.id, field: 'prompt.audio', message: 'file not found' });
      }
      exercises.push({ ...ex, level });
    }
  }
  return issues.length ? { issues } : { course: { manifest, exercises }, issues: [] };
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}
