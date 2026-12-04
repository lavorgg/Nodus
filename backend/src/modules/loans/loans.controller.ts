import type { Request, Response } from 'express';
import { idParamSchema } from '../../lib/validation';
import { userIdOf } from '../../middlewares/auth';
import { createLoanSchema, repaySchema, updateLoanSchema, writeOffSchema } from './loans.schema';
import { loansService } from './loans.service';

export const loansController = {
  async list(req: Request, res: Response) {
    res.json({ loans: await loansService.list(userIdOf(req)) });
  },

  async create(req: Request, res: Response) {
    const input = createLoanSchema.parse(req.body);
    res.status(201).json({ loan: await loansService.create(userIdOf(req), input) });
  },

  async update(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    const input = updateLoanSchema.parse(req.body);
    res.json({ loan: await loansService.update(userIdOf(req), id, input) });
  },

  async remove(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    await loansService.remove(userIdOf(req), id);
    res.status(204).end();
  },

  async repay(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    const input = repaySchema.parse(req.body);
    res.status(201).json({ loan: await loansService.repay(userIdOf(req), id, input) });
  },

  async removeRepayment(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    await loansService.removeRepayment(userIdOf(req), id);
    res.status(204).end();
  },

  async writeOff(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    const input = writeOffSchema.parse(req.body);
    res.status(201).json({ loan: await loansService.writeOff(userIdOf(req), id, input) });
  },

  async undoWriteOff(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    res.json({ loan: await loansService.undoWriteOff(userIdOf(req), id) });
  },

  async fromTransaction(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    res.status(201).json({ loan: await loansService.fromTransaction(userIdOf(req), id) });
  },
};
