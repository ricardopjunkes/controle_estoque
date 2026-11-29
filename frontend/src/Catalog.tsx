import { useState } from 'react';
import { Archive, Boxes, Pencil, Plus, Tags, Trash2, Truck } from 'lucide-react';
import { api, consultar, moeda, numero, todas, useRecurso } from './api';
import type { Categoria, Fornecedor, Pagina, Produto } from './api';
import { Button, Feedback, Field, FormDialog, IconButton, inteiro, PageHeading, Pagination, ProductStatus, Result, SearchField, Table, texto, vinculo } from './ui';

type Edicao<T> = { item?: T; remover?: boolean };

export function Produtos({ permiteEdicao, buscaInicial }: { permiteEdicao: boolean; buscaInicial: string }) {
    const [pagina, setPagina] = useState(1);
    const [busca, setBusca] = useState(buscaInicial);
    const [estado, setEstado] = useState('ativos');
    const [categoria, setCategoria] = useState('');
    const [fornecedor, setFornecedor] = useState('');
    const [editor, setEditor] = useState<Edicao<Produto>>();
    const [sucesso, setSucesso] = useState('');
    const categorias = useRecurso<Categoria[]>('/categorias', todas);
    const fornecedores = useRecurso<Fornecedor[]>('/fornecedores?estado=todos', todas);
    const consulta = useRecurso<Pagina<Produto>>(consultar('/produtos', {
        busca: busca.trim(), pagina, estado, categoria_id: categoria, fornecedor_id: fornecedor
    }));

    async function salvar(dados: FormData) {
        const item = editor?.item;
        if (editor?.remover && item) {
            await api('/produtos/' + item.id, { method: 'DELETE' });
            setSucesso('Produto arquivado. O histórico foi preservado.');
            setPagina(1);
        } else {
            const sku = texto(dados, 'sku');
            const fornecedorId = vinculo(dados, 'fornecedor_id');
            await api('/produtos' + (item ? '/' + item.id : ''), {
                method: item ? 'PUT' : 'POST',
                body: {
                    nome: texto(dados, 'nome'), ...(sku && { sku }), preco: texto(dados, 'preco'),
                    estoque_minimo: inteiro(dados, 'estoque_minimo'), categoria_id: vinculo(dados, 'categoria_id'),
                    ...(!item || fornecedorId !== item.fornecedor_id ? { fornecedor_id: fornecedorId } : {}),
                    ...(!item ? { quantidade: inteiro(dados, 'quantidade') } : {})
                }
            });
            setSucesso(item ? 'Produto atualizado.' : 'Produto cadastrado.');
        }
        consulta.recarregar();
    }

    const camposDisponiveis = categorias.data && fornecedores.data;
    return <>
        <PageHeading title="Produtos" description="Gerencie SKUs, categorias, fornecedores e níveis mínimos.">
            {permiteEdicao && <Button variant="primary" onClick={() => setEditor({})}><Plus size={17}/>Novo produto</Button>}
        </PageHeading>
        <Feedback sucesso={sucesso}/>
        <section className="panel">
            <div className="filter-bar">
                <SearchField value={busca} onChange={valor => { setBusca(valor); setPagina(1); }}/>
                <select aria-label="Status dos produtos" value={estado} onChange={e => { setEstado(e.target.value); setPagina(1); }}>
                    <option value="ativos">Ativos</option><option value="arquivados">Arquivados</option><option value="todos">Todos os status</option>
                </select>
                <select aria-label="Filtrar por categoria" disabled={!categorias.data} value={categoria} onChange={e => { setCategoria(e.target.value); setPagina(1); }}>
                    <option value="">Todas as categorias</option>{categorias.data?.map(item => <option key={item.id} value={item.id}>{item.nome}</option>)}
                </select>
                <select aria-label="Filtrar por fornecedor" disabled={!fornecedores.data} value={fornecedor} onChange={e => { setFornecedor(e.target.value); setPagina(1); }}>
                    <option value="">Todos os fornecedores</option>{fornecedores.data?.map(item => <option key={item.id} value={item.id}>{item.nome}</option>)}
                </select>
            </div>
            <Result recurso={consulta}>{({ dados, paginacao }) => <>
                <Table label="Produtos" headings={['Produto', 'SKU', 'Categoria', 'Preço', 'Saldo / mínimo', 'Status', ...(permiteEdicao ? ['Ações'] : [])]} rows={dados}
                    render={item => <tr key={item.id}>
                        <td><span className="product-cell"><span><Boxes size={17}/></span>{item.nome}</span></td>
                        <td className="mono">{item.sku}</td><td>{item.categoria ?? '—'}</td><td>{moeda(item.preco)}</td>
                        <td>{numero(item.quantidade)} <span className="muted">/ {numero(item.estoque_minimo)}</span></td><td><ProductStatus produto={item}/></td>
                        {permiteEdicao && <td><div className="row-actions">{!item.arquivado_em && <>
                            <IconButton label={'Editar ' + item.nome} onClick={() => setEditor({ item })}><Pencil size={15}/></IconButton>
                            <IconButton label={'Arquivar ' + item.nome} onClick={() => setEditor({ item, remover: true })}><Archive size={15}/></IconButton>
                        </>}</div></td>}
                    </tr>}/>
                <Pagination page={paginacao} onChange={setPagina}/>
            </>}</Result>
        </section>
        {editor && <FormDialog title={editor.remover ? 'Arquivar produto' : editor.item ? 'Editar produto' : 'Novo produto'} onClose={() => setEditor(undefined)}
            onSave={salvar} submit={editor.remover ? 'Arquivar' : 'Salvar produto'} danger={editor.remover} disabled={!editor.remover && !camposDisponiveis}>
            {editor.remover ? <p>Arquivar <strong>{editor.item?.nome}</strong>? O produto sairá do estoque ativo e o histórico será mantido.</p> :
                <>
                    <div className="form-grid">
                        <Field label="Nome"><input name="nome" required maxLength={100} defaultValue={editor.item?.nome}/></Field>
                        <Field label="SKU"><input name="sku" maxLength={64} pattern="[a-zA-Z0-9][a-zA-Z0-9.\-_]{0,63}"
                            placeholder={editor.item ? '' : 'Gerado se estiver vazio'} defaultValue={editor.item?.sku}/></Field>
                        <Field label="Preço (R$)"><input name="preco" type="number" min="0" max="99999999.99" step=".01" required defaultValue={editor.item?.preco}/></Field>
                        <Field label="Estoque mínimo"><input name="estoque_minimo" type="number" min="0" max="2147483647" step="1" required defaultValue={editor.item?.estoque_minimo ?? 10}/></Field>
                        {camposDisponiveis && <>
                            <Field label="Categoria"><select name="categoria_id" defaultValue={editor.item?.categoria_id ?? ''}>
                                <option value="">Sem categoria</option>{categorias.data?.map(item => <option key={item.id} value={item.id}>{item.nome}</option>)}
                            </select></Field>
                            <Field label="Fornecedor"><select name="fornecedor_id" defaultValue={editor.item?.fornecedor_id ?? ''}>
                                <option value="">Sem fornecedor</option>{fornecedores.data?.filter(item => !item.arquivado_em || item.id === editor.item?.fornecedor_id)
                                    .map(item => <option key={item.id} value={item.id}>{item.nome}{item.arquivado_em ? ' (arquivado)' : ''}</option>)}
                            </select></Field>
                        </>}
                        {!editor.item && <Field label="Saldo inicial"><input name="quantidade" type="number" min="0" max="2147483647" step="1" required defaultValue="0"/></Field>}
                    </div>
                    {editor.item && <p className="muted">Altere o saldo pela tela de Movimentações.</p>}
                    {!camposDisponiveis && <>
                        <Feedback erro={categorias.erro || fornecedores.erro}/>
                        {categorias.erro || fornecedores.erro ? <Button onClick={() => { categorias.recarregar(); fornecedores.recarregar(); }}>Recarregar vínculos</Button>
                            : <p role="status">Carregando categorias e fornecedores…</p>}
                    </>}
                </>}
        </FormDialog>}
    </>;
}

