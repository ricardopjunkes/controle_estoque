import { prisma } from '../db.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { intervalo, pagina } from '../validation.ts';
import type { FiltrosProduto, FiltrosFornecedor, Fornecedor, Paginacao } from '../validation.ts';

export const produtoComCategoria = { categorias: { select: { nome: true } } } as const;

export function apresentarProduto({ categorias, ...produto }: Prisma.produtosGetPayload<{ include: typeof produtoComCategoria }>) {
    return { ...produto, categoria: categorias?.nome ?? null };
}

function filtroEstado(estado: FiltrosProduto['estado']) {
    if (estado === 'todos') return {};
    return { arquivado_em: estado === 'ativos' ? null : { not: null } };
}

export async function listarProdutos(filtros: FiltrosProduto) {
    const termo = filtros.busca && { contains: filtros.busca, mode: 'insensitive' as const };
    const where: Prisma.produtosWhereInput = {
        ...filtroEstado(filtros.estado),
        categoria_id: filtros.categoria_id,
        fornecedor_id: filtros.fornecedor_id,
        OR: termo ? [{ nome: termo }, { sku: termo }] : undefined
    };
    const [dados, total] = await prisma.$transaction([
        prisma.produtos.findMany({ where, ...intervalo(filtros), orderBy: { id: 'asc' }, include: produtoComCategoria }),
        prisma.produtos.count({ where })
    ], { isolationLevel: 'RepeatableRead' });
    return pagina(dados.map(apresentarProduto), total, filtros);
}

export async function listarCategorias(filtros: Paginacao) {
    const where: Prisma.categoriasWhereInput = {
        nome: filtros.busca ? { contains: filtros.busca, mode: 'insensitive' } : undefined
    };
    const [dados, total] = await prisma.$transaction([
        prisma.categorias.findMany({ where, ...intervalo(filtros), orderBy: [{ nome: 'asc' }, { id: 'asc' }] }),
        prisma.categorias.count({ where })
    ], { isolationLevel: 'RepeatableRead' });
    return pagina(dados, total, filtros);
}

export async function listarFornecedores(filtros: FiltrosFornecedor) {
    const where: Prisma.fornecedoresWhereInput = {
        ...filtroEstado(filtros.estado),
        nome: filtros.busca ? { contains: filtros.busca, mode: 'insensitive' } : undefined
    };
    const [dados, total] = await prisma.$transaction([
        prisma.fornecedores.findMany({ where, ...intervalo(filtros), orderBy: [{ nome: 'asc' }, { id: 'asc' }] }),
        prisma.fornecedores.count({ where })
    ], { isolationLevel: 'RepeatableRead' });
    return pagina(dados, total, filtros);
}

export async function buscarProduto(id: number) {
    const produto = await prisma.produtos.findUniqueOrThrow({
        where: { id }, include: produtoComCategoria
    });
    return apresentarProduto(produto);
}

export function criarCategoria(nome: string) {
    return prisma.categorias.create({ data: { nome } });
}

export function atualizarCategoria(id: number, nome: string) {
    return prisma.categorias.update({ where: { id }, data: { nome } });
}

export function excluirCategoria(id: number) {
    return prisma.categorias.delete({ where: { id } });
}

export function buscarFornecedor(id: number) {
    return prisma.fornecedores.findUniqueOrThrow({ where: { id } });
}

export function criarFornecedor(dados: Fornecedor) {
    return prisma.fornecedores.create({ data: dados });
}

export function atualizarFornecedor(id: number, dados: Fornecedor) {
    return prisma.fornecedores.update({ where: { id, arquivado_em: null }, data: dados });
}

export async function arquivarFornecedor(id: number) {
    const alteracao = await prisma.fornecedores.updateMany({
        where: { id, arquivado_em: null }, data: { arquivado_em: new Date() }
    });
    if (!alteracao.count) await prisma.fornecedores.findUniqueOrThrow({
        where: { id }, select: { id: true }
    });
}
