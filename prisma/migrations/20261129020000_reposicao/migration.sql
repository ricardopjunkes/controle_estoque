BEGIN;

CREATE TABLE public.reposicoes (
    id SERIAL PRIMARY KEY,
    produto_id INTEGER NOT NULL REFERENCES public.produtos(id),
    assinatura VARCHAR(64) NOT NULL,
    quantidade INTEGER NOT NULL CHECK (quantidade > 0),
    recomendacao JSONB NOT NULL,
    origem VARCHAR(12) NOT NULL CHECK (origem IN ('manual', 'n8n')),
    status VARCHAR(16) NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'aprovada', 'rejeitada', 'encaminhada')),
    criado_em TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    envio_status VARCHAR(16) CHECK (envio_status IN ('fila', 'processando', 'falhou', 'incerto', 'enviado')),
    tentativas INTEGER NOT NULL DEFAULT 0 CHECK (tentativas >= 0),
    proxima_tentativa TIMESTAMPTZ(6),
    lease_ate TIMESTAMPTZ(6),
    CONSTRAINT reposicoes_produto_id_assinatura_key UNIQUE (produto_id, assinatura),
    CONSTRAINT reposicoes_aprovacao_envio_check CHECK (
        (status IN ('pendente', 'rejeitada') AND envio_status IS NULL) OR
        (status = 'aprovada' AND envio_status IN ('fila', 'processando', 'falhou', 'incerto') AND envio_status IS NOT NULL) OR
        (status = 'encaminhada' AND envio_status IS NOT NULL AND envio_status = 'enviado')
    )
);
CREATE UNIQUE INDEX reposicoes_produto_aberto_key ON public.reposicoes (produto_id)
    WHERE status IN ('pendente', 'aprovada');
CREATE INDEX reposicoes_envio_status_proxima_tentativa_idx ON public.reposicoes (envio_status, proxima_tentativa);

CREATE TABLE public.reposicao_eventos (
    id SERIAL PRIMARY KEY,
    reposicao_id INTEGER NOT NULL REFERENCES public.reposicoes(id),
    usuario_id INTEGER REFERENCES public.usuarios(id),
    acao VARCHAR(24) NOT NULL,
    justificativa VARCHAR(500),
    criado_em TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX reposicao_eventos_reposicao_id_id_idx ON public.reposicao_eventos (reposicao_id, id);

CREATE TABLE public.automacao_execucoes (
    id SERIAL PRIMARY KEY,
    chave VARCHAR(160) NOT NULL UNIQUE,
    tipo VARCHAR(12) NOT NULL CHECK (tipo IN ('monitor', 'email')),
    reposicao_id INTEGER REFERENCES public.reposicoes(id),
    status VARCHAR(16) NOT NULL CHECK (status IN ('em_execucao', 'concluida', 'falhou', 'incerta')),
    detalhe VARCHAR(200),
    registrados INTEGER,
    iniciada_em TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finalizada_em TIMESTAMPTZ(6)
);
CREATE INDEX automacao_execucoes_reposicao_id_id_idx ON public.automacao_execucoes (reposicao_id, id);
CREATE INDEX movimentacoes_produto_id_data_movimentacao_idx ON public.movimentacoes (produto_id, data_movimentacao);

COMMIT;
