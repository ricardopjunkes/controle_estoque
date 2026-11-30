import { prisma } from '../db.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import type { Sinais } from '../services/recomendacao.ts';
import { intervalo, pagina } from '../validation.ts';
import type { Paginacao } from '../validation.ts';

export function carregarSinais(tx: Prisma.TransactionClient, produtoId?: number) {
    return tx.$queryRaw<Sinais[]>`
        WITH hoje AS (SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date AS dia)
        SELECT p.id, p.sku, p.nome AS produto, p.quantidade, p.estoque_minimo,
               f.id AS fornecedor_id, f.nome AS fornecedor, f.prazo_entrega_dias AS prazo,
               consumo.total AS consumo, consumo.dias AS dias_com_saida,
               LEAST(30, GREATEST(0, COALESCE(hoje.dia - inicio.dia + 1, 0))) AS dias_observados
        FROM produtos p CROSS JOIN hoje
        LEFT JOIN fornecedores f ON f.id = p.fornecedor_id AND f.arquivado_em IS NULL
        LEFT JOIN LATERAL (
            SELECT data_movimentacao::date AS dia FROM movimentacoes
            WHERE produto_id = p.id ORDER BY id LIMIT 1
        ) inicio ON TRUE
        CROSS JOIN LATERAL (
            SELECT COALESCE(SUM(quantidade), 0)::double precision AS total,
                   COUNT(DISTINCT data_movimentacao::date)::int AS dias
            FROM movimentacoes
            WHERE produto_id = p.id AND tipo = 'saida'
              AND data_movimentacao >= hoje.dia - 29 AND data_movimentacao < hoje.dia + 1
        ) consumo
        WHERE p.arquivado_em IS NULL AND (${produtoId ?? null}::int IS NULL OR p.id = ${produtoId ?? null}::int)
        ORDER BY p.id
    `;
}

export async function historico(filtros: Paginacao & { status?: string }) {
    const where = {
        status: filtros.status,
        produtos: filtros.busca ? { OR: [
            { nome: { contains: filtros.busca, mode: 'insensitive' as const } },
            { sku: { contains: filtros.busca, mode: 'insensitive' as const } }
        ] } : undefined
    };
    const [dados, total] = await prisma.$transaction([
        prisma.reposicoes.findMany({
            where, ...intervalo(filtros), orderBy: { id: 'desc' },
            include: { produtos: { select: { nome: true, sku: true } }, reposicao_eventos: {
                orderBy: { id: 'asc' }, include: { usuarios: { select: { email: true } } }
            } }
        }), prisma.reposicoes.count({ where })
    ], { isolationLevel: 'RepeatableRead' });
    return pagina(dados, total, filtros);
}

export async function execucoes(filtros: Paginacao & { tipo?: string; status?: string }) {
    const where = { tipo: filtros.tipo, status: filtros.status };
    const [dados, total] = await prisma.$transaction([
        prisma.automacao_execucoes.findMany({ where, ...intervalo(filtros), orderBy: { id: 'desc' } }),
        prisma.automacao_execucoes.count({ where })
    ], { isolationLevel: 'RepeatableRead' });
    return pagina(dados, total, filtros);
}
