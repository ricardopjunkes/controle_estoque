import { prisma } from '../db.ts';
import type { Papel } from '../generated/prisma/client.ts';
import { intervalo, pagina } from '../validation.ts';
import type { Paginacao } from '../validation.ts';

export const usuarioPublico = { id: true, email: true, papel: true } as const;

export function inserirUsuario(email: string, senhaHash: string, papel: Papel) {
    return prisma.usuarios.create({
        data: { email, senha_hash: senhaHash, papel }, select: usuarioPublico
    });
}

export function buscarParaLogin(email: string) {
    return prisma.usuarios.findUnique({ where: { email }, select: { ...usuarioPublico, senha_hash: true } });
}

export async function buscarSessao(tokenHash: string) {
    const sessao = await prisma.sessoes.findUnique({
        where: { token_hash: tokenHash, expira_em: { gt: new Date() } },
        select: { usuarios: { select: usuarioPublico } }
    });
    return sessao?.usuarios;
}

export async function gravarSessao(usuarioId: number, tokenHash: string, expiraEm: Date, anterior?: string) {
    await prisma.$transaction([
        prisma.sessoes.deleteMany({
            where: { OR: [{ expira_em: { lte: new Date() } }, ...(anterior ? [{ token_hash: anterior }] : [])] }
        }),
        prisma.sessoes.create({ data: { token_hash: tokenHash, usuario_id: usuarioId, expira_em: expiraEm } })
    ]);
}

export function apagarSessao(tokenHash: string) {
    return prisma.sessoes.deleteMany({ where: { token_hash: tokenHash } });
}

export async function listar(filtros: Paginacao) {
    const where = filtros.busca ? { email: { contains: filtros.busca, mode: 'insensitive' as const } } : {};
    const [dados, total] = await prisma.$transaction([
        prisma.usuarios.findMany({ where, ...intervalo(filtros), orderBy: { email: 'asc' }, select: usuarioPublico }),
        prisma.usuarios.count({ where })
    ], { isolationLevel: 'RepeatableRead' });
    return pagina(dados, total, filtros);
}
