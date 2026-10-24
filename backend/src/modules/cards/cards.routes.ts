import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { cardsController } from './cards.controller';

export const cardsRoutes = Router();

cardsRoutes.use(requireAuth);
// Rota fixa antes de "/:id".
cardsRoutes.delete('/payments/:id', cardsController.removePayment);
cardsRoutes.get('/', cardsController.list);
cardsRoutes.post('/', cardsController.create);
cardsRoutes.patch('/:id', cardsController.update);
cardsRoutes.delete('/:id', cardsController.remove);
cardsRoutes.get('/:id/statements/:statement', cardsController.statement);
cardsRoutes.post('/:id/payments', cardsController.pay);
