import React, { useMemo, useState } from 'react';
import { Counter, Funnel, LineChart, Meter } from '../components';
import { CLoader, Ico } from '../icons';
import { useNav } from '../App';
import { pct, ymd, addDays, pad } from '../lib/util';
import { useEvents, siteStats } from '../lib/events';
import { Empty } from '../components';

export default function Metrics() {
  const [range, setRange] = useState(30);
  const { events, loading, error } = useEvents(Math.max(range, 30));
  const { go } = useNav();
  const ev = useMemo(() => { const since = Date.now() - range * 86400000; return events.filter((e) => new Date(e.created_at).getTime() >= since); }, [events, range]);
  const st = useMemo(() => siteStats(ev), [ev]);
  const days = useMemo(() => Array.from({ length: range }, (_, i) => addDays(new Date(), i - range + 1)), [range]);
  const series = useMemo(() => {
    const key = (iso: string) => ymd(new Date(iso));
    const cnt = (kind: string) => { const m: Record<string, number> = {}; ev.filter((e) => e.kind === kind).forEach((e) => { const k = key(e.created_at); m[k] = (m[k] || 0) + 1; }); return days.map((d) => m[ymd(d)] || 0); };
    return [{ name: 'Visitas', color: '#7e3bed', data: cnt('view') }, { name: 'Cliques', color: '#e0a100', data: cnt('click') }, { name: 'Leads', color: '#1f9d6b', data: cnt('lead') }];
  }, [ev, days]);
  const dark = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'escuro';
  const cols = dark ? ['#19ff7a', '#ffd23f', '#c6ff34'] : null;
  const shown = cols ? series.map((s, i) => ({ ...s, color: cols[i] })) : series;
  const labels = days.map((d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`);
  const botoes = useMemo(() => { const m: Record<string, number> = {}; ev.filter((e) => e.kind === 'click').forEach((e) => { const l = String((e.meta as { label?: string } | null)?.label || 'Outro'); m[l] = (m[l] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 7); }, [ev]);
  const paginas = useMemo(() => { const m: Record<string, number> = {}; ev.filter((e) => e.kind === 'view').forEach((e) => { m[e.page || 'home'] = (m[e.page || 'home'] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); }, [ev]);
  const maxB = Math.max(1, ...botoes.map((b) => b[1]));
  const ctr = st.visitantes ? (new Set(ev.filter((e) => e.kind === 'click').map((e) => e.session)).size / st.visitantes) * 100 : 0;

  return (
    <>
      <div className="ph">
        <div><h1>Métricas do site</h1><p>Quem visitou, onde clicou e quantos viraram pedido. Só conta quem aceitou os cookies de estatísticas.</p></div>
        <div className="acts">{loading && <CLoader size={26} />}<div className="seg">{[7, 30].map((d) => <button key={d} className={range === d ? 'on' : ''} onClick={() => setRange(d)}>{d} dias</button>)}</div></div>
      </div>
      {error && <div className="banner" style={{ borderColor: 'var(--bad)' }}><Ico n="x" s={18} /><span>Não consegui buscar as métricas: {error}</span></div>}
      {!loading && !error && !events.length && <div className="banner"><Ico n="plug" s={18} /><span><b>Nenhum evento recebido ainda.</b> O pixel começa a contar quando o site estiver publicado com a conexão do CRM em <code>src/site/config.ts</code>.</span><button className="btn sm pri" onClick={() => go('ajustes')}>Ver como ligar</button></div>}
      <div className="kpis">
        <div className="card kpi"><span className="ic"><Ico n="eye" /></span><small>Visitas</small><b><Counter value={st.visitas} /></b><em>{st.visitantes.toLocaleString('pt-BR')} visitantes diferentes</em></div>
        <div className="card kpi"><span className="ic"><Ico n="cursor" /></span><small>Cliques em botões</small><b><Counter value={st.clicks} /></b><em>{pct(ctr, 1)} dos visitantes clicaram</em></div>
        <div className="card kpi"><span className="ic"><Ico n="inbox" /></span><small>Pedidos de orçamento</small><b><Counter value={st.leads} /></b><em>{st.orcamentos} montaram o site no Estúdio</em></div>
        <div className="card kpi" style={{ background: 'linear-gradient(135deg,var(--soft),var(--panel))' }}><span className="ic"><Ico n="target" /></span><small>Taxa de conversão</small><b><Counter value={st.conv} fmt={(n) => pct(n, 2)} /></b><em>visitantes que viraram lead</em></div>
      </div>
      <div className="cols">
        <div className="card">
          <h3><Ico n="chart" s={18} /> Dia a dia<em>{shown.map((s) => <span key={s.name} style={{ marginLeft: 12 }}><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: s.color, marginRight: 5 }} />{s.name}</span>)}</em></h3>
          <LineChart series={shown} labels={labels} h={230} />
        </div>
        <div className="card">
          <h3><Ico n="target" s={18} /> Caminho do visitante</h3>
          <Funnel steps={[{ label: 'Visitaram o site', value: st.visitantes }, { label: 'Abriram o Estúdio', value: st.estudio }, { label: 'Pediram orçamento do site montado', value: st.orcamentos }, { label: 'Viraram lead', value: st.leads }]} />
        </div>
      </div>
      <div className="cols3">
        <div className="card">
          <h3><Ico n="smile" s={18} /> Satisfação dos visitantes<em>{st.satisfacao.total} resposta(s)</em></h3>
          {st.satisfacao.total ? <>
            <div className="sat"><b className="big">{st.satisfacao.media.toFixed(1)}</b><span>de 5<br /><em>{pct(st.satisfacao.positivas, 0)} deram nota 4 ou 5</em></span></div>
            <div className="rank">{[5, 4, 3, 2, 1].map((n) => <div className="rr" key={n}><div><span>{['', '😞 Muito ruim', '🙁 Ruim', '😐 Ok', '🙂 Bom', '😍 Ótimo'][n]}</span><b>{st.satisfacao.dist[n - 1]}</b></div><Meter value={(st.satisfacao.dist[n - 1] / Math.max(1, st.satisfacao.total)) * 100} color={n >= 4 ? 'var(--ok)' : n === 3 ? 'var(--warn)' : 'var(--bad)'} /></div>)}</div>
            {st.satisfacao.comentarios.length > 0 && <div className="coms">{st.satisfacao.comentarios.map((c, i) => <p key={i}>“{c.text}” <em>· nota {c.score} · {c.page}</em></p>)}</div>}
          </> : <Empty icon="smile" title="Sem notas ainda" text="O site pergunta “Encontrou o que procurava?” para quem navega um pouco. As respostas aparecem aqui." />}
        </div>
        <div className="card">
          <h3><Ico n="alert" s={18} /> Problemas de navegação</h3>
          <div className="mini3" style={{ marginTop: 12 }}>
            <div><small>Saíram sem interagir</small><b>{pct(st.rejeicao, 0)}</b></div>
            <div><small>Páginas por visita</small><b>{st.paginasPorVisita.toFixed(1)}</b></div>
            <div><small>Rolagem média</small><b>{st.rolagem ? pct(st.rolagem, 0) : '—'}</b></div>
          </div>
          <div className="mini3" style={{ marginTop: 10 }}>
            <div><small>Erros no site</small><b style={{ color: st.erros ? 'var(--bad)' : undefined }}>{st.erros}</b></div>
            <div><small>Visitas com erro</small><b>{st.sessoesComErro}</b></div>
            <div><small>Cliques de frustração</small><b style={{ color: st.raiva ? 'var(--warn)' : undefined }}>{st.raiva}</b></div>
          </div>
          {(st.topErros.length > 0 || st.topRaiva.length > 0) ? <div className="rank">
            {st.topRaiva.map(([l, n]) => <div className="rr" key={'r' + l}><div><span>Clicaram várias vezes em: {l}</span><b>{n}</b></div></div>)}
            {st.topErros.map(([l, n]) => <div className="rr" key={'e' + l}><div><span style={{ color: 'var(--bad)' }}>{l}</span><b>{n}</b></div></div>)}
          </div> : <p className="mut" style={{ marginTop: 12 }}>Nenhum erro ou clique de frustração registrado. Quando alguém clicar várias vezes num lugar que não responde, ou a página der erro, aparece aqui.</p>}
        </div>
        <div className="card"><h3><Ico n="lock" s={18} /> Privacidade (LGPD)</h3><p style={{ color: 'var(--mut)', lineHeight: 1.6, marginTop: 10 }}>O pixel só registra visitas, cliques, rolagem e erros de quem aceitou os cookies de estatísticas no aviso do site. Não guarda nome, e-mail nem IP. O identificador da visita é temporário e some ao fechar a aba. A nota de satisfação é dada pela própria pessoa.</p></div>
      </div>
      <div className="cols3" style={{ marginTop: 14 }}>
        <div className="card"><h3><Ico n="cursor" s={18} /> Botões mais clicados</h3><div className="rank">{botoes.length ? botoes.map(([l, n]) => <div className="rr" key={l}><div><span>{l}</span><b>{n}</b></div><Meter value={(n / maxB) * 100} color="var(--p)" /></div>) : <p style={{ color: 'var(--mut)' }}>Sem cliques ainda.</p>}</div></div>
        <div className="card"><h3><Ico n="grid" s={18} /> Páginas mais vistas</h3><div className="rank">{paginas.length ? paginas.map(([l, n]) => <div className="rr" key={l}><div><span style={{ textTransform: 'capitalize' }}>{l}</span><b>{n}</b></div><Meter value={(n / Math.max(1, paginas[0][1])) * 100} color="var(--p2)" /></div>) : <p style={{ color: 'var(--mut)' }}>Sem visitas ainda.</p>}</div></div>
        <div className="card"><h3><Ico n="target" s={18} /> Resumo do período</h3><div className="rank"><div className="rr"><div><span>Visitas</span><b>{st.visitas}</b></div></div><div className="rr"><div><span>Abriram o Estúdio</span><b>{st.estudio}</b></div></div><div className="rr"><div><span>Pediram orçamento</span><b>{st.leads}</b></div></div><div className="rr"><div><span>Notas de satisfação</span><b>{st.satisfacao.total}</b></div></div></div></div>
      </div>
    </>
  );
}
