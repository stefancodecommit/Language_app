import { describe, it, expect } from 'vitest';
import {
  computeFeatures,
  MIN_FREE_MEMORY_FOR_EXPLANATIONS,
} from '../../src/services/system/features.js';

const GB = 1024 ** 3;
const ready = { explanations: true, speech: true };

describe('feature availability (R4, R5, data-model.md LearnerProfile.features)', () => {
  it('is 5 GB', () => {
    expect(MIN_FREE_MEMORY_FOR_EXPLANATIONS).toBe(5 * GB);
  });

  it('turns features on when models are ready and memory is enough', () => {
    expect(computeFeatures({ availableMemory: 8 * GB, modelsReady: ready })).toEqual({
      explanations: 'on',
      speech: 'on',
    });
  });

  it('makes explanations unavailable below 5 GB of available memory', () => {
    expect(computeFeatures({ availableMemory: 4.9 * GB, modelsReady: ready }).explanations).toBe(
      'unavailable',
    );
  });

  it('makes a feature unavailable when its model is missing', () => {
    expect(
      computeFeatures({
        availableMemory: 8 * GB,
        modelsReady: { explanations: false, speech: true },
      }),
    ).toEqual({ explanations: 'unavailable', speech: 'on' });
    expect(
      computeFeatures({
        availableMemory: 8 * GB,
        modelsReady: { explanations: true, speech: false },
      }).speech,
    ).toBe('unavailable');
  });

  it('keeps a feature off when the learner switched it off', () => {
    expect(
      computeFeatures({
        availableMemory: 8 * GB,
        modelsReady: ready,
        current: { explanations: 'off', speech: 'on' },
      }),
    ).toEqual({ explanations: 'off', speech: 'on' });
  });

  it('reports unavailable over off when the feature cannot run anyway', () => {
    expect(
      computeFeatures({
        availableMemory: 2 * GB,
        modelsReady: ready,
        current: { explanations: 'off', speech: 'off' },
      }),
    ).toEqual({ explanations: 'unavailable', speech: 'off' });
  });
});
