import { z } from 'zod';
import { centsSchema, dateSchema, monthSchema } from '../../lib/validation';

const description = z.string().trim().max(120, 'Descrição longa demais (máx. 120).');

export const MAX_INSTALLMENTS = 48;

export const createTransactionSchema = z
  .object({
    // Vazio é aceito: o lançamento rápido "42 #mercado" não tem descrição, e o
    // serviço usa o nome da categoria no lugar.
    description: description.default(''),
    amountCents: centsSchema,
    date: dateSchema,
    categoryId: z.string().min(1, 'Escolha uma categoria.'),
    // null/ausente = saiu da conta. Com cartão, a compra cai numa fatura.
    cardId: z.string().min(1).nullable().optional(),
    // Compra parcelada: amountCents é o TOTAL; vira N lançamentos mensais.
    installments: z
      .number()
      .int()
      .min(2, 'Parcelamento a partir de 2x.')
      .max(MAX_INSTALLMENTS, `Máximo de ${MAX_INSTALLMENTS} parcelas.`)
      .optional(),
  })
  .refine((v) => !v.installments || v.cardId, { message: 'Parcelas só no cartão de crédito.', path: ['installments'] })
  .refine((v) => !v.installments || v.amountCents >= v.installments, {
    message: 'Valor pequeno demais para tantas parcelas.',
    path: ['amountCents'],
  });

export const updateTransactionSchema = z
  .object({
    description: description.optional(),
    amountCents: centsSchema.optional(),
    date: dateSchema.optional(),
    categoryId: z.string().min(1).optional(),
    cardId: z.string().min(1).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nada para atualizar.');

export const deleteTransactionSchema = z.object({
  // "group" apaga todas as parcelas da mesma compra.
  scope: z.enum(['one', 'group']).default('one'),
});

export const listTransactionsSchema = z.object({
  month: monthSchema.optional(),
  q: z.string().trim().min(2, 'Busque com ao menos 2 letras.').max(60).optional(),
  limit: z.coerce.number().int().min(1).max(2000).default(1000),
});

export const exportSchema = z.object({ month: monthSchema });

export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;
export type ListTransactionsQuery = z.infer<typeof listTransactionsSchema>;
