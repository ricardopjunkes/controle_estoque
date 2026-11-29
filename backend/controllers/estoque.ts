import { usuarioAtual } from '../middlewares/auth.ts';
import { asyncRoute, ErroHttp } from '../middlewares/http.ts';
import * as repositorio from '../repositories/estoque.ts';
import { movimentar } from '../services/estoque.ts';
import * as v from '../validation.ts';
import { z } from 'zod';

export const listar = asyncRoute(async (req, res) =>
    res.json(await repositorio.listarMovimentacoes(v.filtrosMovimento.parse(req.query))));

export const registrar = asyncRoute(async (req, res) => {
    const movimento = v.movimento.parse(req.body);
    const usuario = usuarioAtual(res);
    if (movimento.tipo === 'ajuste' && usuario.papel === 'operador') {
        throw new ErroHttp(403, 'Ajustes exigem permissão de gestão.');
    }
    const movimentacao = await movimentar(movimento, usuario.id);
    res.status(201).json({ mensagem: 'Movimentação registrada.', movimentacao });
});

export const resumo = asyncRoute(async (_req, res) => res.json(await repositorio.resumo()));
const periodo = z.object({ dias: z.enum(['7', '30', '90']).default('30') }).strict();
export const dashboard = asyncRoute(async (req, res) =>
    res.json(await repositorio.dashboard(Number(periodo.parse(req.query).dias))));
export const relatorio = asyncRoute(async (req, res) =>
    res.json(await repositorio.relatorio(v.listagem.strict().parse(req.query), false)));
export const estoqueBaixo = asyncRoute(async (req, res) =>
    res.json(await repositorio.relatorio(v.listagem.strict().parse(req.query), true)));

export const conciliar = asyncRoute(async (req, res) => {
    const resultado = await repositorio.conciliar(v.idParametro.parse(req.params.id));
    if (!resultado) throw new ErroHttp(404, 'Produto não encontrado.');
    res.json(resultado);
});
