import type { Request, Response } from 'express';
import { idParamSchema } from '../../lib/validation';
import { userIdOf } from '../../middlewares/auth';
import { createCategorySchema, mergeCategorySchema, updateCategorySchema } from './categories.schema';
import { categoriesService } from './categories.service';

export const categoriesController = {
  async list(req: Request, res: Response) {
    res.json({ categories: await categoriesService.list(userIdOf(req)) });
  },

  async create(req: Request, res: Response) {
    const input = createCategorySchema.parse(req.body);
    res.status(201).json({ category: await categoriesService.create(userIdOf(req), input) });
  },

  async update(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    const input = updateCategorySchema.parse(req.body);
    res.json({ category: await categoriesService.update(userIdOf(req), id, input) });
  },

  async remove(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    await categoriesService.remove(userIdOf(req), id);
    res.status(204).end();
  },

  async merge(req: Request, res: Response) {
    const { id } = idParamSchema.parse(req.params);
    const { targetId } = mergeCategorySchema.parse(req.body);
    res.json(await categoriesService.merge(userIdOf(req), id, targetId));
  },
};
