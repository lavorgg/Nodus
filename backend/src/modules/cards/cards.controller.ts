import type { Request, Response } from 'express';
import { env } from '../../config/env';
import { todayIn } from '../../lib/dates';
import { idParamSchema } from '../../lib/validation';
import { userIdOf } from '../../middlewares/auth';
import {
  cardsQuerySchema,
  createCardSchema,
  payStatementSchema,
  statementParamsSchema,
  updateCardSchema,
} from './cards.schema';
import { cardsService } from './cards.service';

/** "Hoje" do navegador quando informado (mesma regra do painel). */
const todayOf = (req: Request) => cardsQuerySchema.parse(req.query).today ?? todayIn(env.timezone);

export const cardsController = {
  async list(req: Request, res: Response) {
    res.json({ cards: await cardsService.list(userIdOf(req), todayOf(req)) });
  },

  async create(req: Request, res: Response) {
    const input = createCardSchema.parse(req.body);
    res.status(201).json({ card: await cardsService.create(userIdOf(req), input) });
  },

  async update(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    const input = updateCardSchema.parse(req.body);
    res.json({ card: await cardsService.update(userIdOf(req), id, input) });
  },

  async remove(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    await cardsService.remove(userIdOf(req), id);
    res.status(204).end();
  },

  async statement(req: Request, res: Response) {
    const { id, statement } = statementParamsSchema.parse(req.params);
    res.json(await cardsService.statementItems(userIdOf(req), id, statement));
  },

  async pay(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    const input = payStatementSchema.parse(req.body);
    res.status(201).json({ payment: await cardsService.pay(userIdOf(req), id, input, todayOf(req)) });
  },

  async removePayment(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    await cardsService.removePayment(userIdOf(req), id);
    res.status(204).end();
  },
};
