/** Data control routes (T111; contracts/local-api.md "Data control", FR-024). */
import { Router } from 'express';
import { DeleteDataBody } from '@langapp/shared';
import { invalid } from '../errors.js';
import type { DataService } from '../services/data/index.js';

export function dataRouter(data: DataService): Router {
  const r = Router();

  r.get('/data/export', async (_req, res) => {
    const body = await data.exportAll();
    res
      .type('application/json')
      .set('Content-Disposition', `attachment; filename="${data.exportFileName()}"`)
      .send(JSON.stringify(body, null, 2));
  });

  r.delete('/data', async (req, res) => {
    if (!DeleteDataBody.safeParse(req.body).success) {
      throw invalid('Typ VERWIJDER om te bevestigen dat al je gegevens worden verwijderd.');
    }
    await data.deleteAll();
    res.status(204).end();
  });

  return r;
}
