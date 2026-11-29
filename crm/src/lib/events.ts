/** Eventos do pixel do site: visitas, cliques, satisfação e problemas de navegação. */
import { useEffect, useState } from 'react';
import type { SiteEvent } from '../types';
import { errMsg, sb } from './supa';

export function useEvents(days = 30): { events: SiteEvent[]; loading: boolean; error: string; reload: () => void } {
  const [events, setEvents] = useState<SiteEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [n, setN] = useState(0);
  useEffect(() => {
    let on = true;
    (async () => {
      setLoading(true); setError('');
      try {
        const since = new Date(Date.now() - days * 86400000).toISOString();
        const out: SiteEvent[] = [];
        for (let off = 0; off < 50000; off += 1000) {
          const { data, error: e } = await sb().from('events').select('kind,created_at,session,page,meta').gte('created_at', since).order('created_at', { ascending: false }).range(off, off + 999);
          if (e) throw e;
          out.push(...(data as SiteEvent[]));
          if (data.length < 1000) break;
        }
        if (on) setEvents(out);
      } catch (e) { if (on) setError(errMsg(e)); }
      if (on) setLoading(false);
    })();
    return () => { on = false; };
  }, [days, n]);
  return { events, loading, error, reload: () => setN((x) => x + 1) };
}

const meta = <T,>(e: SiteEvent, k: string) => (e.meta as Record<string, T> | null)?.[k];

export function siteStats(events: SiteEvent[]) {
  const by = (k: string) => events.filter((e) => e.kind === k);
  const views = by('view'), clicks = by('click');
  const sessions = new Set(views.map((e) => e.session));
  const leads = by('lead').length;
  const perSession = new Map<string, { v: number; c: number }>();
  views.forEach((e) => { const s = perSession.get(e.session) || { v: 0, c: 0 }; s.v++; perSession.set(e.session, s); });
  clicks.forEach((e) => { const s = perSession.get(e.session); if (s) s.c++; });
  const bounced = [...perSession.values()].filter((s) => s.v <= 1 && s.c === 0).length;
  const sat = by('satisfaction').map((e) => Number(meta<number>(e, 'score'))).filter((x) => x >= 1 && x <= 5);
  const satAvg = sat.length ? sat.reduce((a, b) => a + b, 0) / sat.length : 0;
  const dist = [1, 2, 3, 4, 5].map((s) => sat.filter((x) => x === s).length);
  const depth = new Map<string, number>();
  by('scroll').forEach((e) => { const d = Number(meta<number>(e, 'depth')) || 0; depth.set(e.session, Math.max(depth.get(e.session) || 0, d)); });
  const depthAvg = depth.size ? [...depth.values()].reduce((a, b) => a + b, 0) / depth.size : 0;
  const errors = by('error'), rage = by('rage');
  return {
    visitas: views.length, visitantes: sessions.size, clicks: clicks.length,
    estudio: new Set(by('estudio_open').map((e) => e.session)).size,
    orcamentos: new Set(by('estudio_quote').map((e) => e.session)).size,
    leads, conv: sessions.size ? (leads / sessions.size) * 100 : 0,
    rejeicao: perSession.size ? (bounced / perSession.size) * 100 : 0,
    paginasPorVisita: perSession.size ? views.length / perSession.size : 0,
    satisfacao: { media: satAvg, total: sat.length, dist, positivas: sat.length ? (sat.filter((x) => x >= 4).length / sat.length) * 100 : 0, comentarios: by('satisfaction').filter((e) => meta<string>(e, 'comment')).slice(0, 8).map((e) => ({ at: e.created_at, score: Number(meta<number>(e, 'score')), text: String(meta<string>(e, 'comment')), page: e.page })) },
    rolagem: depthAvg,
    erros: errors.length, sessoesComErro: new Set(errors.map((e) => e.session)).size,
    raiva: rage.length,
    topErros: top(errors.map((e) => String(meta<string>(e, 'msg') || 'Erro sem mensagem').slice(0, 90))),
    topRaiva: top(rage.map((e) => `${String(meta<string>(e, 'label') || 'Área sem texto')} · ${e.page || 'home'}`)),
  };
}
function top(list: string[], n = 5) { const m: Record<string, number> = {}; list.forEach((k) => { m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n); }
