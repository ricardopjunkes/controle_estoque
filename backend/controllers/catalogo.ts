import { usuarioAtual } from '../middlewares/auth.ts';
import { asyncRoute } from '../middlewares/http.ts';
import * as repositorio from '../repositories/catalogo.ts';
import * as estoque from '../services/estoque.ts';
import * as v from '../validation.ts';

export const listarProdutos = asyncRoute(async (req, res) =>
    res.json(await repositorio.listarProdutos(v.filtrosProduto.parse(req.query))));

export const buscarProduto = asyncRoute(async (req, res) =>
    res.json(await repositorio.buscarProduto(v.idParametro.parse(req.params.id))));

export const criarProduto = asyncRoute(async (req, res) =>
    res.status(201).json(await estoque.criarProduto(v.novoProduto.parse(req.body), usuarioAtual(res).id)));

export const atualizarProduto = asyncRoute(async (req, res) =>
    res.json(await estoque.atualizarProduto(v.idParametro.parse(req.params.id), v.produto.parse(req.body))));

export const arquivarProduto = asyncRoute(async (req, res) => {
    await estoque.arquivarProduto(v.idParametro.parse(req.params.id));
    res.json({ mensagem: 'Produto arquivado.' });
});

export const listarCategorias = asyncRoute(async (req, res) =>
    res.json(await repositorio.listarCategorias(v.listagem.strict().parse(req.query))));

export const criarCategoria = asyncRoute(async (req, res) =>
    res.status(201).json(await repositorio.criarCategoria(v.categoria.parse(req.body).nome)));

export const atualizarCategoria = asyncRoute(async (req, res) =>
    res.json(await repositorio.atualizarCategoria(v.idParametro.parse(req.params.id), v.categoria.parse(req.body).nome)));

export const excluirCategoria = asyncRoute(async (req, res) => {
    await repositorio.excluirCategoria(v.idParametro.parse(req.params.id));
    res.json({ mensagem: 'Categoria excluída.' });
});

export const listarFornecedores = asyncRoute(async (req, res) =>
    res.json(await repositorio.listarFornecedores(v.filtrosFornecedor.parse(req.query))));

export const buscarFornecedor = asyncRoute(async (req, res) =>
    res.json(await repositorio.buscarFornecedor(v.idParametro.parse(req.params.id))));

export const criarFornecedor = asyncRoute(async (req, res) =>
    res.status(201).json(await repositorio.criarFornecedor(v.fornecedor.parse(req.body))));

export const atualizarFornecedor = asyncRoute(async (req, res) =>
    res.json(await repositorio.atualizarFornecedor(v.idParametro.parse(req.params.id), v.fornecedor.parse(req.body))));

export const arquivarFornecedor = asyncRoute(async (req, res) => {
    await repositorio.arquivarFornecedor(v.idParametro.parse(req.params.id));
    res.json({ mensagem: 'Fornecedor arquivado.' });
});
