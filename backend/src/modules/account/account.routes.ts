import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { accountController } from './account.controller';

export const accountRoutes = Router();

accountRoutes.use(requireAuth);
accountRoutes.get('/', accountController.get);
accountRoutes.patch('/', accountController.update);
accountRoutes.get('/export', accountController.export);
accountRoutes.post('/logout-all', accountController.logoutAll);
// POST, não DELETE: o corpo (senha) em DELETE é descartado por alguns proxies.
accountRoutes.post('/delete', accountController.remove);
