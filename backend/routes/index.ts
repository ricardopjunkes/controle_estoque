import { Router } from 'express';
import * as auth from '../controllers/auth.ts';
import * as catalogo from '../controllers/catalogo.ts';
import * as estoque from '../controllers/estoque.ts';
import { autenticar, limitarLogin, permitir, protegerOrigem } from '../middlewares/auth.ts';
import { exigirJson } from '../middlewares/http.ts';
import { rotasReposicao } from './reposicao.ts';
import { inteligencia } from './inteligencia.ts';

const api = Router();
const gerenciar = permitir('administrador', 'gestor');

api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
api.use(protegerOrigem, exigirJson);
api.use(rotasReposicao);
api.use(inteligencia);
api.post('/auth/login', limitarLogin, auth.entrar);
api.post('/auth/logout', auth.sair);
api.get('/auth/sessao', autenticar, auth.sessao);
api.post('/usuarios', autenticar, permitir('administrador'), auth.criarUsuario);
api.get('/usuarios', autenticar, permitir('administrador'), auth.listarUsuarios);
api.patch('/usuarios/:id/papel', autenticar, permitir('administrador'), auth.alterarPapel);

api.get('/categorias', autenticar, catalogo.listarCategorias);
api.post('/categorias', autenticar, gerenciar, catalogo.criarCategoria);
api.put('/categorias/:id', autenticar, gerenciar, catalogo.atualizarCategoria);
api.delete('/categorias/:id', autenticar, gerenciar, catalogo.excluirCategoria);

api.get('/produtos', autenticar, catalogo.listarProdutos);
api.get('/produtos/:id', autenticar, catalogo.buscarProduto);
api.post('/produtos', autenticar, gerenciar, catalogo.criarProduto);
api.put('/produtos/:id', autenticar, gerenciar, catalogo.atualizarProduto);
api.delete('/produtos/:id', autenticar, gerenciar, catalogo.arquivarProduto);

api.get('/fornecedores', autenticar, catalogo.listarFornecedores);
api.get('/fornecedores/:id', autenticar, catalogo.buscarFornecedor);
api.post('/fornecedores', autenticar, gerenciar, catalogo.criarFornecedor);
api.put('/fornecedores/:id', autenticar, gerenciar, catalogo.atualizarFornecedor);
api.delete('/fornecedores/:id', autenticar, gerenciar, catalogo.arquivarFornecedor);

api.get('/movimentacoes', autenticar, estoque.listar);
api.post('/movimentacoes', autenticar, estoque.registrar);
api.get('/relatorios/estoque', autenticar, estoque.relatorio);
api.get('/relatorios/estoque-baixo', autenticar, estoque.estoqueBaixo);
api.get('/relatorios/resumo', autenticar, estoque.resumo);
api.get('/relatorios/dashboard', autenticar, estoque.dashboard);
api.get('/relatorios/conciliacao/:id', autenticar, gerenciar, estoque.conciliar);

export default api;
