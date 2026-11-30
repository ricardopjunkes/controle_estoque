import { useState } from 'react';
import { CircleCheck, ClipboardList, RefreshCw, Send } from 'lucide-react';
import { api, consultar, dataHora, numero, useRecurso } from './api';
import type { Pagina } from './api';
import { Button, Feedback, Field, FormDialog, PageHeading, Pagination, Result, SearchField, Table, texto } from './ui';

type Recomendacao = {
    produto_id: number; sku: string; produto: string; fornecedor: string | null; saldo: number;
    estoque_minimo: number; prazo: number | null; media_diaria: number | null;
    risco: boolean; baixo: boolean; sugestao: number; motivos: string[]; bloqueio: string | null;
};
type Pedido = {
    id: number; quantidade: number; status: string; origem: string; envio_status: string | null;
    tentativas: number; criado_em: string; proxima_tentativa: string | null;
    produtos: { nome: string; sku: string }; recomendacao: Recomendacao;
    reposicao_eventos: { id: number; acao: string; justificativa: string | null; criado_em: string; usuarios: { email: string } | null }[];
};
type Execucao = {
    id: number; reposicao_id: number | null; tipo: string; status: string; detalhe: string | null;
    iniciada_em: string; finalizada_em: string | null; registrados: number | null;
};

const rotulos: Record<string, string> = {
    pendente: 'Pendente', aprovada: 'Aprovada', rejeitada: 'Rejeitada', encaminhada: 'Encaminhada',
    enviada: 'Enviada', enviado: 'E-mail aceito', solicitado: 'Solicitada', solicitada: 'Solicitada',
    reenfileirada: 'Reenfileirada', fila: 'Na fila', processando: 'Em envio', falhou: 'Falha confirmada',
    incerto: 'Envio incerto', em_execucao: 'Em execução', concluida: 'Concluída', incerta: 'Entrega incerta',
    envio_confirmado: 'Envio conferido', nao_envio_confirmado: 'Ausência de envio conferida'
};
const tons: Record<string, string> = {
    pendente: 'amber', aprovada: 'green', rejeitada: 'red', encaminhada: 'green',
    falhou: 'red', incerto: 'amber', incerta: 'amber', concluida: 'green', enviado: 'green'
};
function Status({ valor }: { valor: string }) {
    return <span className={'badge badge-' + (tons[valor] ?? 'neutral')}>{rotulos[valor] ?? valor}</span>;
}

