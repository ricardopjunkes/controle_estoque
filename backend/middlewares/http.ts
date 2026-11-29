import type { ErrorRequestHandler, RequestHandler } from 'express';
import { Prisma } from '../generated/prisma/client.ts';
import { z } from 'zod';

export class ErroHttp extends Error {
    status: number;
    constructor(status: number, mensagem: string) {
        super(mensagem);
        this.status = status;
    }
}

// Express 4 encaminha erros assíncronos por next().
export function asyncRoute(handler: RequestHandler): RequestHandler {
    return (req, res, next) => {
        Promise.resolve().then(() => handler(req, res, next)).catch(next);
    };
}

export const exigirJson: RequestHandler = (req, _res, next) => {
    if (['POST', 'PUT', 'PATCH'].includes(req.method) && !req.is('application/json')) {
        return next(new ErroHttp(415, 'Envie application/json.'));
    }
    next();
};

export const tratarErro: ErrorRequestHandler = (erro, _req, res, next) => {
    if (res.headersSent) return next(erro);
    if (erro instanceof ErroHttp) return res.status(erro.status).json({ erro: erro.message });
    if (erro instanceof z.ZodError) {
        return res.status(400).json({
            erro: 'Dados inválidos.',
            detalhes: erro.issues.map(issue => ({ campo: issue.path.join('.'), codigo: issue.code }))
        });
    }
    if (erro instanceof Prisma.PrismaClientKnownRequestError) {
        if (erro.code === 'P2002') return res.status(409).json({ erro: 'Já existe um registro com esses dados.' });
        if (erro.code === 'P2003') return res.status(409).json({ erro: 'Operação em conflito com um vínculo existente.' });
        if (erro.code === 'P2025') return res.status(404).json({ erro: 'Registro não encontrado.' });
    }
    if (erro.type === 'entity.parse.failed') return res.status(400).json({ erro: 'JSON inválido.' });
    if (erro.type === 'entity.too.large') return res.status(413).json({ erro: 'Corpo da requisição muito grande.' });
    if (erro.type === 'charset.unsupported' || erro.type === 'encoding.unsupported') {
        return res.status(415).json({ erro: 'Codificação não suportada.' });
    }
    console.error('Falha na API:', erro.code || erro.name);
    return res.status(500).json({ erro: 'Erro interno.' });
};
