import { Router } from 'express';
import {
  CourseId,
  FeatureState,
  Level,
  ProfilePatch,
  SetLevelBody,
  type Features,
  type LearnerProfileView,
} from '@langapp/shared';
import { Course } from '../models/course.js';
import { getOrCreateProfile } from '../models/learner-profile.js';
import { AppError, invalid, notFound } from '../errors.js';

type ProfileDoc = Awaited<ReturnType<typeof getOrCreateProfile>>;

/** data-model.md LearnerProfile.features, with missing values read as `unavailable`. */
export function featuresOf(p: NonNullable<ProfileDoc>): Features {
  return {
    explanations: FeatureState.catch('unavailable').parse(p.features?.explanations),
    speech: FeatureState.catch('unavailable').parse(p.features?.speech),
  };
}

export function toProfileView(p: NonNullable<ProfileDoc>): LearnerProfileView {
  return {
    uiLanguage: 'nl',
    activeCourseId: p.activeCourseId ?? null,
    courses: p.courses.map((c) => ({
      courseId: c.courseId,
      currentLevel: c.currentLevel ? Level.parse(c.currentLevel) : null,
      startedAt: c.startedAt.toISOString(),
    })),
    keepRecordings: p.keepRecordings,
    setupSeen: p.setupSeen ?? false,
    features: featuresOf(p),
    createdAt: p.createdAt.toISOString(),
  };
}

const courseNotFound = () => notFound('Deze cursus is niet geïnstalleerd.');

export function profileRouter(): Router {
  const r = Router();

  r.get('/profile', async (_req, res) => {
    res.json(toProfileView((await getOrCreateProfile())!));
  });

  r.patch('/profile', async (req, res) => {
    const patch = ProfilePatch.parse(req.body);
    const profile = (await getOrCreateProfile())!;
    if (patch.activeCourseId) {
      if (!(await Course.exists({ _id: patch.activeCourseId }))) throw courseNotFound();
    }
    if (patch.activeCourseId !== undefined) profile.activeCourseId = patch.activeCourseId;
    if (patch.keepRecordings !== undefined) profile.keepRecordings = patch.keepRecordings;
    if (patch.setupSeen) profile.setupSeen = true;
    if (patch.features) {
      const current = featuresOf(profile);
      for (const [name, wanted] of Object.entries(patch.features) as [
        keyof Features,
        'on' | 'off',
      ][]) {
        if (current[name] === 'unavailable') {
          throw new AppError(
            'conflict',
            name === 'speech'
              ? 'Spraakherkenning is nog niet geïnstalleerd.'
              : 'Uitleg bij fouten is op deze computer niet beschikbaar.',
          );
        }
        profile.set(`features.${name}`, wanted);
      }
    }
    await profile.save();
    res.json(toProfileView(profile));
  });

  /** Start at A1, accept a placement result or level-up, or choose freely (FR-014). */
  r.put('/profile/courses/:courseId/level', async (req, res) => {
    const courseId = CourseId.safeParse(req.params.courseId);
    if (!courseId.success) throw courseNotFound();
    const { level } = SetLevelBody.parse(req.body);
    const course = await Course.findById(courseId.data).lean();
    if (!course) throw courseNotFound();
    if (!(course.levels as string[]).includes(level)) {
      throw invalid(`Voor niveau ${level} is nog geen lesmateriaal.`);
    }
    const profile = (await getOrCreateProfile())!;
    const entry = profile.courses.find((c) => c.courseId === courseId.data);
    if (entry) entry.currentLevel = level;
    else
      profile.courses.push({ courseId: courseId.data, currentLevel: level, startedAt: new Date() });
    await profile.save();
    res.json(toProfileView(profile));
  });

  return r;
}
