/**
 * Export and delete all learner data (T111; FR-024, constitution I). The export is readable JSON
 * with every learner document and a format version; course content is never included. Delete
 * removes every learner collection and the stored recordings, and keeps content and models.
 */
import { rmSync } from 'node:fs';
import { EXPORT_FORMAT_VERSION, type DataExport } from '@langapp/shared';
import { LearnerProfile } from '../../models/learner-profile.js';
import { PlacementTest } from '../../models/placement-test.js';
import { ReviewItem } from '../../models/review-item.js';
import { ChapterProgress } from '../../models/chapter-progress.js';
import { Session } from '../../models/session.js';

/** Plain JSON: ObjectIds and dates become strings. */
const plain = <T>(docs: T): T => JSON.parse(JSON.stringify(docs)) as T;

export function createDataService(deps: {
  recordingsDir: string;
  tmpDir: string;
  now?: () => Date;
  /** Runs after a delete, e.g. to recompute feature states on the new profile. */
  afterDelete?: () => Promise<unknown>;
}) {
  const now = deps.now ?? (() => new Date());
  return {
    async exportAll(): Promise<DataExport> {
      const [profile, sessions, placementTests, reviewItems, chapterProgress] = await Promise.all([
        LearnerProfile.findById('me').lean(),
        Session.find().sort({ startedAt: 1 }).lean(),
        PlacementTest.find().sort({ startedAt: 1 }).lean(),
        ReviewItem.find().sort({ courseId: 1, kind: 1, itemId: 1 }).lean(),
        ChapterProgress.find().sort({ courseId: 1, chapterId: 1 }).lean(),
      ]);
      return {
        formatVersion: EXPORT_FORMAT_VERSION,
        exportedAt: now().toISOString(),
        app: 'Taal App',
        profile: plain(profile ?? {}) as Record<string, unknown>,
        sessions: plain(sessions) as unknown as Record<string, unknown>[],
        placementTests: plain(placementTests) as unknown as Record<string, unknown>[],
        reviewItems: plain(reviewItems) as unknown as Record<string, unknown>[],
        chapterProgress: plain(chapterProgress) as unknown as Record<string, unknown>[],
      };
    },

    async deleteAll(): Promise<void> {
      await Promise.all([
        LearnerProfile.deleteMany({}),
        Session.deleteMany({}),
        PlacementTest.deleteMany({}),
        ReviewItem.deleteMany({}),
        ChapterProgress.deleteMany({}),
      ]);
      rmSync(deps.recordingsDir, { recursive: true, force: true });
      rmSync(deps.tmpDir, { recursive: true, force: true });
      await deps.afterDelete?.();
    },

    exportFileName(): string {
      return `taal-app-gegevens-${now().toISOString().slice(0, 10)}.json`;
    },
  };
}

export type DataService = ReturnType<typeof createDataService>;
