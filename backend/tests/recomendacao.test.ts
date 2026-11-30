import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recomendar } from '../services/recomendacao.ts';
import type { Sinais } from '../services/recomendacao.ts';

const sinais: Sinais = {
    id: 1, produto: 'Produto', sku: 'SKU', quantidade: 8, estoque_minimo: 10,
    fornecedor: 'Fornecedor', fornecedor_id: 1, prazo: 5, consumo: 60, dias_com_saida: 6, dias_observados: 30
};

test('estima risco até a entrega e calcula estoque de segurança e cobertura', () => {
    const rec = recomendar(sinais)!;
    assert.equal(rec.media_diaria, 2);
    assert.equal(rec.risco, true);
    assert.equal(rec.sugestao, 26);
    assert.equal(rec.assinatura, recomendar(sinais)?.assinatura);
    assert.equal(recomendar({ ...sinais, quantidade: 31 }), null);
    assert.equal(recomendar({ ...sinais, quantidade: 15 })?.risco, false);
});

test('histórico curto e prazo desconhecido preservam a recomendação conservadora', () => {
    const curta = recomendar({ ...sinais, dias_com_saida: 2 })!;
    assert.equal(curta.media_diaria, null);
    assert.equal(curta.sugestao, 2);
    assert.equal(curta.risco, false);
    assert.match(curta.motivos[1], /Histórico insuficiente/);
    const semPrazo = recomendar({ ...sinais, prazo: null })!;
    assert.equal(semPrazo.sugestao, 2);
    assert.equal(semPrazo.risco, false);
    assert.equal(recomendar({ ...sinais, estoque_minimo: 0, quantidade: 0, dias_observados: 1 })?.sugestao, 1);
});
