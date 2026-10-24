import type { Request, Response } from 'express';
import { idParamSchema } from '../../lib/validation';
import { userIdOf } from '../../middlewares/auth';
import {
  createTransactionSchema,
  deleteTransactionSchema,
  exportSchema,
  listTransactionsSchema,
  updateTransactionSchema,
} from './transactions.schema';
import { transactionsService } from './transactions.service';

export const transactionsController = {
  async list(req: Request, res: Response) {
    const query = listTransactionsSchema.parse(req.query);
    res.json(await transactionsService.list(userIdOf(req), query));
  },

  async create(req: Request, res: Response) {
    const input = createTransactionSchema.parse(req.body);
    res.status(201).json(await transactionsService.create(userIdOf(req), input));
  },

  async update(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    const input = updateTransactionSchema.parse(req.body);
    res.json({ transaction: await transactionsService.update(userIdOf(req), id, input) });
  },

  async remove(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    const { scope } = deleteTransactionSchema.parse(req.query);
    const removed = await transactionsService.remove(userIdOf(req), id, scope);
    res.json({ removed });
  },

  async memory(req: Request, res: Response) {
    res.json({ memory: await transactionsService.memory(userIdOf(req)) });
  },

  async exportCsv(req: Request, res: Response) {
    const { month } = exportSchema.parse(req.query);
    const csv = await transactionsService.exportCsv(userIdOf(req), month);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="nodus-${month}.csv"`);
    res.send(csv);
  },
};
