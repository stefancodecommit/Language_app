/**
 * MongoDB connection (T021). All strings are stored NFC-normalised (data-model.md "Common types"),
 * enforced by a global Mongoose plugin that is registered before any model is compiled.
 */
import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import mongoose, { type Schema } from 'mongoose';

const nfc = (v: unknown) => (typeof v === 'string' ? v.normalize('NFC') : v);

export function nfcPlugin(schema: Schema): void {
  schema.eachPath((_path, type) => {
    type Setter = { instance: string; set: (fn: (v: unknown) => unknown) => void };
    const t = type as unknown as Setter & { embeddedSchemaType?: Setter; caster?: Setter };
    if (t.instance === 'String') t.set(nfc);
    // Mongoose 9 exposes an array's item type as `embeddedSchemaType` (older: `caster`).
    const item = t.embeddedSchemaType ?? t.caster;
    if (t.instance === 'Array' && item?.instance === 'String') item.set(nfc);
  });
}

mongoose.plugin(nfcPlugin);
mongoose.set('strictQuery', true);

const DB_USER = 'langapp';
const baseOptions = { serverSelectionTimeoutMS: 10_000 };
type Credentials = { user: string; password: string };

/**
 * Connects to MongoDB. With `credentialsFile` the database requires a password (security review
 * T125): on first start the server creates its own user through MongoDB's localhost exception,
 * which only works while no user exists, and keeps the random password in a file only the
 * learner can read. Later starts read the password from that file.
 */
export async function connectDb(
  uri = process.env.LANGAPP_DB_URI,
  opts: { credentialsFile?: string | undefined } = {},
): Promise<typeof mongoose> {
  if (!uri) throw new Error('LANGAPP_DB_URI is not set');
  const file = opts.credentialsFile;
  if (!file) return mongoose.connect(uri, baseOptions);
  const creds = existsSync(file) ? readCredentials(file) : await createDbUser(uri, file);
  return mongoose.connect(uri, {
    ...baseOptions,
    auth: { username: creds.user, password: creds.password },
    authSource: 'admin',
  });
}

function readCredentials(file: string): Credentials {
  const c = JSON.parse(readFileSync(file, 'utf8')) as Partial<Credentials>;
  if (typeof c.user !== 'string' || typeof c.password !== 'string') {
    throw new Error(`The database password file is damaged: ${file}`);
  }
  return { user: c.user, password: c.password };
}

async function createDbUser(uri: string, file: string): Promise<Credentials> {
  const dbName = new URL(uri).pathname.slice(1) || 'test';
  const creds = { user: DB_USER, password: randomBytes(32).toString('hex') };
  // Write the password first (private), so it can never be lost after the user exists.
  const tmp = `${file}.tmp`;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(tmp, JSON.stringify(creds), { mode: 0o600 });
  // MongoDB's localhost exception only allows a first user that can manage users. So: create a
  // temporary admin (password never stored), use it to create our least-privilege user, then
  // remove the admin again. No admin account remains.
  const admin = {
    user: `langapp-setup-${randomBytes(4).toString('hex')}`,
    pwd: randomBytes(32).toString('hex'),
  };
  const open = await mongoose.mongo.MongoClient.connect(uri, baseOptions);
  try {
    await open.db('admin').command({
      createUser: admin.user,
      pwd: admin.pwd,
      roles: [{ role: 'userAdminAnyDatabase', db: 'admin' }],
    });
  } catch (err) {
    rmSync(tmp, { force: true });
    throw new Error(
      `The database is protected, but its password file (db-credentials.json) is missing: ${file}. ` +
        `(${err instanceof Error ? err.message : String(err)})`,
    );
  } finally {
    await open.close();
  }
  const asAdmin = await mongoose.mongo.MongoClient.connect(uri, {
    ...baseOptions,
    auth: { username: admin.user, password: admin.pwd },
    authSource: 'admin',
  });
  try {
    await asAdmin.db('admin').command({
      createUser: creds.user,
      pwd: creds.password,
      roles: [
        { role: 'readWrite', db: dbName },
        { role: 'dbAdmin', db: dbName },
      ],
    });
    await asAdmin.db('admin').command({ dropUser: admin.user });
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  } finally {
    await asAdmin.close();
  }
  renameSync(tmp, file);
  chmodSync(file, 0o600);
  return creds;
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
}

export { mongoose };
