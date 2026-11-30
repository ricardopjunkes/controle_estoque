import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { prisma } from '../db.ts';
import { autenticar, permitir, usuarioAtual } from '../middlewares/auth.ts';
import { asyncRoute, ErroHttp, exigirJson } from '../middlewares/http.ts';
import { id } from '../validation.ts';
import { analisar } from '../services/agente.ts';
import { criarMcp } from '../services/estoqueMcp.ts';

export const inteligencia = Router();
const gestor = permitir('administrador', 'gestor');
inteligencia.get('/inteligencia', autenticar, gestor, asyncRoute(async (_req, res) => {
    res.json(await prisma.analises_estoque.findMany({ take: 20, orderBy: { id: 'desc' },
        include: { produtos: { select: { nome: true, sku: true } } } }));
}));
inteligencia.post('/inteligencia', autenticar, gestor, asyncRoute(async (req, res) => {
    const { produto_id } = z.object({ produto_id: id }).strict().parse(req.body);
    res.status(201).json(await analisar(produto_id, usuarioAtual(res).id));
}));

export const mcpHttp = Router();
mcpHttp.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.get('origin')) return next(new ErroHttp(403, 'Origem de navegador não permitida.'));
    const segredo = process.env.STOCKFLOW_MCP_TOKEN?.trim();
    if (!segredo || segredo.length < 32) return next(new ErroHttp(503, 'MCP externo não configurado.'));
    const esperado = Buffer.from('Bearer ' + segredo);
    const recebido = Buffer.from(req.get('authorization') ?? '');
    if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) {
        return next(new ErroHttp(401, 'Credencial MCP inválida.'));
    }
    next();
});
mcpHttp.post('/', exigirJson, asyncRoute(async (req, res) => {
    const mcp = criarMcp();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.once('close', () => { void mcp.close().catch(() => {}); });
    await mcp.connect(transport);
    await transport.handleRequest(req, res, req.body);
}));
mcpHttp.all('/', (_req, res) => { res.set('Allow', 'POST').status(405).end(); });
