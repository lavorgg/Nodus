import { z } from 'zod';
import { isValidDate, isValidMonth } from './dates';

/** R$ 100 milhões — teto defensivo contra erro de digitação (ex.: colar um CPF no valor). */
export const MAX_CENTS = 10_000_000_000;

export const kindSchema = z.enum(['INCOME', 'EXPENSE']);
export type Kind = z.infer<typeof kindSchema>;

export const centsSchema = z
  .number({ error: 'Valor deve ser um número em centavos.' })
  .int('Valor deve ser inteiro (centavos).')
  .positive('Valor deve ser maior que zero.')
  .max(MAX_CENTS, 'Valor acima do limite permitido.');

export const dateSchema = z.string().refine(isValidDate, 'Data inválida (use AAAA-MM-DD).');
export const monthSchema = z.string().refine(isValidMonth, 'Mês inválido (use AAAA-MM).');

/**
 * Formas de pagamento de um lançamento que saiu da CONTA. Cartão de crédito não
 * entra aqui: é representado pelo próprio cartão (Transaction.cardId).
 * Só descritivas: todas tiram da conta do mesmo jeito (ver schema.prisma, item 8).
 */
export const PAYMENT_METHODS = ['PIX', 'DEBITO', 'DINHEIRO', 'BOLETO', 'CHEQUE', 'TRANSFERENCIA'] as const;
export const paymentMethodSchema = z.enum(PAYMENT_METHODS, { error: 'Forma de pagamento inválida.' });
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  PIX: 'Pix',
  DEBITO: 'Débito',
  DINHEIRO: 'Dinheiro',
  BOLETO: 'Boleto',
  CHEQUE: 'Cheque',
  TRANSFERENCIA: 'Transferência',
};

export const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor deve ser hexadecimal, ex.: #2B8B9B.');

export const idParamSchema = z.object({ id: z.string().min(1).max(64) });
