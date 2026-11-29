import { useState } from 'react';
import { ArrowDownUp, Download, Plus, Shield, Users as UsersIcon } from 'lucide-react';
import { api, consultar, dataHora, exportarCSV, mensagem, moeda, numero, papeis, tipos, todas, useRecurso } from './api';
import type { Estoque, Movimento, Pagina, Produto, Tipo, Usuario } from './api';
import { Button, Feedback, Field, FormDialog, IconButton, inteiro, PageHeading, Pagination, ProductStatus, Result, SearchField, Table, texto } from './ui';

export function Movimentacoes({ permiteAjuste }: { permiteAjuste: boolean }) {
    const [aberto, setAberto] = useState(false);
    const [tipo, setTipo] = useState('entrada');
    const [sucesso, setSucesso] = useState('');
    const [versao, setVersao] = useState(0);
    const produtos = useRecurso<Produto[]>('/produtos', todas);

    async function salvar(dados: FormData) {
        await api('/movimentacoes', { method: 'POST', body: {
            produto_id: inteiro(dados, 'produto_id'), tipo,
            quantidade: inteiro(dados, 'quantidade'), motivo: texto(dados, 'motivo') || undefined
        } });
        setSucesso('Movimentação registrada.');
        setVersao(valor => valor + 1);
    }

    return <>
        <PageHeading title="Movimentações" description="Acompanhe as entradas, saídas, ajustes e saldos iniciais.">
            <Button variant="primary" onClick={() => { setTipo('entrada'); setAberto(true); }}><Plus size={17}/>Nova movimentação</Button>
        </PageHeading>
        <Feedback sucesso={sucesso}/>
        <MovimentosLista key={versao}/>
        {aberto && <FormDialog title="Nova movimentação" onClose={() => setAberto(false)} onSave={salvar}
            submit="Registrar movimentação" disabled={!produtos.data?.length}>
            <Result recurso={produtos}>{lista => lista.length ? <div className="form-grid">
                <Field label="Produto"><select name="produto_id" required defaultValue="">
                    <option value="" disabled>Selecione um produto</option>{lista.map(item => <option key={item.id} value={item.id}>{item.nome} · {item.sku}</option>)}
                </select></Field>
                <Field label="Tipo de movimentação"><select name="tipo" value={tipo} onChange={e => setTipo(e.target.value)}>
                    <option value="entrada">Entrada</option><option value="saida">Saída</option>{permiteAjuste && <option value="ajuste">Ajuste</option>}
                </select></Field>
                <Field label={tipo === 'ajuste' ? 'Saldo final contado' : 'Quantidade'}>
                    <input name="quantidade" type="number" required min={tipo === 'ajuste' ? 0 : 1} max="2147483647" step="1"/>
                </Field>
                <Field label={tipo === 'ajuste' ? 'Motivo (obrigatório)' : 'Motivo (opcional)'}>
                    <input name="motivo" maxLength={255} required={tipo === 'ajuste'}/>
                </Field>
            </div> : <p>Cadastre um produto ativo antes de registrar a movimentação.</p>}</Result>
        </FormDialog>}
    </>;
}

