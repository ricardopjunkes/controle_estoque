import { useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Boxes, CircleAlert, Layers3, Package, Wallet } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { consultar, moeda, numero, useRecurso } from './api';
import type { DashboardData, Pagina, Produto } from './api';
import { Empty, PageHeading, ProductStatus, Result, Table } from './ui';

function diaCurto(valor: string) {
    return valor.slice(8, 10) + '/' + valor.slice(5, 7);
}

export default function Dashboard() {
    const [dias, setDias] = useState('30');
    const resumo = useRecurso<DashboardData>(consultar('/relatorios/dashboard', { dias }), undefined, true);
    const produtos = useRecurso<Pagina<Produto>>('/produtos?limite=6');

    return <>
        <PageHeading title="Dashboard" description="Acompanhe a saúde do estoque e a atividade da operação.">
            <a className="button button-secondary" href="#relatorios">Ver relatórios <ArrowRight size={15}/></a>
        </PageHeading>
        <Result recurso={resumo.data ? { ...resumo, carregando: false } : resumo}>{({ indicadores, serie }) => {
            const cards = [
                { label: 'Produtos ativos', value: numero(indicadores.total_produtos), detalhe: numero(indicadores.total_categorias) + ' categorias cadastradas', icon: Package, tone: 'purple' },
                { label: 'Unidades em estoque', value: numero(indicadores.unidades_em_estoque), detalhe: 'Saldo dos produtos ativos', icon: Layers3, tone: 'blue' },
                { label: 'Abaixo do mínimo', value: numero(indicadores.estoque_baixo), detalhe: 'Produtos abaixo do mínimo individual', icon: CircleAlert, tone: 'amber' },
                { label: 'Valor em estoque', value: moeda(indicadores.valor_total_estoque), detalhe: 'Preço cadastrado × saldo', icon: Wallet, tone: 'green' }
            ];
            const distribuicao = [
                { name: 'Regular', value: indicadores.regular, color: '#269b72' },
                { name: 'Estoque baixo', value: indicadores.baixo, color: '#e7943a' },
                { name: 'Sem estoque', value: indicadores.zerado, color: '#db687a' }
            ];
            const atividade = serie.some(ponto => ponto.entradas || ponto.saidas);

            return <>
                <section className="metric-grid" aria-label="Indicadores de estoque">
                    {cards.map(card => <article className="panel metric-card" key={card.label}>
                        <div><p>{card.label}</p><strong>{card.value}</strong></div>
                        <span className={`metric-icon tone-${card.tone}`}><card.icon size={20} strokeWidth={1.8}/></span>
                        <small>{card.detalhe}</small>
                    </article>)}
                </section>
                <div className="chart-grid">
                    <section className="panel chart-panel" aria-label="Gráfico de movimentações" aria-busy={resumo.carregando}>
                        <div className="panel-heading">
                            <div><h2>Movimentações de estoque</h2><p>Entradas e saídas em unidades, por dia (UTC)</p></div>
                            <select aria-label="Período do gráfico" value={dias} onChange={event => setDias(event.target.value)}>
                                <option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option>
                            </select>
                        </div>
                        <div className="chart-legend"><span><ArrowUpRight size={14} className="legend-in"/> Entradas</span><span><ArrowDownRight size={14} className="legend-out"/> Saídas</span></div>
                        {atividade ? <div className="bar-chart" aria-label="Série de entradas e saídas; dados detalhados na página Movimentações">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={serie} barGap={2} margin={{ top: 8, right: 10, bottom: 0, left: -13 }}>
                                    <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 4"/>
                                    <XAxis dataKey="dia" tickFormatter={diaCurto} tickLine={false} axisLine={false} minTickGap={25} tick={{ fill: 'var(--muted)', fontSize: 11 }}/>
                                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }}/>
                                    <Tooltip labelFormatter={valor => diaCurto(String(valor))} cursor={{ fill: 'var(--hover)' }}
                                        contentStyle={{ background: 'var(--surface)', borderColor: 'var(--line)', borderRadius: 10 }} labelStyle={{ color: 'var(--text)' }}/>
                                    <Bar dataKey="entradas" name="Entradas" fill="#7657e9" radius={[3, 3, 0, 0]} maxBarSize={18} isAnimationActive={false}/>
                                    <Bar dataKey="saidas" name="Saídas" fill="#28aa92" radius={[3, 3, 0, 0]} maxBarSize={18} isAnimationActive={false}/>
                                </BarChart>
                            </ResponsiveContainer>
                        </div> : <Empty text="Sem entradas ou saídas neste período."/>}
                    </section>
                    <section className="panel chart-panel distribution">
                        <div className="panel-heading"><div><h2>Situação do estoque</h2><p>Distribuição por produto ativo</p></div></div>
                        {Number(indicadores.total_produtos) > 0 ? <div className="donut-chart" aria-hidden="true">
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart><Pie data={distribuicao.filter(item => item.value > 0)} dataKey="value" nameKey="name"
                                    outerRadius="88%" innerRadius="70%" startAngle={90} endAngle={-270} paddingAngle={3}
                                    stroke="none" cornerRadius={5} isAnimationActive={false}>
                                    {distribuicao.filter(item => item.value > 0).map(item => <Cell key={item.name} fill={item.color}/>)}
                                </Pie></PieChart>
                            </ResponsiveContainer>
                            <div className="donut-center"><strong>{numero(indicadores.total_produtos)}</strong><span>produtos</span></div>
                        </div> : <Empty text="Nenhum produto ativo."/>}
                        <ul className="distribution-legend">
                            {distribuicao.map(item => <li key={item.name}><span><i style={{ backgroundColor: item.color }}/>{item.name}</span><strong>{numero(item.value)}</strong></li>)}
                        </ul>
                    </section>
                </div>
            </>;
        }}</Result>
        <section className="panel inventory-preview">
            <div className="panel-heading"><div><h2>Inventário de produtos</h2><p>Prévia do catálogo ativo</p></div>
                <a className="button button-secondary" href="#produtos">Ver produtos <ArrowRight size={15}/></a>
            </div>
            <Result recurso={produtos}>{({ dados }) => <Table label="Prévia do catálogo" headings={['Produto', 'SKU', 'Categoria', 'Unidades', 'Status']} rows={dados}
                render={produto => <tr key={produto.id}>
                    <td><a className="product-cell" href={'#produtos?busca=' + encodeURIComponent(produto.sku)}><span><Boxes size={17}/></span>{produto.nome}</a></td>
                    <td className="mono">{produto.sku}</td><td>{produto.categoria ?? '—'}</td>
                    <td>{numero(produto.quantidade)}</td><td><ProductStatus produto={produto}/></td>
                </tr>}/>}
            </Result>
        </section>
    </>;
}
