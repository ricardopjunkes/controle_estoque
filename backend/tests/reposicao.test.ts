import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';

const url = process.env.STOCKFLOW_TEST_DATABASE_URL;
if (!url || !/^\/stockflow_test_[a-z0-9_]+$/.test(new URL(url).pathname)) {
    throw new Error('Use a URL de um banco stockflow_test_* isolado e migrado.');
}
process.env.DATABASE_URL = url;
process.env.NODE_ENV = 'test';
process.env.STOCKFLOW_N8N_TOKEN = randomUUID();
delete process.env.APP_ORIGIN;

const { prisma } = await import('../db.ts');
const { criarApp } = await import('../app.ts');
const { criarUsuario } = await import('../services/auth.ts');

test('reposição, aprovação e entrega idempotente em PostgreSQL isolado', async t => {
    const server = criarApp().listen(0, '127.0.0.1');
    t.after(async () => {
        await new Promise<void>(resolve => server.close(() => resolve()));
        await prisma.$disconnect();
    });
    await once(server, 'listening');
    const [banco] = await prisma.$queryRaw<{ nome: string }[]>`SELECT current_database() AS nome`;
    assert.equal('/' + banco.nome, new URL(url).pathname);
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const base = 'http://127.0.0.1:' + address.port + '/api';
    const tag = randomUUID();
    const senha = randomUUID();
    const token = 'Bearer ' + process.env.STOCKFLOW_N8N_TOKEN;
    async function chamar(metodo: string, rota: string, body?: unknown, headers: Record<string, string> = {}) {
        const resp = await fetch(base + rota, {
            method: metodo, headers: { 'content-type': 'application/json', ...headers },
            body: body === undefined ? undefined : JSON.stringify(body)
        });
        const data = resp.status === 204 ? undefined : await resp.json();
        return { resp, data };
    }
    async function login(papel: 'gestor' | 'operador') {
        const email = papel + '.' + tag + '@example.test';
        await criarUsuario({ email, papel, senha });
        const { resp } = await chamar('POST', '/auth/login', { email, senha });
        assert.equal(resp.status, 200);
        return { cookie: resp.headers.get('set-cookie')!.split(';')[0] };
    }
    const gestor = await login('gestor');
    const operador = await login('operador');
    const integracao = await chamar('POST', '/integracoes/n8n/monitorar', { execucao_id: tag });
    assert.equal(integracao.resp.status, 401);
    assert.equal((await chamar('GET', '/automacoes', undefined, operador)).resp.status, 403);
    const auth = { authorization: token };
    const n8n = (rota: string, execucao_id: string, resultado?: string) =>
        chamar('POST', '/integracoes/n8n/' + rota, { execucao_id, ...(resultado && { resultado }) }, auth);

    async function criarProduto(sufixo: string) {
        const { resp, data } = await chamar('POST', '/produtos',
            { nome: tag + sufixo, preco: '1.00', quantidade: 0, estoque_minimo: 5 }, gestor);
        assert.equal(resp.status, 201);
        return data.id as number;
    }

    const produto = await criarProduto(' manual');
    const repetidas = await Promise.all([0, 1].map(() => chamar('POST', '/reposicoes', { produto_id: produto }, operador)));
    assert.deepEqual(repetidas.map(item => item.resp.status).sort(), [201, 409]);
    const pedido = repetidas.find(item => item.resp.status === 201)!.data;
    assert.equal(pedido.quantidade, 5);
    assert.equal((await n8n('reservar-email', tag + ':sem-aprovacao')).data.trabalho, null);
    const decidir = (id: number, permissao: Record<string, string>, decisao: string) =>
        chamar('PATCH', '/reposicoes/' + id + '/decisao', { decisao, justificativa: 'Decisão de teste' }, permissao);
    assert.equal((await decidir(pedido.id, operador, 'aprovada')).resp.status, 403);
    assert.equal((await decidir(pedido.id, gestor, 'aprovada')).resp.status, 200);
    assert.equal((await decidir(pedido.id, gestor, 'rejeitada')).resp.status, 409);

    const primeira = tag + ':1';
    const reservas = await Promise.all([n8n('reservar-email', primeira), n8n('reservar-email', primeira)]);
    assert.equal(reservas.filter(item => item.data.trabalho?.id === pedido.id).length, 1);
    const falha = await n8n('finalizar-email', primeira, 'falha_confirmada');
    assert.equal(falha.data.status, 'falhou');
    assert.equal((await n8n('finalizar-email', primeira, 'sucesso')).data.status, 'falhou');
    assert.equal((await n8n('reservar-email', tag + ':cedo')).data.trabalho, null);
    await prisma.reposicoes.update({ where: { id: pedido.id }, data: { proxima_tentativa: new Date(0) } });
    const segunda = tag + ':2';
    assert.equal((await n8n('reservar-email', segunda)).data.trabalho.id, pedido.id);
    const envio = await n8n('finalizar-email', segunda, 'sucesso');
    assert.equal(envio.data.status, 'concluida');
    assert.equal((await n8n('finalizar-email', segunda, 'sucesso')).data.id, envio.data.id);
    assert.equal((await prisma.reposicoes.findUniqueOrThrow({ where: { id: pedido.id } })).status, 'encaminhada');

    const monitorado = await criarProduto(' monitorado');
    const scan = await n8n('monitorar', tag + ':monitor');
    assert.equal(scan.resp.status, 200);
    assert.ok(scan.data.registrados > 0);
    assert.equal((await n8n('monitorar', tag + ':monitor')).data.id, scan.data.id);
    assert.equal((await n8n('monitorar', tag + ':novo-monitor')).data.registrados, 0);
    const auto = await prisma.reposicoes.findFirstOrThrow({ where: { produto_id: monitorado } });
    assert.equal(auto.origem, 'n8n');
    assert.equal((await decidir(auto.id, gestor, 'rejeitada')).resp.status, 200);
    assert.equal((await chamar('POST', '/reposicoes', { produto_id: monitorado }, operador)).resp.status, 409);

    const outroProduto = await criarProduto(' incerto');
    const outro = (await chamar('POST', '/reposicoes', { produto_id: outroProduto }, operador)).data;
    await decidir(outro.id, gestor, 'aprovada');
    const incerto = tag + ':incerto';
    assert.equal((await n8n('reservar-email', incerto)).data.trabalho.id, outro.id);
    await prisma.reposicoes.update({ where: { id: outro.id }, data: { lease_ate: new Date(0) } });
    assert.equal((await n8n('reservar-email', tag + ':expirado')).data.trabalho, null);
    assert.equal((await n8n('finalizar-email', incerto, 'sucesso')).data.status, 'incerta');
    assert.equal((await chamar('POST', '/reposicoes/' + outro.id + '/reenfileirar', { justificativa: 'Teste' }, gestor)).resp.status, 409);
    const acao = '/reposicoes/' + outro.id + '/conciliar-envio';
    const conferencia = { entregue: true, justificativa: 'Conferência do SMTP de teste' };
    assert.equal((await chamar('POST', acao, conferencia, operador)).resp.status, 403);
    assert.equal((await chamar('POST', acao, conferencia, gestor)).resp.status, 204);
    const historico = await chamar('GET', '/automacoes', undefined, gestor);
    assert.ok(historico.data.dados.some((item: { status: string }) => item.status === 'incerta'));
});
