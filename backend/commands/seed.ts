import { prisma } from '../db.ts';

const catalogo = [
    { categoria: '[Demo] Escritório', produto: '[Demo] Caderno A5', sku: 'DEMO-CADERNO', preco: '12.50', entrada: 30, saida: 6 },
    { categoria: '[Demo] Escritório', produto: '[Demo] Marcador azul', sku: 'DEMO-MARCADOR', preco: '4.90', entrada: 10, saida: 7 },
    { categoria: '[Demo] Embalagens', produto: '[Demo] Caixa pequena', sku: 'DEMO-CAIXA', preco: '3.20', entrada: 50, saida: 12 },
];

try {
    await prisma.$transaction(async tx => {
        const fornecedor = await tx.fornecedores.upsert({
            where: { nome: '[Demo] Distribuidora Exemplo' }, update: {},
            create: { nome: '[Demo] Distribuidora Exemplo', prazo_entrega_dias: 7 }
        });
        for (const item of catalogo) {
            const categoria = await tx.categorias.upsert({
                where: { nome: item.categoria }, update: {}, create: { nome: item.categoria }
            });
            const { count } = await tx.produtos.createMany({
                data: {
                    nome: item.produto, sku: item.sku, preco: item.preco,
                    quantidade: item.entrada - item.saida, categoria_id: categoria.id, fornecedor_id: fornecedor.id
                },
                skipDuplicates: true
            });
            if (!count) continue;
            const produto = await tx.produtos.findUniqueOrThrow({ where: { sku: item.sku } });
            await tx.movimentacoes.createMany({ data: [
                { produto_id: produto.id, tipo: 'saldo_inicial', quantidade: 0, variacao: 0, saldo_apos: 0, motivo: 'Seed de demonstração' },
                { produto_id: produto.id, tipo: 'entrada', quantidade: item.entrada, variacao: item.entrada, saldo_apos: item.entrada },
                { produto_id: produto.id, tipo: 'saida', quantidade: item.saida, variacao: -item.saida, saldo_apos: produto.quantidade }
            ] });
        }
    });
    console.log('Seed de demonstração concluído.');
} catch (erro) {
    console.error('Falha no seed.', erro instanceof Error ? erro.name : '');
    process.exitCode = 1;
} finally {
    await prisma.$disconnect();
}
