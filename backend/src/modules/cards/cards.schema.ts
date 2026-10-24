import { z } from 'zod';
import { centsSchema, colorSchema, dateSchema, monthSchema } from '../../lib/validation';

const name = z.string().trim().min(1, 'Dê um nome ao cartão.').max(30, 'Nome longo demais.');
const day = z.number().int('Dia inválido.').min(1, 'Dia entre 1 e 31.').max(31, 'Dia entre 1 e 31.');

const daysDiffer = (v: { closingDay?: number; dueDay?: number }) =>
  v.closingDay === undefined || v.dueDay === undefined || v.closingDay !== v.dueDay;
const daysMessage = { message: 'Fechamento e vencimento não podem ser no mesmo dia.', path: ['dueDay'] };

export const createCardSchema = z
  .object({
    name,
    color: colorSchema,
    closingDay: day,
    dueDay: day,
    limitCents: centsSchema.nullable().optional(),
  })
  .refine(daysDiffer, daysMessage);

export const updateCardSchema = z
  .object({
    name: name.optional(),
    color: colorSchema.optional(),
    closingDay: day.optional(),
    dueDay: day.optional(),
    limitCents: centsSchema.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nada para atualizar.')
  .refine(daysDiffer, daysMessage);

export const payStatementSchema = z.object({
  statement: monthSchema,
  amountCents: centsSchema,
  date: dateSchema,
});

export const statementParamsSchema = z.object({
  id: z.string().min(1).max(64),
  statement: monthSchema,
});

export const cardsQuerySchema = z.object({
  today: dateSchema.optional(),
});

export type CreateCardInput = z.infer<typeof createCardSchema>;
export type UpdateCardInput = z.infer<typeof updateCardSchema>;
export type PayStatementInput = z.infer<typeof payStatementSchema>;
