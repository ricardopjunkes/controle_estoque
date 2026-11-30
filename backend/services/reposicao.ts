import { prisma } from '../db.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { ErroHttp } from '../middlewares/http.ts';
import { carregarSinais } from '../repositories/reposicao.ts';
import { recomendar } from './recomendacao.ts';
import type { Recomendacao } from './recomendacao.ts';

function dados(rec: Recomendacao, origem: 'manual' | 'n8n') {
    return { produto_id: rec.produto_id, assinatura: rec.assinatura, quantidade: rec.sugestao, recomendacao: rec, origem };
}

export async function listarRecomendacoes() {
    const [sinais, existentes] = await prisma.$transaction([
        carregarSinais(prisma),
        prisma.reposicoes.findMany({ select: { produto_id: true, assinatura: true, status: true } })
    ], { isolationLevel: 'RepeatableRead' });
    const abertas = new Set(existentes.filter(item => ['pendente', 'aprovada'].includes(item.status)).map(item => item.produto_id));
    const repetidas = new Set(existentes.map(item => item.produto_id + ':' + item.assinatura));
    return sinais.flatMap(sinal => {
        const rec = recomendar(sinal);
        if (!rec) return [];
        return [{ ...rec, bloqueio: abertas.has(sinal.id) ? 'Solicitação em andamento.'
            : repetidas.has(sinal.id + ':' + rec.assinatura) ? 'Já solicitada com os mesmos sinais.' : null }];
    }).sort((a, b) => Number(b.risco) - Number(a.risco) || a.saldo - b.saldo || a.produto_id - b.produto_id);
}

export async function solicitar(produtoId: number, usuarioId: number) {
    return prisma.$transaction(async tx => {
        const [sinal] = await carregarSinais(tx, produtoId);
        if (!sinal) throw new ErroHttp(404, 'Produto ativo não encontrado.');
        const rec = recomendar(sinal);
        if (!rec) throw new ErroHttp(409, 'O produto não tem indicação de reposição neste momento.');
        return tx.reposicoes.create({ data: {
            ...dados(rec, 'manual'), reposicao_eventos: { create: { acao: 'solicitada', usuario_id: usuarioId } }
        } });
    });
}

export async function decidir(id: number, decisao: 'aprovada' | 'rejeitada', justificativa: string, usuarioId: number) {
    return prisma.$transaction(async tx => {
        const [pedido] = await tx.$queryRaw<{ status: string; produto_id: number }[]>`
            SELECT status, produto_id FROM reposicoes WHERE id = ${id} FOR UPDATE
        `;
        if (!pedido) throw new ErroHttp(404, 'Solicitação não encontrada.');
        if (pedido.status !== 'pendente') throw new ErroHttp(409, 'Esta solicitação já foi decidida.');
        if (decisao === 'aprovada') {
            const [sinal] = await carregarSinais(tx, pedido.produto_id);
            if (!sinal || !recomendar(sinal)) throw new ErroHttp(409, 'O produto já não tem indicação de reposição; rejeite a solicitação.');
        }
        return tx.reposicoes.update({
            where: { id }, data: {
                status: decisao,
                envio_status: decisao === 'aprovada' ? 'fila' : null,
                proxima_tentativa: decisao === 'aprovada' ? new Date() : null,
                reposicao_eventos: { create: { acao: decisao, justificativa, usuario_id: usuarioId } }
            }
        });
    });
}

export async function reenfileirar(id: number, justificativa: string, usuarioId: number) {
    return prisma.$transaction(async tx => {
        const resultado = await tx.reposicoes.updateMany({
            where: { id, status: 'aprovada', envio_status: 'falhou' },
            data: { envio_status: 'fila', proxima_tentativa: new Date() }
        });
        if (!resultado.count) throw new ErroHttp(409, 'O envio não está em falha confirmada.');
        await tx.reposicao_eventos.create({ data: { reposicao_id: id, acao: 'reenfileirada', justificativa, usuario_id: usuarioId } });
    });
}

export async function conciliarEnvio(id: number, entregue: boolean, justificativa: string, usuarioId: number) {
    return prisma.$transaction(async tx => {
        const resultado = await tx.reposicoes.updateMany({
            where: { id, status: 'aprovada', envio_status: 'incerto' },
            data: { status: entregue ? 'encaminhada' : 'aprovada', envio_status: entregue ? 'enviado' : 'fila',
                proxima_tentativa: entregue ? null : new Date() }
        });
        if (!resultado.count) throw new ErroHttp(409, 'O envio não está em situação incerta.');
        await tx.reposicao_eventos.create({ data: {
            reposicao_id: id, acao: entregue ? 'envio_confirmado' : 'nao_envio_confirmado', justificativa, usuario_id: usuarioId
        } });
    });
}

