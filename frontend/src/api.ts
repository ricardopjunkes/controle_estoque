import { useCallback, useEffect, useState } from 'react';

export type Papel = 'administrador' | 'gestor' | 'operador';
export type Usuario = { id: number; email: string; papel: Papel };
export type Categoria = { id: number; nome: string };
export type Fornecedor = Categoria & { email: string | null; telefone: string | null; prazo_entrega_dias: number; arquivado_em: string | null };
export type Produto = Categoria & {
    sku: string; preco: string; quantidade: number; estoque_minimo: number; categoria: string | null;
    categoria_id: number | null; fornecedor_id: number | null; arquivado_em: string | null;
};
export type Estoque = Pick<Produto, 'id' | 'nome' | 'sku' | 'preco' | 'quantidade' | 'estoque_minimo'> & { valor_em_estoque: string };
export type Tipo = 'entrada' | 'saida' | 'ajuste' | 'saldo_inicial';
export type Movimento = {
    id: number; produto_id: number; produto: string; sku: string; tipo: Tipo; quantidade: number;
    variacao: number; saldo_apos: number | null; data_movimentacao: string; motivo: string | null; usuario_id: number | null;
};
export type DashboardData = {
    indicadores: { total_produtos: string; unidades_em_estoque: string; valor_total_estoque: string; total_categorias: string; estoque_baixo: string; regular: number; baixo: number; zerado: number };
    serie: { dia: string; entradas: number; saidas: number }[];
};
export type Pagina<T> = { dados: T[]; paginacao: { pagina: number; limite: number; total: number } };

const campos: Record<string, string> = {
    nome: 'nome', email: 'e-mail', senha: 'senha', papel: 'papel', preco: 'preço', sku: 'SKU',
    quantidade: 'quantidade', estoque_minimo: 'estoque mínimo', motivo: 'motivo',
    categoria_id: 'categoria', fornecedor_id: 'fornecedor', produto_id: 'produto',
    prazo_entrega_dias: 'prazo de entrega', telefone: 'telefone', de: 'data inicial', ate: 'data final'
};

export async function api<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
    const resposta = await fetch('/api' + path, {
        method: options.method, credentials: 'same-origin', signal: options.signal,
        headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
    if (resposta.status === 204) return undefined as T;
    const conteudo = await resposta.json().catch(() => null);
    if (!resposta.ok) {
        if (resposta.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('stockflow:expirada'));
        const invalidos = (conteudo?.detalhes as { campo: string }[] | undefined)?.map(item => campos[item.campo]).filter(Boolean);
        throw new Error(invalidos?.length
            ? 'Revise os campos: ' + [...new Set(invalidos)].join(', ') + '.'
            : conteudo?.erro || 'Não foi possível comunicar com o StockFlow.');
    }
    if (conteudo === null) throw new Error('Resposta inesperada do servidor.');
    return conteudo as T;
}

export function consultar(path: string, filtros: Record<string, string | number | undefined>) {
    const query = new URLSearchParams();
    for (const [chave, valor] of Object.entries(filtros)) {
        if (valor !== undefined && valor !== '') query.set(chave, String(valor));
    }
    return query.size ? path + '?' + query : path;
}

export async function todas<T>(url: string, signal?: AbortSignal) {
    const separator = url.includes('?') ? '&' : '?';
    const carregar = (pagina: number) => api<Pagina<T>>(url + separator + 'limite=100&pagina=' + pagina, { signal });
    const primeira = await carregar(1);
    const dados = [...primeira.dados];
    const paginas = Math.ceil(primeira.paginacao.total / primeira.paginacao.limite);
    for (let pagina = 2; pagina <= paginas; pagina++) dados.push(...(await carregar(pagina)).dados);
    return dados;
}

export type Recurso<T> = { data?: T; carregando: boolean; erro?: string; recarregar: () => void };
export function useRecurso<T>(url: string, load: (url: string, signal: AbortSignal) => Promise<T> = carregarApi, manterDados = false): Recurso<T> {
    const [versao, setVersao] = useState(0);
    const [estado, setEstado] = useState<{ chave: string; data?: T; erro?: string }>({ chave: '' });
    const chave = url + '|' + versao;
    useEffect(() => {
        const controller = new AbortController();
        load(url, controller.signal).then(
            data => { if (!controller.signal.aborted) setEstado({ chave, data }); },
            erro => { if (!controller.signal.aborted) setEstado({ chave, erro: mensagem(erro) }); }
        );
        return () => controller.abort();
    }, [url, chave, load]);
    const recarregar = useCallback(() => setVersao(v => v + 1), []);
    const carregando = estado.chave !== chave;
    return { ...(carregando ? { data: manterDados ? estado.data : undefined } : estado), carregando, recarregar };
}

function carregarApi<T>(url: string, signal: AbortSignal) {
    return api<T>(url, { signal });
}

export const mensagem = (erro: unknown) => erro instanceof Error ? erro.message : 'Não foi possível concluir a operação.';
export const numero = (valor: string | number) => new Intl.NumberFormat('pt-BR').format(Number(valor));
export const moeda = (valor: string | number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(valor));
export const dataHora = (valor: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(valor));
export const papeis: Record<Papel, string> = { administrador: 'Administrador', gestor: 'Gestor', operador: 'Operador' };
export const tipos: Record<Tipo, string> = { entrada: 'Entrada', saida: 'Saída', ajuste: 'Ajuste', saldo_inicial: 'Saldo inicial' };

export function exportarCSV(nome: string, colunas: string[], dados: (string | number | null)[][]) {
    function celula(valor: string | number | null) {
        const texto = String(valor ?? '');
        const seguro = typeof valor === 'string' && /^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/u.test(texto) ? "'" + texto : texto;
        return '"' + seguro.replaceAll('"', '""') + '"';
    }
    const arquivo = new Blob(['\uFEFF', [colunas, ...dados].map(linha => linha.map(celula).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(arquivo);
    const link = document.createElement('a');
    link.href = url;
    link.download = nome + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
