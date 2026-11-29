import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { prisma } from '../db.ts';
import { ErroHttp } from '../middlewares/http.ts';
import { buscarParaLogin, gravarSessao, inserirUsuario, usuarioPublico } from '../repositories/usuarios.ts';
import type { NovoUsuario } from '../validation.ts';
import type { Papel } from '../generated/prisma/client.ts';

const duracao = 8 * 60 * 60 * 1000;
const custo = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
let hashesEmCurso = 0;

async function derivar(senha: string, sal: Buffer) {
    if (hashesEmCurso >= 4) throw new ErroHttp(429, 'Tente novamente em instantes.');
    hashesEmCurso++;
    try {
        return await new Promise<Buffer>((resolve, reject) => {
            scrypt(senha, sal, 64, custo, (erro, hash) => erro ? reject(erro) : resolve(hash));
        });
    } finally {
        hashesEmCurso--;
    }
}

export async function criarUsuario({ email, senha, papel }: NovoUsuario) {
    const sal = randomBytes(16);
    const hash = await derivar(senha, sal);
    return inserirUsuario(email, `scrypt-v1:${sal.toString('hex')}:${hash.toString('hex')}`, papel);
}

export function hashToken(token?: string) {
    if (token && /^[a-f0-9]{64}$/.test(token)) {
        return createHash('sha256').update(token).digest('hex');
    }
}

export async function login(email: string, senha: string, anterior?: string) {
    const usuario = await buscarParaLogin(email);
    const partes = usuario?.senha_hash.match(/^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{128})$/);
    const hash = await derivar(senha, partes ? Buffer.from(partes[1], 'hex') : Buffer.alloc(16));
    const esperado = partes ? Buffer.from(partes[2], 'hex') : Buffer.alloc(64);
    if (!timingSafeEqual(hash, esperado) || !usuario || !partes) {
        throw new ErroHttp(401, 'E-mail ou senha inválidos.');
    }

    const token = randomBytes(32).toString('hex');
    const expiraEm = new Date(Date.now() + duracao);
    await gravarSessao(usuario.id, hashToken(token)!, expiraEm, hashToken(anterior));
    return { token, expiraEm, usuario: { id: usuario.id, email: usuario.email, papel: usuario.papel } };
}

export async function alterarPapel(ator: number, alvo: number, papel: Papel) {
    if (ator === alvo) throw new ErroHttp(409, 'Você não pode alterar seu próprio papel.');
    return prisma.$transaction(async tx => {
        // Serializa mudanças de papel e verifica o administrador após obter o bloqueio.
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(41509271)`;
        const administrador = await tx.usuarios.findUnique({ where: { id: ator }, select: { papel: true } });
        if (administrador?.papel !== 'administrador') throw new ErroHttp(403, 'Acesso negado.');
        const usuario = await tx.usuarios.findUniqueOrThrow({ where: { id: alvo }, select: usuarioPublico });
        if (usuario.papel === papel) return usuario;
        const resultado = await tx.usuarios.update({ where: { id: alvo }, data: { papel }, select: usuarioPublico });
        await tx.sessoes.deleteMany({ where: { usuario_id: alvo } });
        return resultado;
    });
}
