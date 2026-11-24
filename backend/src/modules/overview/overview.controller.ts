import type { Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../../config/env';
import { todayIn } from '../../lib/dates';
import { dateSchema, monthSchema } from '../../lib/validation';
import { userIdOf } from '../../middlewares/auth';
import { MAX_FILTER_CATEGORIES, PAID_WITH_RE } from './overview.filter';
import { overviewService } from './overview.service';

const querySchema = z.object({
  month: monthSchema.optional(),
  // O navegador manda o "hoje" dele: quem está em UTC-3 às 22h ainda está no
  // dia de hoje, mesmo que o servidor (UTC) já esteja no dia seguinte.
  today: dateSchema.optional(),
  // Filtros (v4.2): ids separados por vírgula; ids de outra conta são ignorados.
  categories: z
    .string()
    .max(64 * MAX_FILTER_CATEGORIES + MAX_FILTER_CATEGORIES)
    .transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean))
    .pipe(z.array(z.string().max(64)).max(MAX_FILTER_CATEGORIES, `Até ${MAX_FILTER_CATEGORIES} categorias por filtro.`))
    .optional(),
  paidWith: z.string().regex(PAID_WITH_RE, 'Filtro "pago com" inválido.').optional(),
});

export const overviewController = {
  async get(req: Request, res: Response) {
    const query = querySchema.parse(req.query);
    const today = query.today ?? todayIn(env.timezone);
    const month = query.month ?? today.slice(0, 7);
    res.setHeader('Cache-Control', 'private, no-store');
    const filter =
      query.categories?.length || query.paidWith ? { categoryIds: query.categories ?? [], paidWith: query.paidWith ?? null } : undefined;
    res.json(await overviewService.get(userIdOf(req), month, today, filter));
  },
};
