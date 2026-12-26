/**
 * Sources of a course (002 T066; FR-024, research C6): reused lesson material with the chapters
 * that use it, and the licences of the software, voices and models in the app.
 */
import type { CourseSources, SoftwareLicence } from '@langapp/shared';
import licences from '../../config/licences.json' with { type: 'json' };
import { notFound } from '../../errors.js';
import { Chapter } from '../../models/chapter.js';
import { Course } from '../../models/course.js';
import { orderChapters } from '../chapters/overview.js';

export async function courseSources(courseId: string): Promise<CourseSources> {
  if (!(await Course.exists({ _id: courseId })))
    throw notFound('Deze cursus is niet geïnstalleerd.');
  const chapters = await Chapter.find({ courseId }, { level: 1, number: 1, sources: 1 }).lean();
  const content = new Map<string, CourseSources['content'][number]>();
  for (const c of orderChapters(chapters.map((x) => ({ ...x, id: x._id })))) {
    for (const s of c.sources) {
      const key = JSON.stringify([s.name, s.author, s.url, s.licence]);
      const entry = content.get(key) ?? {
        name: s.name!,
        ...(s.author ? { author: s.author } : {}),
        url: s.url!,
        licence: s.licence!,
        chapters: [],
      };
      if (!entry.chapters.includes(c.id)) entry.chapters.push(c.id);
      content.set(key, entry);
    }
  }
  return {
    content: [...content.values()].sort((a, b) => a.name.localeCompare(b.name, 'nl')),
    software: licences as SoftwareLicence[],
  };
}
