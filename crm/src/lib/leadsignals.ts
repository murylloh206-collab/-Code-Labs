/** Sinais de cada lead: mensagens recentes e reuniões → temperatura e sugestão de etapa. */
import { useEffect, useMemo, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Lead } from '../types';
import { sb } from './supa';
import { useLive } from './live';
import { classify, sugerirEtapa, type Interesse, type Msg, type Reuniao, type Sugestao } from './interest';

type Row = Msg & { lead_id: string };
let cache: Row[] | null = null;
let loading: Promise<void> | null = null;
let ver = 0;
const listeners = new Set<() => void>();
export async function loadSignals(force = false) {
  if (loading && !force) return loading;
  loading = (async () => {
    const q = (cols: string) => sb().from('messages').select(cols).not('lead_id', 'is', null).order('created_at', { ascending: false }).limit(3000);
    let r = await q('lead_id,direction,body,created_at,status,channel,is_auto');
    if (r.error) r = await q('lead_id,direction,body,created_at,status,channel'); // banco ainda sem a v5
    cache = (r.data as unknown as Row[]) || [];
    ver++;
    listeners.forEach((f) => f());
  })();
  return loading;
}

// mensagens novas (de qualquer canal) atualizam a leitura na hora
let channel: RealtimeChannel | null = null;
let timer = 0;
function listen() {
  if (channel) return;
  channel = sb().channel('sinais-' + Math.random().toString(36).slice(2))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => { window.clearTimeout(timer); timer = window.setTimeout(() => void loadSignals(true), 1200); })
    .subscribe();
}
export function stopSignals() { if (channel) { void sb().removeChannel(channel); channel = null; } cache = null; loading = null; }

export function useLeadInsights(leads: Lead[]): { interest: Map<string, Interesse>; sugestao: Map<string, Sugestao> } {
  const [, setV] = useState(0);
  const meetings = useLive<Reuniao & { lead_id: string }>('meetings').rows;
  useEffect(() => { const f = () => setV((x) => x + 1); listeners.add(f); listen(); if (!cache) void loadSignals(); return () => { listeners.delete(f); }; }, []);
  return useMemo(() => {
    const byLead = new Map<string, Msg[]>();
    (cache || []).forEach((m) => { if (!byLead.has(m.lead_id)) byLead.set(m.lead_id, []); byLead.get(m.lead_id)!.push(m); });
    const interest = new Map<string, Interesse>(), sugestao = new Map<string, Sugestao>();
    leads.forEach((l) => {
      const ms = byLead.get(l.id) || [];
      interest.set(l.id, classify(l, ms, meetings.filter((m) => m.lead_id === l.id)));
      const s = sugerirEtapa(l, ms); if (s) sugestao.set(l.id, s);
    });
    return { interest, sugestao };
  }, [leads, meetings, ver]); // eslint-disable-line
}
export const useInterest = (leads: Lead[]) => useLeadInsights(leads).interest;
