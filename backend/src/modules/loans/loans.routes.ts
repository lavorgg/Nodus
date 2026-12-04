import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { loansController } from './loans.controller';

export const loansRoutes = Router();

loansRoutes.use(requireAuth);
// Rotas fixas antes de "/:id".
loansRoutes.delete('/repayments/:id', loansController.removeRepayment);
loansRoutes.post('/from-transaction/:id', loansController.fromTransaction);
loansRoutes.get('/', loansController.list);
loansRoutes.post('/', loansController.create);
loansRoutes.patch('/:id', loansController.update);
loansRoutes.delete('/:id', loansController.remove);
loansRoutes.post('/:id/repayments', loansController.repay);
loansRoutes.post('/:id/write-off', loansController.writeOff);
loansRoutes.delete('/:id/write-off', loansController.undoWriteOff);