export function Categorias({ permiteEdicao }: { permiteEdicao: boolean }) {
    return <CatalogoBasico tipo="categorias" permiteEdicao={permiteEdicao}/>;
}
export function Fornecedores({ permiteEdicao }: { permiteEdicao: boolean }) {
    return <CatalogoBasico tipo="fornecedores" permiteEdicao={permiteEdicao}/>;
}

function CatalogoBasico({ tipo, permiteEdicao }: { tipo: 'categorias' | 'fornecedores'; permiteEdicao: boolean }) {
    const fornecedor = tipo === 'fornecedores';
    const titulo = fornecedor ? 'Fornecedores' : 'Categorias';
    type Registro = Categoria & Partial<Fornecedor>;
    const itemNome = fornecedor ? 'fornecedor' : 'categoria';
    const RIcon = fornecedor ? Truck : Tags;
    const [pagina, setPagina] = useState(1);
    const [busca, setBusca] = useState('');
    const [estado, setEstado] = useState('ativos');
    const [editor, setEditor] = useState<Edicao<Registro>>();
    const [sucesso, setSucesso] = useState('');
    const consulta = useRecurso<Pagina<Registro>>(consultar('/' + tipo, { pagina, busca: busca.trim(), estado: fornecedor ? estado : undefined }));

    async function salvar(dados: FormData) {
        const item = editor?.item;
        const path = '/' + tipo + (item ? '/' + item.id : '');
        if (editor?.remover) {
            await api(path, { method: 'DELETE' });
            setSucesso(fornecedor ? 'Fornecedor arquivado.' : 'Categoria excluída.');
            setPagina(1);
        } else {
            await api(path, { method: item ? 'PUT' : 'POST', body: {
                nome: texto(dados, 'nome'),
                ...(fornecedor && {
                    email: texto(dados, 'email') || null, telefone: texto(dados, 'telefone') || null,
                    prazo_entrega_dias: inteiro(dados, 'prazo_entrega_dias')
                })
            } });
            setSucesso('Alterações salvas.');
        }
        consulta.recarregar();
    }

    return <>
        <PageHeading title={titulo} description={fornecedor ? 'Gerencie contatos e prazos de entrega dos parceiros.' : 'Organize os produtos do estoque por categoria.'}>
            {permiteEdicao && <Button variant="primary" onClick={() => setEditor({})}><Plus size={17}/>{fornecedor ? 'Novo fornecedor' : 'Nova categoria'}</Button>}
        </PageHeading>
        <Feedback sucesso={sucesso}/>
        <section className="panel"><div className="filter-bar">
            <SearchField value={busca} onChange={texto => { setBusca(texto); setPagina(1); }} label="Buscar por nome"/>
            {fornecedor && <select aria-label="Status do fornecedor" value={estado} onChange={e => { setEstado(e.target.value); setPagina(1); }}>
                <option value="ativos">Ativos</option><option value="arquivados">Arquivados</option><option value="todos">Todos os status</option>
            </select>}
        </div>
            <Result recurso={consulta}>{({ dados, paginacao }) => <>
                <Table label={titulo} headings={['Nome', ...(fornecedor ? ['E-mail', 'Telefone', 'Prazo', 'Status'] : []), ...(permiteEdicao ? ['Ações'] : [])]} rows={dados}
                    render={item => <tr key={item.id}>
                        <td><span className="product-cell"><span><RIcon size={17}/></span>{item.nome}</span></td>
                        {fornecedor && <><td>{item.email ?? '—'}</td><td>{item.telefone ?? '—'}</td><td>{item.prazo_entrega_dias} dia(s)</td>
                            <td><span className={item.arquivado_em ? 'badge badge-neutral' : 'badge badge-green'}>{item.arquivado_em ? 'Arquivado' : 'Ativo'}</span></td></>}
                        {permiteEdicao && <td><div className="row-actions">{!item.arquivado_em && <>
                            <IconButton label={'Editar ' + item.nome} onClick={() => setEditor({ item })}><Pencil size={15}/></IconButton>
                            <IconButton label={(fornecedor ? 'Arquivar ' : 'Excluir ') + item.nome} onClick={() => setEditor({ item, remover: true })}>{fornecedor ? <Archive size={15}/> : <Trash2 size={15}/>}</IconButton>
                        </>}</div></td>}
                    </tr>}/>
                <Pagination page={paginacao} onChange={setPagina}/>
            </>}</Result>
        </section>
        {editor && <FormDialog title={(editor.remover ? fornecedor ? 'Arquivar ' : 'Excluir ' : editor.item ? 'Editar ' : fornecedor ? 'Novo ' : 'Nova ') + itemNome}
            onClose={() => setEditor(undefined)} onSave={salvar} danger={editor.remover} submit={editor.remover ? fornecedor ? 'Arquivar' : 'Excluir' : 'Salvar'}>
            {editor.remover ? <p>Confirme a operação para <strong>{editor.item?.nome}</strong>.</p> : <div className="form-grid">
                <Field label="Nome"><input name="nome" required maxLength={100} defaultValue={editor.item?.nome}/></Field>
                {fornecedor && <>
                    <Field label="E-mail"><input name="email" type="email" maxLength={254} defaultValue={editor.item?.email ?? ''}/></Field>
                    <Field label="Telefone"><input name="telefone" type="tel" maxLength={32} defaultValue={editor.item?.telefone ?? ''}/></Field>
                    <Field label="Prazo de entrega (dias)"><input name="prazo_entrega_dias" type="number" required min="0" max="3650" defaultValue={editor.item?.prazo_entrega_dias ?? 0}/></Field>
                </>}
            </div>}
        </FormDialog>}
    </>;
}
