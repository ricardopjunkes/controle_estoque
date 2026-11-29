import { prisma } from '../db.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { intervalo, pagina } from '../validation.ts';
import type { FiltrosMovimento, Paginacao } from '../validation.ts';

export async function bloquearProduto(tx: Prisma.TransactionClient, id: number) {
    const [produto] = await tx.$queryRaw<{ quantidade: number; arquivado_em: Date | null }[]>`
        SELECT quantidade, arquivado_em FROM produtos WHERE id = ${id} FOR UPDATE
    `;
    return produto;
}

export async function listarMovimentacoes(filtros: FiltrosMovimento) {
    const fimExclusivo = filtros.ate && new Date(filtros.ate.getTime() + 86400000);
    const where: Prisma.movimentacoesWhereInput = {
        produto_id: filtros.produto_id,
        tipo: filtros.tipo,
        data_movimentacao: { gte: filtros.de, lt: fimExclusivo }
    };
    const [dados, total] = await prisma.$transaction([
        prisma.movimentacoes.findMany({ where, ...intervalo(filtros), orderBy: { id: 'desc' },
            include: { produtos: { select: { nome: true, sku: true } } } }),
        prisma.movimentacoes.count({ where })
    ], { isolationLevel: 'RepeatableRead' });
    return pagina(dados.map(({ produtos, ...movimento }) => ({
        ...movimento, produto: produtos.nome, sku: produtos.sku
    })), total, filtros);
}

export async function resumo() {
    const [totais] = await prisma.$queryRaw<{
        total_produtos: string; unidades_em_estoque: string; valor_total_estoque: string;
        total_categorias: string; estoque_baixo: string;
        regular: number; baixo: number; zerado: number;
    }[]>`
        SELECT COUNT(*)::text AS total_produtos,
            COALESCE(SUM(quantidade), 0)::text AS unidades_em_estoque,
            COALESCE(SUM(preco * quantidade), 0)::text AS valor_total_estoque,
            (SELECT COUNT(*) FROM categorias)::text AS total_categorias,
            COUNT(*) FILTER (WHERE quantidade < estoque_minimo)::text AS estoque_baixo,
            COUNT(*) FILTER (WHERE quantidade > 0 AND quantidade >= estoque_minimo)::int AS regular,
            COUNT(*) FILTER (WHERE quantidade > 0 AND quantidade < estoque_minimo)::int AS baixo,
            COUNT(*) FILTER (WHERE quantidade = 0)::int AS zerado
        FROM produtos WHERE arquivado_em IS NULL
    `;
    return totais;
}

export async function dashboard(dias: number) {
    const [indicadores, serie] = await Promise.all([resumo(), prisma.$queryRaw<{
        dia: string; entradas: number; saidas: number;
    }[]>`
        WITH periodo AS (
            SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date - (${dias}::int - 1) AS inicio,
                   (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date AS fim
        ), totais AS (
            SELECT data_movimentacao::date AS dia,
                SUM(quantidade) FILTER (WHERE tipo = 'entrada') AS entradas,
                SUM(quantidade) FILTER (WHERE tipo = 'saida') AS saidas
            FROM movimentacoes, periodo
            WHERE data_movimentacao >= inicio AND data_movimentacao < fim + 1
                AND tipo IN ('entrada', 'saida')
            GROUP BY data_movimentacao::date
        )
        SELECT TO_CHAR(calendario.dia, 'YYYY-MM-DD') AS dia,
               COALESCE(totais.entradas, 0)::double precision AS entradas,
               COALESCE(totais.saidas, 0)::double precision AS saidas
        FROM periodo
        CROSS JOIN LATERAL generate_series(inicio::timestamp, fim::timestamp, INTERVAL '1 day') AS calendario(dia)
        LEFT JOIN totais ON totais.dia = calendario.dia::date
        ORDER BY calendario.dia
    `]);
    return { indicadores, serie };
}

export async function relatorio(filtros: Paginacao, somenteBaixo: boolean) {
    const where: Prisma.produtosWhereInput = {
        arquivado_em: null,
        quantidade: somenteBaixo ? { lt: prisma.produtos.fields.estoque_minimo } : undefined,
        nome: filtros.busca ? { contains: filtros.busca, mode: 'insensitive' } : undefined
    };
    const [dados, total] = await prisma.$transaction([
        prisma.produtos.findMany({ where, ...intervalo(filtros),
            orderBy: somenteBaixo ? [{ quantidade: 'asc' }, { id: 'asc' }] : [{ nome: 'asc' }, { id: 'asc' }],
            select: { id: true, sku: true, nome: true, quantidade: true, estoque_minimo: true, preco: true } }),
        prisma.produtos.count({ where })
    ], { isolationLevel: 'RepeatableRead' });
    return pagina(dados.map(produto => ({
        ...produto, valor_em_estoque: produto.preco.mul(produto.quantidade).toFixed(2)
    })), total, filtros);
}

export async function conciliar(id: number) {
    const [resultado] = await prisma.$queryRaw<{
        produto_id: number; saldo_atual: number; saldo_registrado: string; conciliado: boolean;
    }[]>`
        SELECT p.id AS produto_id, p.quantidade AS saldo_atual,
            COALESCE(SUM(m.variacao), 0)::text AS saldo_registrado,
            COUNT(*) FILTER (WHERE m.tipo = 'saldo_inicial') = 1
                AND p.quantidade = COALESCE(SUM(m.variacao), 0) AS conciliado
        FROM produtos p
        LEFT JOIN movimentacoes m ON m.produto_id = p.id AND m.saldo_apos IS NOT NULL
        WHERE p.id = ${id} GROUP BY p.id
    `;
    return resultado;
}
