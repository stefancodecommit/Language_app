import { describe, it, expect } from 'vitest';
import {
  validateManifest,
  validateLevelFile,
  formatIssue,
  type ContentIssue,
} from '../src/content/schema.js';

// The examples from contracts/content-format.md.
const manifest = {
  formatVersion: 1,
  courseId: 'nl-es',
  sourceLang: 'nl',
  targetLang: 'es',
  name: 'Spaans',
  scriptDirection: 'ltr',
  speechLanguage: 'es',
  contentVersion: '2026.12.0',
  levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
};

const writing = {
  id: 'nl-es.A1.w.0001',
  skill: 'writing',
  type: 'translate',
  instruction: 'Vertaal naar het Spaans.',
  prompt: { text: 'Ik ben student.' },
  answers: ['Soy estudiante.'],
  acceptAlso: ['Yo soy estudiante.'],
  grammarTags: ['ser', 'present'],
  placement: true,
};
const listening = {
  id: 'nl-es.A1.l.0001',
  skill: 'listening',
  type: 'multiple-choice',
  instruction: 'Luister. Hoe laat is het?',
  prompt: { audio: 'audio/A1/nl-es.A1.l.0001.ogg' },
  transcript: 'Son las tres y media.',
  choices: ['3:30', '3:15', '2:30'],
  answers: ['3:30'],
  grammarTags: ['time'],
  placement: true,
};
const speaking = {
  id: 'nl-es.A1.s.0001',
  skill: 'speaking',
  type: 'speak',
  instruction: 'Zeg in het Spaans: Goedemorgen, hoe gaat het?',
  prompt: { text: 'Goedemorgen, hoe gaat het?', audio: 'audio/A1/nl-es.A1.s.0001.ogg' },
  transcript: 'Buenos días, ¿qué tal?',
  answers: ['Buenos días, ¿qué tal?'],
  acceptAlso: ['Buenos días, ¿cómo estás?'],
  grammarTags: ['greetings'],
  placement: false,
};

function levelFile(exercises: unknown[], overrides: Record<string, unknown> = {}) {
  return { formatVersion: 1, courseId: 'nl-es', level: 'A1', exercises, ...overrides };
}

const ctx = {
  file: 'nl-es/A1.json',
  manifest: validateManifest(manifest, 'nl-es/manifest.json').manifest!,
};

function issuesFor(exercise: Record<string, unknown>): ContentIssue[] {
  return validateLevelFile(levelFile([exercise]), ctx).issues;
}

