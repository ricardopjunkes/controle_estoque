import { lazy, Suspense, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Activity, ArrowDownUp, ArrowRight, Boxes, ChartNoAxesCombined, ChevronRight, CircleAlert, LayoutDashboard, LogOut, Menu, Moon, Package, Settings, Sun, Tags, Truck, Users, Warehouse, X } from 'lucide-react';
import { api, mensagem, papeis, useRecurso } from './api';
import type { Usuario } from './api';
import { Button, Feedback, Field, IconButton, Loading, Result, SearchField, texto } from './ui';
import { Categorias, Fornecedores, Produtos } from './Catalog';
import { EstoqueBaixo, Movimentacoes, Relatorios, Usuarios } from './Operations';
import { Automacoes, Reposicoes } from './Reposicao';
import { BrainCircuit, ClipboardList, Workflow } from 'lucide-react';
import { Inteligencia } from './Inteligencia';

const Dashboard = lazy(() => import('./Dashboard'));
const navegacao = [
    { rotulo: 'Visão geral', itens: [{ id: 'dashboard', titulo: 'Dashboard', icon: LayoutDashboard }] },
    { rotulo: 'Operação', itens: [
        { id: 'produtos', titulo: 'Produtos', icon: Package },
        { id: 'categorias', titulo: 'Categorias', icon: Tags },
        { id: 'fornecedores', titulo: 'Fornecedores', icon: Truck },
        { id: 'movimentacoes', titulo: 'Movimentações', icon: ArrowDownUp },
        { id: 'estoque-baixo', titulo: 'Estoque baixo', icon: CircleAlert },
        { id: 'reposicoes', titulo: 'Reposições', icon: ClipboardList }
    ] },
    { rotulo: 'Gestão', itens: [
        { id: 'relatorios', titulo: 'Relatórios', icon: ChartNoAxesCombined },
        { id: 'automacoes', titulo: 'Automações', icon: Workflow },
        { id: 'inteligencia', titulo: 'Inteligência de estoque', icon: BrainCircuit },
        { id: 'usuarios', titulo: 'Usuários', icon: Users },
        { id: 'configuracoes', titulo: 'Configurações', icon: Settings }
    ] }
] as const;
type Tema = 'claro' | 'escuro';

function rota() {
    const [id, busca] = location.hash.slice(1).split('?');
    return { id: id || 'dashboard', busca: new URLSearchParams(busca).get('busca') ?? '' };
}

function Marca() {
    return <div className="brand"><span className="brand-icon"><Boxes size={23} strokeWidth={1.9}/></span><span>Stock<span>Flow</span></span></div>;
}

export function App() {
    const sessao = useRecurso<Usuario | null>('/auth/sessao', carregarSessao);
    const [usuario, setUsuario] = useState<Usuario | null | undefined>();
    const atual = usuario === undefined ? sessao.data : usuario;
    const [tema, setTema] = useState<Tema>(() => {
        const salvo = localStorage.getItem('stockflow-tema');
        if (salvo === 'claro' || salvo === 'escuro') return salvo;
        return matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro';
    });

    useEffect(() => {
        document.documentElement.dataset.theme = tema;
        localStorage.setItem('stockflow-tema', tema);
    }, [tema]);
    useEffect(() => {
        const expirar = () => setUsuario(null);
        window.addEventListener('stockflow:expirada', expirar);
        return () => window.removeEventListener('stockflow:expirada', expirar);
    }, []);

    if (atual === undefined) return <div className="center-screen"><Result recurso={sessao}>{() => null}</Result></div>;
    return atual
        ? <Workspace usuario={atual} tema={tema} setTema={setTema} onLogout={() => setUsuario(null)}/>
        : <Login onLogin={setUsuario}/>;
}

async function carregarSessao(url: string, signal: AbortSignal) {
    const resposta = await fetch('/api' + url, { signal, credentials: 'same-origin' });
    if (resposta.status === 401) return null;
    if (!resposta.ok) throw new Error('Não foi possível verificar a sessão.');
    return resposta.json() as Promise<Usuario>;
}

