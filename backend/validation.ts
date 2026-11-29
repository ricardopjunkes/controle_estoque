import { z } from 'zod';

const inteiro = z.number().int().min(0).max(2147483647);
export const id = inteiro.min(1);
const numeroQuery = z.string().regex(/^[1-9]\d*$/).transform(Number);
export const idParametro = numeroQuery.pipe(id);
const nome = z.string().trim().min(1).max(100);
const email = z.string().trim().toLowerCase().max(254).email();
const nullableId = id.nullable().optional();

export const listagem = z.object({
    pagina: numeroQuery.pipe(id.max(1000000)).default(1),
    limite: numeroQuery.pipe(id.max(100)).default(25),
    busca: z.string().trim().min(1).max(100).optional()
});
export const estado = z.enum(['ativos', 'arquivados', 'todos']).default('ativos');
export const filtrosProduto = listagem.extend({
    categoria_id: idParametro.optional(),
    fornecedor_id: idParametro.optional(),
    estado
}).strict();
export const filtrosFornecedor = listagem.extend({ estado }).strict();

export function pagina<T>(dados: T[], total: number, filtros: { pagina: number; limite: number }) {
    return { dados, paginacao: { pagina: filtros.pagina, limite: filtros.limite, total } };
}

export function intervalo({ pagina, limite }: { pagina: number; limite: number }) {
    return { skip: (pagina - 1) * limite, take: limite };
}

export const categoria = z.object({ nome }).strict();
export const fornecedor = z.object({
    nome,
    email: email.nullable().optional(),
    telefone: z.string().trim().min(1).max(32).nullable().optional(),
    prazo_entrega_dias: inteiro.max(3650).optional()
}).strict();
const sku = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9._-]{0,63}$/);
const preco = z.union([z.number().finite(), z.string().trim()]).transform(String)
    .pipe(z.string().regex(/^\d{1,8}(\.\d{1,2})?$/));

export const produto = z.object({
    nome,
    sku: sku.optional(),
    preco,
    estoque_minimo: inteiro.optional(),
    categoria_id: nullableId,
    fornecedor_id: nullableId
}).strict();
export const novoProduto = produto.extend({ quantidade: inteiro.default(0) }).strict();

export const movimento = z.discriminatedUnion('tipo', [
    z.object({
        produto_id: id,
        tipo: z.enum(['entrada', 'saida']),
        quantidade: id,
        motivo: z.string().trim().min(1).max(255).optional()
    }).strict(),
    z.object({
        produto_id: id,
        tipo: z.literal('ajuste'),
        quantidade: inteiro,
        motivo: z.string().trim().min(1).max(255)
    }).strict()
]);

const data = z.iso.date().transform(value => new Date(value + 'T00:00:00Z'));
export const filtrosMovimento = listagem.omit({ busca: true }).extend({
    produto_id: idParametro.optional(),
    tipo: z.enum(['entrada', 'saida', 'saldo_inicial', 'ajuste']).optional(),
    de: data.optional(),
    ate: data.optional()
}).strict().refine(filtros => !filtros.de || !filtros.ate || filtros.de <= filtros.ate);

export const credenciais = z.object({
    email, senha: z.string().min(1).max(128)
}).strict();
export const novoUsuario = credenciais.extend({
    senha: z.string().min(12).max(128),
    papel: z.enum(['administrador', 'gestor', 'operador'])
}).strict();

export type FiltrosProduto = z.infer<typeof filtrosProduto>;
export type FiltrosFornecedor = z.infer<typeof filtrosFornecedor>;
export type FiltrosMovimento = z.infer<typeof filtrosMovimento>;
export type Paginacao = z.infer<typeof listagem>;
export type Produto = z.infer<typeof produto>;
export type NovoProduto = z.infer<typeof novoProduto>;
export type Movimento = z.infer<typeof movimento>;
export type Fornecedor = z.infer<typeof fornecedor>;
export type NovoUsuario = z.infer<typeof novoUsuario>;