describe('content schema (contracts/content-format.md)', () => {
  it('accepts the manifest and the three example exercises', () => {
    const m = validateManifest(manifest, 'nl-es/manifest.json');
    expect(m.issues).toEqual([]);
    const result = validateLevelFile(levelFile([writing, listening, speaking]), ctx);
    expect(result.issues).toEqual([]);
    expect(result.level?.exercises).toHaveLength(3);
  });

  it('defaults placement to false and scriptDirection to ltr', () => {
    const { placement: _p, ...noPlacement } = writing;
    const r = validateLevelFile(levelFile([noPlacement]), ctx);
    expect(r.level?.exercises[0]?.placement).toBe(false);
    const { scriptDirection: _d, ...noDir } = manifest;
    expect(validateManifest(noDir, 'nl-es/manifest.json').manifest?.scriptDirection).toBe('ltr');
  });

  it('formats issues as file › exercise id › field: message (rule 7)', () => {
    const issue: ContentIssue = {
      file: 'nl-es/A1.json',
      exerciseId: 'nl-es.A1.l.0001',
      field: 'prompt.audio',
      message: 'file not found',
    };
    expect(formatIssue(issue)).toBe(
      'nl-es/A1.json › nl-es.A1.l.0001 › prompt.audio: file not found',
    );
    expect(formatIssue({ file: 'nl-es/manifest.json', field: 'levels', message: 'x' })).toBe(
      'nl-es/manifest.json › levels: x',
    );
  });

  it('rule 2: rejects an unsupported formatVersion', () => {
    const r = validateLevelFile(levelFile([writing], { formatVersion: 2 }), ctx);
    expect(r.issues).toContainEqual(
      expect.objectContaining({ file: 'nl-es/A1.json', field: 'formatVersion' }),
    );
    const m = validateManifest({ ...manifest, formatVersion: 3 }, 'nl-es/manifest.json');
    expect(m.issues).toContainEqual(expect.objectContaining({ field: 'formatVersion' }));
  });

  it('rule 3: courseId and level must match the manifest and the file name', () => {
    const wrongCourse = validateLevelFile(levelFile([writing], { courseId: 'nl-fr' }), ctx);
    expect(wrongCourse.issues).toContainEqual(expect.objectContaining({ field: 'courseId' }));
    const wrongLevel = validateLevelFile(levelFile([writing], { level: 'A2' }), ctx);
    expect(wrongLevel.issues).toContainEqual(expect.objectContaining({ field: 'level' }));
    const notInManifest = validateLevelFile(levelFile([writing]), {
      file: 'nl-es/A1.json',
      manifest: { ...ctx.manifest, levels: ['A2'] },
    });
    expect(notInManifest.issues).toContainEqual(expect.objectContaining({ field: 'level' }));
  });

  it('rule 4: ids must match <courseId>.<level>.<r|w|l|s>.<4 digits> and be unique', () => {
    expect(issuesFor({ ...writing, id: 'nl-es.A1.w.1' })).toContainEqual(
      expect.objectContaining({ exerciseId: 'nl-es.A1.w.1', field: 'id' }),
    );
    expect(issuesFor({ ...writing, id: 'nl-es.A1.r.0001' })).toContainEqual(
      expect.objectContaining({ field: 'id', message: expect.stringMatching(/skill/i) }),
    );
    expect(issuesFor({ ...writing, id: 'nl-es.B1.w.0001' })).toContainEqual(
      expect.objectContaining({ field: 'id', message: expect.stringMatching(/level/i) }),
    );
    const dup = validateLevelFile(levelFile([writing, writing]), ctx);
    expect(dup.issues).toContainEqual(
      expect.objectContaining({
        exerciseId: 'nl-es.A1.w.0001',
        field: 'id',
        message: expect.stringMatching(/duplicate/i),
      }),
    );
  });

  describe('rule 5: field rules per skill and type', () => {
    it('rejects a type the skill does not allow', () => {
      expect(issuesFor({ ...writing, type: 'speak' })).toContainEqual(
        expect.objectContaining({ exerciseId: 'nl-es.A1.w.0001', field: 'type' }),
      );
    });
    it('requires prompt.audio and transcript for listening and speaking', () => {
      const { audio: _a, ...promptNoAudio } = speaking.prompt;
      expect(issuesFor({ ...speaking, prompt: promptNoAudio })).toContainEqual(
        expect.objectContaining({ exerciseId: 'nl-es.A1.s.0001', field: 'prompt.audio' }),
      );
      const { transcript: _t, ...noTranscript } = listening;
      expect(issuesFor(noTranscript)).toContainEqual(
        expect.objectContaining({ exerciseId: 'nl-es.A1.l.0001', field: 'transcript' }),
      );
    });
    it('requires text or audio in the prompt', () => {
      expect(issuesFor({ ...writing, prompt: {} })).toContainEqual(
        expect.objectContaining({ field: 'prompt' }),
      );
    });
    it('requires 2–6 choices for multiple-choice, containing every answer', () => {
      expect(issuesFor({ ...listening, choices: ['3:30'] })).toContainEqual(
        expect.objectContaining({ field: 'choices' }),
      );
      expect(issuesFor({ ...listening, answers: ['4:00'] })).toContainEqual(
        expect.objectContaining({ field: 'answers' }),
      );
    });
    it('requires at least one answer and a non-empty instruction', () => {
      expect(issuesFor({ ...writing, answers: [] })).toContainEqual(
        expect.objectContaining({ field: 'answers' }),
      );
      expect(issuesFor({ ...writing, instruction: '' })).toContainEqual(
        expect.objectContaining({ field: 'instruction' }),
      );
    });
  });
});
