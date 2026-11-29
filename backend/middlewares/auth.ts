import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import { asyncRoute, ErroHttp } from './http.ts';
import { hashToken } from '../services/auth.ts';
import { buscarSessao } from '../repositories/usuarios.ts';
import type { Papel } from '../generated/prisma/client.ts';

export type Usuario = { id: number; email: string; papel: Papel };

const producao = process.env.NODE_ENV === 'production';
export const cookieNome = producao ? '__Host-stockflow_sessao' : 'stockflow_sessao';
export const cookieOpcoes: CookieOptions = {
    httpOnly: true, sameSite: 'strict', secure: producao, path: '/'
};

const origemConfigurada = process.env.APP_ORIGIN ? new URL(process.env.APP_ORIGIN).origin : undefined;
if (cookieOpcoes.secure && !origemConfigurada?.startsWith('https://')) {
    throw new Error('Configure APP_ORIGIN com a origem HTTPS em produção.');
}

export function tokenDaRequisicao(req: Request) {
    const cookie = req.headers.cookie?.split(';').map(part => part.trim())
        .find(part => part.startsWith(cookieNome + '='));
    return cookie?.slice(cookieNome.length + 1);
}

export const protegerOrigem: RequestHandler = (req, _res, next) => {
    const origem = req.get('origin');
    const esperada = origemConfigurada ?? `${req.protocol}://${req.get('host')}`;
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)
        && (req.get('sec-fetch-site') === 'cross-site' || (origem && origem !== esperada) || (producao && !origem))) {
        return next(new ErroHttp(403, 'Origem não permitida.'));
    }
    next();
};

export const autenticar = asyncRoute(async (req, res, next) => {
    const hash = hashToken(tokenDaRequisicao(req));
    const usuario = hash && await buscarSessao(hash);
    if (!usuario) throw new ErroHttp(401, 'Faça login para continuar.');
    res.locals.usuario = usuario;
    next();
});

export function usuarioAtual(res: Response): Usuario {
    return res.locals.usuario;
}

export function permitir(...papeis: Papel[]): RequestHandler {
    return (_req, res, next) => {
        if (!papeis.includes(usuarioAtual(res).papel)) return next(new ErroHttp(403, 'Acesso negado.'));
        next();
    };
}

const janela = 15 * 60 * 1000;
const tentativas = new Map<string, { total: number; expira: number }>();
const limpeza = setInterval(() => {
    for (const [chave, item] of tentativas) if (item.expira <= Date.now()) tentativas.delete(chave);
}, 60000);
limpeza.unref();

export const limitarLogin: RequestHandler = (req, res, next) => {
    // Em produção, o proxy pode compartilhar um IP entre todos os navegadores.
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
    const chave = producao ? email : req.ip ?? 'desconhecido';
    const agora = Date.now();
    const existente = tentativas.get(chave);
    const vigente = existente && existente.expira > agora ? existente : undefined;
    if ((vigente && vigente.total >= 10) || (!vigente && !existente && tentativas.size >= 10000)) {
        res.set('Retry-After', String(Math.ceil(((vigente?.expira ?? agora + 60000) - agora) / 1000)));
        return next(new ErroHttp(429, 'Muitas tentativas de login.'));
    }
    tentativas.set(chave, { total: (vigente?.total ?? 0) + 1, expira: vigente?.expira ?? agora + janela });
    next();
};
