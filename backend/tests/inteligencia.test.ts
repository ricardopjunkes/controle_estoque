import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const url = process.env.STOCKFLOW_TEST_DATABASE_URL;
if (!url || !/^\/stockflow_test_[a-z0-9_]+$/.test(new URL(url).pathname)) {
    throw new Error('Use uma base stockflow_test_* migrada para testar inteligência.');
}
process.env.DATABASE_URL = url;
process.env.NODE_ENV = 'test';
delete process.env.APP_ORIGIN;
process.env.STOCKFLOW_MCP_TOKEN = randomUUID();
process.env.STOCKFLOW_AI_MODEL = 'stub-teste';
process.env.STOCKFLOW_N8N_TOKEN = randomUUID();

const { prisma } = await import('../db.ts');
const { criarApp } = await import('../app.ts');
const { criarUsuario } = await import('../services/auth.ts');

test('MCP real sobre HTTP, permissões, evidências, cache e falha de LLM simulada', async t => {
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

    async function chamar(rota: string, body?: unknown, cookie?: string) {
        return fetch(base + rota, { method: body === undefined ? 'GET' : 'POST',
            headers: { 'content-type': 'application/json', ...(cookie && { cookie }) },
            body: body === undefined ? undefined : JSON.stringify(body)
        });
    }
    async function login(papel: 'operador' | 'gestor') {
        const email = papel + '.' + tag + '@example.test';
        await criarUsuario({ email, papel, senha });
        const r = await chamar('/auth/login', { email, senha });
        assert.equal(r.status, 200);
        return r.headers.get('set-cookie')!.split(';')[0];
    }
    const gestor = await login('gestor');
    const operador = await login('operador');
    const produto = await chamar('/produtos', { nome: tag, preco: '2', quantidade: 0, estoque_minimo: 6 }, gestor).then(r => r.json());
    assert.equal((await chamar('/inteligencia', { produto_id: produto.id }, operador)).status, 403);
    assert.equal((await chamar('/mcp', {})).status, 401);

    const endereco = new URL(base + '/mcp');
    const transporte = new StreamableHTTPClientTransport(endereco, {
        requestInit: { headers: { Authorization: 'Bearer ' + process.env.STOCKFLOW_MCP_TOKEN } }
    });
    const cliente = new Client({ name: 'stockflow-teste', version: '1.0.0' });
    try {
        await cliente.connect(transporte);
        assert.equal((await cliente.listTools()).tools.length, 5);
        const entradaInvalida = await cliente.callTool({ name: 'consultar_estoque', arguments: { produto_id: -1 } });
        assert.equal(entradaInvalida.isError, true);
        const estoque = await cliente.callTool({ name: 'consultar_estoque', arguments: { produto_id: produto.id } });
        assert.match(JSON.stringify(estoque.content), new RegExp(tag));
    } finally { await cliente.close(); }

    const fetchReal = globalThis.fetch;
    let chamadas = 0;
    t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
        if (input !== 'http://127.0.0.1:11434/api/chat') return fetchReal(input, init);
        chamadas++;
        if (process.env.STOCKFLOW_AI_MODEL === 'stub-falha') return new Response(null, { status: 503 });
        return Response.json({ message: { content: JSON.stringify({
            resumo: 'Produto sem saldo.', riscos: [{ descricao: 'Ruptura.', evidencias: [1, 4] }], verificacoes: []
        }) }, prompt_eval_count: 100, eval_count: 35 });
    });
    const executar = () => chamar('/inteligencia', { produto_id: produto.id }, gestor).then(r => r.json());
    const resposta = await executar();
    assert.equal(resposta.status, 'concluida');
    assert.equal(resposta.ferramentas.length, 5);
    assert.equal(resposta.ferramentas[3].dados.recomendacao.sugestao, 6);
    assert.equal(resposta.ferramentas[4].dados[0].demonstracao, true);
    assert.equal(resposta.entrada_tokens, 100);
    assert.equal((await executar()).entrada_tokens, null);
    assert.equal(chamadas, 1);
    const segundo = await chamar('/produtos', { nome: 'Automação ' + tag, preco: '2', quantidade: 0, estoque_minimo: 6 }, gestor);
    assert.equal(segundo.status, 201);
    process.env.STOCKFLOW_AI_AUTOMATICO = 'true';
    const automatico = async () => (await fetch(base + '/integracoes/n8n/analisar', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + process.env.STOCKFLOW_N8N_TOKEN },
        body: JSON.stringify({ execucao_id: tag })
    })).json();
    const agendada = await automatico();
    assert.equal(agendada.status, 'concluida');
    assert.equal((await automatico()).id, agendada.id);
    assert.equal(chamadas, 2);
    process.env.STOCKFLOW_AI_MODEL = 'stub-falha';
    assert.equal((await executar()).status, 'falhou');
    assert.equal((await chamar('/produtos', undefined, gestor)).status, 200);
});