export function Reposicoes({ gestor }: { gestor: boolean }) {
    const [aba, setAba] = useState<'recomendacoes' | 'pedidos'>('recomendacoes');
    const [pagina, setPagina] = useState(1);
    const [busca, setBusca] = useState('');
    const [status, setStatus] = useState('');
    const [sucesso, setSucesso] = useState('');
    const [acao, setAcao] = useState<{ tipo: 'solicitar'; rec: Recomendacao } |
        { tipo: 'aprovada' | 'rejeitada' | 'retry' | 'conciliar'; pedido: Pedido }>();
    const recomendacoes = useRecurso<Recomendacao[]>('/reposicoes/recomendacoes');
    const pedidos = useRecurso<Pagina<Pedido>>(consultar('/reposicoes', { pagina, busca: busca.trim(), status }));

    function atualizar() { recomendacoes.recarregar(); pedidos.recarregar(); }

    async function salvar(dados: FormData) {
        if (!acao) return;
        if (acao.tipo === 'solicitar') {
            await api('/reposicoes', { method: 'POST', body: { produto_id: acao.rec.produto_id } });
            setSucesso('Solicitação registrada e aguardando aprovação.');
        } else {
            const base = '/reposicoes/' + acao.pedido.id;
            const justificativa = texto(dados, 'justificativa');
            if (acao.tipo === 'retry') {
                await api(base + '/reenfileirar', { method: 'POST', body: { justificativa } });
                setSucesso('Notificação devolvida à fila.');
            } else if (acao.tipo === 'conciliar') {
                await api(base + '/conciliar-envio', { method: 'POST', body: {
                    justificativa, entregue: texto(dados, 'entregue') === 'sim'
                } });
                setSucesso('Conferência do envio registrada.');
            } else {
                await api(base + '/decisao', { method: 'PATCH', body: { decisao: acao.tipo, justificativa } });
                setSucesso(acao.tipo === 'aprovada' ? 'Solicitação aprovada e colocada na fila de notificação.' : 'Solicitação rejeitada.');
            }
        }
        atualizar();
    }

    return <>
        <PageHeading title="Reposições" description="Revise as recomendações de estoque e acompanhe as decisões de reposição.">
            <Button onClick={atualizar}><RefreshCw size={16}/>Atualizar</Button>
        </PageHeading>
        <Feedback sucesso={sucesso}/>
        <div className="segment" aria-label="Exibição de reposições">
            <Button variant={aba === 'recomendacoes' ? 'primary' : 'ghost'} aria-pressed={aba === 'recomendacoes'} onClick={() => setAba('recomendacoes')}>Recomendações</Button>
            <Button variant={aba === 'pedidos' ? 'primary' : 'ghost'} aria-pressed={aba === 'pedidos'} onClick={() => setAba('pedidos')}><ClipboardList size={16}/>Solicitações</Button>
        </div>
        {aba === 'recomendacoes' ? <section className="panel">
            <Result recurso={recomendacoes}>{dados => <Table label="Recomendações de reposição"
                headings={['Produto', 'Risco', 'Saldo / mínimo', 'Sugestão', 'Justificativa', 'Ação']} rows={dados}
                empty="Nenhum produto precisa de reposição pelos critérios atuais."
                render={item => <tr key={item.produto_id}>
                    <td><strong>{item.produto}</strong><small className="cell-detail mono">{item.sku}</small></td>
                    <td><span className={'badge badge-' + (item.risco ? 'red' : 'amber')}>{item.risco ? 'Risco de ruptura' : item.baixo ? 'Estoque baixo' : 'Reposição preventiva'}</span></td>
                    <td>{numero(item.saldo)} <span className="muted">/ {numero(item.estoque_minimo)}</span></td>
                    <td><strong>{numero(item.sugestao)}</strong> un.</td>
                    <td><details><summary>Ver motivos</summary><ul className="audit-list">{item.motivos.map(motivo => <li key={motivo}>{motivo}</li>)}</ul></details></td>
                    <td>{item.bloqueio ? <small className="muted">{item.bloqueio}</small> :
                        <Button onClick={() => setAcao({ tipo: 'solicitar', rec: item })}>Solicitar</Button>}</td>
                </tr>}/>}
            </Result>
        </section> : <section className="panel">
            <div className="filter-bar">
                <SearchField value={busca} onChange={valor => { setBusca(valor); setPagina(1); }}/>
                <select aria-label="Status da reposição" value={status} onChange={e => { setStatus(e.target.value); setPagina(1); }}>
                    <option value="">Todos os status</option>
                    {['pendente', 'aprovada', 'rejeitada', 'encaminhada'].map(valor => <option key={valor} value={valor}>{rotulos[valor]}</option>)}
                </select>
            </div>
            <Result recurso={pedidos}>{({ dados, paginacao }) => <>
                <Table label="Solicitações de reposição" headings={['Referência / produto', 'Quantidade', 'Situação', 'Origem', 'Histórico', ...(gestor ? ['Ações'] : [])]}
                    rows={dados} render={pedido => <tr key={pedido.id}>
                        <td><strong>{pedido.produtos.nome}</strong><small className="cell-detail mono">SF-{pedido.id} · {pedido.produtos.sku}</small></td>
                        <td>{numero(pedido.quantidade)}</td>
                        <td><Status valor={pedido.status}/>{pedido.envio_status && <div className="cell-detail"><Status valor={pedido.envio_status}/></div>}
                            {pedido.proxima_tentativa && <small className="cell-detail muted">{dataHora(pedido.proxima_tentativa)}</small>}</td>
                        <td>{pedido.origem === 'n8n' ? 'Monitor n8n' : 'Manual'}<small className="cell-detail muted">{dataHora(pedido.criado_em)}</small></td>
                        <td><details><summary>Ver histórico</summary><ul className="audit-list">
                            {pedido.reposicao_eventos.map(evento => <li key={evento.id}>
                                <strong>{rotulos[evento.acao]}</strong> · {dataHora(evento.criado_em)}<br/>
                                {evento.usuarios?.email ?? 'n8n'}{evento.justificativa && <><br/>{evento.justificativa}</>}
                            </li>)}
                        </ul>
                            <p className="cell-detail muted">Recomendação registrada</p>
                            <ul className="audit-list">{pedido.recomendacao.motivos.map(motivo => <li key={motivo}>{motivo}</li>)}</ul>
                        </details></td>
                        {gestor && <td><div className="row-actions">
                            {pedido.status === 'pendente' && <>
                                <Button onClick={() => setAcao({ tipo: 'aprovada', pedido })}><CircleCheck size={15}/>Aprovar</Button>
                                <Button onClick={() => setAcao({ tipo: 'rejeitada', pedido })}>Rejeitar</Button>
                            </>}
                            {pedido.envio_status === 'falhou' && <Button onClick={() => setAcao({ tipo: 'retry', pedido })}>Reenfileirar</Button>}
                            {pedido.envio_status === 'incerto' && <Button onClick={() => setAcao({ tipo: 'conciliar', pedido })}>Conferir envio</Button>}
                        </div></td>}
                    </tr>}/>
                <Pagination page={paginacao} onChange={setPagina}/>
            </>}</Result>
        </section>}
        {acao && <FormDialog title={acao.tipo === 'solicitar' ? 'Solicitar reposição' : acao.tipo === 'aprovada' ? 'Aprovar reposição'
            : acao.tipo === 'rejeitada' ? 'Rejeitar reposição' : acao.tipo === 'conciliar' ? 'Conferir envio' : 'Reenfileirar notificação'} onClose={() => setAcao(undefined)}
            onSave={salvar} submit="Confirmar" danger={acao.tipo === 'rejeitada'}>
            {acao.tipo === 'solicitar' ? <p>{acao.rec.produto} · <strong>{numero(acao.rec.sugestao)} unidades</strong>. A solicitação ficará pendente para avaliação.</p> :
                <><p>Solicitação SF-{acao.pedido.id} · {acao.pedido.produtos.nome}</p>
                    {acao.tipo === 'conciliar' && <>
                        <p>Confira a referência no receptor SMTP antes de confirmar. Só volte à fila se tiver certeza de que o e-mail não foi recebido.</p>
                        <Field label="Resultado da conferência"><select name="entregue" required defaultValue="">
                            <option value="" disabled>Selecione</option><option value="sim">Recebido</option>
                            <option value="nao">Não recebido · voltar à fila</option>
                        </select></Field>
                    </>}
                    <Field label="Justificativa"><input name="justificativa" required maxLength={500}/></Field></>}
        </FormDialog>}
    </>;
}

