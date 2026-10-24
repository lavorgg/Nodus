import { prisma } from '../../config/database';
import { AppError, conflict, notFound } from '../../lib/errors';
import type { CreateCategoryInput, UpdateCategoryInput } from './categories.schema';

const select = {
  id: true,
  name: true,
  kind: true,
  color: true,
  budgetCents: true,
  position: true,
  _count: { select: { transactions: true } },
} as const;

type Row = {
  id: string;
  name: string;
  kind: string;
  color: string;
  budgetCents: number | null;
  position: number;
  _count: { transactions: number };
};

/** Teto por conta: nenhum uso real chega perto; impede encher o banco por script. */
export const MAX_CATEGORIES = 100;

const toDto = ({ _count, ...c }: Row) => ({ ...c, transactionCount: _count.transactions });

async function ownedOrThrow(userId: string, id: string) {
  const category = await prisma.category.findFirst({ where: { id, userId }, select });
  if (!category) throw notFound('Categoria');
  return category;
}

async function assertNameFree(userId: string, kind: string, name: string, exceptId?: string) {
  const clash = await prisma.category.findFirst({
    where: { userId, kind, name, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
    select: { id: true },
  });
  if (clash) throw conflict(`Já existe a categoria "${name}" nesse tipo.`, 'CATEGORY_EXISTS');
}

export const categoriesService = {
  async list(userId: string) {
    const rows = await prisma.category.findMany({
      where: { userId },
      select,
      orderBy: [{ kind: 'asc' }, { position: 'asc' }, { name: 'asc' }],
    });
    return rows.map(toDto);
  },

  async create(userId: string, input: CreateCategoryInput) {
    if ((await prisma.category.count({ where: { userId } })) >= MAX_CATEGORIES) {
      throw conflict(`Limite de ${MAX_CATEGORIES} categorias atingido. Mescle algumas antes de criar outra.`, 'LIMIT_REACHED');
    }
    await assertNameFree(userId, input.kind, input.name);
    const last = await prisma.category.aggregate({ where: { userId, kind: input.kind }, _max: { position: true } });
    const row = await prisma.category.create({
      data: {
        userId,
        name: input.name,
        kind: input.kind,
        color: input.color,
        budgetCents: input.kind === 'EXPENSE' ? (input.budgetCents ?? null) : null,
        position: (last._max.position ?? -1) + 1,
      },
      select,
    });
    return toDto(row);
  },

  async update(userId: string, id: string, input: UpdateCategoryInput) {
    const current = await ownedOrThrow(userId, id);
    const kind = input.kind ?? current.kind;

    // Trocar o tipo de uma categoria com lançamentos inverteria o sinal de
    // todos eles retroativamente — o histórico mudaria sem ninguém perceber.
    if (input.kind && input.kind !== current.kind && current._count.transactions > 0) {
      throw conflict('Não dá para trocar o tipo de uma categoria que já tem lançamentos.', 'KIND_LOCKED');
    }
    if (input.name !== undefined || input.kind !== undefined) {
      await assertNameFree(userId, kind, input.name ?? current.name, id);
    }

    const row = await prisma.category.update({
      where: { id, userId },
      data: {
        ...input,
        // Receita não tem orçamento; ao virar receita, o limite é descartado.
        ...(kind === 'INCOME' ? { budgetCents: null } : {}),
      },
      select,
    });
    return toDto(row);
  },

  async remove(userId: string, id: string) {
    const current = await ownedOrThrow(userId, id);
    if (current._count.transactions > 0) {
      throw new AppError(
        409,
        `"${current.name}" tem ${current._count.transactions} lançamento(s). Mescle com outra categoria em vez de excluir.`,
        'CATEGORY_IN_USE',
      );
    }
    await prisma.category.delete({ where: { id, userId } });
  },

  /** Move todos os lançamentos de `id` para `targetId` e remove `id`. Atômico. */
  async merge(userId: string, id: string, targetId: string) {
    if (id === targetId) throw new AppError(422, 'Escolha uma categoria diferente.', 'SAME_CATEGORY');
    const [source, target] = await Promise.all([ownedOrThrow(userId, id), ownedOrThrow(userId, targetId)]);
    if (source.kind !== target.kind) {
      throw new AppError(422, 'Só é possível mesclar categorias do mesmo tipo.', 'KIND_MISMATCH');
    }

    const moved = await prisma.$transaction(async (tx) => {
      const { count } = await tx.transaction.updateMany({
        where: { userId, categoryId: id },
        data: { categoryId: targetId },
      });
      await tx.category.delete({ where: { id, userId } });
      return count;
    });

    return { moved, target: toDto(await ownedOrThrow(userId, targetId)) };
  },
};
