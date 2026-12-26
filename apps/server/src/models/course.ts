/** Course — data-model.md Course (content collection, rebuilt from content files). */
import { LEVELS } from '@langapp/shared';
import { mongoose } from '../db.js';

const { Schema, model } = mongoose;

const langCode = { type: String, required: true, match: /^[a-z]{2,3}$/ };

const courseSchema = new Schema(
  {
    _id: { type: String, required: true, match: /^[a-z]{2,3}-[a-z]{2,3}$/ },
    name: { type: String, required: true, trim: true, minlength: 1 },
    sourceLang: langCode,
    targetLang: langCode,
    scriptDirection: { type: String, enum: ['ltr', 'rtl'], default: 'ltr' },
    levels: { type: [{ type: String, enum: LEVELS }], default: [] },
    contentVersion: { type: String, required: true },
    speechLanguage: langCode,
    /** Item n: the ways to say n, for digits in recognised speech (data-model.md Course). */
    numberWords: { type: Schema.Types.Mixed, default: [] },
    /** 2 when any level has chapters (002 data-model.md Course.formatVersion). */
    formatVersion: { type: Number, enum: [1, 2], default: 1 },
    /** Levels whose content is chapters (002 data-model.md Course.chapterLevels). */
    chapterLevels: { type: [{ type: String, enum: LEVELS }], default: [] },
    /** Content targets per level, for statistics (002 data-model.md Course.targets). */
    targets: { type: Schema.Types.Mixed, default: {} },
    /** Hash of the content files: re-import when they change (002 T011). */
    contentFingerprint: { type: String, default: '' },
  },
  // minimize: false keeps an empty `targets` object.
  { versionKey: false, timestamps: false, minimize: false },
);

export type CourseDoc = mongoose.InferSchemaType<typeof courseSchema>;
export const Course = model('Course', courseSchema);
