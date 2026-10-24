import type { Request, Response } from 'express';
import { endSession, startSession, userIdOf } from '../../middlewares/auth';
import { changePasswordSchema, loginSchema, registerSchema } from './auth.schema';
import { authService } from './auth.service';

export const authController = {
  /** O que a tela de login precisa saber antes de mostrar o formulário. */
  config(_req: Request, res: Response) {
    res.json(authService.config());
  },

  async register(req: Request, res: Response) {
    const input = registerSchema.parse(req.body);
    const { sessionVersion, ...user } = await authService.register(input);
    startSession(res, user.id, sessionVersion);
    res.status(201).json({ user });
  },

  async login(req: Request, res: Response) {
    const input = loginSchema.parse(req.body);
    const { sessionVersion, ...user } = await authService.login(input);
    startSession(res, user.id, sessionVersion);
    res.json({ user });
  },

  logout(_req: Request, res: Response) {
    endSession(res);
    res.status(204).end();
  },

  async me(req: Request, res: Response) {
    res.json({ user: await authService.me(userIdOf(req)) });
  },

  /** Troca a senha: as outras sessões caem; este aparelho recebe cookie novo. */
  async changePassword(req: Request, res: Response) {
    const userId = userIdOf(req);
    const input = changePasswordSchema.parse(req.body);
    const version = await authService.changePassword(userId, input);
    startSession(res, userId, version);
    res.status(204).end();
  },
};