function MovimentosLista({ relatorio = false }: { relatorio?: boolean }) {
    const [pagina, setPagina] = useState(1);
    const [tipo, setTipo] = useState('');
    const [produto, setProduto] = useState('');
    const [de, setDe] = useState('');
    const [ate, setAte] = useState('');
    const filtros = { tipo, produto_id: produto, de, ate };
    const url = consultar('/movimentacoes', filtros);
    const consulta = useRecurso<Pagina<Movimento>>(consultar('/movimentacoes', { ...filtros, pagina }));
    const produtos = useRecurso<Produto[]>('/produtos?estado=todos', todas);
    const colunas = ['Data', 'Produto', 'SKU', 'Tipo', 'Variação', 'Saldo após', 'Autor (ID)', 'Motivo'];

    return <section className="panel">
        <div className="filter-bar">
            <Field label="Produto"><select value={produto} disabled={!produtos.data} onChange={e => { setProduto(e.target.value); setPagina(1); }}>
                <option value="">Todos os produtos</option>{produtos.data?.map(item => <option key={item.id} value={item.id}>{item.nome}</option>)}
            </select></Field>
            <Field label="Tipo"><select value={tipo} onChange={e => { setTipo(e.target.value); setPagina(1); }}>
                <option value="">Todos os tipos</option>{Object.entries(tipos).map(([id, rotulo]) => <option key={id} value={id}>{rotulo}</option>)}
            </select></Field>
            <Field label="De (UTC)"><input type="date" value={de} max={ate || undefined} onChange={e => { setDe(e.target.value); setPagina(1); }}/></Field>
            <Field label="Até (UTC)"><input type="date" value={ate} min={de || undefined} onChange={e => { setAte(e.target.value); setPagina(1); }}/></Field>
            {relatorio && <Exportar url={url} nome="movimentacoes" headers={colunas} disabled={!consulta.data?.paginacao.total}
                linhas={(item: Movimento) => [item.data_movimentacao, item.produto, item.sku, tipos[item.tipo], item.variacao, item.saldo_apos, item.usuario_id, item.motivo]}/>}
        </div>
        {produtos.erro && <div className="filter-bar"><Feedback erro={produtos.erro}/><Button onClick={produtos.recarregar}>Recarregar produtos</Button></div>}
        <Result recurso={consulta}>{({ dados, paginacao }) => <>
            <Table label="Movimentações de estoque" headings={['Data', 'Produto / SKU', 'Tipo', 'Variação', 'Saldo após', 'Autor (ID)', 'Motivo']} rows={dados}
                render={item => <tr key={item.id}>
                    <td>{dataHora(item.data_movimentacao)}</td><td><strong>{item.produto}</strong><small className="cell-detail mono">{item.sku}</small></td>
                    <td><span className={`badge badge-${item.tipo === 'entrada' ? 'green' : item.tipo === 'saida' ? 'amber' : 'neutral'}`}>{tipos[item.tipo]}</span></td>
                    <td>{item.variacao > 0 ? '+' : ''}{numero(item.variacao)}</td><td>{item.saldo_apos ?? '—'}</td><td>{item.usuario_id ?? '—'}</td><td>{item.motivo ?? '—'}</td>
                </tr>}/>
            <Pagination page={paginacao} onChange={setPagina}/>
        </>}</Result>
    </section>;
}

export function EstoqueBaixo() {
    return <>
        <PageHeading title="Estoque baixo" description="Itens ativos com saldo abaixo do mínimo cadastrado."/>
        <EstoqueLista baixo/>
    </>;
}

export function Relatorios() {
    const [modo, setModo] = useState<'estoque' | 'movimentacoes'>('estoque');
    return <>
        <PageHeading title="Relatórios" description="Consulte os dados operacionais e exporte os resultados filtrados."/>
        <div className="segment" aria-label="Tipo de relatório">
            <Button variant={modo === 'estoque' ? 'primary' : 'ghost'} aria-pressed={modo === 'estoque'} onClick={() => setModo('estoque')}>Posição de estoque</Button>
            <Button variant={modo === 'movimentacoes' ? 'primary' : 'ghost'} aria-pressed={modo === 'movimentacoes'} onClick={() => setModo('movimentacoes')}><ArrowDownUp size={15}/>Movimentações</Button>
        </div>
        {modo === 'estoque' ? <EstoqueLista relatorio/> : <MovimentosLista relatorio/>}
    </>;
}

function EstoqueLista({ baixo, relatorio }: { baixo?: boolean; relatorio?: boolean }) {
    const [pagina, setPagina] = useState(1);
    const [busca, setBusca] = useState('');
    const path = '/relatorios/' + (baixo ? 'estoque-baixo' : 'estoque');
    const filtro = { busca: busca.trim() };
    const consulta = useRecurso<Pagina<Estoque>>(consultar(path, { ...filtro, pagina }));
    return <section className="panel">
        <div className="filter-bar">
            <SearchField value={busca} onChange={valor => { setBusca(valor); setPagina(1); }} label="Buscar por nome"/>
            {relatorio && <Exportar url={consultar(path, filtro)} nome="posicao-estoque" disabled={!consulta.data?.paginacao.total}
                headers={['Produto', 'SKU', 'Saldo', 'Mínimo', 'Preço', 'Valor em estoque']}
                linhas={(item: Estoque) => [item.nome, item.sku, item.quantidade, item.estoque_minimo, item.preco.replace('.', ','), item.valor_em_estoque.replace('.', ',')]}/>}
        </div>
        <Result recurso={consulta}>{({ dados, paginacao }) => <>
            <Table label={baixo ? 'Produtos com estoque baixo' : 'Posição de estoque'} rows={dados}
                headings={['Produto', 'SKU', 'Saldo', 'Mínimo', 'Valor em estoque', 'Status']}
                empty={baixo ? 'Nenhum produto abaixo do mínimo para a busca atual.' : undefined}
                render={item => <tr key={item.id}>
                    <td><a className="table-link" href={'#produtos?busca=' + encodeURIComponent(item.sku)}>{item.nome}</a></td>
                    <td className="mono">{item.sku}</td><td>{numero(item.quantidade)}</td><td>{numero(item.estoque_minimo)}</td>
                    <td>{moeda(item.valor_em_estoque)}</td><td><ProductStatus produto={{ ...item, arquivado_em: null }}/></td>
                </tr>}/>
            <Pagination page={paginacao} onChange={setPagina}/>
        </>}</Result>
    </section>;
}

