BEGIN;

CREATE TABLE public.analises_estoque (
    id SERIAL PRIMARY KEY,
    produto_id INTEGER NOT NULL REFERENCES public.produtos(id),
    usuario_id INTEGER REFERENCES public.usuarios(id),
    origem VARCHAR(12) NOT NULL CHECK (origem IN ('manual', 'n8n')),
    chave_n8n VARCHAR(140) UNIQUE,
    status VARCHAR(12) NOT NULL CHECK (status IN ('executando', 'concluida', 'falhou')),
    modelo VARCHAR(100) NOT NULL,
    assinatura VARCHAR(64),
    ferramentas JSONB NOT NULL DEFAULT '[]',
    resultado JSONB,
    erro VARCHAR(255),
    entrada_tokens INTEGER,
    saida_tokens INTEGER,
    criado_em TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finalizado_em TIMESTAMPTZ(6)
);
CREATE UNIQUE INDEX analises_execucao_unica ON public.analises_estoque ((1)) WHERE status = 'executando';
CREATE INDEX analises_estoque_produto_id_id_idx ON public.analises_estoque(produto_id,id);
CREATE INDEX analises_estoque_criado_em_idx ON public.analises_estoque(criado_em);

CREATE TABLE public.documentos_estoque (
    id SERIAL PRIMARY KEY,
    titulo VARCHAR(140) NOT NULL,
    versao VARCHAR(20) NOT NULL,
    conteudo TEXT NOT NULL,
    demonstracao BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX documentos_estoque_busca_idx ON public.documentos_estoque
    USING GIN (to_tsvector('portuguese', titulo || ' ' || conteudo));

INSERT INTO public.documentos_estoque (titulo, versao, conteudo) VALUES
('Política de reposição — DEMONSTRAÇÃO', '1.0',
 'Documento fictício. Se houver risco de ruptura, revisar a recomendação antes de aprovar uma reposição. Havendo pouco histórico, conferir a contagem física e o estoque mínimo. Toda compra exige aprovação humana registrada.'),
('Política de fornecimento — DEMONSTRAÇÃO', '1.0',
 'Documento fictício. Antes de uma compra, confirme o prazo de entrega, o lote mínimo e as condições comerciais diretamente com o fornecedor. Estas orientações não incluem condições contratuais reais.');

COMMIT;
