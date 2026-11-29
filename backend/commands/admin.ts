import { prisma } from '../db.ts';
import { criarUsuario } from '../services/auth.ts';
import { novoUsuario } from '../validation.ts';

try {
    const usuario = novoUsuario.parse({
        email: process.env.STOCKFLOW_ADMIN_EMAIL,
        senha: process.env.STOCKFLOW_ADMIN_PASSWORD,
        papel: 'administrador'
    });
    await criarUsuario(usuario);
    console.log('Administrador criado.');
} catch (erro) {
    console.error('Falha ao criar administrador. Confira o banco e as variáveis STOCKFLOW_ADMIN_*.',
        erro instanceof Error ? erro.name : '');
    process.exitCode = 1;
} finally {
    await prisma.$disconnect();
}
