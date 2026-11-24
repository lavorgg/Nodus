-- v4.1: forma de pagamento (Pix, boleto, cheque…) e observação livre.
-- Só adiciona colunas que aceitam NULL: nenhum dado existente é alterado, e os
-- lançamentos antigos ficam como "forma não informada" e "sem observação".
-- SQL idêntico ao gerado pelo motor de migrações do Prisma 7.10.1.

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "note" TEXT,
ADD COLUMN     "paymentMethod" TEXT;
