import { createHash } from 'node:crypto';

export type Sinais = {
    id: number; sku: string; produto: string; quantidade: number; estoque_minimo: number;
    fornecedor_id: number | null; fornecedor: string | null; prazo: number | null;
    consumo: number; dias_com_saida: number; dias_observados: number;
};

export function recomendar(sinais: Sinais) {
    const { quantidade, estoque_minimo, prazo, dias_com_saida, dias_observados, consumo } = sinais;
    const suficiente = dias_observados >= 14 && dias_com_saida >= 3;
    const media = suficiente ? consumo / dias_observados : null;
    const demandaPrazo = media !== null && prazo !== null ? Math.ceil(media * prazo) : null;
    const alvo = Math.min(2147483647, Math.max(1, estoque_minimo + (
        media !== null && prazo !== null ? Math.ceil(media * (prazo + 7)) : 0
    )));
    const risco = quantidade === 0 || (demandaPrazo !== null && demandaPrazo > 0 && quantidade <= demandaPrazo);
    const baixo = quantidade < estoque_minimo;
    const ponto = estoque_minimo + (demandaPrazo ?? 0);
    if (!risco && !baixo && !(demandaPrazo !== null && demandaPrazo > 0 && quantidade <= ponto)) return null;
    const sugestao = Math.max(0, alvo - quantidade);
    if (!sugestao) return null;

    const motivos = [
        quantidade === 0 ? 'Estoque zerado.' : baixo ? 'Saldo abaixo do mínimo cadastrado.' : 'Saldo atingiu o ponto de reposição.',
        suficiente ? `Foram consumidas ${consumo} unidades em ${dias_observados} dias observados (até 30 dias).`
            : 'Histórico insuficiente para estimar consumo: são necessários 14 dias observados e saídas em 3 dias distintos.',
        prazo === null ? 'Sem prazo de fornecedor ativo; a sugestão usa apenas o mínimo cadastrado.'
            : `Prazo do fornecedor: ${prazo} dia(s).`,
        demandaPrazo !== null ? `Consumo estimado até a entrega: ${demandaPrazo} unidade(s). Meta: mínimo mais consumo no prazo e 7 dias de cobertura.`
            : 'Meta conservadora: recompor o mínimo, ou uma unidade quando o saldo está zerado e o mínimo é zero.'
    ];
    const assinatura = createHash('sha256').update(JSON.stringify([
        quantidade, estoque_minimo, sinais.fornecedor_id, prazo,
        suficiente ? consumo : null, demandaPrazo, sugestao
    ])).digest('hex');
    return {
        produto_id: sinais.id, sku: sinais.sku, produto: sinais.produto, fornecedor: sinais.fornecedor,
        saldo: quantidade, estoque_minimo, prazo, consumo, dias_com_saida, dias_observados,
        media_diaria: media === null ? null : Number(media.toFixed(2)),
        risco, baixo, sugestao, motivos, assinatura
    };
}
export type Recomendacao = NonNullable<ReturnType<typeof recomendar>>;
