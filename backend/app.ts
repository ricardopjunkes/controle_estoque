import express from 'express';
import api from './routes/index.ts';
import { ErroHttp, tratarErro } from './middlewares/http.ts';
import { prisma } from './db.ts';
import { rotasN8n } from './routes/reposicao.ts';
import { mcpHttp } from './routes/inteligencia.ts';

export function criarApp() {
    const app = express();
    app.disable('x-powered-by');
    app.use((_req, res, next) => {
        res.set({
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'same-origin',
            'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        });
        next();
    });
    app.get('/health', async (_req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            await prisma.$queryRaw`SELECT 1`;
            res.json({ status: 'ok' });
        } catch {
            res.status(503).json({ status: 'indisponivel' });
        }
    });
    app.use(express.json({ limit: '16kb' }));
    app.use('/api/integracoes/n8n', rotasN8n);
    app.use('/api/mcp', mcpHttp);
    app.use('/api', api);
    app.use(api);
    app.use((_req, _res, next) => next(new ErroHttp(404, 'Rota não encontrada.')));
    app.use(tratarErro);
    return app;
}
