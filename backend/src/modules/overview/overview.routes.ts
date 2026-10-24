import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { overviewController } from './overview.controller';

export const overviewRoutes = Router();

overviewRoutes.get('/', requireAuth, overviewController.get);
