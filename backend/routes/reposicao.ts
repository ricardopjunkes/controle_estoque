import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { autenticar, permitir, usuarioAtual } from '../middlewares/auth.ts';
import { asyncRoute, ErroHttp, exigirJson } from '../middlewares/http.ts';
import { id, idParametro, listagem } from '../validation.ts';
import { execucoes, historico } from '../repositories/reposicao.ts';
import * as reposicao from '../services/reposicao.ts';
import { analisarRisco } from '../services/agente.ts';

const status = z.enum(['pendente', 'aprovada', 'rejeitada', 'encaminhada']);
const historicoFiltro = listagem.extend({ status: status.optional() }).strict();
const execucoesFiltro = listagem.omit({ busca: true }).extend({
    tipo: z.enum(['monitor', 'email']).optional(),
    status: z.enum(['em_execucao', 'concluida', 'falhou', 'incerta']).optional()
}).strict();
const justificativa = z.string().trim().min(1).max(500);
const decisao = z.object({ decisao: z.enum(['aprovada', 'rejeitada']), justificativa }).strict();

export const rotasReposicao = Router();
const gestores = permitir('administrador', 'gestor');
rotasReposicao.get('/reposicoes/recomendacoes', autenticar, asyncRoute(async (_req, res) =>
    res.json(await reposicao.listarRecomendacoes())));
rotasReposicao.get('/reposicoes', autenticar, asyncRoute(async (req, res) =>
    res.json(await historico(historicoFiltro.parse(req.query)))));
rotasReposicao.post('/reposicoes', autenticar, asyncRoute(async (req, res) => {
    const { produto_id } = z.object({ produto_id: id }).strict().parse(req.body);
    res.status(201).json(await reposicao.solicitar(produto_id, usuarioAtual(res).id));
}));
rotasReposicao.patch('/reposicoes/:id/decisao', autenticar, gestores, asyncRoute(async (req, res) => {
    const corpo = decisao.parse(req.body);
    res.json(await reposicao.decidir(idParametro.parse(req.params.id), corpo.decisao, corpo.justificativa, usuarioAtual(res).id));
}));
rotasReposicao.post('/reposicoes/:id/reenfileirar', autenticar, gestores, asyncRoute(async (req, res) => {
    const corpo = z.object({ justificativa }).strict().parse(req.body);
    await reposicao.reenfileirar(idParametro.parse(req.params.id), corpo.justificativa, usuarioAtual(res).id);
    res.status(204).end();
}));
rotasReposicao.post('/reposicoes/:id/conciliar-envio', autenticar, gestores, asyncRoute(async (req, res) => {
    const corpo = z.object({ entregue: z.boolean(), justificativa }).strict().parse(req.body);
    await reposicao.conciliarEnvio(idParametro.parse(req.params.id), corpo.entregue, corpo.justificativa, usuarioAtual(res).id);
    res.status(204).end();
}));
rotasReposicao.get('/automacoes', autenticar, gestores, asyncRoute(async (req, res) =>
    res.json(await execucoes(execucoesFiltro.parse(req.query)))));

const credencialIntegracao: RequestHandler = (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const segredo = process.env.STOCKFLOW_N8N_TOKEN?.trim();
    if (!segredo || segredo.length < 32) return next(new ErroHttp(503, 'Integração não configurada.'));
    const fornecido = Buffer.from(req.get('authorization') ?? '');
    const esperado = Buffer.from('Bearer ' + segredo);
    if (fornecido.length !== esperado.length || !timingSafeEqual(fornecido, esperado)) {
        return next(new ErroHttp(401, 'Credencial de integração inválida.'));
    }
    next();
};

export const rotasN8n = Router();
const execucao = z.object({ execucao_id: z.string().regex(/^[A-Za-z0-9:_-]{1,140}$/) }).strict();
rotasN8n.use(credencialIntegracao, exigirJson);
rotasN8n.post('/monitorar', asyncRoute(async (req, res) =>
    res.json(await reposicao.monitorar(execucao.parse(req.body).execucao_id))));
rotasN8n.post('/analisar', asyncRoute(async (req, res) => {
    const { execucao_id } = execucao.parse(req.body);
    const analise = await analisarRisco(execucao_id);
    res.json(analise ? { id: analise.id, status: analise.status } : { status: 'sem_analise' });
}));
rotasN8n.post('/reservar-email', asyncRoute(async (req, res) =>
    res.json(await reposicao.reservarEmail(execucao.parse(req.body).execucao_id))));
rotasN8n.post('/finalizar-email', asyncRoute(async (req, res) => {
    const { execucao_id, resultado } = execucao.extend({
        resultado: z.enum(['sucesso', 'falha_confirmada', 'entrega_incerta'])
    }).parse(req.body);
    res.json(await reposicao.finalizarEmail(execucao_id, resultado));
}));
