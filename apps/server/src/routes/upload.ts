/** Multipart upload of a spoken answer (research R5: in memory, WAV only, max 2 MB). */
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { MAX_SPEECH_UPLOAD_BYTES } from '@langapp/shared';
import { invalid } from '../errors.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SPEECH_UPLOAD_BYTES, files: 1, fields: 4 },
}).single('audio');

/** Parses the upload in memory and turns multer errors into validation errors. */
export function speechUpload(req: Request, res: Response, next: NextFunction) {
  upload(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      next(
        invalid(
          err.code === 'LIMIT_FILE_SIZE'
            ? 'De opname is te groot (maximaal 2 MB).'
            : 'De opname kon niet worden gelezen.',
        ),
      );
    } else next(err);
  });
}

export const isWav = (b: Buffer) =>
  b.length > 44 &&
  b.subarray(0, 4).toString('ascii') === 'RIFF' &&
  b.subarray(8, 12).toString('ascii') === 'WAVE';
