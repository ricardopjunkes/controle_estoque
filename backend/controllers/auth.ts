import { cookieNome, cookieOpcoes, tokenDaRequisicao, usuarioAtual } from '../middlewares/auth.ts';
import { asyncRoute } from '../middlewares/http.ts';
import { apagarSessao, listar } from '../repositories/usuarios.ts';
import * as auth from '../services/auth.ts';
import * as v from '../validation.ts';

export const entrar = asyncRoute(async (req, res) => {
    const { email, senha } = v.credenciais.parse(req.body);
    const sessao = await auth.login(email, senha, tokenDaRequisicao(req));
    res.cookie(cookieNome, sessao.token, { ...cookieOpcoes, expires: sessao.expiraEm });
    res.json(sessao.usuario);
});

export const sair = asyncRoute(async (req, res) => {
    const hash = auth.hashToken(tokenDaRequisicao(req));
    if (hash) await apagarSessao(hash);
    res.clearCookie(cookieNome, cookieOpcoes);
    res.status(204).end();
});

export const sessao = asyncRoute(async (_req, res) => res.json(usuarioAtual(res)));

export const criarUsuario = asyncRoute(async (req, res) =>
    res.status(201).json(await auth.criarUsuario(v.novoUsuario.parse(req.body))));

export const listarUsuarios = asyncRoute(async (req, res) =>
    res.json(await listar(v.listagem.strict().parse(req.query))));

export const alterarPapel = asyncRoute(async (req, res) =>
    res.json(await auth.alterarPapel(usuarioAtual(res).id, v.idParametro.parse(req.params.id),
        v.novoUsuario.pick({ papel: true }).parse(req.body).papel)));