export function Automacoes() {
    const [pagina, setPagina] = useState(1);
    const [tipo, setTipo] = useState('');
    const [status, setStatus] = useState('');
    const consulta = useRecurso<Pagina<Execucao>>(consultar('/automacoes', { pagina, tipo, status }));
    return <>
        <PageHeading title="Automações" description="Acompanhe as execuções do monitor de estoque e das notificações por e-mail do n8n.">
            <Button onClick={consulta.recarregar}><RefreshCw size={16}/>Atualizar</Button>
        </PageHeading>
        <section className="panel">
            <div className="filter-bar">
                <select aria-label="Tipo de execução" value={tipo} onChange={e => { setTipo(e.target.value); setPagina(1); }}>
                    <option value="">Todos os tipos</option><option value="monitor">Monitor de estoque</option><option value="email">E-mail de teste</option>
                </select>
                <select aria-label="Status da execução" value={status} onChange={e => { setStatus(e.target.value); setPagina(1); }}>
                    <option value="">Todos os status</option>
                    {['em_execucao', 'concluida', 'falhou', 'incerta'].map(valor => <option key={valor} value={valor}>{rotulos[valor]}</option>)}
                </select>
            </div>
            <Result recurso={consulta}>{({ dados, paginacao }) => <>
                <Table label="Histórico de automações" headings={['Execução', 'Solicitação', 'Início', 'Fim', 'Status', 'Resultado']}
                    empty="Nenhuma execução registrada. As execuções aparecem quando o n8n aciona a integração." rows={dados} render={item => <tr key={item.id}>
                        <td><span className="product-cell"><span><Send size={15}/></span>{item.tipo === 'monitor' ? 'Monitor de estoque' : 'E-mail de teste'}</span></td>
                        <td>{item.reposicao_id ? 'SF-' + item.reposicao_id : '—'}</td>
                        <td>{dataHora(item.iniciada_em)}</td><td>{item.finalizada_em ? dataHora(item.finalizada_em) : '—'}</td>
                        <td><Status valor={item.status}/></td>
                        <td>{item.detalhe ?? (item.registrados === null ? '—' : numero(item.registrados) + ' solicitações criadas')}</td>
                    </tr>}/>
                <Pagination page={paginacao} onChange={setPagina}/>
            </>}</Result>
        </section>
    </>;
}