function Exportar<T>({ url, nome, headers, linhas, disabled }: {
    url: string; nome: string; headers: string[]; linhas: (item: T) => (string | number | null)[]; disabled: boolean;
}) {
    const [busy, setBusy] = useState(false);
    const [erro, setErro] = useState('');
    const [sucesso, setSucesso] = useState('');
    async function exportar() {
        setBusy(true);
        setErro('');
        setSucesso('');
        try {
            const registros = await todas<T>(url);
            exportarCSV(nome, headers, registros.map(linhas));
            setSucesso('CSV exportado.');
        } catch (erro) { setErro(mensagem(erro)); }
        finally { setBusy(false); }
    }

    return <div className="export-action"><Button onClick={exportar} disabled={busy || disabled}><Download size={16}/>{busy ? 'Exportando…' : 'Exportar CSV'}</Button>
        <Feedback erro={erro} sucesso={sucesso}/></div>;
}

export function Usuarios({ usuario }: { usuario: Usuario }) {
    const [pagina, setPagina] = useState(1);
    const [busca, setBusca] = useState('');
    const [editor, setEditor] = useState<{ pessoa?: Usuario }>();
    const [sucesso, setSucesso] = useState('');
    const consulta = useRecurso<Pagina<Usuario>>(consultar('/usuarios', { busca: busca.trim(), pagina }));

    async function salvar(dados: FormData) {
        const papel = texto(dados, 'papel');
        if (editor?.pessoa) {
            await api('/usuarios/' + editor.pessoa.id + '/papel', { method: 'PATCH', body: { papel } });
            setSucesso('Permissões atualizadas.');
        } else {
            await api('/usuarios', { method: 'POST', body: {
                papel, email: texto(dados, 'email'), senha: String(dados.get('senha') ?? '')
            } });
            setSucesso('Usuário cadastrado.');
        }
        consulta.recarregar();
    }

    return <>
        <PageHeading title="Usuários" description="Gerencie as contas e os papéis de acesso ao StockFlow.">
            <Button variant="primary" onClick={() => setEditor({})}><Plus size={17}/>Novo usuário</Button>
        </PageHeading>
        <Feedback sucesso={sucesso}/>
        <section className="panel">
            <div className="filter-bar"><SearchField value={busca} onChange={valor => { setBusca(valor); setPagina(1); }} label="Buscar por e-mail"/></div>
            <Result recurso={consulta}>{({ dados, paginacao }) => <>
                <Table label="Usuários e permissões" rows={dados} headings={['E-mail', 'Papel', 'Ações']}
                    render={item => <tr key={item.id}>
                        <td><span className="product-cell"><span><UsersIcon size={17}/></span>{item.email}</span></td>
                        <td><span className="badge badge-neutral">{papeis[item.papel]}</span></td>
                        <td>{item.id === usuario.id ? <span className="muted">Sua conta</span> :
                            <IconButton label={'Editar papel de ' + item.email} onClick={() => setEditor({ pessoa: item })}><Shield size={16}/></IconButton>}</td>
                    </tr>}/>
                <Pagination page={paginacao} onChange={setPagina}/>
            </>}</Result>
        </section>
        {editor && <FormDialog title={editor.pessoa ? 'Editar papel' : 'Novo usuário'} onClose={() => setEditor(undefined)} onSave={salvar}>
            {editor.pessoa ? <p><strong>{editor.pessoa.email}</strong> precisará entrar novamente se o papel mudar.</p> : <>
                <Field label="E-mail"><input name="email" type="email" autoComplete="off" required/></Field>
                <Field label="Senha inicial"><input name="senha" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/></Field>
            </>}
            <Field label="Papel"><select name="papel" defaultValue={editor.pessoa?.papel ?? 'operador'}>
                {Object.entries(papeis).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
            </select></Field>
        </FormDialog>}
    </>;
}
