/**
 * Test database helper (T018): starts a real mongod via mongodb-memory-server for the test
 * file, connects Mongoose, and clears every collection between tests (constitution II).
 */
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { connectDb, disconnectDb, mongoose } from '../../src/db.js';

export function useTestDb(): { uri: () => string } {
  let server: MongoMemoryServer | undefined;
  let uri = '';

  beforeAll(async () => {
    server = await MongoMemoryServer.create({ instance: { ip: '127.0.0.1' } });
    uri = server.getUri('langapp-test');
    await connectDb(uri);
    // Build indexes before tests so uniqueness rules are enforced.
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  });

  afterEach(async () => {
    const db = mongoose.connection.db;
    if (!db) return;
    for (const c of await db.collections()) await c.deleteMany({});
  });

  afterAll(async () => {
    await disconnectDb();
    await server?.stop();
  });

  return { uri: () => uri };
}
