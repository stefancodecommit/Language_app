/** The "Bronnen" screen (002 contracts/local-api.md, FR-024). */
import { z } from 'zod';

/** A reused source with the ids of the chapters that use it. */
export const ContentSource = z
  .object({
    name: z.string(),
    author: z.string().optional(),
    url: z.url(),
    licence: z.string(),
    chapters: z.array(z.string()),
  })
  .strict();
export type ContentSource = z.infer<typeof ContentSource>;

export const SoftwareLicence = z
  .object({
    kind: z.enum(['software', 'voice', 'model']),
    name: z.string(),
    author: z.string().optional(),
    licence: z.string(),
    url: z.url(),
  })
  .strict();
export type SoftwareLicence = z.infer<typeof SoftwareLicence>;

export const CourseSources = z
  .object({ content: z.array(ContentSource), software: z.array(SoftwareLicence) })
  .strict();
export type CourseSources = z.infer<typeof CourseSources>;
