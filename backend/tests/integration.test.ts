import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';

const url = process.env.STOCKFLOW_TEST_DATABASE_URL;
if (!url || !/^\/stockflow_test_[a-z0-9_]+$/.test(new URL(url).pathname)) {
    throw new Error('Configure STOCKFLOW_TEST_DATABASE_URL para um banco isolado stockflow_test_* já migrado.');
}
process.env.DATABASE_URL = url;
process.env.NODE_ENV = 'test';
delete process.env.APP_ORIGIN;

const { prisma } = await import('../db.ts');
const { criarApp } = await import('../app.ts');
const { criarUsuario, hashToken } = await import('../services/auth.ts');
const { movimentar } = await import('../services/estoque.ts');

test('API StockFlow em PostgreSQL isolado', async t => {
    const servidor = criarApp().listen(0, '127.0.0.1');
    t.after(async () => {
        await new Promise<void>((resolve, reject) => servidor.close(erro => erro ? reject(erro) : resolve()));
        await prisma.$disconnect();
    });
    await once(servidor, 'listening');
    const [banco] = await prisma.$queryRaw<{ nome: string }[]>`SELECT current_database() AS nome`;
    assert.equal('/' + banco.nome, new URL(url).pathname);
    const endereco = servidor.address();
    assert.ok(endereco && typeof endereco === 'object');
    const base = 'http://127.0.0.1:' + endereco.port;
    const tag = randomUUID();
    const senha = randomUUID();
    const email = (papel: string) => `${papel}.${tag}@example.test`;

    async function chamar(metodo: string, caminho: string, status: number, opcoes: {
        cookie?: string; corpo?: unknown; origem?: string
    } = {}) {
        const headers: Record<string, string> = {};
        if (opcoes.cookie) headers.cookie = opcoes.cookie;
        if (opcoes.origem) headers.origin = opcoes.origem;
        if (opcoes.corpo !== undefined) headers['content-type'] = 'application/json';
        const resposta = await fetch(base + caminho, {
            method: metodo, headers, body: opcoes.corpo === undefined ? undefined : JSON.stringify(opcoes.corpo)
        });
        const texto = await resposta.text();
        assert.equal(resposta.status, status, `${metodo} ${caminho}: ${texto}`);
        return {
            headers: resposta.headers,
            dados: texto && resposta.headers.get('content-type')?.includes('json') ? JSON.parse(texto) : texto
        };
    }

    async function entrar(papel: string) {
        const { dados, headers } = await chamar('POST', '/auth/login', 200, { corpo: { email: email(papel), senha } });
        assert.equal(dados.papel, papel);
        assert.equal(dados.senha_hash, undefined);
        assert.equal(dados.token, undefined);
        const cookie = headers.get('set-cookie');
        assert.match(cookie ?? '', /; HttpOnly; SameSite=Strict/);
        return cookie!.split(';')[0];
    }

    let admin = '';
    let gestor = '';
    let operador = '';
    let categoriaId = 0;
    let fornecedorId = 0;
    let produtoId = 0;
    const sku = tag.toUpperCase();

    await t.test('autenticação, credencial inválida, origem e papéis', async () => {
        await chamar('GET', '/health', 200);
        await chamar('GET', '/api/produtos', 401);
        for (const rota of ['/produtos', '/categorias', '/fornecedores', '/movimentacoes', '/relatorios/resumo']) {
            await chamar('GET', rota, 401);
        }
        await criarUsuario({ email: email('administrador'), senha, papel: 'administrador' });
        const conta = await prisma.usuarios.findUniqueOrThrow({ where: { email: email('administrador') } });
        assert.match(conta.senha_hash, /^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{128}$/);
        assert.ok(!conta.senha_hash.includes(senha));
        const falha = await chamar('POST', '/auth/login', 401, { corpo: { email: email('administrador'), senha: 'incorreta' } });
        const desconhecido = await chamar('POST', '/auth/login', 401, { corpo: { email: email('desconhecido'), senha: 'incorreta' } });
        assert.deepEqual(falha.dados, desconhecido.dados);
        await chamar('POST', '/auth/login', 403, { origem: 'https://outra-origem.example', corpo: { email: conta.email, senha } });
        admin = await entrar('administrador');
        for (const papel of ['gestor', 'operador']) {
            await chamar('POST', '/usuarios', 201, { cookie: admin, corpo: { email: email(papel), senha, papel } });
        }
        gestor = await entrar('gestor');
        operador = await entrar('operador');
        const { dados } = await chamar('GET', '/auth/sessao', 200, { cookie: operador });
        assert.equal(dados.papel, 'operador');
        const token = operador.slice(operador.indexOf('=') + 1);
        assert.ok(await prisma.sessoes.findUnique({ where: { token_hash: hashToken(token)! } }));
        assert.equal(await prisma.sessoes.findUnique({ where: { token_hash: token } }), null);
        await chamar('POST', '/usuarios', 403, { cookie: gestor, corpo: {} });
        await chamar('POST', '/produtos', 403, { cookie: operador, corpo: {} });
        await chamar('POST', '/fornecedores', 403, { cookie: operador, corpo: {} });
        await chamar('GET', '/relatorios/conciliacao/1', 403, { cookie: operador });
    });

    await t.test('catálogo e fornecedores, filtros, SKU e saldo inicial', async () => {
        const { dados: categoria } = await chamar('POST', '/categorias', 201, { cookie: gestor, corpo: { nome: tag } });
        categoriaId = categoria.id;
        await chamar('PUT', '/categorias/' + categoriaId, 200, { cookie: gestor, corpo: { nome: 'Categoria ' + tag } });
        const { dados: fornecedor } = await chamar('POST', '/fornecedores', 201, {
            cookie: gestor, corpo: { nome: tag, prazo_entrega_dias: 7 }
        });
        fornecedorId = fornecedor.id;
        const alterado = { nome: tag, prazo_entrega_dias: 9 };
        await chamar('PUT', '/fornecedores/' + fornecedorId, 200, { cookie: gestor, corpo: alterado });
        const detalhe = await chamar('GET', '/fornecedores/' + fornecedorId, 200, { cookie: operador });
        assert.equal(detalhe.dados.prazo_entrega_dias, 9);
        const fornecedorFiltrado = await chamar('GET', '/fornecedores?busca=' + tag, 200, { cookie: gestor });
        assert.equal(fornecedorFiltrado.dados.paginacao.total, 1);

        const produto = { nome: tag, sku: tag, preco: 2.5, quantidade: 5, estoque_minimo: 6, categoria_id: categoriaId, fornecedor_id: fornecedorId };
        const { dados } = await chamar('POST', '/produtos', 201, { cookie: gestor, corpo: produto });
        produtoId = dados.id;
        assert.equal(dados.sku, sku);
        assert.equal(dados.categoria_id, categoriaId);
        const caminho = '/produtos/' + produtoId;
        await chamar('GET', caminho, 200, { cookie: operador });
        await chamar('GET', '/produtos/0', 400, { cookie: operador });
        await chamar('GET', '/produtos/2147483647', 404, { cookie: operador });
        await chamar('POST', '/produtos', 409, { cookie: gestor, corpo: { ...produto, nome: 'SKU duplicado ' + tag } });
        await chamar('PUT', caminho, 400, { cookie: gestor, corpo: produto });
        await chamar('PUT', caminho, 200, { cookie: gestor, corpo: { nome: tag, preco: 3 } });
        const filtrado = await chamar('GET', `/produtos?busca=${sku}&categoria_id=${categoriaId}&fornecedor_id=${fornecedorId}&limite=1`, 200, { cookie: operador });
        assert.equal(filtrado.dados.paginacao.total, 1);
        assert.equal(filtrado.dados.dados[0].id, produtoId);
        const segundaPagina = await chamar('GET', `/produtos?busca=${sku}&limite=1&pagina=2`, 200, { cookie: operador });
        assert.deepEqual(segundaPagina.dados.dados, []);
        const baixos = await chamar('GET', '/relatorios/estoque-baixo?busca=' + tag, 200, { cookie: operador });
        assert.equal(baixos.dados.dados[0].estoque_minimo, 6);
        await chamar('GET', '/relatorios/estoque?busca=' + tag, 200, { cookie: operador });
        await chamar('GET', '/relatorios/resumo', 200, { cookie: operador });
        const dashboard = await chamar('GET', '/api/relatorios/dashboard?dias=7', 200, { cookie: operador });
        assert.equal(dashboard.dados.serie.length, 7);
        assert.equal(dashboard.dados.indicadores.regular + dashboard.dados.indicadores.baixo
            + dashboard.dados.indicadores.zerado, Number(dashboard.dados.indicadores.total_produtos));
        const movimentos = await chamar('GET', '/movimentacoes?tipo=saldo_inicial&produto_id=' + produtoId, 200, { cookie: operador });
        assert.equal(movimentos.dados.dados[0].variacao, 5);
        assert.ok(movimentos.dados.dados[0].usuario_id);
        const abertura = await chamar('POST', '/produtos', 201, {
            cookie: gestor, corpo: { nome: 'Saldo zero ' + tag, preco: 1 }
        });
        const zero = await prisma.movimentacoes.findFirstOrThrow({ where: { produto_id: abertura.dados.id } });
        assert.deepEqual([zero.tipo, zero.variacao, zero.saldo_apos], ['saldo_inicial', 0, 0]);
    });

    await t.test('saídas concorrentes, ajuste, rollback e conciliação', async () => {
        const corpo = { produto_id: produtoId, tipo: 'saida', quantidade: 4 };
        const opcoes = { method: 'POST', headers: { cookie: operador, 'content-type': 'application/json' }, body: JSON.stringify(corpo) };
        const resultados = await Promise.all([fetch(base + '/movimentacoes', opcoes), fetch(base + '/movimentacoes', opcoes)]);
        assert.deepEqual(resultados.map(r => r.status).sort(), [201, 409]);
        await Promise.all(resultados.map(r => r.arrayBuffer()));
        const operadorId = (await prisma.usuarios.findUniqueOrThrow({ where: { email: email('operador') } })).id;
        await assert.rejects(movimentar({ ...corpo, tipo: 'entrada', quantidade: 20 }, 2147483647), { code: 'P2003' });
        assert.equal((await prisma.produtos.findUniqueOrThrow({ where: { id: produtoId } })).quantidade, 1);
        assert.equal(await prisma.movimentacoes.count({ where: { produto_id: produtoId } }), 2);

        const ajuste = { produto_id: produtoId, tipo: 'ajuste', quantidade: 0, motivo: 'Contagem física' };
        await chamar('POST', '/movimentacoes', 403, { cookie: operador, corpo: ajuste });
        await chamar('POST', '/movimentacoes', 400, { cookie: gestor, corpo: { ...ajuste, motivo: '' } });
        await chamar('POST', '/movimentacoes', 201, { cookie: gestor, corpo: ajuste });
        const { dados } = await chamar('POST', '/movimentacoes', 201, { cookie: operador, corpo: { ...corpo, tipo: 'entrada', quantidade: 3 } });
        assert.equal(dados.movimentacao.usuario_id, operadorId);
        const dia = dados.movimentacao.data_movimentacao.slice(0, 10);
        const periodo = await chamar('GET', `/movimentacoes?produto_id=${produtoId}&tipo=entrada&de=${dia}&ate=${dia}`, 200, { cookie: gestor });
        assert.equal(periodo.dados.paginacao.total, 1);
        const conciliacao = await chamar('GET', '/relatorios/conciliacao/' + produtoId, 200, { cookie: gestor });
        assert.deepEqual(conciliacao.dados, { produto_id: produtoId, saldo_atual: 3, saldo_registrado: '3', conciliado: true });
        await assert.rejects(prisma.produtos.update({ where: { id: produtoId }, data: { quantidade: -1 } }));
    });

    await t.test('arquivamento preserva o histórico e o logout revoga a sessão', async () => {
        await chamar('DELETE', '/categorias/' + categoriaId, 409, { cookie: gestor });
        await chamar('DELETE', '/fornecedores/' + fornecedorId, 200, { cookie: gestor });
        const arquivados = await chamar('GET', '/fornecedores?estado=arquivados&busca=' + tag, 200, { cookie: gestor });
        assert.equal(arquivados.dados.dados[0].id, fornecedorId);
        await chamar('POST', '/produtos', 400, { cookie: gestor, corpo: { nome: 'Vínculo ' + tag, preco: 1, fornecedor_id: fornecedorId } });
        await chamar('DELETE', '/produtos/' + produtoId, 200, { cookie: gestor });
        const lista = await chamar('GET', `/produtos?busca=${tag}&categoria_id=${categoriaId}`, 200, { cookie: gestor });
        assert.equal(lista.dados.paginacao.total, 0);
        const arquivo = await chamar('GET', '/produtos?estado=arquivados&busca=' + tag, 200, { cookie: gestor });
        assert.equal(arquivo.dados.dados[0].id, produtoId);
        await chamar('POST', '/movimentacoes', 409, { cookie: operador, corpo: { produto_id: produtoId, tipo: 'entrada', quantidade: 1 } });
        const historico = await chamar('GET', '/movimentacoes?produto_id=' + produtoId, 200, { cookie: gestor });
        assert.equal(historico.dados.paginacao.total, 4);
        await chamar('POST', '/auth/logout', 204, { cookie: operador, corpo: {} });
        await chamar('GET', '/auth/sessao', 401, { cookie: operador });
        await prisma.sessoes.update({ where: { token_hash: hashToken(gestor.split('=')[1])! }, data: { expira_em: new Date(0) } });
        await chamar('GET', '/auth/sessao', 401, { cookie: gestor });
        const extraEmail = email('teste-papel');
        const conta = await chamar('POST', '/api/usuarios', 201, { cookie: admin, corpo: { email: extraEmail, senha, papel: 'operador' } });
        const sessao = await chamar('POST', '/api/auth/login', 200, { corpo: { email: extraEmail, senha } });
        const cookie = sessao.headers.get('set-cookie')!.split(';')[0];
        await chamar('GET', '/api/usuarios', 403, { cookie });
        const usuarios = await chamar('GET', '/api/usuarios?busca=' + encodeURIComponent(extraEmail), 200, { cookie: admin });
        assert.equal(usuarios.dados.dados[0].senha_hash, undefined);
        const editado = await chamar('PATCH', '/api/usuarios/' + conta.dados.id + '/papel', 200, { cookie: admin, corpo: { papel: 'gestor' } });
        assert.equal(editado.dados.papel, 'gestor');
        await chamar('GET', '/api/auth/sessao', 401, { cookie });
        for (let i = 0; i < 4; i++) {
            await chamar('POST', '/auth/login', 401, { corpo: { email: email('operador'), senha: 'incorreta' } });
        }
        const bloqueio = await chamar('POST', '/auth/login', 429, { corpo: { email: email('operador'), senha } });
        assert.ok(bloqueio.headers.get('retry-after'));
    });
});
