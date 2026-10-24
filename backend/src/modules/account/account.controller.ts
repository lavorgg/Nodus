import type { Request, Response } from 'express';
import { endSession, userIdOf } from '../../middlewares/auth';
import { deleteAccountSchema, updateAccountSchema } from '../auth/auth.schema';
import { authService } from '../auth/auth.service';
import { accountService } from './account.service';

export const accountController = {
  async get(req: Request, res: Response) {
    res.json({ account: await accountService.summary(userIdOf(req)) });
  },

  async update(req: Request, res: Response) {
    const { name } = updateAccountSchema.parse(req.body);
    res.json({ user: await accountService.updateName(userIdOf(req), name) });
  },

  async export(req: Request, res: Response) {
    const data = await accountService.export(userIdOf(req));
    const day = data.exportedAt.slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="nodus-meus-dados-${day}.json"`);
    res.send(JSON.stringify(data, null, 2));
  },

  async logoutAll(req: Request, res: Response) {
    await accountService.revokeSessions(userIdOf(req));
    endSession(res);
    res.status(204).end();
  },

  async remove(req: Request, res: Response) {
    const userId = userIdOf(req);
    const { password } = deleteAccountSchema.parse(req.body);
    await authService.confirmPassword(userId, password);
    await accountService.remove(userId);
    endSession(res);
    res.status(204).end();
  },
};
