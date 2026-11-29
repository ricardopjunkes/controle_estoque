import { randomUUID } from 'node:crypto';
import { prisma } from '../db.ts';
import { ErroHttp } from '../middlewares/http.ts';
import { apresentarProduto, produtoComCategoria } from '../repositories/catalogo.ts';
import { bloquearProduto } from '../repositories/estoque.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import type { Movimento, NovoProduto, Produto } from '../validation.ts';

async function validarVinculos(tx: Prisma.TransactionClient, produto: Produto) {
    if (produto.categoria_id && !await tx.categorias.findUnique({
        where: { id: produto.categoria_id }, select: { id: true }
    })) throw new ErroHttp(400, 'Categoria não encontrada.');

    if (produto.fornecedor_id) {
        // Compartilha o bloqueio com outros cadastros e serializa com arquivamento do fornecedor.
        const fornecedor = await tx.$queryRaw<{ id: number }[]>`
            SELECT id FROM fornecedores
            WHERE id = ${produto.fornecedor_id} AND arquivado_em IS NULL FOR SHARE
        `;
        if (!fornecedor.length) throw new ErroHttp(400, 'Fornecedor ativo não encontrado.');
    }
}

export async function criarProduto({ quantidade, sku, ...dados }: NovoProduto, usuarioId: number) {
    return prisma.$transaction(async tx => {
        await validarVinculos(tx, dados);
        const produto = await tx.produtos.create({
            data: { ...dados, quantidade, sku: sku ?? randomUUID().toUpperCase() },
            include: produtoComCategoria
        });
        await tx.movimentacoes.create({ data: {
            produto_id: produto.id, tipo: 'saldo_inicial', quantidade,
            variacao: quantidade, saldo_apos: quantidade, usuario_id: usuarioId
        } });
        return apresentarProduto(produto);
    });
}

export async function atualizarProduto(id: number, dados: Produto) {
    return prisma.$transaction(async tx => {
        await validarVinculos(tx, dados);
        const produto = await tx.produtos.update({
            where: { id, arquivado_em: null }, data: dados, include: produtoComCategoria
        });
        return apresentarProduto(produto);
    });
}

export async function arquivarProduto(id: number) {
    return prisma.$transaction(async tx => {
        const produto = await bloquearProduto(tx, id);
        if (!produto) throw new ErroHttp(404, 'Produto não encontrado.');
        if (!produto.arquivado_em) {
            await tx.produtos.update({ where: { id }, data: { arquivado_em: new Date() } });
        }
    });
}

export async function movimentar({ produto_id, tipo, quantidade, motivo }: Movimento, usuarioId: number) {
    return prisma.$transaction(async tx => {
        const produto = await bloquearProduto(tx, produto_id);
        if (!produto) throw new ErroHttp(404, 'Produto não encontrado.');
        if (produto.arquivado_em) throw new ErroHttp(409, 'Produto arquivado.');
        const variacao = tipo === 'ajuste' ? quantidade - produto.quantidade
            : tipo === 'entrada' ? quantidade : -quantidade;
        const saldo = produto.quantidade + variacao;
        if (saldo < 0) throw new ErroHttp(409, 'Estoque insuficiente.');
        if (!variacao) throw new ErroHttp(409, 'O ajuste não altera o saldo.');
        if (saldo > 2147483647) throw new ErroHttp(409, 'O saldo excede a capacidade do estoque.');

        await tx.produtos.update({ where: { id: produto_id }, data: { quantidade: saldo } });
        return tx.movimentacoes.create({ data: {
            produto_id, tipo, quantidade: Math.abs(variacao), variacao, motivo,
            saldo_apos: saldo, usuario_id: usuarioId
        } });
    });
}
