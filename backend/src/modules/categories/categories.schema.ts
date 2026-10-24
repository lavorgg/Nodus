import { z } from 'zod';
import { centsSchema, colorSchema, kindSchema } from '../../lib/validation';

const name = z.string().trim().min(1, 'Dê um nome à categoria.').max(40, 'Nome longo demais.');
// null = sem orçamento. 0 não faz sentido como limite, então é tratado como "sem".
const budget = centsSchema.nullable();

export const createCategorySchema = z.object({
  name,
  kind: kindSchema,
  color: colorSchema,
  budgetCents: budget.optional(),
});

export const updateCategorySchema = z
  .object({
    name: name.optional(),
    kind: kindSchema.optional(),
    color: colorSchema.optional(),
    budgetCents: budget.optional(),
    position: z.number().int().min(0).max(10_000).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nada para atualizar.');

export const mergeCategorySchema = z.object({
  targetId: z.string().min(1, 'Escolha a categoria de destino.'),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