function Login({ onLogin }: { onLogin: (usuario: Usuario) => void }) {
    const [busy, setBusy] = useState(false);
    const [erro, setErro] = useState('');
    async function entrar(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const dados = new FormData(event.currentTarget);
        setErro('');
        setBusy(true);
        try {
            onLogin(await api<Usuario>('/auth/login', { method: 'POST', body: { email: texto(dados, 'email'), senha: String(dados.get('senha')) } }));
        } catch (error) { setErro(mensagem(error)); }
        finally { setBusy(false); }
    }

    return <main className="login-shell">
        <aside className="login-side">
            <Marca/>
            <div className="login-story">
                <div className="login-graphic" aria-hidden="true"><Warehouse size={118} strokeWidth={1}/></div>
                <h1>Seu estoque,<br/>sob controle.</h1>
                <p>Organize o catálogo, acompanhe as movimentações e identifique o que precisa de reposição.</p>
            </div>
            <span className="login-caption"><Activity size={15}/> Gestão de estoque</span>
        </aside>
        <section className="login-content">
            <div className="login-card"><div className="mobile-brand"><Marca/></div>
                <h2>Entre no StockFlow</h2><p>Acesse sua conta para gerenciar o estoque.</p>
                <form className="stack" onSubmit={entrar}>
                    <Field label="E-mail"><input name="email" type="email" autoComplete="username" placeholder="voce@empresa.com" required/></Field>
                    <Field label="Senha"><input name="senha" type="password" autoComplete="current-password" required/></Field>
                    <Feedback erro={erro}/>
                    <Button variant="primary" type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}<ArrowRight size={16}/></Button>
                </form>
            </div>
        </section>
    </main>;
}

