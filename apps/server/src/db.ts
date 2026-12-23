/**
 * MongoDB connection (T021). All strings are stored NFC-normalised (data-model.md "Common types"),
 * enforced by a global Mongoose plugin that is registered before any model is compiled.
 */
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

export async function connectDb(uri = process.env.LANGAPP_DB_URI): Promise<typeof mongoose> {
  if (!uri) throw new Error('LANGAPP_DB_URI is not set');
  return mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
}

export { mongoose };
