/** Caixa de entrada: tudo o que precisa de atenção, com lido / não lido. */
import React, { useEffect, useMemo, useState } from 'react';
import { Empty } from '../components';
import { Ico } from '../icons';
import { useNav, type View } from '../App';
import { markRead, reload, useUnread, type Notif } from '../lib/live';
import { dataHoraBR } from '../lib/tz';
import { ago } from '../lib/util';

const KIND: Record<string, { icon: string; cor: string }> = {
  novo_lead: { icon: 'inbox', cor: 'var(--acc)' },
  cliente_retornou: { icon: 'chat', cor: '#1f9d6b' },
  nova_mensagem: { icon: 'chat', cor: '#1f9d6b' },
  reuniao_amanha: { icon: 'cal', cor: '#3b82f6' },
  acompanhamento_hoje: { icon: 'clock', cor: '#e0a100' },
  despesa_vence_hoje: { icon: 'money', cor: '#d9534f' },
  falha_envio: { icon: 'alert', cor: '#d9534f' },
};
const AREAS: { id: 'todas' | Notif['area']; label: string }[] = [
  { id: 'todas', label: 'Tudo' }, { id: 'leads', label: 'Leads' }, { id: 'inbox', label: 'Mensagens' },
  { id: 'reunioes', label: 'Reuniões' }, { id: 'calendario', label: 'Calendário' }, { id: 'financeiro', label: 'Financeiro' },
];

/** Para onde cada aviso leva. */
export function target(n: Notif): [View, string | undefined] {
  switch (n.link_type) {
    case 'lead': return ['leads', n.link_id || undefined];
    case 'conversa': return ['leads', n.link_id ? 'conversa:' + n.link_id : undefined];
    case 'contato': return ['whatsapp', n.link_id || undefined];
    case 'reuniao': return ['reunioes', n.link_id || undefined];
    case 'evento': return ['calendario', n.link_id || undefined];
    case 'despesa': return ['financeiro', n.link_id ? 'despesa:' + n.link_id : undefined];
    default: return ['inicio', undefined];
  }
}

export function NotifRow({ n, unread, onOpen, compact }: { n: Notif; unread: boolean; onOpen: () => void; compact?: boolean }) {
  const k = KIND[n.kind] || { icon: 'bell', cor: 'var(--mut)' };
  return (
    <div className={'nrow' + (unread ? ' un' : '') + (compact ? ' compact' : '')}>
      <button className="nr-main" onClick={onOpen}>
        <span className="nr-ic" style={{ color: k.cor }}><Ico n={k.icon} s={16} /></span>
        <span className="nr-t"><b>{n.title}</b><span>{n.body}</span></span>
        <time dateTime={n.created_at} title={dataHoraBR(n.created_at)}>{ago(n.created_at)}</time>
      </button>
      {!compact && <button className="ib" onClick={() => void markRead([n.id], unread)} aria-label={unread ? 'Marcar como lida' : 'Marcar como não lida'} title={unread ? 'Marcar como lida' : 'Marcar como não lida'}><Ico n={unread ? 'check' : 'eye'} s={15} /></button>}
    </div>
  );
}

export default function Inbox() {
  const { go } = useNav();
  const u = useUnread();
  const [area, setArea] = useState<'todas' | Notif['area']>('todas');
  useEffect(() => { void reload('notifications'); void reload('notification_reads'); }, []); // ao abrir, confere se chegou algo
  const [so, setSo] = useState<'todas' | 'nao_lidas'>('nao_lidas');
  const unreadIds = useMemo(() => new Set(u.unread.map((n) => n.id)), [u.unread]);
  const list = u.all.filter((n) => (area === 'todas' || n.area === area) && (so === 'todas' || unreadIds.has(n.id)));
  const open = (n: Notif) => { void markRead([n.id]); const [v, a] = target(n); go(v, a); };
  return (
    <div className="stack">
      <div className="ph"><div><h1>Caixa de entrada</h1><p>{u.unread.length ? `${u.unread.length} aviso(s) não lido(s).` : 'Tudo em dia.'}</p></div>
        <button className="btn" disabled={!list.some((n) => unreadIds.has(n.id))} onClick={() => void markRead(list.filter((n) => unreadIds.has(n.id)).map((n) => n.id))}><Ico n="check" s={15} /> Marcar tudo como lido</button></div>
      <div className="card">
        <div className="row-between wrap">
          <div className="kfilter">{AREAS.map((a) => { const c = a.id === 'todas' ? u.unread.length : u.byArea(a.id); return <button key={a.id} className={'kf' + (area === a.id ? ' on' : '')} onClick={() => setArea(a.id)}>{a.label}{c > 0 && <span className="bdg sm">{c}</span>}</button>; })}</div>
          <div className="seg"><button className={so === 'nao_lidas' ? 'on' : ''} onClick={() => setSo('nao_lidas')}>Não lidas</button><button className={so === 'todas' ? 'on' : ''} onClick={() => setSo('todas')}>Todas</button></div>
        </div>
        {!u.loaded ? <div className="center-pad">Carregando…</div> : !list.length ? <Empty icon="inbox" title={so === 'nao_lidas' ? 'Nenhum aviso não lido' : 'Nenhum aviso'} text="Novos leads, respostas de clientes, reuniões e contas aparecem aqui." /> : (
          <div className="nlist">{list.map((n) => <NotifRow key={n.id} n={n} unread={unreadIds.has(n.id)} onOpen={() => open(n)} />)}</div>
        )}
      </div>
    </div>
  );
}