export async function monitorar(execucaoId: string) {
    const chave = 'monitor:' + execucaoId;
    const agora = new Date();
    await prisma.automacao_execucoes.updateMany({
        where: { tipo: 'monitor', status: 'em_execucao', iniciada_em: { lt: new Date(agora.getTime() - 600000) } },
        data: { status: 'falhou', detalhe: 'Monitoramento interrompido.', finalizada_em: agora }
    });
    const reserva = await prisma.automacao_execucoes.createMany({
        data: { chave, tipo: 'monitor', status: 'em_execucao' }, skipDuplicates: true
    });
    if (!reserva.count) return prisma.automacao_execucoes.findUniqueOrThrow({ where: { chave } });

    try {
        return await prisma.$transaction(async tx => {
            const sinais = await carregarSinais(tx);
            const recomendacoes = sinais.map(recomendar).filter(rec => rec !== null);
            let registrados = 0;
            for (let i = 0; i < recomendacoes.length; i += 250) {
                const novos = await tx.reposicoes.createManyAndReturn({
                    data: recomendacoes.slice(i, i + 250).map(rec => dados(rec, 'n8n')),
                    skipDuplicates: true, select: { id: true }
                });
                if (!novos.length) continue;
                registrados += novos.length;
                await tx.reposicao_eventos.createMany({
                    data: novos.map(({ id }) => ({ reposicao_id: id, acao: 'solicitada', justificativa: 'Monitoramento n8n.' }))
                });
            }
            return tx.automacao_execucoes.update({
                where: { chave }, data: { registrados, status: 'concluida', finalizada_em: new Date() }
            });
        }, { timeout: 30000 });
    } catch (erro) {
        await prisma.automacao_execucoes.update({
            where: { chave }, data: { status: 'falhou', detalhe: 'Falha ao calcular ou gravar o monitoramento.', finalizada_em: new Date() }
        });
        throw erro;
    }
}

async function marcarIncerta(tx: Prisma.TransactionClient, reposicaoId: number, instante: Date, detalhe: string) {
    await tx.automacao_execucoes.updateMany({
        where: { reposicao_id: reposicaoId, tipo: 'email', status: 'em_execucao' },
        data: { status: 'incerta', detalhe, finalizada_em: instante }
    });
    await tx.reposicoes.update({ where: { id: reposicaoId }, data: { envio_status: 'incerto', lease_ate: null } });
}

export async function reservarEmail(execucaoId: string) {
    const chave = 'email:' + execucaoId;
    return prisma.$transaction(async tx => {
        // A mesma execução do n8n jamais recebe duas permissões de envio.
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${chave}, 0))`;
        const agora = new Date();
        const vencidos = await tx.$queryRaw<{ id: number }[]>`
            SELECT id FROM reposicoes WHERE envio_status = 'processando' AND lease_ate <= ${agora}
            ORDER BY lease_ate LIMIT 100 FOR UPDATE SKIP LOCKED
        `;
        for (const item of vencidos) await marcarIncerta(tx, item.id, agora, 'Reserva expirou sem confirmação de entrega.');
        if (await tx.automacao_execucoes.findUnique({ where: { chave }, select: { id: true } })) return { trabalho: null };

        const [pedido] = await tx.$queryRaw<{ id: number }[]>`
            SELECT id FROM reposicoes WHERE status = 'aprovada' AND envio_status = 'fila'
                AND proxima_tentativa <= ${agora}
            ORDER BY proxima_tentativa, id LIMIT 1 FOR UPDATE SKIP LOCKED
        `;
        if (!pedido) return { trabalho: null };
        const atualizado = await tx.reposicoes.update({
            where: { id: pedido.id }, data: {
                envio_status: 'processando', lease_ate: new Date(agora.getTime() + 300000),
                proxima_tentativa: null, tentativas: { increment: 1 }
            },
            include: { produtos: { select: { nome: true, sku: true } } }
        });
        await tx.automacao_execucoes.create({ data: {
            chave, tipo: 'email', reposicao_id: pedido.id, status: 'em_execucao'
        } });
        return { trabalho: { id: pedido.id, sku: atualizado.produtos.sku, produto: atualizado.produtos.nome,
            quantidade: atualizado.quantidade, referencia: 'SF-' + pedido.id } };
    });
}

export async function finalizarEmail(execucaoId: string, resultado: 'sucesso' | 'falha_confirmada' | 'entrega_incerta') {
    const chave = 'email:' + execucaoId;
    return prisma.$transaction(async tx => {
        const inicial = await tx.automacao_execucoes.findUnique({ where: { chave } });
        if (!inicial?.reposicao_id) throw new ErroHttp(404, 'Execução de envio não encontrada.');
        const [pedido] = await tx.$queryRaw<{ id: number; status: string; envio_status: string; lease_ate: Date; tentativas: number }[]>`
            SELECT id, status, envio_status, lease_ate, tentativas FROM reposicoes
            WHERE id = ${inicial.reposicao_id} FOR UPDATE
        `;
        const execucao = await tx.automacao_execucoes.findUniqueOrThrow({ where: { chave } });
        if (execucao.status !== 'em_execucao') return execucao;
        const agora = new Date();
        if (pedido.status !== 'aprovada' || pedido.envio_status !== 'processando') {
            throw new ErroHttp(409, 'A solicitação não está reservada para envio.');
        }
        if (resultado === 'entrega_incerta' || pedido.lease_ate <= agora) {
            await marcarIncerta(tx, pedido.id, agora, 'O SMTP pode ter aceitado o e-mail. Confirme antes de reenviar.');
            return tx.automacao_execucoes.findUniqueOrThrow({ where: { chave } });
        }
        const enviado = resultado === 'sucesso';
        const atraso = enviado ? undefined : [60000, 300000][pedido.tentativas - 1];
        await tx.reposicoes.update({ where: { id: pedido.id }, data: {
            status: enviado ? 'encaminhada' : 'aprovada',
            envio_status: enviado ? 'enviado' : atraso ? 'fila' : 'falhou',
            lease_ate: null,
            proxima_tentativa: atraso ? new Date(agora.getTime() + atraso) : null,
            ...(enviado ? { reposicao_eventos: { create: { acao: 'encaminhada', justificativa: 'Notificação SMTP de teste aceita.' } } } : {})
        } });
        return tx.automacao_execucoes.update({ where: { chave }, data: {
            status: enviado ? 'concluida' : 'falhou',
            detalhe: enviado ? 'Notificação SMTP de teste aceita.' : 'Conexão SMTP recusada ou destino não resolvido.',
            finalizada_em: agora
        } });
    });
}
