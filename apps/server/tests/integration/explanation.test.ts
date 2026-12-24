/** T087 — explanations as a server-sent event stream (US3; contracts/local-api.md). */
import net from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { SessionView } from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { api, testApp } from '../helpers/app.js';
import { seedCourse, setFeatures } from '../helpers/seed.js';
import { createSessionService } from '../../src/services/sessions/index.js';
import { createFakeRecogniser } from '../../src/services/speech/fake.js';
import { createExplanationService } from '../../src/services/explain/index.js';
import { createFakeExplainer } from '../../src/services/explain/fake.js';
import type { Explainer } from '../../src/services/explain/types.js';
import { Session } from '../../src/models/session.js';

useTestDb();

// No outgoing network connection may be made to produce an explanation (FR-017).
const LOCAL = new Set(['127.0.0.1', 'localhost', '::1', '::ffff:127.0.0.1']);
const outgoing: string[] = [];
const originalConnect = net.Socket.prototype.connect;
beforeAll(() => {
  net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
    const opts = args[0];
    const host =
      typeof opts === 'object' && opts !== null && 'host' in opts
        ? String((opts as { host?: string }).host ?? 'localhost')
        : typeof args[1] === 'string'
          ? args[1]
          : 'localhost';
    if (!(typeof opts === 'object' && opts !== null && 'path' in opts) && !LOCAL.has(host)) {
      outgoing.push(host);
      throw new Error(`outgoing connection to ${host} blocked in test`);
    }
    return (originalConnect as (...a: unknown[]) => net.Socket).apply(this, args);
  } as typeof net.Socket.prototype.connect;
});
afterAll(() => {
  net.Socket.prototype.connect = originalConnect;
  expect(outgoing).toEqual([]);
});

function counting(base: Explainer) {
  let calls = 0;
  const explainer: Explainer = {
    modelId: base.modelId,
    explain: (p, onDelta, signal) => {
      calls++;
      return base.explain(p, onDelta, signal);
    },
  };
  return { explainer, calls: () => calls };
}

function appWith(explainer: Explainer | null = createFakeExplainer()) {
  return api(
    testApp({
      sessions: createSessionService({ recogniser: createFakeRecogniser() }),
      explanations: createExplanationService({ explainer: () => explainer }),
    }),
  );
}

/** Parses an SSE body into its JSON events. */
const events = (body: string) =>
  body
    .split('\n\n')
    .filter((chunk) => chunk.startsWith('data: '))
    .map((chunk) => JSON.parse(chunk.slice(6)) as Record<string, unknown>);

async function sessionWithAttempts(app: ReturnType<typeof appWith>) {
  const s = (await app.post('/courses/nl-es/sessions').send({ level: 'A1' })).body as SessionView;
  const writing = s.exercises.filter((e) => e.skill === 'writing');
  const reading = s.exercises.find((e) => e.skill === 'reading')!;
  const post = (exerciseId: string, response: string) =>
    app.post(`/sessions/${s.sessionId}/answers`).send({ exerciseId, response });
  await post(writing[0]!.id, 'La casa es pequeña'); // 0: incorrect
  await post(writing[1]!.id, 'La csa es grande'); // 1: almost
  await post(reading.id, '20'); // 2: correct
  return s;
}

const explain = (app: ReturnType<typeof appWith>, id: string, index: number | string) =>
  app
    .post(`/sessions/${id}/attempts/${index}/explanation`)
    .buffer(true)
    .parse((res, cb) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c: string) => (data += c));
      res.on('end', () => cb(null, data));
    });

describe('explanations', () => {
  beforeEach(async () => {
    await seedCourse();
    await setFeatures({ explanations: 'on', speech: 'on' });
  });

  it('streams delta events then done, and stores the explanation', async () => {
    const app = appWith();
    const s = await sessionWithAttempts(app);
    const res = await explain(app, s.sessionId, 0);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/event-stream/);
    const evs = events(res.body as string);
    expect(evs.length).toBeGreaterThan(2);
    expect(evs.at(-1)).toEqual({ done: true });
    const text = evs
      .slice(0, -1)
      .map((e) => e.delta)
      .join('');
    expect(text).toContain('La casa es grande.');
    const stored = await Session.findById(s.sessionId).lean();
    expect(stored!.attempts[0]!.explanation).toMatchObject({ text, model: 'fake-explainer' });
  });

  it('returns a stored explanation again without generating it again', async () => {
    const { explainer, calls } = counting(createFakeExplainer());
    const app = appWith(explainer);
    const s = await sessionWithAttempts(app);
    const first = events((await explain(app, s.sessionId, 1)).body as string);
    const second = events((await explain(app, s.sessionId, 1)).body as string);
    expect(calls()).toBe(1);
    const join = (evs: Record<string, unknown>[]) => evs.map((e) => e.delta ?? '').join('');
    expect(join(second)).toBe(join(first));
    expect(second.at(-1)).toEqual({ done: true });
  });

  it('only explains incorrect or almost-correct attempts', async () => {
    const app = appWith();
    const s = await sessionWithAttempts(app);
    const res = await explain(app, s.sessionId, 2);
    expect(res.status).toBe(400);
    expect(JSON.parse(res.body as string).error.code).toBe('validation_failed');
    expect((await explain(app, s.sessionId, 9)).status).toBe(404);
    expect((await explain(app, s.sessionId, 'x')).status).toBe(404);
    expect((await explain(app, '000000000000000000000000', 0)).status).toBe(404);
  });

  it('answers 503 feature_unavailable when explanations are off or the model is missing', async () => {
    const app = appWith();
    const s = await sessionWithAttempts(app);
    await setFeatures({ explanations: 'off', speech: 'on' });
    const off = await explain(app, s.sessionId, 0);
    expect(off.status).toBe(503);
    expect(JSON.parse(off.body as string).error.code).toBe('feature_unavailable');

    await setFeatures({ explanations: 'on', speech: 'on' });
    const noModel = appWith(null);
    const missing = await explain(noModel, s.sessionId, 0);
    expect(missing.status).toBe(503);
  });

  it('sends an error event when generation fails halfway, and stores nothing', async () => {
    const broken: Explainer = {
      modelId: 'broken',
      explain: async (_p, onDelta) => {
        onDelta('Dit is ');
        throw new Error('model crashed');
      },
    };
    const app = appWith(broken);
    const s = await sessionWithAttempts(app);
    const evs = events((await explain(app, s.sessionId, 0)).body as string);
    expect(evs[0]).toEqual({ delta: 'Dit is ' });
    expect(evs.at(-1)).toMatchObject({ error: { code: 'internal' } });
    const stored = await Session.findById(s.sessionId).lean();
    expect(stored!.attempts[0]!.explanation ?? null).toBeNull();
  });

  it('marks feedback as having an explanation available only when the feature is on', async () => {
    const app = appWith();
    const s = (await app.post('/courses/nl-es/sessions').send({ level: 'A1' })).body as SessionView;
    const w = s.exercises.filter((e) => e.skill === 'writing');
    const on = await app
      .post(`/sessions/${s.sessionId}/answers`)
      .send({ exerciseId: w[0]!.id, response: 'mal' });
    expect(on.body.explanationAvailable).toBe(true);
    await setFeatures({ explanations: 'unavailable', speech: 'on' });
    const off = await app
      .post(`/sessions/${s.sessionId}/answers`)
      .send({ exerciseId: w[1]!.id, response: 'mal' });
    expect(off.body.explanationAvailable).toBe(false);
  });
});
