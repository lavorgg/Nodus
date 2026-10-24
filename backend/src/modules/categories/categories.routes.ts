import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { categoriesController } from './categories.controller';

export const categoriesRoutes = Router();

categoriesRoutes.use(requireAuth);
categoriesRoutes.get('/', categoriesController.list);
categoriesRoutes.post('/', categoriesController.create);
categoriesRoutes.patch('/:id', categoriesController.update);
categoriesRoutes.delete('/:id', categoriesController.remove);
categoriesRoutes.post('/:id/merge', categoriesController.merge);
