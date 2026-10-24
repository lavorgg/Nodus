import type { Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../../config/env';
import { todayIn } from '../../lib/dates';
import { dateSchema, monthSchema } from '../../lib/validation';
import { userIdOf } from '../../middlewares/auth';
import { overviewService } from './overview.service';

const querySchema = z.object({
  month: monthSchema.optional(),
  // O navegador manda o "hoje" dele: quem está em UTC-3 às 22h ainda está no
  // dia de hoje, mesmo que o servidor (UTC) já esteja no dia seguinte.
  today: dateSchema.optional(),
});

export const overviewController = {
  async get(req: Request, res: Response) {
    const query = querySchema.parse(req.query);
    const today = query.today ?? todayIn(env.timezone);
    const month = query.month ?? today.slice(0, 7);
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(await overviewService.get(userIdOf(req), month, today));
  },
};
