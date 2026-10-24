import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { transactionsController } from './transactions.controller';

export const transactionsRoutes = Router();

transactionsRoutes.use(requireAuth);
// Rotas fixas antes de "/:id" para não serem capturadas como id.
transactionsRoutes.get('/memory', transactionsController.memory);
transactionsRoutes.get('/export', transactionsController.exportCsv);
transactionsRoutes.get('/', transactionsController.list);
transactionsRoutes.post('/', transactionsController.create);
transactionsRoutes.patch('/:id', transactionsController.update);
transactionsRoutes.delete('/:id', transactionsController.remove);
