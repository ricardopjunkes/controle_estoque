BEGIN;

CREATE TYPE public."Papel" AS ENUM ('administrador', 'gestor', 'operador');

CREATE TABLE public.usuarios (
    id SERIAL PRIMARY KEY,
    email VARCHAR(254) NOT NULL UNIQUE,
    senha_hash TEXT NOT NULL,
    papel public."Papel" NOT NULL
);

CREATE TABLE public.sessoes (
    token_hash VARCHAR(64) PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    expira_em TIMESTAMPTZ(6) NOT NULL
);
CREATE INDEX sessoes_expira_em_idx ON public.sessoes (expira_em);

CREATE TABLE public.fornecedores (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(100) NOT NULL UNIQUE,
    email VARCHAR(254),
    telefone VARCHAR(32),
    prazo_entrega_dias INTEGER NOT NULL DEFAULT 0 CHECK (prazo_entrega_dias >= 0),
    arquivado_em TIMESTAMPTZ(6)
);

ALTER TABLE public.produtos
    ADD COLUMN sku VARCHAR(64),
    ADD COLUMN estoque_minimo INTEGER NOT NULL DEFAULT 10 CHECK (estoque_minimo >= 0),
    ADD COLUMN fornecedor_id INTEGER REFERENCES public.fornecedores(id),
    ADD COLUMN arquivado_em TIMESTAMPTZ(6);
UPDATE public.produtos SET sku = 'LEGADO-' || id;
ALTER TABLE public.produtos ALTER COLUMN sku SET NOT NULL, ADD CONSTRAINT produtos_sku_key UNIQUE (sku);
CREATE INDEX produtos_categoria_id_idx ON public.produtos (categoria_id);
CREATE INDEX produtos_fornecedor_id_idx ON public.produtos (fornecedor_id);

ALTER TABLE public.movimentacoes
    DROP CONSTRAINT movimentacoes_tipo_check,
    DROP CONSTRAINT movimentacoes_quantidade_check,
    ALTER COLUMN tipo TYPE VARCHAR(16),
    ADD COLUMN variacao INTEGER,
    ADD COLUMN saldo_apos INTEGER CHECK (saldo_apos >= 0),
    ADD COLUMN usuario_id INTEGER REFERENCES public.usuarios(id),
    ADD COLUMN motivo VARCHAR(255),
    ALTER COLUMN data_movimentacao SET DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC');

UPDATE public.movimentacoes
SET variacao = CASE WHEN tipo = 'saida' THEN -quantidade ELSE quantidade END;

ALTER TABLE public.movimentacoes ALTER COLUMN variacao SET NOT NULL,
    ADD CONSTRAINT movimentacoes_tipo_check CHECK (
        (tipo = 'entrada' AND quantidade > 0 AND variacao = quantidade) OR
        (tipo = 'saida' AND quantidade > 0 AND variacao = -quantidade) OR
        (tipo = 'ajuste' AND quantidade > 0 AND abs(variacao::bigint) = quantidade
            AND saldo_apos IS NOT NULL AND motivo IS NOT NULL AND usuario_id IS NOT NULL) OR
        (tipo = 'saldo_inicial' AND quantidade >= 0 AND variacao = quantidade
            AND saldo_apos IS NOT NULL AND saldo_apos = quantidade)
    );

CREATE INDEX movimentacoes_produto_id_id_idx ON public.movimentacoes (produto_id, id);
CREATE INDEX movimentacoes_data_movimentacao_id_idx ON public.movimentacoes (data_movimentacao, id);
CREATE UNIQUE INDEX movimentacoes_saldo_inicial_unique
    ON public.movimentacoes (produto_id) WHERE tipo = 'saldo_inicial';

-- Preserva o saldo observado, inclusive quando o CRUD anterior o alterou sem histórico.
INSERT INTO public.movimentacoes (produto_id, tipo, quantidade, variacao, saldo_apos, motivo)
SELECT id, 'saldo_inicial', quantidade, quantidade, quantidade, 'Saldo registrado na migração do legado'
FROM public.produtos;

COMMIT;
