/**
 * Feature availability (T035): decides data-model.md LearnerProfile.features from installed
 * models and available memory, keeping a learner's own "off" choice.
 */
import { readFileSync } from 'node:fs';
import { freemem } from 'node:os';
import type { Features, FeatureState } from '@langapp/shared';
import { getOrCreateProfile } from '../../models/learner-profile.js';
import type { ModelService } from '../models/index.js';

export const MIN_FREE_MEMORY_FOR_EXPLANATIONS = 5 * 1024 ** 3;

export function computeFeatures(input: {
  availableMemory: number;
  modelsReady: { explanations: boolean; speech: boolean };
  current?: Features;
}): Features {
  const decide = (canRun: boolean, current?: FeatureState): FeatureState =>
    !canRun ? 'unavailable' : current === 'off' ? 'off' : 'on';
  return {
    explanations: decide(
      input.modelsReady.explanations && input.availableMemory >= MIN_FREE_MEMORY_FOR_EXPLANATIONS,
      input.current?.explanations,
    ),
    speech: decide(input.modelsReady.speech, input.current?.speech),
  };
}

/** Memory the system can give us. On Linux `MemAvailable` (free + reclaimable cache). */
export function availableMemory(): number {
  try {
    const m = /^MemAvailable:\s+(\d+) kB/m.exec(readFileSync('/proc/meminfo', 'utf8'));
    if (m) return Number(m[1]) * 1024;
  } catch {
    // not Linux
  }
  return freemem();
}

/** Recomputes and stores the feature states; called at startup and after model changes. */
export async function refreshFeatures(
  models: ModelService,
  memory = availableMemory(),
  /** Test runs (LANGAPP_FAKE_*) treat a feature as ready without its model. */
  forceReady: { explanations?: boolean; speech?: boolean } = {},
): Promise<Features> {
  const profile = (await getOrCreateProfile())!;
  const features = computeFeatures({
    availableMemory: memory,
    modelsReady: {
      explanations: forceReady.explanations || models.readyFor('explanations') !== undefined,
      speech: forceReady.speech || models.readyFor('speech') !== undefined,
    },
    current: {
      explanations: (profile.features?.explanations ?? 'unavailable') as FeatureState,
      speech: (profile.features?.speech ?? 'unavailable') as FeatureState,
    },
  });
  profile.set('features', features);
  await profile.save();
  return features;
}
