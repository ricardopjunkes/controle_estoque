BEGIN;

CREATE TABLE public.categorias (
    id SERIAL CONSTRAINT categorias_pkey PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    CONSTRAINT categorias_nome_key UNIQUE (nome)
);

-- A base recuperada tem duas restrições equivalentes com nomes distintos.
ALTER TABLE public.categorias ADD CONSTRAINT categorias_nome_unique UNIQUE (nome);

CREATE TABLE public.produtos (
    id SERIAL CONSTRAINT produtos_pkey PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    preco NUMERIC(10, 2) NOT NULL,
    quantidade INTEGER NOT NULL DEFAULT 0,
    categoria_id INTEGER,
    CONSTRAINT produtos_nome_key UNIQUE (nome),
    CONSTRAINT quantidade_nao_negativa CHECK (quantidade >= 0),
    CONSTRAINT produtos_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES public.categorias (id)
);

CREATE TABLE public.movimentacoes (
    id SERIAL CONSTRAINT movimentacoes_pkey PRIMARY KEY,
    produto_id INTEGER NOT NULL,
    tipo VARCHAR(10) NOT NULL,
    quantidade INTEGER NOT NULL,
    data_movimentacao TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT movimentacoes_quantidade_check CHECK (quantidade > 0),
    CONSTRAINT movimentacoes_tipo_check CHECK (tipo IN ('entrada', 'saida')),
    CONSTRAINT movimentacoes_produto_id_fkey FOREIGN KEY (produto_id) REFERENCES public.produtos (id)
);

COMMIT;
