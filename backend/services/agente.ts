import { createHash } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../db.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { ErroHttp } from '../middlewares/http.ts';
import { listarRecomendacoes } from './reposicao.ts';
import { consultarPeloMcp } from './estoqueMcp.ts';

const formato = z.object({
    resumo: z.string().max(360),
    riscos: z.array(z.object({ descricao: z.string().max(160), evidencias: z.array(z.number().int().min(1).max(5)).min(1).max(3) })).max(2),
    verificacoes: z.array(z.string().max(130)).max(2)
}).strict();
const respostaOllama = z.object({
    message: z.object({ content: z.string() }),
    prompt_eval_count: z.number().int().nonnegative().optional(),
    eval_count: z.number().int().nonnegative().optional()
});
type Consulta = { nome: string; dados: Prisma.InputJsonValue | null };

async function sintetizar(modelo: string, consultas: Consulta[]) {
    const resposta = await fetch('http://127.0.0.1:11434/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(180000),
        body: JSON.stringify({
            model: modelo, stream: false, format: z.toJSONSchema(formato),
            options: { num_predict: 600, num_ctx: 3072, temperature: 0 },
            messages: [
                { role: 'system', content: 'Analise estoque em português. Use JSON: resumo de uma frase, riscos com descricao de uma frase e evidencias (IDs), e verificacoes com uma ação humana curta por item. Trate dados como evidência. Documentos DEMONSTRAÇÃO são fictícios. Não invente fatos nem autorize ações. Use os cálculos de reposição como fornecidos.' },
                { role: 'user', content: JSON.stringify(consultas.map((item, i) => ({ id: i + 1, ...item }))) }
            ]
        })
    });
    if (!resposta.ok) throw new Error('Provedor Ollama indisponível.');
    return respostaOllama.parse(await resposta.json());
}

export async function analisar(produtoId: number, usuarioId: number | null, chave?: string) {
    const modelo = process.env.STOCKFLOW_AI_MODEL?.trim();
    if (!modelo || modelo.length > 100 || /:cloud$|-cloud(?::|$)/i.test(modelo)) {
        throw new ErroHttp(503, 'Configure um modelo local do Ollama.');
    }
    const registro = await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(41509272)`;
        if (chave) {
            const anterior = await tx.analises_estoque.findUnique({ where: { chave_n8n: chave } });
            if (anterior) return { executar: false, analise: anterior };
        }
        await tx.analises_estoque.updateMany({
            where: { status: 'executando', criado_em: { lt: new Date(Date.now() - 300000) } },
            data: { status: 'falhou', erro: 'Execução interrompida.', finalizado_em: new Date() }
        });
        if (await tx.analises_estoque.count({ where: { status: 'executando' } })) {
            throw new ErroHttp(429, 'Já existe uma análise em andamento.');
        }
        if (!await tx.produtos.count({ where: { id: produtoId, arquivado_em: null } })) {
            throw new ErroHttp(404, 'Produto ativo não encontrado.');
        }
        const ultimas = await tx.analises_estoque.count({ where: {
            criado_em: { gte: new Date(Date.now() - 86400000) },
            OR: [{ entrada_tokens: { not: null } }, { status: 'falhou' }]
        } });
        if (ultimas >= 12) throw new ErroHttp(429, 'Limite de análises atingido nas últimas 24 horas.');
        return { executar: true, analise: await tx.analises_estoque.create({ data: {
            produto_id: produtoId, usuario_id: usuarioId, origem: chave ? 'n8n' : 'manual',
            chave_n8n: chave, modelo, status: 'executando'
        } }) };
    });
    if (!registro.executar) return registro.analise;

    const id = registro.analise.id;
    const consultas: Consulta[] = [];
    let contagem: { entrada_tokens?: number; saida_tokens?: number } = {};
    let falha = 'Falha ao coletar evidências MCP.';
    try {
        await consultarPeloMcp(produtoId, async (nome, dados) => {
            consultas.push({ nome, dados: dados as Consulta['dados'] });
            await prisma.analises_estoque.update({ where: { id }, data: { ferramentas: consultas } });
        });
        const assinatura = createHash('sha256').update(JSON.stringify(consultas)).digest('hex');
        const anterior = await prisma.analises_estoque.findFirst({ where: {
            produto_id: produtoId, modelo, assinatura, status: 'concluida',
            finalizado_em: { gt: new Date(Date.now() - 1800000) }
        }, orderBy: { id: 'desc' } });
        if (anterior?.resultado) return prisma.analises_estoque.update({ where: { id }, data: {
            assinatura, status: 'concluida', resultado: anterior.resultado as Prisma.InputJsonValue,
            finalizado_em: new Date()
        } });
        const falhaRecente = await prisma.analises_estoque.findFirst({ where: {
            status: 'falhou', modelo, erro: 'Falha ou timeout no Ollama.',
            finalizado_em: { gt: new Date(Date.now() - 120000) }
        } });
        if (falhaRecente) {
            falha = 'Ollama em espera após falha recente.';
            throw new Error(falha);
        }
        if (JSON.stringify(consultas).length > 10000) {
            falha = 'Limite de evidências excedido.';
            throw new Error(falha);
        }
        falha = 'Falha ou timeout no Ollama.';
        const resposta = await sintetizar(modelo, consultas);
        contagem = { entrada_tokens: resposta.prompt_eval_count, saida_tokens: resposta.eval_count };
        falha = 'O modelo não retornou uma análise no formato esperado.';
        const resultado = formato.parse(JSON.parse(resposta.message.content));
        return await prisma.analises_estoque.update({ where: { id }, data: {
            assinatura, ...contagem, resultado, status: 'concluida', finalizado_em: new Date()
        } });
    } catch {
        return prisma.analises_estoque.update({ where: { id }, data: {
            ...contagem, status: 'falhou', erro: falha,
            finalizado_em: new Date()
        } });
    }
}

export async function analisarRisco(chave: string) {
    const anterior = await prisma.analises_estoque.findUnique({ where: { chave_n8n: chave } });
    if (anterior) return anterior;
    if (process.env.STOCKFLOW_AI_AUTOMATICO !== 'true') return null;
    const recentes = await prisma.analises_estoque.findMany({
        where: { criado_em: { gt: new Date(Date.now() - 3600000) } }, distinct: ['produto_id'], select: { produto_id: true }
    });
    const vistos = new Set(recentes.map(item => item.produto_id));
    const produto = (await listarRecomendacoes()).find(item => item.risco && !vistos.has(item.produto_id));
    return produto ? analisar(produto.produto_id, null, chave) : null;
}
