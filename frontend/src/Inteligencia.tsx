import { useState } from 'react';
import { BrainCircuit, RefreshCw } from 'lucide-react';
import { api, dataHora, mensagem, numero, todas, useRecurso } from './api';
import type { Produto } from './api';
import { Button, Feedback, Field, PageHeading, Result, Table } from './ui';

type Documento = { id: number; titulo: string; versao: string; trecho: string; demonstracao: boolean };
type Evidencia = { nome: string; dados: unknown };
type Analise = {
    id: number; criado_em: string; origem: string; status: string; modelo: string; erro: string | null;
    entrada_tokens: number | null; saida_tokens: number | null; produtos: { nome: string; sku: string };
    ferramentas: Evidencia[];
    resultado: { resumo: string; riscos: { descricao: string; evidencias: number[] }[]; verificacoes: string[] } | null;
};

export function Inteligencia() {
    const produtos = useRecurso<Produto[]>('/produtos', todas);
    const historico = useRecurso<Analise[]>('/inteligencia');
    const [produto, setProduto] = useState('');
    const [busy, setBusy] = useState(false);
    const [erro, setErro] = useState('');
    const [sucesso, setSucesso] = useState('');

    async function executar() {
        setBusy(true);
        setErro('');
        setSucesso('');
        try {
            const analise = await api<Analise>('/inteligencia', { method: 'POST', body: { produto_id: Number(produto) } });
            if (analise.status === 'falhou') setErro(analise.erro || 'Não foi possível concluir a análise.');
            else setSucesso('Análise registrada.');
            historico.recarregar();
        } catch (erro) { setErro(mensagem(erro)); }
        finally { setBusy(false); }
    }

    return <>
        <PageHeading title="Inteligência de estoque" description="Investigue riscos e exceções com base nos dados do estoque e nas políticas consultadas.">
            <Button onClick={historico.recarregar}><RefreshCw size={16}/>Atualizar</Button>
        </PageHeading>
        <Feedback erro={erro} sucesso={sucesso}/>
        <section className="panel">
            <form className="filter-bar" onSubmit={event => { event.preventDefault(); void executar(); }}>
                <Field label="Produto para análise"><select value={produto} onChange={event => setProduto(event.target.value)} required disabled={busy || !produtos.data}>
                    <option value="">Selecione um produto</option>
                    {produtos.data?.map(item => <option key={item.id} value={item.id}>{item.nome} · {item.sku}</option>)}
                </select></Field>
                <Button type="submit" variant="primary" disabled={!produto || busy}><BrainCircuit size={16}/>{busy ? 'Analisando…' : 'Analisar produto'}</Button>
                {produtos.carregando && <p role="status">Carregando produtos…</p>}
                {produtos.erro && <><Feedback erro={produtos.erro}/><Button onClick={produtos.recarregar}>Recarregar produtos</Button></>}
            </form>
            <Result recurso={historico}>{dados => <Table label="Histórico de análises" rows={dados}
                headings={['Produto', 'Execução', 'Status', 'Tokens', 'Análise e evidências']}
                empty="Nenhuma análise foi executada." render={item => <tr key={item.id}>
                    <td><strong>{item.produtos.nome}</strong><small className="cell-detail mono">{item.produtos.sku}</small></td>
                    <td>{dataHora(item.criado_em)}<small className="cell-detail muted">{item.origem === 'n8n' ? 'Automática' : 'Manual'} · {item.modelo}</small></td>
                    <td>{({ falhou: 'Falhou', concluida: 'Concluída', executando: 'Em andamento' })[item.status] ?? item.status}</td>
                    <td>{item.entrada_tokens === null ? item.status === 'concluida' ? 'Reutilizada' : '—'
                        : numero(item.entrada_tokens) + ' entrada · ' + numero(item.saida_tokens ?? 0) + ' saída'}</td>
                    <td><details><summary>Ver análise</summary><Detalhes item={item}/></details></td>
                </tr>}/>}
            </Result>
        </section>
    </>;
}

function Detalhes({ item }: { item: Analise }) {
    const documentos = (item.ferramentas.find(e => e.nome === 'buscar_politicas')?.dados ?? []) as Documento[];
    const reposicao = item.ferramentas.find(e => e.nome === 'consultar_reposicao')?.dados as
        { recomendacao: { sugestao: number; motivos: string[] } | null } | null | undefined;

    return <div className="stack inteligencia-detalhes">
        {item.erro && <Feedback erro={item.erro}/>}
        {item.resultado && <>
            <p>{item.resultado.resumo}</p>
            <ul className="audit-list">{item.resultado.riscos.map((risco, i) =>
                <li key={i}>{risco.descricao} <small>· Evidências {risco.evidencias.join(', ')}</small></li>)}</ul>
            {!!item.resultado.verificacoes.length && <div><strong>Verificações sugeridas</strong>
                <ul className="audit-list">{item.resultado.verificacoes.map((texto, i) => <li key={i}>{texto}</li>)}</ul></div>}
        </>}
        {reposicao && <p><strong>Motor de reposição:</strong> {reposicao.recomendacao ? numero(reposicao.recomendacao.sugestao) + ' unidades sugeridas.'
            : 'Sem indicação de reposição na coleta.'}</p>}
        <ol className="ml-4 list-decimal">
            {item.ferramentas.map((evidencia, i) => <li key={i}><details>
                <summary>{evidencia.nome.replaceAll('_', ' ')}</summary>
                <pre className="inteligencia-evidencia">{JSON.stringify(evidencia.dados, null, 2)}</pre>
            </details></li>)}
        </ol>
        {Array.isArray(documentos) && documentos.map(doc => <p key={doc.id}>
            <strong>{doc.titulo}</strong> · Documento {doc.id}, v{doc.versao}{doc.demonstracao && ' · fictício'}<br/>{doc.trecho}
        </p>)}
    </div>;
}
