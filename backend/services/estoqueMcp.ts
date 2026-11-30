import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { z } from 'zod';
import { prisma } from '../db.ts';
import { carregarSinais } from '../repositories/reposicao.ts';
import { recomendar } from './recomendacao.ts';

const produtoSchema = z.object({ produto_id: z.number().int().min(1).max(2147483647) }).strict();
export const ferramentas = ['consultar_estoque', 'consultar_fornecedor', 'consultar_movimentacoes',
    'consultar_reposicao', 'buscar_politicas'] as const;

export function criarMcp(escopo?: number) {
    const servidor = new McpServer({ name: 'stockflow-estoque', version: '1.0.0' });
    servidor.registerTool('consultar_estoque', {
        description: 'Consulta SKU, categoria, preço, saldo e mínimo de um produto ativo.',
        inputSchema: produtoSchema, annotations: { readOnlyHint: true, destructiveHint: false }
    }, async ({ produto_id }) => {
        if (!permitido(produto_id)) return negado();
        return resposta(await prisma.produtos.findFirst({ where: { id: produto_id, arquivado_em: null },
            select: { id: true, sku: true, nome: true, preco: true, quantidade: true, estoque_minimo: true,
                categorias: { select: { nome: true } } } }));
    });
    servidor.registerTool('consultar_fornecedor', {
        description: 'Consulta o vínculo ativo e prazo cadastrado do fornecedor de um produto.',
        inputSchema: produtoSchema, annotations: { readOnlyHint: true, destructiveHint: false }
    }, async ({ produto_id }) => {
        if (!permitido(produto_id)) return negado();
        return resposta(await prisma.fornecedores.findFirst({ where: { arquivado_em: null,
            produtos: { some: { id: produto_id, arquivado_em: null } } },
            select: { id: true, nome: true, prazo_entrega_dias: true } }));
    });
    servidor.registerTool('consultar_movimentacoes', {
        description: 'Consulta as oito movimentações mais recentes do produto ativo.',
        inputSchema: produtoSchema, annotations: { readOnlyHint: true, destructiveHint: false }
    }, async ({ produto_id }) => {
        if (!permitido(produto_id)) return negado();
        return resposta(await prisma.movimentacoes.findMany({ where: { produto_id, produtos: { arquivado_em: null } },
            orderBy: { id: 'desc' }, take: 8, select: { id: true, tipo: true, quantidade: true,
                variacao: true, saldo_apos: true, data_movimentacao: true } }));
    });
    servidor.registerTool('consultar_reposicao', {
        description: 'Consulta consumo observado e cálculo determinístico de reposição do produto ativo.',
        inputSchema: produtoSchema, annotations: { readOnlyHint: true, destructiveHint: false }
    }, async ({ produto_id }) => {
        if (!permitido(produto_id)) return negado();
        const [sinais] = await carregarSinais(prisma, produto_id);
        return resposta(sinais ? { sinais, recomendacao: recomendar(sinais) } : null);
    });
    servidor.registerTool('buscar_politicas', {
        description: 'Recupera documentos de demonstração sobre reposição e prazo de fornecedor.',
        inputSchema: produtoSchema, annotations: { readOnlyHint: true, destructiveHint: false }
    }, async ({ produto_id }) => {
        if (!permitido(produto_id)) return negado();
        const [sinais] = await carregarSinais(prisma, produto_id);
        if (!sinais) return resposta([]);
        const termos = sinais.prazo === null ? 'reposição OR prazo OR fornecimento' : 'reposição OR prazo';
        return resposta(await prisma.$queryRaw`
            SELECT id, titulo, versao, left(conteudo, 900) AS trecho, demonstracao
            FROM documentos_estoque
            WHERE to_tsvector('portuguese', titulo || ' ' || conteudo) @@ websearch_to_tsquery('portuguese', ${termos})
            ORDER BY ts_rank(to_tsvector('portuguese', titulo || ' ' || conteudo), websearch_to_tsquery('portuguese', ${termos})) DESC, id
            LIMIT 2
        `);
    });
    return servidor;

    function permitido(id: number) { return escopo === undefined || escopo === id; }
}

function resposta(valor: unknown) {
    return { content: [{ type: 'text' as const, text: JSON.stringify(valor) }] };
}
function negado() { return { isError: true, ...resposta({ erro: 'Produto fora do escopo.' }) }; }

export async function consultarPeloMcp(produtoId: number, registrar: (nome: string, dados: unknown) => Promise<void>) {
    const server = criarMcp(produtoId);
    const client = new Client({ name: 'stockflow-agente', version: '1.0.0' });
    const [ladoCliente, ladoServidor] = InMemoryTransport.createLinkedPair();
    try {
        await server.connect(ladoServidor);
        await client.connect(ladoCliente);
        for (const name of ferramentas) {
            const resposta = await client.callTool({ name, arguments: { produto_id: produtoId } });
            const content = Array.isArray(resposta.content) ? resposta.content[0] : undefined;
            if (resposta.isError || content?.type !== 'text') {
                await registrar(name, { erro: 'Falha na ferramenta MCP.' });
                throw new Error('Falha ao obter evidências MCP.');
            }
            await registrar(name, JSON.parse(content.text));
        }
    } finally {
        await client.close();
        await server.close();
    }
}
