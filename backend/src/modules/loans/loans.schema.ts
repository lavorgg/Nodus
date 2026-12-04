import { z } from 'zod';
import { centsSchema, dateSchema, paymentMethodSchema } from '../../lib/validation';
import { MAX_NOTE } from '../transactions/transactions.schema';

const person = z.string().trim().min(1, 'Para quem foi o empréstimo?').max(60, 'Nome longo demais (máx. 60).');
const note = z
  .string()
  .trim()
  .max(MAX_NOTE, `Observação longa demais (máx. ${MAX_NOTE}).`)
  .transform((v) => (v === '' ? null : v));

export const createLoanSchema = z.object({
  person,
  amountCents: centsSchema,
  date: dateSchema,
  paymentMethod: paymentMethodSchema.nullable().optional(),
  note: note.nullable().optional(),
});

export const updateLoanSchema = z
  .object({
    person: person.optional(),
    amountCents: centsSchema.optional(),
    date: dateSchema.optional(),
    paymentMethod: paymentMethodSchema.nullable().optional(),
    note: note.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nada para atualizar.');

export const repaySchema = z.object({
  amountCents: centsSchema,
  date: dateSchema,
});

export const writeOffSchema = z.object({
  date: dateSchema,
  categoryId: z.string().min(1, 'Escolha a categoria da despesa.'),
});

export type CreateLoanInput = z.infer<typeof createLoanSchema>;
export type UpdateLoanInput = z.infer<typeof updateLoanSchema>;
export type RepayInput = z.infer<typeof repaySchema>;
export type WriteOffInput = z.infer<typeof writeOffSchema>;