function Workspace({ usuario, tema, setTema, onLogout }: {
    usuario: Usuario; tema: Tema; setTema: (valor: Tema) => void; onLogout: () => void;
}) {
    const [atual, setAtual] = useState(rota);
    const [busca, setBusca] = useState('');
    const [menu, setMenu] = useState(false);
    const [erro, setErro] = useState('');
    const [saindo, setSaindo] = useState(false);
    const gestor = usuario.papel !== 'operador';
    const admin = usuario.papel === 'administrador';
    const visivel = (id: string) => (id !== 'usuarios' || admin) && (!['automacoes', 'inteligencia'].includes(id) || gestor);
    const item = navegacao.flatMap(grupo => [...grupo.itens]).find(item => item.id === atual.id && visivel(item.id));
    const pagina = item?.id ?? 'dashboard';
    const titulo = item?.titulo ?? 'Dashboard';

    useEffect(() => {
        function mudou() { setAtual(rota()); setMenu(false); window.scrollTo(0, 0); }
        window.addEventListener('hashchange', mudou);
        return () => window.removeEventListener('hashchange', mudou);
    }, []);
    useEffect(() => {
        document.title = titulo + ' · StockFlow';
    }, [titulo]);
    useEffect(() => {
        if (!menu) return;
        const fechar = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(false); };
        window.addEventListener('keydown', fechar);
        return () => window.removeEventListener('keydown', fechar);
    }, [menu]);

    async function sair() {
        setSaindo(true);
        try { await api('/auth/logout', { method: 'POST', body: {} }); onLogout(); }
        catch (erro) { setErro(mensagem(erro)); }
        finally { setSaindo(false); }
    }

    function pesquisar(event: FormEvent) {
        event.preventDefault();
        const termo = busca.trim();
        location.hash = 'produtos' + (termo ? '?busca=' + encodeURIComponent(termo) : '');
        setBusca('');
    }

    const telas = {
        dashboard: <Suspense fallback={<Loading/>}><Dashboard/></Suspense>,
        produtos: <Produtos permiteEdicao={gestor} buscaInicial={atual.busca} key={atual.busca}/>,
        categorias: <Categorias permiteEdicao={gestor}/>,
        fornecedores: <Fornecedores permiteEdicao={gestor}/>,
        movimentacoes: <Movimentacoes permiteAjuste={gestor}/>,
        'estoque-baixo': <EstoqueBaixo/>,
        relatorios: <Relatorios/>,
        reposicoes: <Reposicoes gestor={gestor}/>,
        automacoes: gestor ? <Automacoes/> : null,
        inteligencia: gestor ? <Inteligencia/> : null,
        usuarios: admin ? <Usuarios usuario={usuario}/> : null,
        configuracoes: <Configuracoes usuario={usuario} tema={tema} setTema={setTema}/>
    };

    return <div className="workspace">
        <a className="skip-link" href="#conteudo" onClick={event => { event.preventDefault(); document.getElementById('conteudo')?.focus(); }}>Pular para o conteúdo</a>
        {menu && <button type="button" className="menu-overlay" onClick={() => setMenu(false)} aria-label="Fechar menu"/>}
        <aside className={`sidebar ${menu ? 'sidebar-open' : ''}`} id="navegacao">
            <div className="sidebar-brand"><a href="#dashboard" aria-label="StockFlow, dashboard"><Marca/></a>
                <span className="menu-close"><IconButton label="Fechar menu" onClick={() => setMenu(false)}><X size={18}/></IconButton></span>
            </div>
            <nav aria-label="Menu principal">{navegacao.map(grupo => <div className="nav-group" key={grupo.rotulo}>
                <p>{grupo.rotulo}</p>
                {grupo.itens.filter(link => visivel(link.id)).map(link =>
                    <a key={link.id} className="nav-link" href={'#' + link.id} aria-current={pagina === link.id ? 'page' : undefined} onClick={() => setMenu(false)}>
                        <link.icon size={18} strokeWidth={1.8}/><span>{link.titulo}</span>
                    </a>)}
            </div>)}</nav>
            <div className="sidebar-bottom">
                <div className="account">
                    <div className="avatar" aria-hidden="true">{usuario.email.slice(0, 2).toUpperCase()}</div>
                    <div className="account-copy"><strong title={usuario.email}>{usuario.email}</strong><span>{papeis[usuario.papel]}</span></div>
                    <IconButton label="Sair" onClick={sair} disabled={saindo}><LogOut size={16}/></IconButton>
                </div>
            </div>
        </aside>
        <div className="work-main">
            <header className="topbar">
                <div className="crumbs"><button type="button" className="icon-button menu-toggle" aria-label="Abrir menu" aria-expanded={menu} aria-controls="navegacao" onClick={() => setMenu(!menu)}><Menu size={21}/></button>
                    <span>Estoque</span><ChevronRight size={13}/><strong>{titulo}</strong></div>
                <div className="top-actions">
                    <form role="search" aria-label="Busca global" onSubmit={pesquisar}>
                        <SearchField value={busca} onChange={setBusca} label="Buscar produtos ou SKU"/>
                    </form>
                    <IconButton label={tema === 'escuro' ? 'Ativar tema claro' : 'Ativar tema escuro'}
                        onClick={() => setTema(tema === 'escuro' ? 'claro' : 'escuro')}>{tema === 'escuro' ? <Sun size={19}/> : <Moon size={19}/>}</IconButton>
                </div>
            </header>
            <main id="conteudo" className="content" tabIndex={-1}>
                <Feedback erro={erro}/>{telas[pagina]}
            </main>
        </div>
    </div>;
}

function Configuracoes({ usuario, tema, setTema }: { usuario: Usuario; tema: Tema; setTema: (valor: Tema) => void }) {
    return <><div className="page-heading"><div><h1>Configurações</h1><p>Consulte sua conta e ajuste a aparência do StockFlow.</p></div></div>
        <div className="settings-grid">
            <section className="panel settings-panel"><h2>Aparência</h2><p>O tema é salvo neste navegador.</p>
                <div className="theme-choices" aria-label="Tema">
                    <Button variant={tema === 'claro' ? 'primary' : 'secondary'} aria-pressed={tema === 'claro'} onClick={() => setTema('claro')}><Sun size={17}/>Claro</Button>
                    <Button variant={tema === 'escuro' ? 'primary' : 'secondary'} aria-pressed={tema === 'escuro'} onClick={() => setTema('escuro')}><Moon size={17}/>Escuro</Button>
                </div>
            </section>
            <section className="panel settings-panel"><h2>Minha conta</h2><dl><dt>E-mail</dt><dd>{usuario.email}</dd><dt>Papel</dt><dd>{papeis[usuario.papel]}</dd></dl></section>
        </div>
    </>;
}
