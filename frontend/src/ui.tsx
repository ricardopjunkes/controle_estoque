import { useEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, FormEvent, ReactNode } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, LoaderCircle, PackageOpen, Search, X } from 'lucide-react';
import { mensagem, numero } from './api';
import type { Pagina, Recurso, Produto } from './api';

export function Button({ variant = 'secondary', className = '', type = 'button', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
}) {
    return <button {...props} type={type} className={`button button-${variant} ${className}`}/>;
}

export function IconButton({ label, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
    return <button {...props} type="button" className="icon-button" aria-label={label} title={label}>{children}</button>;
}

export function PageHeading({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
    return <div className="page-heading">
        <div><h1>{title}</h1><p>{description}</p></div>
        {children && <div className="heading-actions">{children}</div>}
    </div>;
}

export function SearchField({ value, onChange, label = 'Buscar por nome ou SKU' }: {
    value: string; onChange: (value: string) => void; label?: string;
}) {
    return <label className="search-field"><Search size={16} aria-hidden="true"/>
        <input type="search" value={value} placeholder={label} aria-label={label} onChange={event => onChange(event.target.value)}/>
    </label>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
    return <label className="field"><span>{label}</span>{children}</label>;
}

export function Feedback({ erro, sucesso }: { erro?: string; sucesso?: string }) {
    if (!erro && !sucesso) return null;
    return <p className={`feedback ${erro ? 'feedback-error' : 'feedback-success'}`} role={erro ? 'alert' : 'status'}>
        {erro && <AlertCircle size={16} aria-hidden="true"/>}{erro || sucesso}
    </p>;
}

export function Loading() {
    return <div className="empty-state" role="status"><LoaderCircle className="spinner" size={22} aria-hidden="true"/>Carregando…</div>;
}

export function Empty({ text = 'Nenhum registro encontrado.' }: { text?: string }) {
    return <div className="empty-state"><PackageOpen size={25} aria-hidden="true"/><p>{text}</p></div>;
}

export function Result<T>({ recurso, children }: { recurso: Recurso<T>; children: (dados: T) => ReactNode }) {
    if (recurso.carregando) return <Loading/>;
    if (recurso.erro) return <div className="empty-state">
        <Feedback erro={recurso.erro}/><Button onClick={recurso.recarregar}>Tentar novamente</Button>
    </div>;
    return recurso.data === undefined ? null : children(recurso.data);
}

export function Table<T>({ headings, rows, render, label, empty }: {
    headings: string[]; rows: T[]; render: (row: T) => ReactNode; label: string; empty?: string;
}) {
    if (!rows.length) return <Empty text={empty}/>;
    return <div className="table-scroll" tabIndex={0} role="region" aria-label={label}>
        <table><thead><tr>{headings.map(heading => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
            <tbody>{rows.map(render)}</tbody>
        </table>
    </div>;
}

export function Pagination({ page, onChange }: { page: Pagina<unknown>['paginacao']; onChange: (pagina: number) => void }) {
    const ultima = Math.max(1, Math.ceil(page.total / page.limite));
    return <div className="table-footer">
        <span>{numero(page.total)} {page.total === 1 ? 'registro' : 'registros'}</span>
        <div className="pagination" aria-label="Paginação">
            <IconButton label="Página anterior" disabled={page.pagina <= 1} onClick={() => onChange(page.pagina - 1)}><ChevronLeft size={16}/></IconButton>
            <span aria-live="polite">{page.pagina} / {ultima}</span>
            <IconButton label="Próxima página" disabled={page.pagina >= ultima} onClick={() => onChange(page.pagina + 1)}><ChevronRight size={16}/></IconButton>
        </div>
    </div>;
}

export function ProductStatus({ produto }: { produto: Pick<Produto, 'quantidade' | 'estoque_minimo' | 'arquivado_em'> }) {
    if (produto.arquivado_em) return <span className="badge badge-neutral">Arquivado</span>;
    if (!produto.quantidade) return <span className="badge badge-red">Sem estoque</span>;
    return produto.quantidade < produto.estoque_minimo
        ? <span className="badge badge-amber">Estoque baixo</span>
        : <span className="badge badge-green">Regular</span>;
}

export function FormDialog({ title, onClose, onSave, children, submit = 'Salvar', danger = false, disabled = false }: {
    title: string; onClose: () => void; onSave: (dados: FormData) => Promise<void>;
    children: ReactNode; submit?: string; danger?: boolean; disabled?: boolean;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    const [busy, setBusy] = useState(false);
    const [erro, setErro] = useState('');
    useEffect(() => {
        const dialog = ref.current!;
        dialog.showModal();
        return () => dialog.close();
    }, []);

    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy || disabled) return;
        const dados = new FormData(event.currentTarget);
        setErro('');
        setBusy(true);
        try { await onSave(dados); onClose(); }
        catch (erro) { setErro(mensagem(erro)); }
        finally { setBusy(false); }
    }

    return <dialog ref={ref} className="dialog" aria-labelledby="dialog-title"
        onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
        <form onSubmit={save}>
            <div className="dialog-heading"><h2 id="dialog-title">{title}</h2><IconButton label="Fechar" onClick={onClose} disabled={busy}><X size={18}/></IconButton></div>
            <div className="dialog-content">
                {children}
                <Feedback erro={erro}/>
            </div>
            <div className="dialog-actions">
                <Button onClick={onClose} disabled={busy}>Cancelar</Button>
                <Button type="submit" variant={danger ? 'danger' : 'primary'} disabled={busy || disabled}>{busy ? 'Salvando…' : submit}</Button>
            </div>
        </form>
    </dialog>;
}

export const texto = (dados: FormData, nome: string) => String(dados.get(nome) ?? '').trim();
export const inteiro = (dados: FormData, nome: string) => Number(texto(dados, nome));
export const vinculo = (dados: FormData, nome: string) => texto(dados, nome) ? inteiro(dados, nome) : null;
